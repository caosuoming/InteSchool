import { describe, expect, it } from "vitest";
import type { Teacher } from "../../src/types/index.js";
import { runWithState } from "../runtime-db.js";
import type { AppState } from "../types.js";
import { classroomDeviceService } from "./classroomDevice.js";

const CREATED_AT = "2026-09-01T02:00:00.000Z";
const TOKEN_1 = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee-11111111";
const TOKEN_2 = "ffffffff-1111-2222-3333-444444444444-22222222";

function localDateValue(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function offsetDateValue(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return localDateValue(date);
}

function makeTeacher(
  id: string,
  role: "teacher" | "school_admin" | "platform_admin",
  schoolId = "school-1",
  teachingClassIds: string[] = [],
  homeroomClassIds: string[] = [],
): Teacher {
  const affiliation = {
    id: `aff-${id}`,
    teacherId: id,
    schoolId,
    schoolName: schoolId === "school-1" ? "第一中学" : "第二中学",
    subject: "数学",
    teachingClassIds,
    homeroomClassIds,
    status: "active" as const,
    role,
    assignedRoles: homeroomClassIds.length ? ["teacher" as const, "headTeacher" as const] : ["teacher" as const],
    roles: homeroomClassIds.length ? ["teacher" as const, "headTeacher" as const] : ["teacher" as const],
    subjectGroupIds: [],
    prepGroupIds: [],
    isCurrent: true,
    joinedAt: CREATED_AT,
  };
  return {
    id,
    email: `${id}@example.com`,
    name: id,
    avatar: id.slice(0, 1),
    schoolId,
    subject: "数学",
    teachingClassIds,
    homeroomClassIds,
    status: "active",
    role,
    roles: affiliation.roles,
    subjectGroupIds: [],
    prepGroupIds: [],
    affiliations: [affiliation],
    currentAffiliationId: affiliation.id,
    createdAt: CREATED_AT,
  };
}

function makeState(): AppState {
  return {
    currentTeacherId: "admin",
    teachers: [
      makeTeacher("admin", "school_admin"),
      makeTeacher("subject", "teacher", "school-1", ["class-1"]),
      makeTeacher("homeroom", "teacher", "school-1", [], ["class-1"]),
      makeTeacher("other", "teacher", "school-1", ["class-2"]),
      makeTeacher("platform", "platform_admin"),
    ] as any,
    schools: [
      { id: "school-1", name: "第一中学", code: "S1" },
      { id: "school-2", name: "第二中学", code: "S2" },
    ],
    schoolClasses: [
      { id: "class-1", type: "school", schoolId: "school-1", name: "1班", grade: "高一", studentCount: 0, status: "active", createdBy: "admin", createdAt: CREATED_AT },
      { id: "class-2", type: "school", schoolId: "school-1", name: "2班", grade: "高一", studentCount: 0, status: "active", createdBy: "admin", createdAt: CREATED_AT },
      { id: "class-3", type: "school", schoolId: "school-2", name: "3班", grade: "高二", studentCount: 0, status: "active", createdBy: "platform", createdAt: CREATED_AT },
    ],
    classroomDevices: [],
    classroomHomeworks: [],
    classroomNotices: [],
    lessonCoursewares: [],
    students: [],
    studentInteractionFollows: [],
    studentInteractionIgnores: [],
  };
}

function pick(state: AppState, id: string): Teacher {
  return state.teachers.find((item) => item.id === id) as unknown as Teacher;
}

async function bindClassOne() {
  return classroomDeviceService.bindDevice({
    schoolId: "school-1",
    classId: "class-1",
    deviceToken: TOKEN_1,
    installationId: "installation-class-one",
    deviceName: "高一1班一体机",
  });
}

describe("classroomDeviceService", () => {
  it("only exposes reviewed homework answers from the selected class in the device snapshot", async () => {
    const state = makeState();
    state.examPapers = [
      {
        id: "paper-class-1", teacherId: "subject", schoolId: "school-1", subject: "数学",
        title: "一班数学", classIds: ["class-1"], assignedDate: localDateValue(),
        questions: [{ id: "q1", answer: "C" }],
      },
      {
        id: "paper-class-2", teacherId: "subject", schoolId: "school-1", subject: "数学",
        title: "二班数学", classIds: ["class-2"], assignedDate: localDateValue(),
        questions: [{ id: "q2", answer: "D" }],
      },
    ];
    state.scannerPages = [
      { schoolId: "school-1", sheetType: "paper", sheetId: "paper-class-1", createdAt: CREATED_AT, reviewedAt: CREATED_AT },
      { schoolId: "school-1", sheetType: "paper", sheetId: "paper-class-2", createdAt: CREATED_AT, reviewedAt: CREATED_AT },
    ];
    await runWithState(state, async () => {
      await bindClassOne();
      const snapshot = await classroomDeviceService.getClassroomSnapshot(TOKEN_1);
      expect(snapshot).not.toHaveProperty("homeworkAnswers");
      const answers = await classroomDeviceService.getHomeworkAnswers(TOKEN_1);
      expect(answers.map((item) => item.id)).toEqual([`paper-class-1:${localDateValue()}`]);
      expect(answers[0].questions).toEqual([
        { id: "q1", number: 1, answer: "C", analysis: "", type: "", isChoice: false },
      ]);
    });
  });

  it("includes linked homework question stems but never their answers in a device snapshot", async () => {
    const state = makeState();
    state.examPapers = [
      { id: "paper", schoolId: "school-1", classIds: ["class-1"], title: "练习",
        questions: [{ id: "q", stem: "题干", options: ["选项"], answer: "A", analysis: "解析" }] },
      { id: "other", schoolId: "school-1", classIds: ["class-2"], title: "其他班",
        questions: [{ id: "q2", stem: "其他题干", answer: "B" }] },
    ];
    state.classroomHomeworks = [{
      id: "homework", schoolId: "school-1", classIds: ["class-1"], teacherId: "subject",
      content: "练习", examPaperIds: ["paper", "other"], assignedDate: localDateValue(), publishAt: CREATED_AT,
    }];
    await runWithState(state, async () => {
      await bindClassOne();
      const snapshot = await classroomDeviceService.getClassroomSnapshot(TOKEN_1);
      expect(snapshot.homeworks[0].linkedPapers).toEqual([
        { id: "paper", title: "练习", originalFileUrl: undefined,
          questions: [{ id: "q", stem: "题干", options: ["选项"] }] },
      ]);
    });
  });

  it("restricts device board reads to the assigned published lesson and class", async () => {
    const state = makeState();
    state.boards = [
      { id: "board-1", teacherId: "subject", schoolId: "school-1", kind: "structure", title: "函数结构板书" },
      { id: "board-unlinked", teacherId: "subject", schoolId: "school-1", kind: "structure", title: "未关联" },
      { id: "board-other", teacherId: "other", schoolId: "school-1", kind: "structure", title: "其他老师" },
    ];
    state.lessonCoursewares = [{ id: "lesson-1", teacherId: "subject", schoolId: "school-1",
      classIds: ["class-1"], boardIds: ["board-1", "board-other"], status: "published",
      lifecycleStatus: "active" }];
    await runWithState(state, async () => {
      await bindClassOne();
      expect((await classroomDeviceService.getLinkedBoards(TOKEN_1, "class-1", "lesson-1")).map((item) => item.id)).toEqual(["board-1"]);
      await expect(classroomDeviceService.getLinkedBoards(TOKEN_1, "class-2", "lesson-1")).rejects.toThrow();
      await expect(classroomDeviceService.getLinkedBoards("invalid", "class-1", "lesson-1")).rejects.toThrow();
      (state.lessonCoursewares as Array<{ status: string }>)[0].status = "draft";
      await expect(classroomDeviceService.getLinkedBoards(TOKEN_1, "class-1", "lesson-1")).rejects.toThrow(/无权/);
    });
  });

  it("binds a selected school and class without a teacher account and exposes only the public device shape", async () => {
    const state = makeState();
    await runWithState(state, async () => {
      await expect(classroomDeviceService.bindDevice({
        schoolId: "school-2",
        classId: "class-1",
        deviceToken: TOKEN_1,
        installationId: "installation-class-one",
      })).rejects.toThrow("不属于所选学校");

      const bound = await bindClassOne();
      expect(bound).toMatchObject({ classId: "class-1", deviceName: "高一1班一体机", effectiveState: "active" });
      expect(bound).not.toHaveProperty("deviceTokenHash");
      expect(bound).toMatchObject({ boundByTeacherId: "self-service", boundByTeacherName: "设备自助绑定" });

      const session = await classroomDeviceService.getDeviceSession(TOKEN_1);
      expect(session.classroom.id).toBe("class-1");
      expect(session.device).not.toHaveProperty("deviceTokenHash");

      await expect(classroomDeviceService.bindDevice({
        schoolId: "school-1",
        classId: "class-2",
        deviceToken: TOKEN_2,
        installationId: "installation-class-one",
      })).rejects.toThrow("学校管理员解绑");
    });
  });

  it("lets the same browser installation clear a stranded binding before rebinding", async () => {
    const state = makeState();
    await runWithState(state, async () => {
      await bindClassOne();

      await expect(classroomDeviceService.clearInstallationBinding("installation-class-one")).resolves.toBe(true);
      await expect(classroomDeviceService.getDeviceSession(TOKEN_1)).rejects.toMatchObject({ statusCode: 404 });
      await expect(classroomDeviceService.getDeviceSession("broken-token")).rejects.toMatchObject({ statusCode: 404 });
      await expect(classroomDeviceService.clearInstallationBinding("installation-class-one")).resolves.toBe(false);

      await expect(classroomDeviceService.bindDevice({
        schoolId: "school-1",
        classId: "class-2",
        deviceToken: TOKEN_2,
        installationId: "installation-class-one",
      })).resolves.toMatchObject({ classId: "class-2" });
    });
  });

  it("binds a public classroom and lets the device switch between active classes in the same school", async () => {
    const state = makeState();
    state.classroomHomeworks = [
      {
        id: "homework-class-2",
        teacherId: "subject",
        teacherName: "subject",
        schoolId: "school-1",
        subject: "数学",
        content: "二班作业",
        classIds: ["class-2"],
        assignedDate: localDateValue(),
        publishAt: CREATED_AT,
        createdAt: CREATED_AT,
        updatedAt: CREATED_AT,
      },
      {
        id: "homework-class-2-range",
        teacherId: "subject",
        teacherName: "subject",
        schoolId: "school-1",
        subject: "数学",
        content: "二班连续作业",
        classIds: ["class-2"],
        assignedDate: offsetDateValue(-1),
        assignedEndDate: offsetDateValue(1),
        publishAt: CREATED_AT,
        createdAt: CREATED_AT,
        updatedAt: CREATED_AT,
      },
      {
        id: "homework-class-2-future",
        teacherId: "subject",
        teacherName: "subject",
        schoolId: "school-1",
        subject: "数学",
        content: "二班明日作业",
        classIds: ["class-2"],
        assignedDate: offsetDateValue(1),
        publishAt: CREATED_AT,
        createdAt: CREATED_AT,
        updatedAt: CREATED_AT,
      },
    ] as any;
    await runWithState(state, async () => {
      const bound = await classroomDeviceService.bindDevice({
        schoolId: "school-1",
        publicClassroom: true,
        publicClassroomNumber: 1,
        deviceToken: TOKEN_1,
        installationId: "installation-public-one",
      });
      expect(bound).toMatchObject({
        publicClassroom: true,
        publicClassroomNumber: 1,
        className: "公共班级",
        schoolId: "school-1",
        deviceName: "公共教室 1 号一体机",
      });
      await expect(classroomDeviceService.listPublicClassroomNumbers("school-1")).resolves.toEqual([1]);

      await expect(classroomDeviceService.bindDevice({
        schoolId: "school-1",
        publicClassroom: true,
        publicClassroomNumber: 1,
        deviceToken: TOKEN_2,
        installationId: "installation-public-two",
      })).rejects.toThrow("公共教室 1 号已绑定");

      const session = await classroomDeviceService.getDeviceSession(TOKEN_1);
      expect(session.availableClassrooms.map((item) => item.id)).toEqual(["class-1", "class-2"]);

      const snapshot = await classroomDeviceService.getClassroomSnapshot(TOKEN_1, "class-2");
      expect(snapshot.classroom.id).toBe("class-2");
      expect(snapshot.homeworks).toEqual([
        expect.objectContaining({ content: "二班作业" }),
        expect.objectContaining({ content: "二班连续作业" }),
      ]);
      expect(snapshot.homeworkHistory).toEqual([]);
      await expect(classroomDeviceService.getClassroomSnapshot(TOKEN_1, "class-3")).rejects.toThrow("不属于当前公共教室学校");
    });
  });

  it("includes the teacher's persisted highlight setting in classroom-device attention", async () => {
    const state = makeState();
    state.lessonCoursewares = [{
      id: "lesson-1", schoolId: "school-1", teacherId: "subject",
      classIds: ["class-1"], status: "published", updatedAt: CREATED_AT,
    }] as any;
    state.students = [{ id: "student-1", name: "学生甲", schoolId: "school-1", classId: "class-1", status: "active" }] as any;
    state.studentInteractionFollows = [{ teacherId: "subject", studentId: "student-1" }] as any;
    const subject = pick(state, "subject");
    subject.highlightFollowedHomeworkStudents = false;
    await runWithState(state, async () => {
      await classroomDeviceService.bindDevice({
        schoolId: "school-1", classId: "class-1",
        deviceToken: TOKEN_1, installationId: "installation-highlight",
      });
      const snapshot = await classroomDeviceService.getClassroomSnapshot(TOKEN_1);
      expect(snapshot.studentAttentionByTeacherId?.subject).toEqual({
        followedStudentIds: ["student-1"], ignoredStudentIds: [], highlightFollowedHomeworkStudents: false,
      });
      subject.highlightFollowedHomeworkStudents = true;
      const updated = await classroomDeviceService.getClassroomSnapshot(TOKEN_1);
      expect(updated.studentAttentionByTeacherId?.subject?.highlightFollowedHomeworkStudents).toBe(true);
    });
  });

  it("supports multiple numbered public classrooms and auto-picks the first free number for legacy clients", async () => {
    const state = makeState();
    await runWithState(state, async () => {
      const first = await classroomDeviceService.bindDevice({
        schoolId: "school-1",
        publicClassroom: true,
        publicClassroomNumber: 2,
        deviceToken: TOKEN_1,
        installationId: "installation-public-two",
      });
      const second = await classroomDeviceService.bindDevice({
        schoolId: "school-1",
        publicClassroom: true,
        deviceToken: TOKEN_2,
        installationId: "installation-public-auto",
      });

      expect(first.publicClassroomNumber).toBe(2);
      expect(second.publicClassroomNumber).toBe(1);
      await expect(classroomDeviceService.listPublicClassroomNumbers("school-1")).resolves.toEqual([1, 2]);
    });
  });

  it("grants subject teachers view/unlock and homeroom teachers lock/close permissions", async () => {
    const state = makeState();
    await runWithState(state, async () => {
      await bindClassOne();
      const subjectDevices = await classroomDeviceService.listManagedDevices(undefined, pick(state, "subject"));
      expect(subjectDevices).toHaveLength(1);
      expect(subjectDevices[0].permissions).toMatchObject({
        canView: true,
        canUnlock: true,
        canLock: false,
        canClose: false,
        canUnbind: true,
      });
      await expect(classroomDeviceService.listManagedDevices(undefined, pick(state, "other"))).resolves.toEqual([]);
      await expect(classroomDeviceService.unbindDevice(boundId(subjectDevices), pick(state, "other"))).rejects.toThrow("无权");
      await expect(classroomDeviceService.lockDevice(boundId(subjectDevices), pick(state, "subject"))).rejects.toThrow("无权");

      const deviceId = boundId(subjectDevices);
      await expect(classroomDeviceService.lockDevice(deviceId, pick(state, "homeroom"))).resolves.toMatchObject({ effectiveState: "locked" });
      await expect(classroomDeviceService.closeDevice(deviceId, pick(state, "homeroom"))).resolves.toMatchObject({ effectiveState: "closed" });
      await expect(classroomDeviceService.unlockDevice(deviceId, pick(state, "subject"))).resolves.toMatchObject({ effectiveState: "active" });
    });
  });

  it("lets assigned subject and homeroom teachers unbind their class and logs both operations", async () => {
    const state = makeState();
    await runWithState(state, async () => {
      const first = await bindClassOne();
      const subject = pick(state, "subject");
      const admin = pick(state, "admin");
      const boundHistory = await classroomDeviceService.listBindingHistory(undefined, admin);
      expect(boundHistory).toHaveLength(1);
      expect(boundHistory[0]).toMatchObject({
        action: "bind", deviceId: first.id, installationId: first.installationId,
        classId: "class-1", boundByTeacherName: "设备自助绑定", actorName: "设备自助绑定",
      });
      expect(JSON.stringify(boundHistory)).not.toContain("deviceTokenHash");
      await expect(classroomDeviceService.listBindingHistory(undefined, subject)).rejects.toThrow("仅学校管理员");
      await expect(classroomDeviceService.listBindingHistory("school-2", admin)).rejects.toThrow("其他学校");
      await expect(classroomDeviceService.unbindDevice(first.id, pick(state, "other"))).rejects.toThrow("无权");

      await classroomDeviceService.unbindDevice(first.id, subject);
      await expect(classroomDeviceService.getDeviceSession(TOKEN_1)).rejects.toThrow("尚未绑定");
      const afterUnbind = await classroomDeviceService.listBindingHistory(undefined, admin);
      expect(afterUnbind).toHaveLength(2);
      expect(afterUnbind[0]).toMatchObject({
        action: "unbind", deviceId: first.id, classId: "class-1", actorId: "subject", actorName: "subject",
      });
      expect(afterUnbind[1].action).toBe("bind");

      const rebound = await bindClassOne();
      const homeroom = pick(state, "homeroom");
      expect((await classroomDeviceService.listManagedDevices(undefined, homeroom))[0].permissions?.canUnbind).toBe(true);
      await classroomDeviceService.unbindDevice(rebound.id, homeroom);
      expect((await classroomDeviceService.listBindingHistory(undefined, admin))[0]).toMatchObject({
        action: "unbind", actorId: "homeroom",
      });
    });
  });

  it("keeps the binding audit scoped to schools, including anonymous device self-service cleanup", async () => {
    const state = makeState();
    await runWithState(state, async () => {
      const first = await bindClassOne();
      const otherSchool = await classroomDeviceService.bindDevice({
        schoolId: "school-2", classId: "class-3", deviceToken: TOKEN_2,
        installationId: "installation-class-three",
      });
      await classroomDeviceService.clearInstallationBinding(first.installationId);
      const adminHistory = await classroomDeviceService.listBindingHistory(undefined, pick(state, "admin"));
      expect(adminHistory).toHaveLength(2);
      expect(adminHistory[0]).toMatchObject({ action: "unbind", actorName: "设备自助解绑", deviceId: first.id });
      const platform = pick(state, "platform");
      expect(await classroomDeviceService.listBindingHistory(undefined, platform)).toEqual([]);
      expect((await classroomDeviceService.listBindingHistory("school-2", platform))).toEqual([
        expect.objectContaining({ action: "bind", deviceId: otherSchool.id, schoolId: "school-2" }),
      ]);
    });
  });

  it("does not persist legacy base64 screenshots from heartbeat input", async () => {
    const state = makeState();
    await runWithState(state, async () => {
      await bindClassOne();
      const heartbeat = await classroomDeviceService.reportHeartbeat(TOKEN_1, {
        path: "/classroom-device",
        title: "数学课件：函数",
        screenshot: "data:image/jpeg;base64,abc",
      } as Parameters<typeof classroomDeviceService.reportHeartbeat>[1]);
      expect(heartbeat.currentPage).toMatchObject({ path: "/classroom-device", title: "数学课件：函数" });
      expect(heartbeat.currentPage).not.toHaveProperty("screenshot");
      expect(JSON.stringify(state.classroomDevices)).not.toContain("data:image");
    });
  });

  it("lets school administrators configure schedules and unbind their school's device", async () => {
    const state = makeState();
    await runWithState(state, async () => {
      const bound = await bindClassOne();
      await expect(classroomDeviceService.updateDeviceSchedule(bound.id, [{
        id: "invalid",
        weekdays: [1],
        start: "18:00",
        end: "08:00",
      }], pick(state, "admin"))).rejects.toThrow("起止时间");

      const updated = await classroomDeviceService.updateDeviceSchedule(bound.id, [{
        id: "weekday",
        weekdays: [1, 2, 3, 4, 5],
        start: "07:00",
        end: "18:00",
      }], pick(state, "admin"));
      expect(updated.allowedTimeRanges).toHaveLength(1);

      const heartbeat = await classroomDeviceService.reportHeartbeat(TOKEN_1, {
        path: "/classroom-device",
        title: "数学课件：函数",
      });
      expect(heartbeat.currentPage).toMatchObject({ path: "/classroom-device", title: "数学课件：函数" });
      expect(heartbeat.currentPage).not.toHaveProperty("screenshot");
      expect(heartbeat.lastSeenAt).toBeTruthy();

      await classroomDeviceService.unbindDevice(bound.id, pick(state, "admin"));
      await expect(classroomDeviceService.getDeviceSession(TOKEN_1)).rejects.toThrow("尚未绑定");
    });
  });

  it("records actual teaching after a published courseware stays open on the classroom device for 30 minutes", async () => {
    const state = makeState();
    state.lessonCoursewares = [{
      id: "lesson-1",
      teacherId: "subject",
      schoolId: "school-1",
      title: "函数的单调性",
      description: "",
      chapterIds: [],
      knowledgePointIds: [],
      grade: "高一",
      schoolYear: "2026-2027",
      sourceType: "manual",
      slides: [],
      classIds: ["class-1"],
      status: "published",
      lifecycleStatus: "active",
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
    }] as any;

    await runWithState(state, async () => {
      await bindClassOne();
      const first = await classroomDeviceService.reportHeartbeat(TOKEN_1, {
        path: "/classroom-device",
        title: "课件：函数的单调性",
        coursewareId: "lesson-1",
        classId: "class-1",
      });
      expect(first).not.toHaveProperty("activeCoursewareSession");

      const storedDevice = (state.classroomDevices as Array<Record<string, any>>)[0];
      const sessionStartedAt = new Date(Date.now() - 31 * 60_000).toISOString();
      storedDevice.activeCoursewareSession.startedAt = sessionStartedAt;
      storedDevice.activeCoursewareSession.lastSeenAt = new Date(Date.now() - 15_000).toISOString();

      await classroomDeviceService.reportHeartbeat(TOKEN_1, {
        path: "/classroom-device",
        title: "课件：函数的单调性",
        coursewareId: "lesson-1",
        classId: "class-1",
      });

      const subject = state.teachers.find((item) => item.id === "subject") as any;
      expect(subject.teachingPlan.actualRecords).toEqual([expect.objectContaining({
        date: localDateValue(new Date(sessionStartedAt)),
        coursewareId: "lesson-1",
        coursewareTitle: "函数的单调性",
        classId: "class-1",
      })]);

      await classroomDeviceService.reportHeartbeat(TOKEN_1, {
        path: "/classroom-device",
        title: "课件：函数的单调性",
        coursewareId: "lesson-1",
        classId: "class-1",
      });
      expect(subject.teachingPlan.actualRecords).toHaveLength(1);
    });
  });

  it("lets only the school administrator update application and website black/white lists", async () => {
    const state = makeState();
    await runWithState(state, async () => {
      const bound = await bindClassOne();
      await expect(classroomDeviceService.updateDeviceAccessPolicy(bound.id, {
        blacklist: [{ id: "blocked-site", kind: "website", target: "games.example.com" }],
        whitelist: [{ id: "allowed-app", kind: "app", target: "calculator://" }],
      }, pick(state, "subject"))).rejects.toThrow("无权");

      const updated = await classroomDeviceService.updateDeviceAccessPolicy(bound.id, {
        blacklist: [{ id: "blocked-site", kind: "website", target: "games.example.com" }],
        whitelist: [{ id: "allowed-app", kind: "app", target: "calculator://" }],
      }, pick(state, "admin"));
      expect(updated.accessPolicy).toEqual({
        blacklist: [{ id: "blocked-site", kind: "website", target: "https://games.example.com/" }],
        whitelist: [{ id: "allowed-app", kind: "app", target: "calculator://" }],
      });

      await expect(classroomDeviceService.updateDeviceAccessPolicy(bound.id, {
        blacklist: [{ id: "one", kind: "website", target: "https://example.com" }],
        whitelist: [{ id: "two", kind: "website", target: "https://example.com" }],
      }, pick(state, "admin"))).rejects.toThrow("同时加入黑名单和白名单");
    });
  });

  it("allows platform administrators to switch schools and unlock/unbind but not lock or close", async () => {
    const state = makeState();
    await runWithState(state, async () => {
      const platform = pick(state, "platform");
      const bound = await classroomDeviceService.bindDevice({
        schoolId: "school-2",
        classId: "class-3",
        deviceToken: TOKEN_2,
        installationId: "installation-class-three",
      });
      const devices = await classroomDeviceService.listManagedDevices("school-2", platform);
      expect(devices).toHaveLength(1);
      expect(devices[0].permissions).toMatchObject({ canUnlock: true, canLock: false, canClose: false, canUnbind: true });
      await expect(classroomDeviceService.lockDevice(bound.id, platform)).rejects.toThrow("无权");
      await expect(classroomDeviceService.closeDevice(bound.id, platform)).rejects.toThrow("无权");
      await expect(classroomDeviceService.unlockDevice(bound.id, platform)).resolves.toMatchObject({ controlState: "active" });
      await expect(classroomDeviceService.unbindDevice(bound.id, platform)).resolves.toBeUndefined();
    });
  });
});

function boundId(devices: Array<{ id: string }>): string {
  const id = devices[0]?.id;
  if (!id) throw new Error("test device missing");
  return id;
}
