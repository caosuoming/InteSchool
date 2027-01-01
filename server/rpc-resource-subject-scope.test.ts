// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { DatabaseStore } from "./database.js";
import type { AppState, SessionUser, TeacherRecord } from "./types.js";
import { invokeRpc } from "./rpc.js";
import { SUBJECT_OPTIONS } from "../src/lib/education.js";

const now = "2026-01-01T00:00:00.000Z";

function teacherRecord(overrides: Partial<TeacherRecord> = {}): TeacherRecord {
  const role = typeof overrides.role === "string" ? overrides.role : "teacher";
  const roles = Array.isArray(overrides.roles) ? overrides.roles : [role];
  return {
    id: "teacher-1",
    email: "teacher@example.com",
    name: "张老师",
    avatar: "",
    schoolId: "school-1",
    subject: "语文",
    subjects: [...SUBJECT_OPTIONS],
    status: "active",
    role: "teacher",
    roles: ["teacher"],
    subjectGroupIds: [],
    prepGroupIds: [],
    affiliations: [{
      id: "aff-1",
      schoolId: "school-1",
      subject: "语文",
      subjects: [...SUBJECT_OPTIONS],
      status: "active",
      isCurrent: true,
      role: "teacher",
      roles: ["teacher"],
    }],
    currentAffiliationId: "aff-1",
    createdAt: now,
    ...overrides,
    ...(overrides.affiliations === undefined ? { role, roles } : {}),
    ...(overrides.affiliations === undefined
      ? { affiliations: [{
        id: "aff-1",
        schoolId: "school-1",
        subject: "语文",
        subjects: [...SUBJECT_OPTIONS],
        status: "active",
        isCurrent: true,
        role,
        roles,
      }] }
      : {}),
  } as TeacherRecord;
}

const session: SessionUser = {
  userId: "user-1",
  teacherId: "teacher-1",
  email: "teacher@example.com",
  csrfToken: "csrf",
  expiresAt: "2099-01-01T00:00:00.000Z",
};

function fixture(overrides: Partial<TeacherRecord> = {}): { state: AppState; store: DatabaseStore } {
  const state = {
    teachers: [teacherRecord(overrides)],
    currentTeacherId: "teacher-1",
    questions: [],
    examPapers: [],
    lectures: [],
    coursewares: [],
    materials: [],
    resourceFolders: [],
    baskets: [],
    shareRecords: [],
    chapters: [],
    knowledgePoints: [],
    creditTransactions: [],
    schoolBackups: [],
    documents: [],
    recognitions: [],
    onlineResources: [],
    lessonCoursewares: [],
    prepTasks: [],
    reflections: [],
    answerRecords: [],
    answerSheetSnapshots: [],
    duplicateSchedules: [],
    duplicateCandidates: [],
    duplicateCheckedPairs: [],
    boards: [],
  } as unknown as AppState;
  const store = { loadState: vi.fn(() => state), saveState: vi.fn() } as unknown as DatabaseStore;
  return { state, store };
}

/** 切换当前身份下选中的学科，与 /api/auth/affiliations/:id/subject 的效果一致。 */
function switchSubject(state: AppState, subject: string): void {
  const teacher = state.teachers[0];
  teacher.subject = subject;
  const affiliation = teacher.affiliations[0];
  if (affiliation) affiliation.subject = subject;
}

function material(id: string, subject?: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    teacherId: "teacher-1",
    schoolId: "school-1",
    ...(subject ? { subject } : {}),
    title: id,
    chapterIds: [],
    knowledgePointIds: [],
    grade: "高一",
    schoolYear: "2026-2027",
    type: "text",
    content: "内容",
    tags: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function question(id: string, subject?: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    teacherId: "teacher-1",
    schoolId: "school-1",
    ...(subject ? { subject } : {}),
    type: "single",
    stem: `${id} 题干`,
    answer: "A",
    analysis: "",
    chapterIds: [],
    knowledgePointIds: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

const materialInput = {
  title: "上传素材",
  chapterIds: [] as string[],
  knowledgePointIds: [] as string[],
  grade: "高一",
  schoolYear: "2026-2027",
  type: "text",
  content: "内容",
  tags: [] as string[],
};

describe("资源上传按当前学科归属", () => {
  it("上传的资源归入当前学科，切换学科后不再出现在列表中", async () => {
    const { state, store } = fixture();

    const created = await invokeRpc(store, session, "material", "createMaterial",
      ["teacher-1", "school-1", materialInput]) as { id: string; subject?: string };
    expect(created.subject).toBe("语文");

    const yuwen = await invokeRpc(store, session, "material", "listMaterials",
      [{ teacherId: "teacher-1" }]) as Array<{ id: string }>;
    expect(yuwen.map((item) => item.id)).toEqual([created.id]);

    switchSubject(state, "数学");
    const math = await invokeRpc(store, session, "material", "listMaterials",
      [{ teacherId: "teacher-1" }]) as Array<{ id: string }>;
    expect(math).toEqual([]);

    switchSubject(state, "语文");
    const back = await invokeRpc(store, session, "material", "listMaterials",
      [{ teacherId: "teacher-1" }]) as Array<{ id: string }>;
    expect(back.map((item) => item.id)).toEqual([created.id]);
  });

  it("五个资源库的上传都写入当前学科", async () => {
    const { state, store } = fixture();
    const created = await Promise.all([
      invokeRpc(store, session, "material", "createMaterial", ["teacher-1", "school-1", materialInput]),
      invokeRpc(store, session, "examPaper", "createPaper", ["teacher-1", "school-1", {
        title: "试卷", chapterIds: [], knowledgePointIds: [], grade: "高一",
        schoolYear: "2026-2027", duration: 60, totalScore: 0, questions: [],
      }]),
      invokeRpc(store, session, "lecture", "createLecture", ["teacher-1", "school-1", {
        title: "讲义", chapterIds: [], knowledgePointIds: [], grade: "高一",
        schoolYear: "2026-2027", classIds: [], studentIds: [], sections: [],
      }]),
      invokeRpc(store, session, "courseware", "createCourseware", ["teacher-1", "school-1", {
        title: "课件", chapterIds: [], knowledgePointIds: [], grade: "高一",
        schoolYear: "2026-2027", type: "ppt", content: "", tags: [],
      }]),
      invokeRpc(store, session, "basket", "createBasket", ["teacher-1", "语文资源篮"]),
      invokeRpc(store, session, "resourceFolder", "createFolder",
        ["teacher-1", "school-1", "material", "语文专辑", []]),
    ]) as Array<{ id: string; subject?: string }>;

    for (const record of created) expect(record.subject, record.id).toBe("语文");

    const stored = [
      ...(state.materials as Array<Record<string, unknown>>),
      ...(state.examPapers as Array<Record<string, unknown>>),
      ...(state.lectures as Array<Record<string, unknown>>),
      ...(state.coursewares as Array<Record<string, unknown>>),
      ...(state.baskets as Array<Record<string, unknown>>),
      ...(state.resourceFolders as Array<Record<string, unknown>>),
    ];
    expect(stored.every((item) => item.subject === "语文")).toBe(true);
  });

  it("从校本资源、在线资源导入的资源同样归入当前学科", async () => {
    // 校本资源另存需要管理员权限（既有权限边界），此处用管理员会话验证学科归属。
    const { state, store } = fixture({ role: "school_admin", roles: ["school_admin"] });

    (state.schoolBackups as Array<Record<string, unknown>>).push({
      id: "backup-1",
      schoolId: "school-1",
      subject: "语文",
      resourceType: "material",
      sourceResourceId: "source-1",
      title: "校本素材",
      contentSnapshot: JSON.stringify(material("source-1", "语文", { teacherId: "teacher-2" })),
      fromTeacherId: "teacher-2",
      backupReason: "校内分享",
      targetClassIds: [],
      chapterIds: [],
      knowledgePointIds: [],
      meta: {},
      createdAt: now,
      updatedAt: now,
    });
    const saved = await invokeRpc(store, session, "schoolBackup", "saveAsOwnResource",
      ["backup-1"]) as { newResourceId: string };
    expect((state.materials as Array<Record<string, unknown>>)
      .find((item) => item.id === saved.newResourceId)?.subject).toBe("语文");

    (state.onlineResources as Array<Record<string, unknown>>).push({
      id: "online-1", title: "在线资源", description: "", tags: [], subject: "数学",
      grade: "高一", year: "2026-2027", region: "", type: "paper",
      sourceUrl: "https://example.com/paper", hotness: 1, status: "parsed",
      parsedQuestions: [{
        id: "parsed-1", type: "single", stem: "在线题干", options: ["A", "B"], answer: "A",
        analysis: "解析", difficulty: 3, chapterNames: [], knowledgePointNames: [], confidence: 1,
      }],
    });
    const imported = await invokeRpc(store, session, "onlineResource", "importQuestions",
      ["online-1", "teacher-1", "school-1", ["parsed-1"]]) as Array<{ subject?: string }>;
    expect(imported.map((item) => item.subject)).toEqual(["语文"]);
  });
});

describe("资源展示按当前学科隔离", () => {
  it("列表、详情与回收站都只暴露当前学科的资源", async () => {
    const { state, store } = fixture();
    (state.materials as Array<Record<string, unknown>>).push(
      material("yuwen", "语文"),
      material("math", "数学"),
      material("math-trashed", "数学", { deletedAt: now }),
    );

    const listed = await invokeRpc(store, session, "material", "listMaterials",
      [{ teacherId: "teacher-1" }]) as Array<{ id: string }>;
    expect(listed.map((item) => item.id)).toEqual(["yuwen"]);

    expect(await invokeRpc(store, session, "material", "getMaterial", ["yuwen"])).toMatchObject({ id: "yuwen" });
    expect(await invokeRpc(store, session, "material", "getMaterial", ["math"])).toBeNull();

    const recycleBin = await invokeRpc(store, session, "material", "listMaterialRecycleBin",
      []) as Array<{ id: string }>;
    expect(recycleBin).toEqual([]);
  });

  it("同校其他教师与本人的资源都遵循当前学科", async () => {
    const { state, store } = fixture();
    (state.teachers as TeacherRecord[]).push(teacherRecord({ id: "teacher-2", email: "t2@example.com" }));
    (state.materials as Array<Record<string, unknown>>).push(
      material("mine-yuwen", "语文"),
      material("mine-math", "数学"),
      material("other-yuwen", "语文", { teacherId: "teacher-2" }),
      material("other-math", "数学", { teacherId: "teacher-2" }),
    );

    const listed = await invokeRpc(store, session, "material", "listMaterials",
      [{ schoolId: "school-1" }]) as Array<{ id: string }>;
    expect(listed.map((item) => item.id).sort()).toEqual(["mine-yuwen", "other-yuwen"]);
  });

  it("资源篮、专辑与题卡库同样按当前学科隔离", async () => {
    const { state, store } = fixture();
    (state.baskets as Array<Record<string, unknown>>).push(
      { id: "basket-yuwen", teacherId: "teacher-1", name: "语文篮", subject: "语文", questionIds: [], materialIds: [], createdAt: now, updatedAt: now },
      { id: "basket-math", teacherId: "teacher-1", name: "数学篮", subject: "数学", questionIds: [], materialIds: [], createdAt: now, updatedAt: now },
    );
    (state.resourceFolders as Array<Record<string, unknown>>).push(
      { id: "folder-yuwen", teacherId: "teacher-1", schoolId: "school-1", resourceType: "material", name: "语文专辑", subject: "语文", resourceIds: [], createdAt: now, updatedAt: now },
      { id: "folder-math", teacherId: "teacher-1", schoolId: "school-1", resourceType: "material", name: "数学专辑", subject: "数学", resourceIds: [], createdAt: now, updatedAt: now },
    );
    (state.examPapers as Array<Record<string, unknown>>).push(
      { id: "paper-yuwen", teacherId: "teacher-1", schoolId: "school-1", subject: "语文", title: "语文试卷", chapterIds: [], knowledgePointIds: [], grade: "高一", schoolYear: "2026-2027", duration: 60, totalScore: 0, questions: [], status: "draft", hasAnswerSheet: true, createdAt: now, updatedAt: now },
      { id: "paper-math", teacherId: "teacher-1", schoolId: "school-1", subject: "数学", title: "数学试卷", chapterIds: [], knowledgePointIds: [], grade: "高一", schoolYear: "2026-2027", duration: 60, totalScore: 0, questions: [], status: "draft", hasAnswerSheet: true, createdAt: now, updatedAt: now },
    );

    expect((await invokeRpc(store, session, "basket", "listBaskets", ["teacher-1"]) as Array<{ id: string }>)
      .map((item) => item.id)).toEqual(["basket-yuwen"]);
    expect(await invokeRpc(store, session, "basket", "getBasket", ["basket-math"])).toBeNull();
    expect((await invokeRpc(store, session, "resourceFolder", "listFolders", ["teacher-1", "material"]) as Array<{ id: string }>)
      .map((item) => item.id)).toEqual(["folder-yuwen"]);
    expect((await invokeRpc(store, session, "examPaper", "listPapers", [{ teacherId: "teacher-1" }]) as Array<{ id: string }>)
      .map((item) => item.id)).toEqual(["paper-yuwen"]);
  });

  it("题库列表与分页只返回当前学科的题目", async () => {
    const { state, store } = fixture();
    (state.questions as Array<Record<string, unknown>>).push(
      question("q-yuwen", "语文"),
      question("q-math", "数学"),
    );

    const listed = await invokeRpc(store, session, "question", "listQuestions",
      [{ teacherId: "teacher-1" }]) as Array<{ id: string }>;
    expect(listed.map((item) => item.id)).toEqual(["q-yuwen"]);

    const page = await invokeRpc(store, session, "question", "listQuestionPage",
      [{ teacherId: "teacher-1" }, 1, 20, "newest", null]) as { items: Array<{ id: string }>; total: number };
    expect(page.items.map((item) => item.id)).toEqual(["q-yuwen"]);
    expect(page.total).toBe(1);
  });

  it("其他身份范围的同学科资源保持可见，异学科仍被隔离", async () => {
    const { state, store } = fixture();
    (state.materials as Array<Record<string, unknown>>).push(
      material("other-school-yuwen", "语文", { schoolId: "school-2" }),
      material("other-school-math", "数学", { schoolId: "school-2" }),
      material("personal-yuwen", "语文", { schoolId: "personal-directory:teacher-1" }),
      material("same-school-yuwen", "语文"),
    );

    const listed = await invokeRpc(store, session, "material", "listMaterials",
      [{ teacherId: "teacher-1" }]) as Array<{ id: string }>;
    expect(listed.map((item) => item.id).sort())
      .toEqual(["other-school-yuwen", "personal-yuwen", "same-school-yuwen"]);
  });
});

describe("历史数据兼容", () => {
  it("未记录学科的历史资源统一按当前选中学科继承，不取第一任教学科", async () => {
    const { state, store } = fixture({ subjects: ["语文", "数学"] });
    (state.materials as Array<Record<string, unknown>>).push(material("legacy"));

    const yuwen = await invokeRpc(store, session, "material", "listMaterials",
      [{ teacherId: "teacher-1" }]) as Array<{ id: string }>;
    expect(yuwen.map((item) => item.id)).toEqual(["legacy"]);

    switchSubject(state, "数学");
    const math = await invokeRpc(store, session, "material", "listMaterials",
      [{ teacherId: "teacher-1" }]) as Array<{ id: string }>;
    expect(math.map((item) => item.id)).toEqual(["legacy"]);
  });

  it("未设置学科或缺少所属单位时不做过滤，避免历史账号整库不可见", async () => {
    const noSubject = fixture({ subject: "", affiliations: [{ id: "aff-1", schoolId: "school-1", subject: "", status: "active", isCurrent: true }] });
    (noSubject.state.materials as Array<Record<string, unknown>>).push(material("legacy", "数学"));
    expect((await invokeRpc(noSubject.store, session, "material", "listMaterials",
      [{ teacherId: "teacher-1" }]) as Array<{ id: string }>).map((item) => item.id)).toEqual(["legacy"]);

    const noAffiliation = fixture({ affiliations: [], currentAffiliationId: null });
    (noAffiliation.state.materials as Array<Record<string, unknown>>).push(material("legacy", "数学"));
    expect((await invokeRpc(noAffiliation.store, session, "material", "listMaterials",
      [{ teacherId: "teacher-1" }]) as Array<{ id: string }>).map((item) => item.id)).toEqual(["legacy"]);
  });

  it("新上传的数学题目只在数学出现，历史待确认资源仍保持可见", async () => {
    const { state, store } = fixture({ subject: "数学" });
    switchSubject(state, "数学");
    const created = await invokeRpc(store, session, "question", "createQuestion", ["teacher-1", "school-1", {
      type: "single", stem: "只属于数学的概率题", options: ["A", "B"], answer: "A", analysis: "",
      chapterIds: [], knowledgePointIds: [], grade: "高一", schoolYear: "2026-2027", difficulty: 3,
    }]) as { id: string; subject?: string; subjectReviewRequired?: boolean };
    expect(created.subject).toBe("数学");
    expect(created.subjectReviewRequired).not.toBe(true);
    (state.questions as Array<Record<string, unknown>>).push(question("legacy-review", "数学", {
      createdAt: "2026-01-01T00:00:00.000Z", subjectReviewRequired: true,
    }));

    for (const subject of ["数学", "语文", "英语"]) {
      switchSubject(state, subject);
      const page = await invokeRpc(store, session, "question", "listQuestionPage",
        [{ teacherId: "teacher-1" }, 1, 20, "newest", null]) as { items: Array<{ id: string }>; total: number };
      expect(page.items.map((item) => item.id).sort(), subject).toEqual(
        subject === "数学" ? [created.id, "legacy-review"].sort() : ["legacy-review"],
      );
    }
  });

  it("个人身份上传的资源归入当前选中的学科而非第一任教学科", async () => {
    const { state, store } = fixture({
      schoolId: null,
      subjects: ["数学", "语文"],
      affiliations: [{
        id: "aff-personal", schoolId: null, subject: "语文", subjects: ["数学", "语文"],
        status: "active", isCurrent: true,
      }],
      currentAffiliationId: "aff-personal",
    });

    const created = await invokeRpc(store, session, "material", "createMaterial",
      ["teacher-1", "personal-directory:teacher-1", materialInput]) as { id: string; subject?: string };
    expect(created.subject).toBe("语文");

    const listed = await invokeRpc(store, session, "material", "listMaterials",
      [{ teacherId: "teacher-1" }]) as Array<{ id: string }>;
    expect(listed.map((item) => item.id)).toEqual([created.id]);
  });

  it("个人身份同样按当前学科隔离资源", async () => {
    const { state, store } = fixture({
      schoolId: null,
      affiliations: [{
        id: "aff-personal", schoolId: null, subject: "语文", subjects: [...SUBJECT_OPTIONS],
        status: "active", isCurrent: true,
      }],
      currentAffiliationId: "aff-personal",
    });
    (state.materials as Array<Record<string, unknown>>).push(
      material("personal-yuwen", "语文", { schoolId: "personal-directory:teacher-1" }),
      material("personal-math", "数学", { schoolId: "personal-directory:teacher-1" }),
    );

    const listed = await invokeRpc(store, session, "material", "listMaterials",
      [{ teacherId: "teacher-1" }]) as Array<{ id: string }>;
    expect(listed.map((item) => item.id)).toEqual(["personal-yuwen"]);
  });
});

describe("跨学科写入被服务端拒绝", () => {
  it("更新、删除与彻底删除其他学科的资源都会被拒绝", async () => {
    const { state, store } = fixture();
    (state.materials as Array<Record<string, unknown>>).push(material("math", "数学"));

    await expect(invokeRpc(store, session, "material", "updateMaterial", ["math", { title: "改名" }]))
      .rejects.toThrow("该资源不属于当前学科");
    await expect(invokeRpc(store, session, "material", "deleteMaterial", ["math"]))
      .rejects.toThrow("该资源不属于当前学科");
    expect((state.materials as Array<Record<string, unknown>>)[0].title).toBe("math");
  });

  it("回收站中的其他学科资源不可撤销或彻底删除", async () => {
    const { state, store } = fixture();
    (state.materials as Array<Record<string, unknown>>).push(
      material("math-trashed", "数学", { deletedAt: now }),
    );

    await expect(invokeRpc(store, session, "material", "restoreMaterial", ["math-trashed"]))
      .rejects.toThrow("该资源不属于当前学科");
    await expect(invokeRpc(store, session, "material", "purgeMaterial", ["math-trashed"]))
      .rejects.toThrow("该资源不属于当前学科");
    expect((state.materials as Array<Record<string, unknown>>).map((item) => item.id)).toEqual(["math-trashed"]);
  });

  it("分享与捐赠其他学科的资源会被拒绝", async () => {
    const { state, store } = fixture();
    (state.materials as Array<Record<string, unknown>>).push(material("math", "数学"));

    await expect(invokeRpc(store, session, "share", "createShare", [{
      fromTeacherId: "teacher-1", fromSchoolId: "school-1", toTeacherId: "teacher-2",
      scope: "friends", resourceType: "material", resourceId: "math", resourceTitle: "数学素材",
    }])).rejects.toThrow("该资源不属于当前学科");

    await expect(invokeRpc(store, session, "donation", "donateResources",
      ["teacher-1", "school-1", [{ resourceType: "material", resourceId: "math" }], []]))
      .rejects.toThrow("该资源不属于当前学科");
  });

  it("把其他学科的资源加入资源篮或专辑会被拒绝", async () => {
    const { state, store } = fixture();
    (state.questions as Array<Record<string, unknown>>).push(question("q-math", "数学"));
    (state.materials as Array<Record<string, unknown>>).push(material("math", "数学"));
    (state.coursewares as Array<Record<string, unknown>>).push({
      id: "cw-math", teacherId: "teacher-1", schoolId: "school-1", subject: "数学",
      title: "数学课件", chapterIds: [], knowledgePointIds: [], grade: "高一",
      schoolYear: "2026-2027", type: "ppt", content: "", tags: [], createdAt: now, updatedAt: now,
    });
    (state.baskets as Array<Record<string, unknown>>).push({
      id: "basket-yuwen", teacherId: "teacher-1", name: "语文篮", subject: "语文",
      questionIds: [], materialIds: [], createdAt: now, updatedAt: now,
    });

    await expect(invokeRpc(store, session, "basket", "addQuestion", ["basket-yuwen", "q-math"]))
      .rejects.toThrow("该资源不属于当前学科");
    await expect(invokeRpc(store, session, "basket", "addMaterial", ["basket-yuwen", "math"]))
      .rejects.toThrow("该资源不属于当前学科");
    await expect(invokeRpc(store, session, "resourceFolder", "createFolder",
      ["teacher-1", "school-1", "courseware", "语文专辑", ["cw-math"]]))
      .rejects.toThrow("该资源不属于当前学科");
  });

  it("当前学科的资源仍可正常写入", async () => {
    const { state, store } = fixture();
    (state.materials as Array<Record<string, unknown>>).push(material("yuwen", "语文"));

    const updated = await invokeRpc(store, session, "material", "updateMaterial",
      ["yuwen", { title: "改名" }]) as { title: string };
    expect(updated.title).toBe("改名");
  });

  it("原学校的其他学科资源也不得绕过写入保护", async () => {
    const { state, store } = fixture();
    (state.materials as Array<Record<string, unknown>>).push(
      material("other-school-math", "数学", { schoolId: "school-2" }),
    );

    await expect(invokeRpc(store, session, "material", "updateMaterial",
      ["other-school-math", { title: "改名" }])).rejects.toThrow("该资源不属于当前学科");
  });
});

describe("权限边界不放宽", () => {
  it("他人的资源依旧不可写，也不可通过学科切换绕过", async () => {
    const { state, store } = fixture();
    (state.teachers as TeacherRecord[]).push(teacherRecord({ id: "teacher-2", email: "t2@example.com" }));
    (state.materials as Array<Record<string, unknown>>).push(
      material("other-yuwen", "语文", { teacherId: "teacher-2" }),
    );

    await expect(invokeRpc(store, session, "material", "updateMaterial", ["other-yuwen", { title: "改名" }]))
      .rejects.toThrow("无权修改其他教师的资源");
  });

  it("未登录调用仍然被拒绝", async () => {
    const { store } = fixture();
    await expect(invokeRpc(store, null, "material", "listMaterials", [{ teacherId: "teacher-1" }]))
      .rejects.toThrow("请先登录");
  });

  it("回收站列表不会暴露其他教师的资源", async () => {
    const { state, store } = fixture();
    (state.teachers as TeacherRecord[]).push(teacherRecord({ id: "teacher-2", email: "t2@example.com" }));
    (state.materials as Array<Record<string, unknown>>).push(
      material("mine-trashed", "语文", { deletedAt: now }),
      material("other-trashed", "语文", { teacherId: "teacher-2", deletedAt: now }),
    );

    const listed = await invokeRpc(store, session, "material", "listMaterialRecycleBin",
      []) as Array<{ id: string }>;
    expect(listed.map((item) => item.id)).toEqual(["mine-trashed"]);
  });
});
