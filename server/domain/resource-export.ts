import type { Courseware, ExamPaper, Lecture, Material } from "../../src/types/index.js";
import type { TeacherRecord } from "../types.js";
import { activeRecords } from "./resource-recycle-bin.js";

/** 仅用户主动导出/备份时使用；普通列表不得调用以规避摘要传输。 */
export const resourceExportService = {
  async getCompleteResources(teacher: TeacherRecord, schoolId: string): Promise<{
    examPapers: ExamPaper[];
    lectures: Lecture[];
    coursewares: Courseware[];
    materials: Material[];
  }> {
    const owned = <T extends { teacherId: string; schoolId: string }>(items: T[]): T[] =>
      items.filter((item) => item.teacherId === teacher.id && item.schoolId === schoolId);
    return {
      examPapers: owned(activeRecords<ExamPaper>("examPapers")),
      lectures: owned(activeRecords<Lecture>("lectures")),
      coursewares: owned(activeRecords<Courseware>("coursewares")),
      materials: owned(activeRecords<Material>("materials")),
    };
  },
};
