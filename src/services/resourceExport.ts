import { rpcCall } from "./api";
import type { Courseware, ExamPaper, Lecture, Material } from "@/types";

export const resourceExportService = {
  async getCompleteResources(schoolId: string): Promise<{
    examPapers: ExamPaper[];
    lectures: Lecture[];
    coursewares: Courseware[];
    materials: Material[];
  }> {
    return rpcCall("resourceExport", "getCompleteResources", [null, schoolId]);
  },
};
