export const serviceParameters = {
  chat: {
    getOverview: ["teacher"],
    createConversation: ["input", "teacher"],
    listMessages: ["conversationId", "teacher", "beforeId"],
    sendMessage: ["conversationId", "text", "teacher"],
    setPinned: ["contactId", "pinned", "teacher"],
    createPersonalGroup: ["name", "memberIds", "teacher"],
    deletePersonalGroup: ["groupId", "teacher"],
  },
  "scheduledDuplicate": {
    "listSchedules": ["teacherId"], "listCandidates": ["teacherId"],
    "createSchedule": ["teacherId", "kind", "repeat", "nextRunAt", "timezoneOffsetMinutes"],
    "cancelSchedule": ["teacherId", "scheduleId"], "runSchedule": ["teacherId", "scheduleId"], "startSchedule": ["teacherId", "scheduleId"],
    "cancelPendingCandidates": ["teacherId"],
    "resolveCandidate": ["teacherId", "candidateId", "decision", "fields"]
  },
  "board": {
    "listBoards": ["teacherId"],
    "getBoard": ["boardId", "teacherId"],
    "getLessonBoards": ["coursewareId", "teacher"],
    "createBoard": ["teacherId", "sourceNodeId", "chapterId"],
    "saveBoard": ["boardId", "teacherId", "patch"],
    "deleteBoard": ["boardId", "teacherId"]
  },
  "scanner": {
    "listPublishedAnswerSheets": ["schoolId"],
    "getAnswerSheetScanStructure": ["schoolId", "sheetType", "sheetId", "revisionId", "teacher"],
    "listThirdPartyCards": ["schoolId", "teacher"],
    "updateThirdPartyCard": ["cardId", "patch", "teacher"],
    "listSchoolTeachers": ["schoolId", "teacher"],
  },
  "help": {
    "getBoard": [
      "teacher"
    ],
    "createTopic": [
      "input",
      "teacher"
    ],
    "addReply": [
      "topicId",
      "input",
      "teacher"
    ],
    "createCategory": [
      "nameInput",
      "teacher"
    ],
    "deleteCategory": [
      "categoryId",
      "teacher"
    ],
    "setTopicCategory": [
      "topicId",
      "categoryId",
      "teacher"
    ],
    "moveTopic": [
      "topicId",
      "direction",
      "teacher"
    ],
    "deleteTopic": [
      "topicId",
      "teacher"
    ],
    "deleteReply": [
      "replyId",
      "teacher"
    ],
    "createChangelogEntry": [
      "input",
      "teacher"
    ],
    "updateChangelogEntry": [
      "entryId",
      "input",
      "teacher"
    ],
    "deleteChangelogEntry": [
      "entryId",
      "teacher"
    ],
    "generateChangelogShare": [
      "teacher"
    ],
    "getSharedChangelog": [
      "token"
    ]
  },
  "classroomDevice": {
    "listPublicClassroomNumbers": [
      "schoolId"
    ],
    "getDeviceSession": [
      "deviceToken"
    ],
    "getClassroomSnapshot": [
      "deviceToken",
      "requestedClassId"
    ],
    "getHomeworkAnswers": [
      "deviceToken",
      "requestedClassId"
    ],
    "getLinkedBoards": ["deviceToken", "classId", "coursewareId"],
    "reportHeartbeat": [
      "deviceToken",
      "input"
    ],
    "recordClassroomQuestionProgress": ["deviceToken", "input"],
    "clearInstallationBinding": [
      "installationId"
    ],
    "bindDevice": [
      "input"
    ],
    "listManagedDevices": [
      "targetSchoolId",
      "teacher"
    ],
    "listBindingHistory": [
      "targetSchoolId",
      "teacher"
    ],
    "unlockDevice": [
      "deviceId",
      "teacher"
    ],
    "lockDevice": [
      "deviceId",
      "teacher"
    ],
    "closeDevice": [
      "deviceId",
      "teacher"
    ],
    "updateDeviceSchedule": [
      "deviceId",
      "ranges",
      "teacher"
    ],
    "updateDeviceAccessPolicy": [
      "deviceId",
      "policy",
      "teacher"
    ],
    "unbindDevice": [
      "deviceId",
      "teacher"
    ]
  },
  "dashboard": {
    "getSummary": ["teacher", "weekStartIso"],
    "getPendingTodos": ["teacher", "schoolId"]
  },
  "resourceExport": {
    "getCompleteResources": ["teacher", "schoolId"]
  },
  resourceReclassification: {
    listPending: ["page", "teacher"],
    assignSubjects: ["assignments", "teacher"],
  },
  "dashboardTodo": {
    "createManualTodo": ["teacherId", "input"],
    "listTodoRecords": ["teacherId"],
    "setTodoStatus": ["teacherId", "input"]
  },
  "notification": {
    "listNotifications": [
      "teacherId"
    ],
    "markNotificationRead": [
      "notificationId",
      "teacherId"
    ],
    "markAllNotificationsRead": [
      "teacherId"
    ]
  },
  "classroomNotice": {
    "listNotices": [
      "filter"
    ],
    "createNotice": [
      "teacherId",
      "schoolId",
      "input"
    ],
    "updateNotice": [
      "id",
      "teacherId",
      "schoolId",
      "input"
    ]
  },
  "classroomHomework": {
    "listHomeworks": [
      "filter"
    ],
    "listHomeworkAnswers": [
      "schoolId",
      "classId"
    ],
    "createHomework": [
      "teacherId",
      "schoolId",
      "input"
    ],
    "updateHomework": [
      "id",
      "teacherId",
      "schoolId",
      "input"
    ],
    "deleteHomework": [
      "id"
    ]
  },
  "examArrangement": {
    "listCohorts": [
      "schoolId"
    ],
    "getContext": [
      "schoolId",
      "cohortKey"
    ],
    "getTeachingScheduleContext": [
      "schoolId"
    ],
    "getInvigilationProfile": [
      "schoolId",
      "cohortKey"
    ],
    "getTeachingScheduleProfile": [
      "schoolId",
      "schoolYear",
      "semester"
    ],
    "listArrangements": [
      "schoolId",
      "cohortKey"
    ],
    "saveArrangement": [
      "schoolId",
      "teacherId",
      "input",
      "teacher"
    ],
    "saveInvigilationConfig": [
      "schoolId",
      "arrangementId",
      "config",
      "teacher"
    ],
    "saveTeachingScheduleProfile": [
      "schoolId",
      "teacherId",
      "schoolYear",
      "semester",
      "config"
    ],
    "deleteInvigilationConfig": [
      "arrangementId",
      "teacher"
    ],
    "listInvigilationRecycleBin": [
      "schoolId",
      "teacher"
    ],
    "restoreInvigilationConfig": [
      "arrangementId",
      "teacher"
    ],
    "deleteArrangement": [
      "arrangementId",
      "teacher"
    ],
    "listArrangementRecycleBin": [
      "schoolId",
      "teacher"
    ],
    "restoreArrangement": [
      "arrangementId",
      "teacher"
    ]
  },
  "donation": {
    "listDonations": [
      "teacherId"
    ],
    "listTeacherDonations": [
      "teacherId"
    ],
    "getDonorStatus": [
      "teacherId"
    ],
    "getCatalogTrees": [
      "teacherId"
    ],
    "checkDonation": [
      "teacherId",
      "schoolId",
      "items"
    ],
    "donateResources": [
      "teacherId",
      "schoolId",
      "items",
      "decisions"
    ],
    "checkSaveAsOwnResource": [
      "donationId",
      "teacherId",
      "schoolId"
    ],
    "getSaveStatus": [
      "teacherId",
      "schoolId"
    ],
    "saveAlbumAsOwnResources": [
      "subject",
      "albumId",
      "teacherId",
      "schoolId"
    ],
    "saveAsOwnResource": [
      "donationId",
      "teacherId",
      "schoolId",
      "decision"
    ],
    "updateDonation": [
      "donationId",
      "teacherId",
      "patch"
    ],
    "listAttributeOptions": [],
    "updateAttributeOptions": [
      "teacherId",
      "type",
      "values"
    ]
  },
  "ai": {
    "listDocumentPage": ["teacher", "page", "pageSize", "filter", "sortKey"],
    "getDashboardDocumentSummary": ["teacherId", "weekStartIso"],
    "generateTeachingResources": [
      "kind",
      "keyword",
      "difficulty",
      "count"
    ],
    "getDocument": [
      "docId"
    ],
    "listDocuments": [
      "teacherId"
    ],
    "recognize": [
      "docId"
    ],
    "getRecognitions": [
      "docId"
    ],
    "updateRecognition": [
      "recognitionId",
      "patch"
    ],
    "reRecognize": [
      "recognitionId"
    ],
    "confirmRecognition": [
      "recognitionId",
      "teacherId",
      "schoolId"
    ],
    "confirmAll": [
      "docId",
      "teacherId",
      "schoolId"
    ],
    "rejectRecognition": [
      "recognitionId"
    ],
    "generateKnowledgePoint": [
      "topic",
      "context"
    ],
    "webAnalyzeQuestion": [
      "_stem"
    ]
  },
  "analytics": {
    "recordClassroomQuestionProgress": ["input", "teacher"],
    "listQuestionStudentUsage": ["questionId", "teacher"],
    "listAnswerRecordsByQuestion": [
      "questionId",
      "range"
    ],
    "listAnswerRecordsByStudent": [
      "studentId",
      "range"
    ],
    "listAnswerRecordsByLecture": [
      "lectureId",
      "range"
    ],
    "listUsedDocumentIds": [
      "documentIds"
    ],
    "listSameQuestionIds": ["questionIds", "teacher"],
    "listAnswerRecordsByStudents": [
      "studentIds",
      "range"
    ],
    "listPendingQuestionAssignments": [
      "studentIds"
    ],
    "listAllAnswerRecordsByQuestion": [
      "questionId"
    ],
    "saveAnswerRecord": [
      "input"
    ],
    "batchSaveAnswerRecords": [
      "items"
    ],
    "getAnsweredQuestionIds": [
      "studentIds",
      "range",
      "includeSimilar"
    ],
    "getQuestionWeaknessScore": [
      "schoolId",
      "studentIds",
      "range"
    ],
    "annotateTreeWithStudentProgress": [
      "tree",
      "studentIds",
      "type",
      "range",
      "options"
    ],
    "getQuestionStats": [
      "schoolId",
      "range"
    ],
    "getSchoolQuestionStats": [
      "schoolId",
      "questionIds",
      "teacher"
    ],
    "getStudentStats": [
      "schoolId",
      "range"
    ],
    "getKnowledgeMastery": [
      "studentIds",
      "schoolId",
      "range",
      "teacher"
    ],
    "getSchoolTutoringWeakness": ["anchorClassId", "wholeGrade", "schoolId", "teacher"],
    "getSameGradeTypeAverage": [
      "classId",
      "schoolId",
      "range",
      "teacher"
    ],
    "getPrevGradeBestClass": [
      "classId",
      "schoolId",
      "range",
      "teacher"
    ],
    "getClassAverageMastery": [
      "classId",
      "schoolId",
      "range",
      "teacher"
    ],
    "getStudentAnswerDetails": [
      "studentIds",
      "range"
    ]
  },
  "basket": {
    "listBaskets": [
      "teacherId"
    ],
    "getBasket": [
      "id"
    ],
    "getDefaultBasket": [
      "teacherId"
    ],
    "setDefaultBasket": [
      "teacherId",
      "basketId"
    ],
    "createBasket": [
      "teacherId",
      "name",
      "description",
      "isDefault",
      "audience"
    ],
    "updateBasket": [
      "id",
      "patch"
    ],
    "deleteBasket": [
      "id"
    ],
    "addQuestion": [
      "basketId",
      "questionId"
    ],
    "listBasketsForQuestion": [
      "teacherId",
      "questionId"
    ],
    "updateQuestionBaskets": [
      "teacherId",
      "questionId",
      "addBasketIds",
      "removeBasketIds"
    ],
    "addQuestionsToBasket": [
      "teacherId",
      "basketId",
      "questionIds"
    ],
    "addMaterial": [
      "basketId",
      "materialId"
    ],
    "addQuestionToDefault": [
      "teacherId",
      "questionId"
    ],
    "removeQuestion": [
      "basketId",
      "questionId"
    ],
    "removeMaterial": [
      "basketId",
      "materialId"
    ],
    "moveQuestion": [
      "fromBasketId",
      "toBasketId",
      "questionId"
    ]
  },
  "resourceFolder": {
    "listFolders": [
      "teacherId",
      "resourceType"
    ],
    "createFolder": [
      "teacherId",
      "schoolId",
      "resourceType",
      "name",
      "resourceIds"
    ],
    "updateFolder": [
      "id",
      "patch"
    ],
    "swapFolders": ["folderId", "otherFolderId"],
    "deleteFolder": [
      "id"
    ],
    "moveResources": [
      "folderId",
      "resourceIds"
    ],
    "removeResource": [
      "folderId",
      "resourceId"
    ],
    "reorderResources": [
      "folderId",
      "resourceIds"
    ],
    "removeResourceFromAll": [
      "teacherId",
      "resourceType",
      "resourceId"
    ]
  },
  "class": {
    "listSchoolGrades": [
      "schoolId"
    ],
    "createSchoolGrade": [
      "schoolId",
      "teacherId",
      "gradYear",
      "grade"
    ],
    "updateSchoolGrade": [
      "gradeId",
      "patch"
    ],
    "advanceSchoolGrade": [
      "gradeId"
    ],
    "decreaseSchoolGrade": [
      "gradeId"
    ],
    "graduateSchoolGrade": [
      "gradeId"
    ],
    "bulkCreateSchoolClasses": [
      "gradeId",
      "teacherId",
      "names"
    ],
    "bulkImportStudents": [
      "gradeId",
      "teacherId",
      "rows",
      "options"
    ],
    "listSchoolRosterRecycleBin": [
      "schoolId"
    ],
    "deleteStudent": [
      "studentId"
    ],
    "restoreStudent": [
      "studentId"
    ],
    "restoreSchoolClass": [
      "classId"
    ],
    "listClassroomChoices": [],
    "listSchoolClasses": [
      "schoolId"
    ],
    "listPersonalClasses": [
      "teacherId"
    ],
    "savePersonalClassChapterSelection": [
      "classId",
      "chapterIds",
      "teacher"
    ],
    "listAllClasses": [
      "schoolId",
      "teacherId"
    ],
    "listAudienceClasses": ["schoolId", "teacher"],
    "createSchoolClass": [
      "schoolId",
      "teacherId",
      "name",
      "grade",
      "options"
    ],
    "createPersonalClass": [
      "teacherId",
      "name",
      "description"
    ],
    "addStudent": [
      "classId",
      "schoolId",
      "input"
    ],
    "addExternalStudentToPersonalClass": [
      "classId",
      "input"
    ],
    "searchExternalStudentCandidates": [
      "nameInput",
      "teacher"
    ],
    "listStudentsByClass": [
      "classId"
    ],
    "listSuspendedStudents": [
      "schoolIdOrTeacherId",
      "scope"
    ],
    "listStudentsBySchool": [
      "schoolId"
    ],
    "listDepartedStudents": [
      "schoolIdOrTeacherId",
      "scope"
    ],
    "listMyClasses": [
      "schoolId",
      "teacherId"
    ],
    "listMyStudents": [
      "schoolId",
      "teacherId"
    ],
    "listResourceStudentChoices": ["targetSchoolId", "teacher"],
    "listMyStudentArchives": [
      "schoolId",
      "teacherId"
    ],
    "updateStudentContacts": [
      "studentId",
      "input",
      "teacher"
    ],
    "updateStudentArchiveStatus": [
      "studentId",
      "input",
      "teacher"
    ],
    "listMyClassIds": [
      "schoolId",
      "teacherId"
    ],
    "getClassesByIds": [
      "ids"
    ],
    "addStudentToPersonalClass": [
      "classId",
      "studentId"
    ],
    "removeStudentFromPersonalClass": [
      "classId",
      "studentId"
    ],
    "deleteClass": [
      "classId",
      "isPersonal"
    ],
    "updateSchoolClass": [
      "classId",
      "patch"
    ],
    "updatePersonalClass": [
      "classId",
      "patch"
    ],
    "getStudent": [
      "studentId"
    ],
    "updateStudent": [
      "studentId",
      "patch"
    ],
    "transferStudent": [
      "studentId",
      "toClassId",
      "options"
    ],
    "suspendStudent": [
      "studentId"
    ],
    "graduateStudent": [
      "studentId"
    ],
    "transferOutStudent": [
      "studentId"
    ],
    "graduateClass": [
      "classId"
    ],
    "resumeStudent": [
      "studentId",
      "toClassId"
    ]
  },
  "grade": {
    "getQueryData": [
      "teacher"
    ],
    "listCohorts": [
      "schoolId"
    ],
    "getImportContext": [
      "schoolId",
      "cohortKey",
      "teacher"
    ],
    "getCohortTemplateProfile": [
      "schoolId",
      "cohortKey"
    ],
    "saveCohortTemplateProfile": [
      "schoolId",
      "cohortKey",
      "teacherId",
      "subjectsInput",
      "templates",
      "teacher"
    ],
    "getCohortSettings": [
      "schoolId",
      "cohortKey"
    ],
    "saveCohortSettings": [
      "schoolId",
      "teacherId",
      "cohortKey",
      "subjects",
      "settings",
      "teacher"
    ],
    "copyCohortSettings": [
      "schoolId",
      "teacherId",
      "sourceCohortKey",
      "targetCohortKey",
      "teacher"
    ],
    "listExams": [
      "schoolId",
      "cohortKey",
      "teacher"
    ],
    "getExam": [
      "examId",
      "accessToken",
      "teacher"
    ],
    "setExamAccess": [
      "examId",
      "patch",
      "teacher"
    ],
    "createExamOneTimePassword": [
      "examId",
      "teacher"
    ],
    "unlockExam": [
      "examId",
      "password",
      "teacher"
    ],
    "importExam": [
      "schoolId",
      "teacherId",
      "input"
    ],
    "saveExamStatistics": [
      "examId",
      "settings",
      "classStatisticsOptions",
      "teacher"
    ],
    "updateExamSettings": [
      "examId",
      "settings",
      "teacher"
    ],
    "updateExamMetadata": [
      "examId",
      "patch",
      "teacher"
    ],
    "adjustExamScore": [
      "examId",
      "studentId",
      "subject",
      "kind",
      "value",
      "teacher"
    ],
    "publishExamResults": [
      "examId",
      "options",
      "teacher"
    ],
    "unpublishExamResults": [
      "examId",
      "teacher"
    ],
    "getPublishedReportByToken": [
      "token",
      "password"
    ],
    "deleteExam": [
      "examId",
      "teacher"
    ],
    "listExamRecycleBin": [
      "schoolId",
      "teacher"
    ],
    "restoreExam": [
      "examId",
      "teacher"
    ]
  },
  "courseware": {
    "listCoursewares": [
      "filter"
    ],
    "listCoursewarePage": ["filter", "page", "pageSize", "sortKey", "teacher"],
    "getCourseware": [
      "id"
    ],
    "createCourseware": [
      "teacherId",
      "schoolId",
      "input"
    ],
    "updateCourseware": [
      "id",
      "patch"
    ],
    "deleteCourseware": [
      "id"
    ],
    "listCoursewareRecycleBin": [
      "teacher"
    ],
    "restoreCourseware": [
      "id",
      "teacher"
    ],
    "purgeCourseware": [
      "id",
      "teacher"
    ],
    "duplicateCourseware": [
      "sourceId",
      "newTitle"
    ]
  },
  "examPaper": {
    "listPaperPage": ["filter", "page", "pageSize", "sortKey", "teacher"],
    "listAnswerSheetPapers": ["filter", "page", "pageSize", "sortKey", "teacher"],
    "getAnnotationSummary": ["id", "teacher"],
    "importUsageData": ["paperId", "items", "metadataUpdates", "teacher"],
    "listPapers": [
      "filter"
    ],
    "listPublishedAnswerSheets": [],
    "getPublishedAnswerSheet": ["id"],
    "publishAnswerSheet": ["id", "settings"],
    "unpublishAnswerSheet": ["id"],
    "markAnswerSheetCreated": ["id", "settings"],
    "markAnswerSheetExported": ["id", "settings", "recognition", "layout"],
    "revokeAnswerSheetDownload": ["id"],
    "revokeAnswerSheetScan": ["id"],
    "listAnswerSheetSnapshots": ["id"],
    "getAnswerSheetSnapshot": ["id", "revisionId"],
    "getPaper": [
      "id"
    ],
    "createPaper": [
      "teacherId",
      "schoolId",
      "input"
    ],
    "updatePaper": [
      "id",
      "patch"
    ],
    "deletePaper": [
      "id"
    ],
    "listPaperRecycleBin": [
      "teacher"
    ],
    "restorePaper": [
      "id",
      "teacher"
    ],
    "purgePaper": [
      "id",
      "teacher"
    ],
    "duplicatePaper": [
      "sourceId",
      "newTitle"
    ],
    "extractToQuestionBank": [
      "paperId"
    ],
    "createExtractCopy": [
      "sourceId",
      "contentBlocks"
    ],
    "getExtractCopy": [
      "sourceId"
    ],
    "convertToLecture": [
      "paperId"
    ]
  },
  "examPublish": {
    "publishExam": [
      "params"
    ],
    "listPublications": [
      "schoolId"
    ],
    "verifyPassword": [
      "publicationId",
      "password"
    ],
    "isUnlocked": [
      "publication"
    ],
    "revokePublication": [
      "publicationId"
    ],
    "checkExpiry": []
  },
  "uploadDuplicate": {
    "checkUploadDuplicates": [
      "query",
      "teacher"
    ]
  },
  "extract": {
    "confirmExtract": [
      "teacherId",
      "schoolId",
      "items",
      "chapterIds",
      "knowledgePointIds",
      "grade",
      "schoolYear",
      "semester",
      "sourceResourceId",
      "questionSourceType",
      "questionCategory",
      "sourceResourceType",
      "contentBlocks"
    ]
  },
  "knowledge": {
    "setNodePrerequisites": ["teacherId", "type", "nodeId", "prerequisites"],
    "listChapters": [
      "schoolId"
    ],
    "listKnowledgePoints": [
      "schoolId"
    ],
    "listThoughtMethods": ["schoolId"],
    "getAliasIds": [
      "knowledgePointId",
      "schoolId"
    ],
    "getChapterTree": [
      "schoolId",
      "includeCounts"
    ],
    "getKnowledgeTree": [
      "schoolId",
      "includeCounts"
    ],
    "getMethodTree": ["schoolId", "includeCounts"],
    "getErrorReasonTree": ["schoolId", "includeCounts"],
    "listDirectoryCatalogs": [
      "teacherId",
      "type"
    ],
    "getDirectoryCatalog": [
      "teacherId",
      "catalogId"
    ],
    "createDirectoryCatalog": [
      "teacherId",
      "type",
      "name"
    ],
    "renameDirectoryCatalog": [
      "teacherId",
      "catalogId",
      "name"
    ],
    "listDirectoryNodeAssociations": [
      "teacherId",
      "type"
    ],
    "createDirectoryNodeAssociation": [
      "teacherId",
      "sourceCatalogId",
      "sourceNodeId",
      "targetCatalogId",
      "targetNodeId"
    ],
    "deleteDirectoryNodeAssociation": [
      "teacherId",
      "associationId"
    ],
    "listDirectoryDonations": [
      "teacherId",
      "type"
    ],
    "donateDirectory": [
      "teacherId",
      "type"
    ],
    "acceptDirectoryDonation": [
      "teacherId",
      "donationId",
      "mode"
    ],
    "activateDirectoryCatalog": [
      "teacherId",
      "catalogId"
    ],
    "addChapter": [
      "schoolId",
      "parentId",
      "name"
    ],
    "addKnowledgePoint": [
      "schoolId",
      "chapterId",
      "parentId",
      "name",
      "questionCount"
    ],
    "addThoughtMethod": ["schoolId", "parentId", "name"],
    "getChapterPath": [
      "chapterId"
    ],
    "getKnowledgePath": [
      "knowledgeId"
    ],
    "renameNode": [
      "id",
      "type",
      "newName"
    ],
    "deleteNode": [
      "id",
      "type"
    ],
    "mergeNodes": [
      "sourceId",
      "targetId",
      "type"
    ],
    "moveNode": [
      "id",
      "type",
      "newParentId"
    ],
    "reorderSiblings": [
      "ids",
      "type"
    ]
  },
  "lecture": {
    "listLecturePage": ["filter", "page", "pageSize", "sortKey", "teacher"],
    "listAnswerSheetLectures": ["filter", "page", "pageSize", "sortKey", "teacher"],
    "listAnswerSheetPage": ["filter", "page", "pageSize", "sortKey", "teacher"],
    "getAnnotationSummary": ["id", "teacher"],
    "getDashboardLectureSummary": ["teacher", "weekStartIso"],
    "listLectures": [
      "filter"
    ],
    "listPublishedAnswerSheets": [],
    "getPublishedAnswerSheet": ["id"],
    "publishAnswerSheet": ["id", "settings"],
    "unpublishAnswerSheet": ["id"],
    "markAnswerSheetCreated": ["id", "settings"],
    "markAnswerSheetExported": ["id", "settings", "recognition", "layout"],
    "revokeAnswerSheetDownload": ["id"],
    "revokeAnswerSheetScan": ["id"],
    "listAnswerSheetSnapshots": ["id"],
    "getAnswerSheetSnapshot": ["id", "revisionId"],
    "getLecture": [
      "id"
    ],
    "listColumnTemplates": [
      "teacherId",
      "schoolId"
    ],
    "createColumnTemplate": [
      "teacherId",
      "schoolId",
      "input"
    ],
    "deleteColumnTemplate": [
      "templateId",
      "teacherId"
    ],
    "createLecture": [
      "teacherId",
      "schoolId",
      "input"
    ],
    "updateLecture": [
      "id",
      "patch"
    ],
    "deleteLecture": [
      "id"
    ],
    "listLectureRecycleBin": [
      "teacher"
    ],
    "restoreLecture": [
      "id",
      "teacher"
    ],
    "purgeLecture": [
      "id",
      "teacher"
    ],
    "duplicateLecture": [
      "sourceId",
      "newTitle"
    ],
    "addQuestionToLecture": [
      "lectureId",
      "questionId",
      "position"
    ],
    "addSectionToLecture": [
      "lectureId",
      "section"
    ],
    "removeSection": [
      "lectureId",
      "sectionId"
    ],
    "reorderSections": [
      "lectureId",
      "sectionIds"
    ],
    "publish": [
      "lectureId"
    ],
    "createExtractCopy": [
      "sourceId",
      "contentBlocks"
    ],
    "getExtractCopy": [
      "sourceId"
    ],
    "convertToExamPaper": [
      "lectureId"
    ]
  },
  "lessonCourseware": {
    "getTeachingPlan": [
      "teacher"
    ],
    "saveTeachingPlan": [
      "startDateInput",
      "endDateInput",
      "entries",
      "teacher"
    ],
    "getLessonSchedule": [
      "teacher"
    ],
    "saveLessonSchedule": [
      "entries",
      "timeRanges",
      "displayOptions",
      "teacher"
    ],
    "listCoursewares": [
      "filter"
    ],
    "listCoursewarePage": ["filter", "page", "pageSize", "sortKey", "teacher"],
    "getCourseware": [
      "id"
    ],
    "createCourseware": [
      "teacherId",
      "schoolId",
      "input"
    ],
    "updateCourseware": [
      "id",
      "patch"
    ],
    "deleteCourseware": [
      "id"
    ],
    "completeCourseware": [
      "id"
    ],
    "restoreCourseware": [
      "id"
    ],
    "publishCourseware": [
      "id"
    ],
    "unpublishCourseware": [
      "id"
    ],
    "createFromExamPaper": [
      "teacherId",
      "schoolId",
      "sourceId",
      "documentBlocks",
      "personalClassIds"
    ],
    "createFromLecture": [
      "teacherId",
      "schoolId",
      "sourceId",
      "documentBlocks",
      "personalClassIds"
    ],
    "createFromCourseware": [
      "teacherId",
      "schoolId",
      "sourceId",
      "options"
    ]
  },
  "material": {
    "listMaterialPage": ["filter", "page", "pageSize", "sortKey", "teacher"],
    "listMaterials": [
      "filter"
    ],
    "getMaterial": [
      "id"
    ],
    "createMaterial": [
      "teacherId",
      "schoolId",
      "input"
    ],
    "updateMaterial": [
      "id",
      "patch"
    ],
    "deleteMaterial": [
      "id"
    ],
    "listMaterialRecycleBin": [
      "teacher"
    ],
    "restoreMaterial": [
      "id",
      "teacher"
    ],
    "purgeMaterial": [
      "id",
      "teacher"
    ],
    "checkKnowledgeBlockDuplicate": [
      "title",
      "content",
      "schoolId"
    ]
  },
  "onlineResource": {
    "search": [
      "params"
    ],
    "getResource": [
      "resourceId"
    ],
    "parseResource": [
      "resourceId"
    ],
    "getParsedQuestions": [
      "resourceId"
    ],
    "importQuestions": [
      "resourceId",
      "teacherId",
      "schoolId",
      "selectedQuestionIds"
    ],
    "updateQuestionSelection": [
      "resourceId",
      "questionId",
      "selected"
    ],
    "getHotResources": [
      "limit"
    ]
  },
  "organization": {
    "listDepartments": [
      "schoolId"
    ],
    "createDepartment": [
      "schoolId",
      "data"
    ],
    "updateDepartment": [
      "id",
      "patch"
    ],
    "deleteDepartment": [
      "id"
    ],
    "listSubjectGroups": [
      "schoolId"
    ],
    "getSubjectGroup": [
      "id"
    ],
    "createSubjectGroup": [
      "schoolId",
      "data"
    ],
    "updateSubjectGroup": [
      "id",
      "patch"
    ],
    "deleteSubjectGroup": [
      "id"
    ],
    "addMember": [
      "groupId",
      "teacherId"
    ],
    "removeMember": [
      "groupId",
      "teacherId"
    ],
    "listPrepGroups": [
      "schoolId",
      "subjectGroupId"
    ],
    "getPrepGroup": [
      "id"
    ],
    "createPrepGroup": [
      "schoolId",
      "data"
    ],
    "updatePrepGroup": [
      "id",
      "patch"
    ],
    "deletePrepGroup": [
      "id"
    ],
    "addPrepMember": [
      "groupId",
      "teacherId"
    ],
    "removePrepMember": [
      "groupId",
      "teacherId"
    ],
    "updateTeacherRoles": [
      "teacherId",
      "schoolId",
      "roles"
    ],
    "setTeacherSchoolRole": [
      "teacherId",
      "schoolId",
      "role"
    ],
    "listTeachers": [
      "schoolId"
    ]
  },
  "prep": {
    "listTasks": [
      "schoolId",
      "teacherId",
      "teacher"
    ],
    "getTask": [
      "taskId",
      "password",
      "teacher"
    ],
    "createResourceTask": [
      "input",
      "teacher"
    ],
    "getLinkedResource": [
      "taskId",
      "password",
      "teacher"
    ],
    "updateLinkedResource": [
      "taskId",
      "patch",
      "password",
      "teacher"
    ],
    "addResourceComment": [
      "taskId",
      "input",
      "password",
      "teacher"
    ],
    "deleteResourceComment": [
      "taskId",
      "commentId",
      "password",
      "teacher"
    ],
    "createTask": [
      "schoolId",
      "subjectGroupId",
      "data",
      "createdBy"
    ],
    "updateTask": [
      "taskId",
      "patch"
    ],
    "deleteTask": [
      "taskId"
    ],
    "addWorkflow": [
      "taskId",
      "data"
    ],
    "updateWorkflow": [
      "taskId",
      "workflowId",
      "patch"
    ],
    "deleteWorkflow": [
      "taskId",
      "workflowId"
    ],
    "assignTask": [
      "taskId",
      "workflowId",
      "teacherIds"
    ],
    "updateAssignment": [
      "taskId",
      "assignmentId",
      "status",
      "teacher"
    ],
    "submitAssignment": [
      "taskId",
      "assignmentId",
      "input",
      "teacher"
    ],
    "saveSubmissionAnnotations": [
      "taskId",
      "assignmentId",
      "targetId",
      "strokes",
      "teacher"
    ],
    "addQuestionReference": [
      "questionId",
      "teacherId",
      "studentIds",
      "sourceTaskId",
      "sourceType"
    ],
    "getQuestionReferences": [
      "teacherId"
    ],
    "getUsedQuestionIds": [
      "teacherId"
    ],
    "checkDuplicateQuestion": [
      "stem",
      "teacherId",
      "excludeQuestionId"
    ],
    "mergeQuestions": [
      "targetQuestionId",
      "sourceQuestionId",
      "mergeFields"
    ]
  },
  "question": {
    "getDashboardQuestionCounts": ["teacher", "weekStartIso"],
    "listQuestions": [
      "filter"
    ],
    "listQuestionPage": [
      "filter",
      "page",
      "pageSize",
      "sortKey",
      "teacher",
      "criteria"
    ],
    "getQuestion": [
      "id"
    ],
    "getQuestionsByIds": [
      "ids",
      "teacher"
    ],
    "checkDuplicate": [
      "stem",
      "answer",
      "options",
      "schoolId"
    ],
    "findSimilarQuestionsBatch": [
      "stems",
      "schoolId"
    ],
    "findSimilarQuestions": [
      "stem",
      "schoolId",
      "excludeQuestionId"
    ],
    "createQuestion": [
      "teacherId",
      "schoolId",
      "input"
    ],
    "adaptQuestion": [
      "id",
      "input"
    ],
    "updateQuestion": [
      "id",
      "patch",
      "duplicateDecision"
    ],
    "markSameQuestion": [
      "questionId",
      "otherQuestionId",
      "teacherId"
    ],
    "getSameQuestionKnowledgeSuggestions": [
      "questionId",
      "teacherId"
    ],
    "deleteQuestion": [
      "id"
    ],
    "addRemark": [
      "questionId",
      "content"
    ],
    "updateRemark": [
      "questionId",
      "remarkId",
      "content"
    ],
    "deleteRemark": [
      "questionId",
      "remarkId"
    ],
    "batchImport": [
      "teacherId",
      "schoolId",
      "questions"
    ],
    "incrementUsage": [
      "questionId"
    ]
  },
  "quota": {
    "previewHistoricalResourceReclassification": ["teacher"],
    "reclassifyHistoricalResources": ["token", "teacher"],
    "getQuota": [
      "targetTeacherId",
      "teacher"
    ],
    "updateQuota": [
      "targetTeacherId",
      "patch",
      "teacher"
    ],
    "getCreditSettings": [],
    "updateCreditSettings": [
      "settings",
      "teacher"
    ],
    "grantCredits": [
      "targetTeacherId",
      "amount",
      "teacher"
    ],
    "redeemCredits": [
      "resourceType",
      "credits",
      "teacher"
    ],
    "consumeExamUsage": [
      "teacherId",
      "feature"
    ]
  },
  "reflection": {
    "listByTarget": [
      "targetId"
    ],
    "listByLesson": [
      "lessonCoursewareId"
    ],
    "listByTeacher": [
      "teacherId"
    ],
    "createReflection": [
      "teacherId",
      "schoolId",
      "input"
    ],
    "updateReflection": [
      "id",
      "patch"
    ],
    "deleteReflection": [
      "id"
    ],
    "copyToTarget": [
      "teacherId",
      "schoolId",
      "fromTargetId",
      "toTargetId",
      "toLessonCoursewareId"
    ]
  },
  "school": {
    "listSchools": [],
    "searchSchools": [
      "keyword"
    ],
    "getSchool": [
      "schoolId"
    ],
    "submitSchoolCreationApplication": [
      "input",
      "teacher"
    ],
    "listMySchoolCreationApplications": [
      "teacher"
    ],
    "listPendingSchoolCreationApplications": [
      "teacher"
    ],
    "reviewSchoolCreationApplication": [
      "applicationId",
      "approved",
      "teacher"
    ]
  },
  "schoolBackup": {
    "createBackup": [
      "input"
    ],
    "listBackups": [
      "schoolId"
    ],
    "getBackup": [
      "id"
    ],
    "getChapterTree": [
      "schoolId"
    ],
    "getKnowledgeTree": [
      "schoolId"
    ],
    "updateBackupProperties": [
      "id",
      "patch",
      "teacher"
    ],
    "deleteBackup": [
      "id",
      "teacher"
    ],
    "autoBackupForResource": [
      "schoolId",
      "fromTeacherId",
      "resourceType",
      "resourceId",
      "targetClassIds",
      "backupReason",
      "targetStudentIds"
    ],
    "checkSaveQuestionDuplicates": [
      "backupId",
      "teacher"
    ],
    "saveAsOwnResource": [
      "backupId",
      "teacher",
      "decision"
    ]
  },
  "settings": {
    "listSettings": [
      "schoolId",
      "type"
    ],
    "createSetting": [
      "schoolId",
      "data"
    ],
    "updateSetting": [
      "id",
      "patch"
    ],
    "deleteSetting": [
      "id"
    ],
    "toggleSetting": [
      "id"
    ],
    "batchUpdateSortOrder": [
      "items"
    ],
    "listClassTypes": [
      "schoolId"
    ],
    "createClassType": [
      "schoolId",
      "data"
    ],
    "updateClassType": [
      "id",
      "patch"
    ],
    "deleteClassType": [
      "id"
    ],
    "toggleClassType": [
      "id"
    ],
    "batchUpdateClassTypeSortOrder": [
      "items"
    ],
    "listExamPaperTypes": [
      "schoolId"
    ],
    "createExamPaperType": [
      "schoolId",
      "data"
    ],
    "updateExamPaperType": [
      "id",
      "patch"
    ],
    "deleteExamPaperType": [
      "id"
    ],
    "toggleExamPaperType": [
      "id"
    ],
    "batchUpdateExamPaperTypeSortOrder": [
      "items"
    ],
    "listLectureTypes": [
      "schoolId"
    ],
    "createLectureType": [
      "schoolId",
      "data"
    ],
    "updateLectureType": [
      "id",
      "patch"
    ],
    "deleteLectureType": [
      "id"
    ],
    "toggleLectureType": [
      "id"
    ],
    "batchUpdateLectureTypeSortOrder": [
      "items"
    ]
  },
  "share": {
    "createShare": [
      "params"
    ],
    "getBatchShare": [
      "batchId"
    ],
    "checkDonationCandidates": [
      "teacherId",
      "requests"
    ],
    "donateResources": [
      "teacherId",
      "schoolId",
      "requests"
    ],
    "listPublicDonations": [
      "teacherId"
    ],
    "listDonationStatus": [
      "teacherId"
    ],
    "listDonationContributors": [
      "teacherId"
    ],
    "getDonationPrivileges": [
      "teacherId"
    ],
    "getPlatformDirectoryTree": [
      "type",
      "teacherId"
    ],
    "updateDonationResource": [
      "teacherId",
      "donationId",
      "patch"
    ],
    "createDonationCorrection": [
      "teacherId",
      "input"
    ],
    "listDonationCorrections": [
      "teacherId",
      "donationId"
    ],
    "listCorrectionTodos": [
      "teacherId"
    ],
    "resolveDonationCorrection": [
      "teacherId",
      "correctionId"
    ],
    "listPlatformResourceSettings": [],
    "updatePlatformResourceSettings": [
      "teacherId",
      "settings"
    ],
    "setSubjectModerator": [
      "teacherId",
      "subject",
      "targetTeacherId",
      "enabled"
    ],
    "renameDonationAlbum": [
      "teacherId",
      "subject",
      "albumId",
      "name"
    ],
    "setDonationAlbumPinned": [
      "teacherId",
      "subject",
      "albumId",
      "pinned"
    ],
    "mergeDonationAlbums": [
      "teacherId",
      "subject",
      "sourceAlbumId",
      "targetAlbumId"
    ],
    "setDonationAlbum": [
      "teacherId",
      "subject",
      "donationId",
      "albumId"
    ],
    "updateDonationOrder": [
      "teacherId",
      "subject",
      "donationIds"
    ],
    "deleteDonationAlbum": [
      "teacherId",
      "subject",
      "albumId"
    ],
    "deleteDonationResource": [
      "teacherId",
      "donationId"
    ],
    "listIncomingShares": [
      "teacherId"
    ],
    "listOutgoingShares": [
      "teacherId"
    ],
    "checkShareQuestionDuplicates": [
      "shareId",
      "toTeacherId",
      "toSchoolId"
    ],
    "acceptShare": [
      "shareId",
      "toTeacherId",
      "toSchoolId",
      "decision"
    ],
    "rejectShare": [
      "shareId"
    ],
    "revokeShare": [
      "shareId"
    ]
  },
  "homeworkRecord": {
    "listPinnedKnowledgePointIds": [
      "teacher"
    ],
    "setPinnedKnowledgePointIds": [
      "knowledgePointIds",
      "teacher"
    ],
    "listByStudent": [
      "studentId",
      "teacher"
    ],
    "getAttitudeByStudent": [
      "studentId",
      "homeworkDate",
      "teacher"
    ],
    "listAttitudesByStudent": [
      "studentId",
      "teacher"
    ],
    "getClassOverview": [
      "classId",
      "homeworkDate",
      "teacher"
    ],
    "listClassOverviews": [
      "classId",
      "teacher"
    ],
    "saveClassOverview": [
      "input",
      "teacher"
    ],
    "listMissingByStudent": [
      "studentId",
      "teacher"
    ],
    "setAttitudeKeywords": [
      "input",
      "teacher"
    ],
    "setEvaluation": [
      "input",
      "teacher"
    ],
    "setRecord": [
      "input",
      "teacher"
    ]
  },
  "studentInteraction": {
    "listByStudent": [
      "studentId",
      "teacher"
    ],
    "listByTeacher": [
      "teacherId",
      "teacher"
    ],
    "getHomeworkFollowHighlightEnabled": [
      "teacher"
    ],
    "setHomeworkFollowHighlightEnabled": [
      "enabled",
      "teacher"
    ],
    "listFollowedStudentIds": [
      "teacher"
    ],
    "setStudentFollowed": [
      "studentId",
      "followed",
      "teacher"
    ],
    "listIgnoredStudentIds": [
      "teacher"
    ],
    "setStudentIgnored": [
      "studentId",
      "ignored",
      "teacher"
    ],
    "createInteraction": [
      "teacherId",
      "schoolId",
      "input",
      "teacher"
    ],
    "deleteInteraction": [
      "id",
      "teacher"
    ]
  }
} as const;
