import { createReadStream, createWriteStream } from "node:fs";
import { readFile, rename, rm, stat } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { DatabaseStore } from "../database.js";
import type { ServerConfig } from "../config.js";
import type { StoredFile, TeacherRecord } from "../types.js";
import {
  CLASSROOM_DEVICE_COOKIE,
  canClassroomDeviceReadFile,
  isClassroomDeviceTokenValid,
} from "../classroom-device-auth.js";
import { getSession, requireCsrf, requireSession } from "./auth.js";
import { extractDocument } from "../lib/document-extractor.js";
import { extractDocxImage } from "../lib/docx-structured-text.js";
import { extractPptxImage } from "../lib/pptx-assets.js";
import { convertMathTypeDocxToOmml, probeMathTypeRuntime } from "../lib/mathtype-docx.js";
import { renderOfficeMetafilePreview } from "../lib/office-metafile-preview.js";
import { createAsyncLimiter } from "../lib/async-limiter.js";
import { withReadOnlyState, withSerializedState } from "../rpc.js";
import { buildDynamicWebpageCoverDocument } from "../../src/lib/webpage-cover.js";
import { isPlatformAdminAccount } from "../../src/lib/platform-admin.js";
import { isTrashed } from "../domain/resource-recycle-bin.js";

function buildSections(text: string): Array<{
  id: string;
  title: string;
  content: string;
  level: number;
  children: never[];
}> {
  const normalized = text.replace(/\r\n?/g, "\n").trim();
  if (!normalized) return [];
  const headingPattern = /^(?:第[一二三四五六七八九十百]+[章节部分]|[一二三四五六七八九十]+[、.]|\d+[、.]|#+\s+)\s*(.+)$/;
  const sections: Array<{ id: string; title: string; content: string; level: number; children: never[] }> = [];
  let title = "文档正文";
  let buffer: string[] = [];
  const flush = () => {
    const content = buffer.join("\n").trim();
    if (!content && title === "文档正文") return;
    sections.push({ id: randomUUID(), title, content, level: 1, children: [] });
    buffer = [];
  };
  for (const line of normalized.split("\n")) {
    const match = line.trim().match(headingPattern);
    if (match && (buffer.length > 0 || sections.length > 0)) {
      flush();
      title = match[0].replace(/^#+\s*/, "").trim();
    } else {
      buffer.push(line);
    }
  }
  flush();
  return sections.filter((section) => section.content.length > 0 || section.title !== "文档正文");
}

const ALLOWED_EXTENSIONS = new Set([
  ".pdf", ".doc", ".docx", ".ppt", ".pptx", ".xls", ".xlsx",
  ".md", ".txt", ".png", ".jpg", ".jpeg", ".bmp", ".gif", ".webp",
  ".mp3", ".mp4", ".wav", ".webm", ".ggb", ".html", ".htm", ".gsp", ".gss",
]);

const MIME_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".md": "text/plain; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".bmp": "image/bmp",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".wav": "audio/wav",
  ".webm": "video/webm",
  ".ggb": "application/vnd.geogebra.file",
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
};

const INLINE_EXTENSIONS = new Set([
  ".pdf", ".png", ".jpg", ".jpeg", ".bmp", ".gif", ".webp",
  ".mp3", ".mp4", ".wav", ".webm", ".ggb", ".html", ".htm",
]);

function safeMimeType(name: string): string {
  return MIME_TYPES[extname(name).toLowerCase()] || "application/octet-stream";
}

function safeOriginalName(name: string): string {
  const sanitized = [...basename(name)]
    .filter((character) => {
      const code = character.charCodeAt(0);
      return code > 31 && code !== 127;
    })
    .join("");
  return sanitized.slice(0, 200) || "upload";
}

function activeRole(teacher: TeacherRecord): string {
  const affiliation = teacher.affiliations?.find((item) => item.id === teacher.currentAffiliationId)
    || teacher.affiliations?.find((item) => item.isCurrent);
  return typeof affiliation?.role === "string" ? affiliation.role : teacher.role;
}

function canReviewApplicationProof(
  store: DatabaseStore,
  teacher: TeacherRecord,
  fileId: string,
): boolean {
  if (activeRole(teacher) !== "school_admin" && !isPlatformAdminAccount(teacher)) return false;
  const platformAdmin = isPlatformAdminAccount(teacher);
  return (store.loadState().applications as Array<Record<string, unknown>>).some((application) =>
    application.proofFileId === fileId && (platformAdmin || application.schoolId === teacher.schoolId));
}

function canReadFile(
  store: DatabaseStore,
  teacher: TeacherRecord | null,
  file: StoredFile,
): boolean {
  if (!teacher) return false;
  if (file.ownerId === teacher.id || (file.schoolId && file.schoolId === teacher.schoolId)) return true;
  const state = store.loadState();
  if (file.mimeType.startsWith("image/")) {
    const publishedInHelp = [
      ...((state.helpTopics || []) as Array<Record<string, unknown>>),
      ...((state.helpReplies || []) as Array<Record<string, unknown>>),
    ].some((record) => {
      if (record.authorId !== file.ownerId || !Array.isArray(record.attachments)) return false;
      return record.attachments.some((attachment) => (
        attachment && typeof attachment === "object" && (attachment as { id?: unknown }).id === file.id
      ));
    });
    if (publishedInHelp) return true;
  }
  const correction = ((state.platformResourceCorrections || []) as Array<{
    donationId: string;
    reporterTeacherId: string;
    recipientTeacherId: string;
    attachments?: Array<{ id: string }>;
  }>).find((item) => item.attachments?.some((attachment) => attachment.id === file.id));
  if (correction) {
    if (
      correction.reporterTeacherId === teacher.id
      || correction.recipientTeacherId === teacher.id
      || isPlatformAdminAccount(teacher)
    ) return true;
    const donation = ((state.shareRecords || []) as Array<{
      id: string;
      platformSubject?: string;
    }>).find((item) => item.id === correction.donationId);
    if (donation?.platformSubject && teacher.platformModeratorSubjects?.includes(donation.platformSubject)) {
      return true;
    }
  }
  return canReviewApplicationProof(store, teacher, file.id);
}

async function canClassroomDeviceRequestReadFile(
  store: DatabaseStore,
  request: FastifyRequest,
  fileId: string,
): Promise<boolean> {
  return withReadOnlyState(store, (state) => canClassroomDeviceReadFile(
    state,
    request.cookies[CLASSROOM_DEVICE_COOKIE],
    fileId,
  ));
}

async function authenticatedTeacherForFileRequest(
  store: DatabaseStore,
  request: FastifyRequest,
): Promise<TeacherRecord | null> {
  const session = await getSession(request, store);
  if (session) return store.getTeacherById(session.teacherId);
  const authenticatedDevice = await withReadOnlyState(store, (state) => isClassroomDeviceTokenValid(
    state,
    request.cookies[CLASSROOM_DEVICE_COOKIE],
  ));
  if (!authenticatedDevice) await requireSession(request, store);
  return null;
}

export async function registerFileRoutes(
  app: FastifyInstance,
  store: DatabaseStore,
  config: ServerConfig,
): Promise<void> {
  const imageUrlFor = (fileId: string) => (relationshipId: string) =>
    `/api/files/${fileId}/assets/${encodeURIComponent(relationshipId)}`;
  const limitExtraction = createAsyncLimiter(config.documentExtractionConcurrency);
  const inFlightExtractions = new Map<string, ReturnType<typeof extractDocument>>();
  const extractedTextCache = new Map<string, Awaited<ReturnType<typeof extractDocument>>>();
  const extractedPreviewCache = new Map<string, Awaited<ReturnType<typeof extractDocument>>>();
  const asyncTextExtractions = new Map<string, ReturnType<typeof extractDocument>>();
  const asyncTextExtractionFailures = new Map<string, Error>();
  const setRecentExtraction = (
    cache: Map<string, Awaited<ReturnType<typeof extractDocument>>>,
    fileId: string,
    extracted: Awaited<ReturnType<typeof extractDocument>>,
  ) => {
    cache.delete(fileId);
    cache.set(fileId, extracted);
    if (cache.size > 8) {
      const oldestFileId = cache.keys().next().value;
      if (oldestFileId) cache.delete(oldestFileId);
    }
  };
  const cacheExtractedText = (
    fileId: string,
    extracted: Awaited<ReturnType<typeof extractDocument>>,
  ) => {
    const textOnly = { ...extracted, html: "" };
    asyncTextExtractionFailures.delete(fileId);
    setRecentExtraction(extractedTextCache, fileId, textOnly);
    return textOnly;
  };
  const extractStoredDocument = (file: StoredFile, includeHtml: boolean) => {
    if (includeHtml) {
      const cached = extractedPreviewCache.get(file.id);
      if (cached) return Promise.resolve(cached);
    }
    if (!includeHtml) {
      const cached = extractedTextCache.get(file.id);
      if (cached) return Promise.resolve(cached);
      const previewExtraction = inFlightExtractions.get(`${file.id}:preview`);
      if (previewExtraction) {
        return previewExtraction.then((extracted) => cacheExtractedText(file.id, extracted));
      }
    }

    const key = `${file.id}:${includeHtml ? "preview" : "text"}`;
    const existing = inFlightExtractions.get(key);
    if (existing) return existing;

    const extraction = limitExtraction(() => extractDocument(
      join(config.uploadsDir, file.storageName),
      {
        docxImageUrl: imageUrlFor(file.id),
        includeHtml,
      },
    )).then((extracted) => {
      cacheExtractedText(file.id, extracted);
      if (includeHtml) setRecentExtraction(extractedPreviewCache, file.id, extracted);
      return extracted;
    }).finally(() => {
      inFlightExtractions.delete(key);
    });
    inFlightExtractions.set(key, extraction);
    return extraction;
  };
  const rememberAsyncTextExtractionFailure = (fileId: string, error: Error) => {
    asyncTextExtractionFailures.delete(fileId);
    asyncTextExtractionFailures.set(fileId, error);
    if (asyncTextExtractionFailures.size > 8) {
      const oldestFileId = asyncTextExtractionFailures.keys().next().value;
      if (oldestFileId) asyncTextExtractionFailures.delete(oldestFileId);
    }
  };
  const startAsyncTextExtraction = (file: StoredFile) => {
    const existing = asyncTextExtractions.get(file.id);
    if (existing) return existing;

    const extraction = extractStoredDocument(file, false);
    asyncTextExtractions.set(file.id, extraction);
    void extraction.then(
      () => {
        asyncTextExtractions.delete(file.id);
        asyncTextExtractionFailures.delete(file.id);
      },
      (unknownError) => {
        asyncTextExtractions.delete(file.id);
        const error = unknownError instanceof Error
          ? unknownError
          : new Error("文档解析失败");
        rememberAsyncTextExtractionFailure(file.id, error);
      },
    );
    return extraction;
  };

  app.get("/api/courseware-files/:token", async (request, reply) => {
    const token = (request.params as { token: string }).token;
    const coursewares = store.loadState().coursewares as Array<{
      teacherId: string;
      schoolId: string;
      deletedAt?: string;
      fileUrl?: string;
      onlineAccessToken?: string;
    }>;
    // 回收站中的课件不再对外提供在线预览。
    const courseware = coursewares.find((item) => item.onlineAccessToken === token && !isTrashed(item));
    if (!courseware?.fileUrl) return reply.code(404).send({ error: "课件文件不存在" });
    const match = courseware.fileUrl.match(/^\/api\/files\/([^/?#]+)/);
    const file = match ? await store.getFile(match[1]) : null;
    if (!file) return reply.code(404).send({ error: "课件文件不存在" });
    const fileBelongsToCoursewareScope = file.ownerId === courseware.teacherId
      || Boolean(file.schoolId && file.schoolId === courseware.schoolId);
    if (!fileBelongsToCoursewareScope) {
      return reply.code(404).send({ error: "课件文件不存在" });
    }
    const extension = extname(file.originalName).toLowerCase();
    reply.type(safeMimeType(file.originalName));
    reply.header("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(file.originalName)}`);
    reply.header("Access-Control-Allow-Origin", "*");
    reply.header("Cross-Origin-Resource-Policy", "cross-origin");
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("Content-Length", file.size);
    if (extension === ".ggb") reply.header("Cache-Control", "private, max-age=300");
    return reply.send(createReadStream(join(config.uploadsDir, file.storageName)));
  });

  app.get("/api/files/formula-capabilities", async (request) => {
    await requireSession(request, store);
    const mathType = await probeMathTypeRuntime();
    return {
      officeFormulaConversion: {
        available: mathType.available,
        message: mathType.available
          ? "DOCX 下载统一输出 Word 原生 OMML 公式"
          : mathType.message,
      },
    };
  });

  app.post("/api/files", async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const part = await request.file();
    if (!part) throw new Error("请选择文件");

    const originalName = safeOriginalName(part.filename);
    const extension = extname(originalName).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(extension)) throw new Error("不支持该文件类型");

    const id = randomUUID();
    const storageName = `${id}${extension}`;
    const finalPath = join(config.uploadsDir, storageName);
    const temporaryPath = `${finalPath}.uploading`;
    try {
      await pipeline(part.file, createWriteStream(temporaryPath, { flags: "wx", mode: 0o600 }));
      if (part.file.truncated) throw new Error(`文件不能超过 ${Math.floor(config.maxUploadBytes / 1024 / 1024)} MB`);
      await rename(temporaryPath, finalPath);
    } catch (error) {
      await rm(temporaryPath, { force: true });
      throw error;
    }

    const teacher = store.getTeacherById(session.teacherId);
    if (!teacher) {
      await rm(finalPath, { force: true });
      throw new Error("教师资料不存在");
    }
    const fileStat = await stat(finalPath);
    const file: StoredFile = {
      id,
      ownerId: session.teacherId,
      schoolId: teacher.schoolId,
      originalName,
      mimeType: safeMimeType(originalName),
      size: fileStat.size,
      storageName,
      createdAt: new Date().toISOString(),
    };
    await store.saveFile(file);
    return { ...file, url: `/api/files/${file.id}` };
  });

  app.get("/api/files/:id/content", async (request, reply) => {
    const session = await requireSession(request, store);
    const id = (request.params as { id: string }).id;
    const file = await store.getFile(id);
    if (!file) return reply.code(404).send({ error: "文件不存在" });
    const teacher = store.getTeacherById(session.teacherId);
    if (!canReadFile(store, teacher, file)) {
      return reply.code(403).send({ error: "无权访问该文件" });
    }
    const query = request.query as { textOnly?: string; async?: string; retry?: string };
    const textOnly = ["1", "true"].includes(
      String(query.textOnly || "").toLowerCase(),
    );
    const asyncExtraction = textOnly && ["1", "true"].includes(
      String(query.async || "").toLowerCase(),
    );
    if (asyncExtraction) {
      reply.header("Cache-Control", "no-store");
      const cached = extractedTextCache.get(file.id);
      if (cached) return cached;

      const retry = ["1", "true"].includes(String(query.retry || "").toLowerCase());
      if (retry) asyncTextExtractionFailures.delete(file.id);
      const previousFailure = asyncTextExtractionFailures.get(file.id);
      if (previousFailure) throw previousFailure;

      startAsyncTextExtraction(file);
      return reply.code(202).send({ status: "processing" });
    }
    return extractStoredDocument(file, !textOnly);
  });

  app.post("/api/files/:id/import", async (request, reply) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const id = (request.params as { id: string }).id;
    const file = await store.getFile(id);
    if (!file) return reply.code(404).send({ error: "文件不存在" });
    if (file.ownerId !== session.teacherId) return reply.code(403).send({ error: "只能导入自己上传的文件" });
    const teacher = store.getTeacherById(session.teacherId);
    if (!teacher?.schoolId) throw new Error("请先完成学校认证");
    const extracted = await extractStoredDocument(file, false);
    const extension = extname(file.originalName).toLowerCase();
    const fileType = extension === ".pdf" ? "pdf" : extension === ".md" || extension === ".txt" ? "markdown" : "word";
    return withSerializedState(store, (state) => {
      const document = {
        id: randomUUID(),
        teacherId: teacher.id,
        schoolId: teacher.schoolId,
        fileId: file.id,
        fileUrl: `/api/files/${file.id}`,
        fileName: file.originalName,
        fileType,
        fileSize: file.size,
        sections: buildSections(extracted.text),
        status: "uploaded",
        createdAt: new Date().toISOString(),
      };
      (state.documents as Array<typeof document>).unshift(document);
      return document;
    });
  });

  app.get("/api/files/:id/assets/:relationshipId", async (request, reply) => {
    const teacher = await authenticatedTeacherForFileRequest(store, request);
    const { id, relationshipId } = request.params as { id: string; relationshipId: string };
    const file = await store.getFile(id);
    if (!file) return reply.code(404).send({ error: "文件不存在" });
    if (!canReadFile(store, teacher, file) && !await canClassroomDeviceRequestReadFile(store, request, file.id)) {
      return reply.code(403).send({ error: "无权访问该文件" });
    }
    const extension = extname(file.originalName).toLowerCase();
    if (extension !== ".docx" && extension !== ".pptx") {
      return reply.code(404).send({ error: "图片不存在" });
    }

    const data = await readFile(join(config.uploadsDir, file.storageName));
    const image = extension === ".pptx"
      ? await extractPptxImage(data, relationshipId)
      : await extractDocxImage(data, relationshipId);
    if (!image) return reply.code(404).send({ error: "图片不存在" });

    const metafileFormat = /^image\/(wmf|emf)$/.exec(image.contentType)?.[1] as "wmf" | "emf" | undefined;
    const preview = metafileFormat
      ? await renderOfficeMetafilePreview(image.data, metafileFormat, image.fileName)
      : { data: image.data, converted: false, fileName: image.fileName };
    reply.type(metafileFormat ? "image/png" : image.contentType);
    reply.header("Content-Length", preview.data.length);
    reply.header("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(preview.fileName)}`);
    // 历史图元 URL 也通过新转码器获得可见图片，不再长期缓存破图响应。
    reply.header("Cache-Control", metafileFormat ? "private, max-age=86400" : "private, max-age=31536000, immutable");
    if (metafileFormat) reply.header("X-Office-Metafile", preview.converted ? "converted" : "placeholder");
    reply.header("X-Content-Type-Options", "nosniff");
    return reply.send(preview.data);
  });

  // This is a separate sandboxed document rather than srcdoc, which inherits
  // the application's script-src policy and cannot run inline initialization.
  app.get("/api/files/:id/cover-document", async (request, reply) => {
    const teacher = await authenticatedTeacherForFileRequest(store, request);
    const id = (request.params as { id: string }).id;
    const file = await store.getFile(id);
    if (!file) return reply.code(404).send({ error: "文件不存在" });
    if (!canReadFile(store, teacher, file)) return reply.code(403).send({ error: "无权访问该文件" });
    if (![".html", ".htm"].includes(extname(file.originalName).toLowerCase()) || file.size > 5 * 1024 * 1024) {
      return reply.code(400).send({ error: "不支持此网页封面" });
    }
    const markup = await readFile(join(config.uploadsDir, file.storageName), "utf8");
    return reply.type("text/html; charset=utf-8")
      .header("Content-Security-Policy", "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'")
      .header("X-Content-Type-Options", "nosniff")
      .header("Cache-Control", "private, no-store")
      .send(buildDynamicWebpageCoverDocument(markup));
  });

  app.get("/api/files/:id", async (request, reply) => {
    const teacher = await authenticatedTeacherForFileRequest(store, request);
    const id = (request.params as { id: string }).id;
    const file = await store.getFile(id);
    if (!file) return reply.code(404).send({ error: "文件不存在" });
    if (!canReadFile(store, teacher, file) && !await canClassroomDeviceRequestReadFile(store, request, file.id)) {
      return reply.code(403).send({ error: "无权访问该文件" });
    }
    const extension = extname(file.originalName).toLowerCase();
    const requestedFormulaFormat = (request.query as { formulaFormat?: string }).formulaFormat;
    const formulaFormat = requestedFormulaFormat || (extension === ".docx" ? "office" : undefined);
    if (formulaFormat && formulaFormat !== "office") {
      return reply.code(400).send({ error: "不支持的公式格式" });
    }

    reply.type(safeMimeType(file.originalName));
    const disposition = INLINE_EXTENSIONS.has(extension) ? "inline" : "attachment";
    reply.header("Content-Disposition", `${disposition}; filename*=UTF-8''${encodeURIComponent(file.originalName)}`);
    reply.header("X-Content-Type-Options", "nosniff");
    // HTML 素材允许画布内脚本动画，但必须使用独立的 opaque origin；
    // 禁止顶层导航、表单及访问平台登录态。
    const isHtmlMaterial = extension === ".html" || extension === ".htm";
    reply.header("Content-Security-Policy", isHtmlMaterial
      ? "sandbox allow-scripts; default-src 'self' data: blob:; script-src 'unsafe-inline' 'self' blob:; style-src 'unsafe-inline' 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'self'"
      : "sandbox; default-src 'none'");

    const filePath = join(config.uploadsDir, file.storageName);
    if (extension === ".docx" && formulaFormat === "office") {
      const converted = await convertMathTypeDocxToOmml(await readFile(filePath));
      if (converted.detectedCount > 0 && converted.failedCount > 0) {
        return reply.type("application/json; charset=utf-8").code(422).send({
          error: "部分 MathType 公式无法完整转换为 Word 原生 OMML，已阻止下载以避免输出不可编辑公式",
        });
      }
      reply.header("Content-Length", converted.buffer.length);
      reply.header("X-Formula-Format", "office");
      return reply.send(converted.buffer);
    }

    reply.header("Content-Length", file.size);
    return reply.send(createReadStream(filePath));
  });
}
