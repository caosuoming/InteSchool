import { chatService } from "./domain/chat.js";
import { aiService } from "./domain/ai.js";
import { analyticsService } from "./domain/analytics.js";
import { boardService } from "./domain/board.js";
import { basketService } from "./domain/basket.js";
import { classService } from "./domain/class.js";
import { classroomDeviceService } from "./domain/classroomDevice.js";
import { classroomHomeworkService } from "./domain/classroomHomework.js";
import { classroomNoticeService } from "./domain/classroomNotice.js";
import { scheduledDuplicateService } from "./domain/scheduledDuplicate.js";
import { dashboardService } from "./domain/dashboard.js";
import { dashboardTodoService } from "./domain/dashboardTodo.js";
import { coursewareService } from "./domain/courseware.js";
import { donationService } from "./domain/donation.js";
import { examPaperService } from "./domain/examPaper.js";
import { examArrangementService } from "./domain/examArrangement.js";
import { examPublishService } from "./domain/examPublish.js";
import { extractService } from "./domain/extract.js";
import { gradeService } from "./domain/grade.js";
import { helpService } from "./domain/help.js";
import { homeworkRecordService } from "./domain/homeworkRecord.js";
import { knowledgeService } from "./domain/knowledge.js";
import { lectureService } from "./domain/lecture.js";
import { lessonCoursewareService } from "./domain/lessonCourseware.js";
import { materialService } from "./domain/material.js";
import { onlineResourceService } from "./domain/onlineResource.js";
import { notificationService } from "./domain/notification.js";
import { organizationService } from "./domain/organization.js";
import { prepService } from "./domain/prep.js";
import { questionService } from "./domain/question.js";
import { quotaService } from "./domain/quota.js";
import { reflectionService } from "./domain/reflection.js";
import { resourceFolderService } from "./domain/resourceFolder.js";
import { resourceExportService } from "./domain/resource-export.js";
import { resourceReclassificationService } from "./domain/resource-reclassification.js";
import { scannerService } from "./domain/scanner.js";
import { schoolService } from "./domain/school.js";
import { schoolBackupService } from "./domain/schoolBackup.js";
import { settingsService } from "./domain/settings.js";
import { shareService } from "./domain/share.js";
import { studentInteractionService } from "./domain/studentInteraction.js";
import { uploadDuplicateService } from "./domain/uploadDuplicate.js";

export const serviceRegistry = {
  chat: chatService,
  ai: aiService,
  analytics: analyticsService,
  basket: basketService,
  board: boardService,
  class: classService,
  classroomDevice: classroomDeviceService,
  classroomHomework: classroomHomeworkService,
  classroomNotice: classroomNoticeService,
  courseware: coursewareService,
  dashboard: dashboardService,
  dashboardTodo: dashboardTodoService,
  scheduledDuplicate: scheduledDuplicateService,
  donation: donationService,
  examArrangement: examArrangementService,
  examPaper: examPaperService,
  examPublish: examPublishService,
  extract: extractService,
  grade: gradeService,
  help: helpService,
  homeworkRecord: homeworkRecordService,
  knowledge: knowledgeService,
  lecture: lectureService,
  lessonCourseware: lessonCoursewareService,
  material: materialService,
  onlineResource: onlineResourceService,
  notification: notificationService,
  organization: organizationService,
  prep: prepService,
  question: questionService,
  quota: quotaService,
  reflection: reflectionService,
  resourceFolder: resourceFolderService,
  resourceExport: resourceExportService,
  resourceReclassification: resourceReclassificationService,
  scanner: scannerService,
  school: schoolService,
  schoolBackup: schoolBackupService,
  settings: settingsService,
  share: shareService,
  studentInteraction: studentInteractionService,
  uploadDuplicate: uploadDuplicateService,
} as const;

export type ServiceName = keyof typeof serviceRegistry;
