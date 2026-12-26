// @vitest-environment node

import { describe, expect, it, vi } from "vitest";
import { runWithState } from "../runtime-db.js";
import { uploadDuplicateService } from "./uploadDuplicate.js";
import type { AppState, SessionUser, TeacherRecord } from "../types.js";

const now = "2026-12-25T00:00:00.000Z";

function teacher(id: string, subject = "数学"): TeacherRecord {
  return {
    id,
    email: `${id}@example.com`,
    name: id,
    avatar: "",
    schoolId: "school-1",
    subject,
    status: "active",
    role: "teacher",
    roles: ["teacher"],
    subjectGroupIds: [],
    prepGroupIds: [],
    affiliations: [{
      id: `aff-${id}`,
      teacherId: id,
      schoolId: "school-1",
      subject,
      status: "active",
      role: "teacher",
      roles: ["teacher"],
      isCurrent: true,
    }],
    currentAffiliationId: `aff-${id}`,
    createdAt: now,
  } as unknown as TeacherRecord;
}

interface Seed {
  id: string;
  teacherId?: string;
  schoolId?: string;
  subject?: string;
  fileName?: string;
  fileSize?: number;
  fileUrl?: string;
  deletedAt?: string;
  migratedToMaterial?: boolean;
  type?: string;
}

function lecture(seed: Seed) {
  return {
    id: seed.id,
    teacherId: seed.teacherId || "teacher-1",
    schoolId: seed.schoolId || "school-1",
    subject: seed.subject || "数学",
    title: seed.id,
    description: "",
    chapterIds: [],
    knowledgePointIds: [],
    grade: "高一",
    schoolYear: "2026-2027",
    semester: "上学期",
    classIds: [],
    studentIds: [],
    sections: [],
    status: "draft",
    version: 1,
    originalFileUrl: seed.fileUrl === undefined ? `/api/files/${seed.id}` : seed.fileUrl,
    originalFileName: seed.fileName,
    originalFileSize: seed.fileSize,
    deletedAt: seed.deletedAt,
    createdAt: now,
    updatedAt: now,
  };
}

function material(seed: Seed) {
  return {
    id: seed.id,
    teacherId: seed.teacherId || "teacher-1",
    schoolId: seed.schoolId || "school-1",
    subject: seed.subject || "数学",
    title: seed.id,
    description: "",
    chapterIds: [],
    knowledgePointIds: [],
    grade: "高一",
    schoolYear: "2026-2027",
    semester: "上学期",
    type: seed.type || "file",
    content: "",
    fileUrl: seed.fileUrl === undefined ? `/api/files/${seed.id}` : seed.fileUrl,
    fileName: seed.fileName,
    fileSize: seed.fileSize,
    deletedAt: seed.deletedAt,
    createdAt: now,
    updatedAt: now,
  };
}

function state(lectures: Seed[] = [], materials: Seed[] = []): AppState {
  return {
    teachers: [teacher("teacher-1"), teacher("teacher-2")],
    currentTeacherId: "teacher-1",
    lectures: lectures.map(lecture),
    materials: materials.map(material),
    examPapers: [],
    coursewares: [],
  } as unknown as AppState;
}

async function check(appState: AppState, query: { resourceType: "lecture" | "material"; fileName: string; fileSize?: number }) {
  return runWithState(appState, () => uploadDuplicateService.checkUploadDuplicates(query, teacher("teacher-1")));
}

describe("上传查重：文件名相似 80% 且大小接近 90%", () => {
  it("两个门槛同时满足才列出", async () => {
    const result = await check(
      state([
        { id: "same", fileName: "函数专题讲义.docx", fileSize: 1000 },
        { id: "far-size", fileName: "函数专题讲义.docx", fileSize: 5000 },
        { id: "far-name", fileName: "三角函数单元复习.docx", fileSize: 1000 },
      ]),
      { resourceType: "lecture", fileName: "函数专题讲义.pdf", fileSize: 1000 },
    );

    expect(result.nameThreshold).toBe(0.8);
    expect(result.sizeThreshold).toBe(0.9);
    expect(result.matches.map((match) => match.candidate.id)).toEqual(["same"]);
  });

  it("文件名相似度刚好 80% 时列出，低于 80% 时不列出", async () => {
    const base = "高中数学必修第一册函数专题讲义";
    const at = `${base}${"附".repeat(7)}`;
    const below = `${base}${"附".repeat(8)}`;

    const atResult = await check(
      state([{ id: "at", fileName: `${at}.docx`, fileSize: 1000 }]),
      { resourceType: "lecture", fileName: `${base}.docx`, fileSize: 1000 },
    );
    const belowResult = await check(
      state([{ id: "below", fileName: `${below}.docx`, fileSize: 1000 }]),
      { resourceType: "lecture", fileName: `${base}.docx`, fileSize: 1000 },
    );

    expect(atResult.matches.map((match) => match.candidate.id)).toEqual(["at"]);
    expect(atResult.matches[0].nameSimilarity).toBeCloseTo(0.8, 10);
    expect(belowResult.matches).toEqual([]);
  });

  it("文件大小接近度刚好 90% 时列出，低于 90% 时不列出", async () => {
    const atResult = await check(
      state([{ id: "at", fileName: "函数专题讲义.docx", fileSize: 900 }]),
      { resourceType: "lecture", fileName: "函数专题讲义.pdf", fileSize: 1000 },
    );
    const belowResult = await check(
      state([{ id: "below", fileName: "函数专题讲义.docx", fileSize: 899 }]),
      { resourceType: "lecture", fileName: "函数专题讲义.pdf", fileSize: 1000 },
    );

    expect(atResult.matches.map((match) => match.candidate.id)).toEqual(["at"]);
    expect(atResult.matches[0].sizeSimilarity).toBeCloseTo(0.9, 10);
    expect(belowResult.matches).toEqual([]);
  });

  it("历史资源未记录文件大小时不列出", async () => {
    const result = await check(
      state([{ id: "legacy", fileName: "函数专题讲义.docx" }]),
      { resourceType: "lecture", fileName: "函数专题讲义.pdf", fileSize: 1000 },
    );

    expect(result.matches).toEqual([]);
  });

  it("只把相似度最高的两个列为可见，其余折叠", async () => {
    const base = "高中数学必修第一册函数专题讲义";
    const result = await check(
      state([
        { id: "a", fileName: `${base}${"附".repeat(7)}.docx`, fileSize: 1000 },
        { id: "b", fileName: `${base}${"附".repeat(6)}.docx`, fileSize: 1000 },
        { id: "c", fileName: `${base}${"附".repeat(5)}.docx`, fileSize: 1000 },
        { id: "d", fileName: `${base}.docx`, fileSize: 1000 },
      ]),
      { resourceType: "lecture", fileName: `${base}.docx`, fileSize: 1000 },
    );

    expect(result.matches).toHaveLength(4);
    expect(result.visibleMatches.map((match) => match.candidate.id)).toEqual(["d", "c"]);
    expect(result.collapsedMatches.map((match) => match.candidate.id)).toEqual(["b", "a"]);
  });

  it("不会列出其他教师、其他学科、回收站中或没有文件的资源", async () => {
    const result = await check(
      state([
        { id: "other-teacher", teacherId: "teacher-2", fileName: "函数专题讲义.docx", fileSize: 1000 },
        { id: "other-subject", subject: "语文", fileName: "函数专题讲义.docx", fileSize: 1000 },
        { id: "trashed", fileName: "函数专题讲义.docx", fileSize: 1000, deletedAt: now },
        { id: "no-file", fileName: "函数专题讲义.docx", fileSize: 1000, fileUrl: "" },
      ]),
      { resourceType: "lecture", fileName: "函数专题讲义.pdf", fileSize: 1000 },
    );

    expect(result.matches).toEqual([]);
  });

  it("课件库跳过已归入素材库的历史记录", async () => {
    const appState = state([], [{ id: "material-1", fileName: "函数专题讲义.docx", fileSize: 1000 }]);
    appState.coursewares = [{
      ...material({ id: "migrated", fileName: "函数专题讲义.docx", fileSize: 1000 }),
      type: "ggb",
      migratedToMaterial: true,
    }] as unknown as AppState["coursewares"];

    const result = await runWithState(appState, () => uploadDuplicateService.checkUploadDuplicates(
      { resourceType: "courseware", fileName: "函数专题讲义.pdf", fileSize: 1000 },
      teacher("teacher-1"),
    ));

    expect(result.matches).toEqual([]);
  });

  it("素材库按文件名与大小列出相似文件", async () => {
    const result = await check(
      state([], [{ id: "material-1", fileName: "函数专题讲义.docx", fileSize: 1000 }]),
      { resourceType: "material", fileName: "函数专题讲义.pdf", fileSize: 1000 },
    );

    expect(result.matches.map((match) => match.candidate.id)).toEqual(["material-1"]);
    expect(result.matches[0].candidate.resourceType).toBe("material");
  });
});

describe("上传查重：RPC 权限", () => {
  function storeFor(appState: AppState) {
    return {
      loadState: vi.fn(() => appState),
      saveState: vi.fn(),
    } as unknown as import("../database.js").DatabaseStore;
  }

  function session(teacherId: string): SessionUser {
    return {
      userId: `user-${teacherId}`,
      teacherId,
      email: `${teacherId}@example.com`,
      csrfToken: "csrf",
      expiresAt: "2099-01-01T00:00:00.000Z",
    };
  }

  it("未登录调用被拒绝", async () => {
    const { invokeRpc } = await import("../rpc.js");
    await expect(invokeRpc(storeFor(state()), null, "uploadDuplicate", "checkUploadDuplicates", [
      { resourceType: "lecture", fileName: "函数专题讲义.pdf", fileSize: 1000 },
    ])).rejects.toThrow("请先登录");
  });

  it("已登录教师只拿到自己的查重结果", async () => {
    const { invokeRpc } = await import("../rpc.js");
    const appState = state([
      { id: "mine", fileName: "函数专题讲义.docx", fileSize: 1000 },
      { id: "other", teacherId: "teacher-2", fileName: "函数专题讲义.docx", fileSize: 1000 },
    ]);

    const result = await invokeRpc(storeFor(appState), session("teacher-1"), "uploadDuplicate", "checkUploadDuplicates", [
      { resourceType: "lecture", fileName: "函数专题讲义.pdf", fileSize: 1000 },
    ]) as { matches: Array<{ candidate: { id: string } }> };

    expect(result.matches.map((match) => match.candidate.id)).toEqual(["mine"]);
  });
});
