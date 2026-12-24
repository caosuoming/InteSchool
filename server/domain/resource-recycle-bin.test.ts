// @vitest-environment node

import { describe, expect, it, vi } from "vitest";
import type { Courseware, ExamPaper, Lecture, Material, Teacher } from "../../src/types/index.js";
import { runWithState } from "../runtime-db.js";
import type { AppState, SessionUser, TeacherRecord } from "../types.js";
import { coursewareService } from "./courseware.js";
import { examPaperService } from "./examPaper.js";
import { lectureService } from "./lecture.js";
import { materialService } from "./material.js";

function teacher(id: string, schoolId = "school-1"): TeacherRecord {
  return {
    id,
    email: `${id}@example.com`,
    name: id,
    avatar: "",
    schoolId,
    subject: "数学",
    status: "active",
    role: "teacher",
    roles: ["teacher"],
    subjectGroupIds: [],
    prepGroupIds: [],
    affiliations: [{
      id: `aff-${id}`,
      schoolId,
      subject: "数学",
      status: "active",
      isCurrent: true,
    }],
    currentAffiliationId: `aff-${id}`,
    createdAt: "2026-01-01T00:00:00.000Z",
  } as TeacherRecord;
}

function state(): AppState {
  return {
    teachers: [teacher("teacher-1"), teacher("teacher-2")],
    currentTeacherId: "teacher-1",
    examPapers: [],
    lectures: [],
    coursewares: [],
    materials: [],
    questions: [],
    answerRecords: [],
    reflections: [],
    resourceFolders: [],
    classroomHomeworks: [],
    lessonCoursewares: [],
    thirdPartyCards: [],
    prepTasks: [],
    shareRecords: [],
    creditTransactions: [],
    platformCreditSettings: [],
  } as unknown as AppState;
}

async function createPaper(teacherId = "teacher-1") {
  return examPaperService.createPaper(teacherId, "school-1", {
    title: "函数单元测验",
    chapterIds: ["chapter-1"],
    knowledgePointIds: [],
    grade: "高一",
    schoolYear: "2026-2027",
    duration: 60,
    totalScore: 10,
    questions: [{
      id: "paper-question-1",
      questionId: "bank-1",
      stem: "题目",
      answer: "A",
      analysis: "",
      score: 10,
      type: "single",
    }],
  });
}

async function createLecture(teacherId = "teacher-1") {
  return lectureService.createLecture(teacherId, "school-1", {
    title: "函数讲义",
    chapterIds: ["chapter-1"],
    knowledgePointIds: [],
    grade: "高一",
    schoolYear: "2026-2027",
    classIds: [],
    studentIds: [],
    sections: [],
  });
}

async function createCourseware(teacherId = "teacher-1") {
  return coursewareService.createCourseware(teacherId, "school-1", {
    title: "函数课件",
    chapterIds: [],
    knowledgePointIds: [],
    grade: "高一",
    schoolYear: "2026-2027",
    type: "ppt",
    content: "",
    tags: [],
  });
}

async function createMaterial(teacherId = "teacher-1") {
  return materialService.createMaterial(teacherId, "school-1", {
    title: "函数素材",
    chapterIds: [],
    knowledgePointIds: [],
    grade: "高一",
    schoolYear: "2026-2027",
    type: "text",
    content: "函数定义",
    tags: [],
  });
}

describe("资源回收站：软删除与列表隔离", () => {
  it("删除试卷后进入回收站，正常列表与详情都不再返回", async () => {
    await runWithState(state(), async () => {
      const paper = await createPaper();
      await examPaperService.deletePaper(paper.id);

      expect((await examPaperService.listPapers({})).map((item) => item.id)).toEqual([]);
      expect(await examPaperService.getPaper(paper.id)).toBeNull();
      const bin = await examPaperService.listPaperRecycleBin(teacher("teacher-1"));
      expect(bin.map((item) => item.id)).toEqual([paper.id]);
      expect(bin[0].deletedAt).toBeTruthy();
      // 内容完整保留，便于撤销删除。
      expect(bin[0].questions).toHaveLength(1);
    });
  });

  it("删除讲义、课件、素材后同样进入回收站并从正常列表隔离", async () => {
    await runWithState(state(), async () => {
      const lecture = await createLecture();
      const courseware = await createCourseware();
      const material = await createMaterial();

      await lectureService.deleteLecture(lecture.id);
      await coursewareService.deleteCourseware(courseware.id);
      await materialService.deleteMaterial(material.id);

      expect(await lectureService.listLectures({})).toEqual([]);
      expect(await coursewareService.listCoursewares({})).toEqual([]);
      expect(await materialService.listMaterials({})).toEqual([]);
      expect(await lectureService.getLecture(lecture.id)).toBeNull();
      expect(await coursewareService.getCourseware(courseware.id)).toBeNull();
      expect(await materialService.getMaterial(material.id)).toBeNull();

      expect((await lectureService.listLectureRecycleBin(teacher("teacher-1"))).map((item) => item.id))
        .toEqual([lecture.id]);
      expect((await coursewareService.listCoursewareRecycleBin(teacher("teacher-1"))).map((item) => item.id))
        .toEqual([courseware.id]);
      expect((await materialService.listMaterialRecycleBin(teacher("teacher-1"))).map((item) => item.id))
        .toEqual([material.id]);
    });
  });

  it("把历史数据（无 deletedAt 字段）视为未删除", async () => {
    const legacy = state();
    legacy.examPapers = [{
      id: "legacy-paper",
      teacherId: "teacher-1",
      schoolId: "school-1",
      title: "历史试卷",
      chapterIds: [],
      knowledgePointIds: [],
      grade: "高一",
      schoolYear: "2026-2027",
      duration: 60,
      totalScore: 0,
      questions: [],
      status: "draft",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    }] as ExamPaper[];

    await runWithState(legacy, async () => {
      expect((await examPaperService.listPapers({})).map((item) => item.id)).toEqual(["legacy-paper"]);
      expect(await examPaperService.listPaperRecycleBin(teacher("teacher-1"))).toEqual([]);
    });
  });

  it("回收站只返回所有者本人的资源", async () => {
    await runWithState(state(), async () => {
      const mine = await createPaper("teacher-1");
      const other = await createPaper("teacher-2");
      await examPaperService.deletePaper(mine.id);
      await examPaperService.deletePaper(other.id);

      const bin = await examPaperService.listPaperRecycleBin(teacher("teacher-1"));
      expect(bin.map((item) => item.id)).toEqual([mine.id]);
    });
  });

  it("回收站按删除时间倒序排列", async () => {
    await runWithState(state(), async () => {
      const first = await createPaper();
      const second = await createPaper();
      await examPaperService.deletePaper(first.id);
      await examPaperService.deletePaper(second.id);

      const bin = await examPaperService.listPaperRecycleBin(teacher("teacher-1"));
      expect(bin).toHaveLength(2);
      expect(String(bin[0].deletedAt) >= String(bin[1].deletedAt)).toBe(true);
    });
  });

  it("已发布答题卡的试卷仍然不能删除", async () => {
    await runWithState(state(), async () => {
      const paper = await createPaper();
      await examPaperService.markAnswerSheetCreated(paper.id);
      await examPaperService.publishAnswerSheet(paper.id);

      await expect(examPaperService.deletePaper(paper.id)).rejects.toThrow("撤回发布");
    });
  });

  it("回收站中的试卷不再出现在答题卡列表中", async () => {
    await runWithState(state(), async () => {
      const paper = await createPaper();
      await examPaperService.markAnswerSheetCreated(paper.id);
      await examPaperService.unpublishAnswerSheet(paper.id);
      expect(await examPaperService.listPublishedAnswerSheets()).toEqual([]);

      await examPaperService.deletePaper(paper.id);
      expect(await examPaperService.listPublishedAnswerSheets()).toEqual([]);
      expect(await examPaperService.getPublishedAnswerSheet(paper.id)).toBeNull();
    });
  });

  it("重复删除同一资源会被拒绝", async () => {
    await runWithState(state(), async () => {
      const paper = await createPaper();
      await examPaperService.deletePaper(paper.id);
      await expect(examPaperService.deletePaper(paper.id)).rejects.toThrow("回收站");
    });
  });

  it("回收站中的资源不再占用容量", async () => {
    const { quotaService } = await import("./quota.js");
    await runWithState(state(), async () => {
      const owner = teacher("teacher-1") as unknown as Teacher;
      const paper = await createPaper();
      const before = await quotaService.getQuota("teacher-1", owner);
      expect(before.resources.examPaper.used).toBe(1);

      await examPaperService.deletePaper(paper.id);
      const afterDelete = await quotaService.getQuota("teacher-1", owner);
      expect(afterDelete.resources.examPaper.used).toBe(0);

      await examPaperService.restorePaper(paper.id, teacher("teacher-1"));
      const afterRestore = await quotaService.getQuota("teacher-1", owner);
      expect(afterRestore.resources.examPaper.used).toBe(1);
    });
  });
});

describe("资源回收站：撤销删除", () => {
  it("撤销删除后试卷回到原来的分类位置与内容", async () => {
    await runWithState(state(), async () => {
      const paper = await createPaper();
      await examPaperService.deletePaper(paper.id);

      const restored = await examPaperService.restorePaper(paper.id, teacher("teacher-1"));
      expect(restored.deletedAt).toBeUndefined();
      expect(restored.title).toBe(paper.title);
      expect(restored.chapterIds).toEqual(["chapter-1"]);
      expect(restored.typeId).toBe(paper.typeId);
      expect(restored.questions).toHaveLength(1);

      expect((await examPaperService.listPapers({})).map((item) => item.id)).toEqual([paper.id]);
      expect(await examPaperService.listPaperRecycleBin(teacher("teacher-1"))).toEqual([]);
    });
  });

  it("撤销删除讲义、课件、素材后恢复可用", async () => {
    await runWithState(state(), async () => {
      const lecture = await createLecture();
      const courseware = await createCourseware();
      const material = await createMaterial();
      await lectureService.deleteLecture(lecture.id);
      await coursewareService.deleteCourseware(courseware.id);
      await materialService.deleteMaterial(material.id);

      expect((await lectureService.restoreLecture(lecture.id, teacher("teacher-1"))).deletedAt).toBeUndefined();
      expect((await coursewareService.restoreCourseware(courseware.id, teacher("teacher-1"))).deletedAt).toBeUndefined();
      expect((await materialService.restoreMaterial(material.id, teacher("teacher-1"))).deletedAt).toBeUndefined();

      expect((await lectureService.listLectures({})).map((item) => item.id)).toEqual([lecture.id]);
      expect((await coursewareService.listCoursewares({})).map((item) => item.id)).toEqual([courseware.id]);
      expect((await materialService.listMaterials({})).map((item) => item.id)).toEqual([material.id]);
    });
  });

  it("撤销删除保留专辑归属", async () => {
    const appState = state();
    appState.resourceFolders = [{
      id: "folder-1",
      teacherId: "teacher-1",
      schoolId: "school-1",
      resourceType: "examPaper",
      name: "函数专辑",
      resourceIds: [],
      pinned: false,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    }];

    await runWithState(appState, async () => {
      const paper = await createPaper();
      (appState.resourceFolders[0] as { resourceIds: string[] }).resourceIds = [paper.id];

      await examPaperService.deletePaper(paper.id);
      // 软删除不移除专辑归属，撤销后仍在原专辑。
      expect((appState.resourceFolders[0] as { resourceIds: string[] }).resourceIds).toEqual([paper.id]);

      await examPaperService.restorePaper(paper.id, teacher("teacher-1"));
      expect((appState.resourceFolders[0] as { resourceIds: string[] }).resourceIds).toEqual([paper.id]);
    });
  });

  it("不能撤销删除未进入回收站的资源", async () => {
    await runWithState(state(), async () => {
      const paper = await createPaper();
      await expect(examPaperService.restorePaper(paper.id, teacher("teacher-1")))
        .rejects.toThrow("回收站中不存在");
    });
  });

  it("不能撤销删除其他教师的资源", async () => {
    await runWithState(state(), async () => {
      const paper = await createPaper("teacher-2");
      await examPaperService.deletePaper(paper.id);
      await expect(examPaperService.restorePaper(paper.id, teacher("teacher-1")))
        .rejects.toThrow("无权撤销删除");
    });
  });
});

describe("资源回收站：彻底删除", () => {
  it("彻底删除后记录物理移除且不可恢复", async () => {
    await runWithState(state(), async () => {
      const paper = await createPaper();
      await examPaperService.deletePaper(paper.id);
      await examPaperService.purgePaper(paper.id, teacher("teacher-1"));

      expect(await examPaperService.listPaperRecycleBin(teacher("teacher-1"))).toEqual([]);
      expect(await examPaperService.getPaper(paper.id)).toBeNull();
      await expect(examPaperService.restorePaper(paper.id, teacher("teacher-1")))
        .rejects.toThrow("回收站中不存在");
      await expect(examPaperService.purgePaper(paper.id, teacher("teacher-1")))
        .rejects.toThrow("回收站中不存在");
    });
  });

  it("彻底删除会清理专辑、课后反思与课堂作业中的悬空引用", async () => {
    const appState = state();
    appState.resourceFolders = [{
      id: "folder-1",
      teacherId: "teacher-1",
      schoolId: "school-1",
      resourceType: "examPaper",
      name: "函数专辑",
      resourceIds: [],
      pinned: false,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    }];
    appState.reflections = [{
      id: "reflection-1",
      teacherId: "teacher-1",
      schoolId: "school-1",
      lessonCoursewareId: "lesson-1",
      targetId: "placeholder",
      targetType: "examPaper",
      content: "课后反思",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    }];
    appState.classroomHomeworks = [{
      id: "homework-1",
      schoolId: "school-1",
      teacherId: "teacher-1",
      content: "作业",
      examPaperIds: [],
      classIds: ["class-1"],
      assignedDate: "2026-01-01",
      publishAt: "2026-01-01T00:00:00.000Z",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    }];

    await runWithState(appState, async () => {
      const paper = await createPaper();
      const kept = await createPaper();
      (appState.resourceFolders[0] as { resourceIds: string[] }).resourceIds = [paper.id, kept.id];
      (appState.reflections[0] as { targetId: string }).targetId = paper.id;
      (appState.classroomHomeworks[0] as { examPaperIds: string[] }).examPaperIds = [paper.id, kept.id];

      await examPaperService.deletePaper(paper.id);
      await examPaperService.purgePaper(paper.id, teacher("teacher-1"));

      expect((appState.resourceFolders[0] as { resourceIds: string[] }).resourceIds).toEqual([kept.id]);
      expect(appState.reflections).toEqual([]);
      expect((appState.classroomHomeworks[0] as { examPaperIds: string[] }).examPaperIds).toEqual([kept.id]);
    });
  });

  it("彻底删除课件会解除上课课件的库引用", async () => {
    const appState = state();
    appState.lessonCoursewares = [{
      id: "lesson-1",
      schoolId: "school-1",
      teacherId: "teacher-1",
      title: "上课课件",
      slides: [],
      classIds: [],
      status: "draft",
      libraryCoursewareId: "placeholder",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    }];

    await runWithState(appState, async () => {
      const courseware = await createCourseware();
      (appState.lessonCoursewares[0] as { libraryCoursewareId?: string }).libraryCoursewareId = courseware.id;

      await coursewareService.deleteCourseware(courseware.id);
      await coursewareService.purgeCourseware(courseware.id, teacher("teacher-1"));

      expect((appState.lessonCoursewares[0] as { libraryCoursewareId?: string }).libraryCoursewareId).toBeUndefined();
    });
  });

  it("不能彻底删除未进入回收站的资源", async () => {
    await runWithState(state(), async () => {
      const paper = await createPaper();
      await expect(examPaperService.purgePaper(paper.id, teacher("teacher-1")))
        .rejects.toThrow("回收站中不存在");
      // 未软删除的资源不受影响。
      expect((await examPaperService.listPapers({})).map((item) => item.id)).toEqual([paper.id]);
    });
  });

  it("不能彻底删除其他教师的资源", async () => {
    await runWithState(state(), async () => {
      const paper = await createPaper("teacher-2");
      await examPaperService.deletePaper(paper.id);
      await expect(examPaperService.purgePaper(paper.id, teacher("teacher-1")))
        .rejects.toThrow("无权彻底删除");
      // 资源仍保留在所有者的回收站中。
      expect((await examPaperService.listPaperRecycleBin(teacher("teacher-2"))).map((item) => item.id))
        .toEqual([paper.id]);
    });
  });

  it("讲义、课件、素材的彻底删除同样受权限与状态保护", async () => {
    await runWithState(state(), async () => {
      const lecture = await createLecture("teacher-2");
      const courseware = await createCourseware("teacher-2");
      const material = await createMaterial("teacher-2");
      await lectureService.deleteLecture(lecture.id);
      await coursewareService.deleteCourseware(courseware.id);
      await materialService.deleteMaterial(material.id);

      await expect(lectureService.purgeLecture(lecture.id, teacher("teacher-1"))).rejects.toThrow("无权彻底删除");
      await expect(coursewareService.purgeCourseware(courseware.id, teacher("teacher-1"))).rejects.toThrow("无权彻底删除");
      await expect(materialService.purgeMaterial(material.id, teacher("teacher-1"))).rejects.toThrow("无权彻底删除");

      await lectureService.purgeLecture(lecture.id, teacher("teacher-2"));
      await coursewareService.purgeCourseware(courseware.id, teacher("teacher-2"));
      await materialService.purgeMaterial(material.id, teacher("teacher-2"));

      expect(await lectureService.listLectureRecycleBin(teacher("teacher-2"))).toEqual([]);
      expect(await coursewareService.listCoursewareRecycleBin(teacher("teacher-2"))).toEqual([]);
      expect(await materialService.listMaterialRecycleBin(teacher("teacher-2"))).toEqual([]);
    });
  });
});

describe("资源回收站：RPC 权限边界", () => {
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

  it("回收站列表只返回调用者本人的资源", async () => {
    const { invokeRpc } = await import("../rpc.js");
    const appState = state();
    appState.examPapers = [
      { id: "mine", teacherId: "teacher-1", schoolId: "school-1", title: "我的", chapterIds: [], knowledgePointIds: [], grade: "高一", schoolYear: "2026-2027", duration: 60, totalScore: 0, questions: [], status: "draft", deletedAt: "2026-02-01T00:00:00.000Z", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-02-01T00:00:00.000Z" },
      { id: "other", teacherId: "teacher-2", schoolId: "school-1", title: "他人", chapterIds: [], knowledgePointIds: [], grade: "高一", schoolYear: "2026-2027", duration: 60, totalScore: 0, questions: [], status: "draft", deletedAt: "2026-02-01T00:00:00.000Z", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-02-01T00:00:00.000Z" },
    ] as ExamPaper[];

    const result = await invokeRpc(storeFor(appState), session("teacher-1"), "examPaper", "listPaperRecycleBin", []) as ExamPaper[];
    expect(result.map((item) => item.id)).toEqual(["mine"]);
  });

  it("其他教师无法通过 RPC 撤销删除或彻底删除资源", async () => {
    const { invokeRpc } = await import("../rpc.js");
    const appState = state();
    appState.examPapers = [
      { id: "other", teacherId: "teacher-2", schoolId: "school-1", title: "他人", chapterIds: [], knowledgePointIds: [], grade: "高一", schoolYear: "2026-2027", duration: 60, totalScore: 0, questions: [], status: "draft", deletedAt: "2026-02-01T00:00:00.000Z", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-02-01T00:00:00.000Z" },
    ] as ExamPaper[];

    await expect(invokeRpc(storeFor(appState), session("teacher-1"), "examPaper", "restorePaper", ["other"]))
      .rejects.toThrow();
    await expect(invokeRpc(storeFor(appState), session("teacher-1"), "examPaper", "purgePaper", ["other"]))
      .rejects.toThrow();
    expect((appState.examPapers as ExamPaper[]).map((item) => item.id)).toEqual(["other"]);
  });

  it("未登录调用回收站接口会被拒绝", async () => {
    const { invokeRpc } = await import("../rpc.js");
    const appState = state();
    await expect(invokeRpc(storeFor(appState), null, "examPaper", "listPaperRecycleBin", []))
      .rejects.toThrow("请先登录");
  });

  it("五个库共用同一套回收站 RPC 命名", async () => {
    const { serviceParameters } = await import("../service-metadata.js");
    const expected: Array<[string, string[]]> = [
      ["examPaper", ["listPaperRecycleBin", "restorePaper", "purgePaper"]],
      ["lecture", ["listLectureRecycleBin", "restoreLecture", "purgeLecture"]],
      ["courseware", ["listCoursewareRecycleBin", "restoreCourseware", "purgeCourseware"]],
      ["material", ["listMaterialRecycleBin", "restoreMaterial", "purgeMaterial"]],
    ];
    const parameters = serviceParameters as Record<string, Record<string, readonly string[]>>;
    for (const [service, methods] of expected) {
      for (const method of methods) {
        expect(parameters[service]?.[method], `${service}.${method}`).toBeTruthy();
      }
    }
  });
});

describe("资源回收站：跨模块隔离", () => {
  it("回收站中的试卷不再计入题目使用次数", async () => {
    const { questionService } = await import("./question.js");
    const appState = state();
    appState.questions = [{
      id: "bank-1",
      teacherId: "teacher-1",
      schoolId: "school-1",
      type: "single",
      stem: "题目",
      answer: "A",
      analysis: "",
      chapterIds: [],
      knowledgePointIds: [],
      difficulty: 3,
      recommendation: 3,
      usageCount: 0,
      remark: "",
      isShared: false,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    }];

    await runWithState(appState, async () => {
      const paper = await createPaper();
      const before = await questionService.getQuestion("bank-1");
      expect(before?.usageCount).toBe(1);

      await examPaperService.deletePaper(paper.id);
      const after = await questionService.getQuestion("bank-1");
      expect(after?.usageCount).toBe(0);
    });
  });

  it("回收站中的文档不能再创建拆解副本或移动库", async () => {
    await runWithState(state(), async () => {
      const paper = await createPaper();
      await examPaperService.deletePaper(paper.id);

      await expect(examPaperService.createExtractCopy(paper.id)).rejects.toThrow("不存在");
      await expect(examPaperService.convertToLecture(paper.id)).rejects.toThrow("不存在");
      await expect(examPaperService.duplicatePaper(paper.id)).rejects.toThrow("不存在");
    });
  });

  it("回收站中的试卷不再出现在扫描答题卡列表中", async () => {
    const { scannerService } = await import("./scanner.js");
    const appState = state();
    appState.schools = [{ id: "school-1", name: "一中", code: "ONE" }];
    await runWithState(appState, async () => {
      const paper = await createPaper();
      await examPaperService.markAnswerSheetCreated(paper.id);
      await examPaperService.publishAnswerSheet(paper.id);
      await examPaperService.unpublishAnswerSheet(paper.id);
      await examPaperService.deletePaper(paper.id);

      const sheets = await scannerService.listPublishedAnswerSheets("school-1");
      expect(sheets).toEqual([]);
    });
  });

  it("移动资源库时保留回收站中的记录", async () => {
    const appState = state();
    await runWithState(appState, async () => {
      const active = await createPaper();
      const trashed = await createPaper();
      await examPaperService.deletePaper(trashed.id);

      await examPaperService.convertToLecture(active.id);

      const papers = appState.examPapers as ExamPaper[];
      expect(papers.map((item) => item.id)).toEqual([trashed.id]);
      expect(papers[0].deletedAt).toBeTruthy();
      const lectures = appState.lectures as Lecture[];
      expect(lectures.map((item) => item.id)).toEqual([active.id]);
    });
  });

  it("类型定义允许资源携带 deletedAt", () => {
    const paper: Pick<ExamPaper, "deletedAt"> = { deletedAt: "2026-02-01T00:00:00.000Z" };
    const lecture: Pick<Lecture, "deletedAt"> = {};
    const courseware: Pick<Courseware, "deletedAt"> = { deletedAt: "2026-02-01T00:00:00.000Z" };
    const material: Pick<Material, "deletedAt"> = {};
    expect([paper.deletedAt, lecture.deletedAt, courseware.deletedAt, material.deletedAt])
      .toEqual(["2026-02-01T00:00:00.000Z", undefined, "2026-02-01T00:00:00.000Z", undefined]);
  });
});
