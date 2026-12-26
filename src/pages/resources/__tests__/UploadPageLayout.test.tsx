import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UploadPage } from "@/pages/resources/UploadPage";
import { useAuthStore } from "@/stores/auth";
import { uploadFile } from "@/services/api";
import { lectureService } from "@/services/lecture";
import { uploadDuplicateService } from "@/services/uploadDuplicate";
import type { Teacher, TreeNode } from "@/types";

vi.mock("@/hooks/useSchoolResourceOptions", () => ({
  useSchoolResourceOptions: () => ({
    gradeOptions: [{ value: "高一", label: "高一" }],
    schoolYearOptions: [{ value: "2026-2027", label: "2026-2027" }],
    semesterOptions: [{ value: "上学期", label: "上学期" }],
    defaultGrade: "高一",
    defaultSchoolYear: "2026-2027",
    defaultSemester: "上学期",
  }),
}));

vi.mock("@/hooks/useDocumentTypeOptions", () => ({
  useDocumentTypeOptions: () => ({
    examPaperTypeOptions: [{ value: "exam", label: "考试试卷" }],
    lectureTypeOptions: [{ value: "lecture", label: "未分类讲义" }],
    defaultExamPaperTypeId: "exam",
    defaultLectureTypeId: "lecture",
    ready: true,
  }),
}));

vi.mock("@/hooks/useQuestionMetadataOptions", () => ({
  useQuestionMetadataOptions: () => ({
    sourceOptions: [{ value: "textbook", label: "教材真题" }],
    categoryOptions: [{ value: "classic", label: "典型题" }],
    defaultSource: "textbook",
    defaultCategory: "classic",
    ready: true,
  }),
}));

vi.mock("@/hooks/useQuestionTypeOptions", () => ({
  useQuestionTypeOptions: () => ({ getLabel: (value: string) => value }),
}));

vi.mock("@/components/tree/SearchableTree", () => ({
  SearchableTree: ({ title }: { title: string }) => <div>{title}</div>,
}));

const emptyTree: TreeNode = {
  id: "root",
  name: "全部",
  type: "chapter",
  count: 0,
  children: [],
};

vi.mock("@/services/knowledge", () => ({
  knowledgeService: {
    getChapterTree: vi.fn(async () => emptyTree),
    getKnowledgeTree: vi.fn(async () => ({ ...emptyTree, type: "knowledge" })),
  },
}));

vi.mock("@/services/share", () => ({
  shareService: {
    listIncomingShares: vi.fn(async () => []),
    checkShareQuestionDuplicates: vi.fn(async () => []),
  },
}));

vi.mock("@/services/api", () => ({
  uploadFile: vi.fn(),
}));

vi.mock("@/services/lecture", () => ({
  lectureService: {
    listLectures: vi.fn(async () => []),
    createLecture: vi.fn(),
  },
}));

vi.mock("@/services/uploadDuplicate", () => ({
  uploadDuplicateService: { checkUploadDuplicates: vi.fn() },
}));

vi.mock("@/stores/ui", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  },
}));

const emptyDuplicateResult = {
  nameThreshold: 0.8,
  sizeThreshold: 0.9,
  visibleMatches: [],
  collapsedMatches: [],
  matches: [],
};

function renderPage(type: string) {
  return render(
    <MemoryRouter initialEntries={[`/resources/upload?type=${type}`]}>
      <UploadPage />
    </MemoryRouter>,
  );
}

describe("UploadPage public attributes layout", () => {
  beforeEach(() => {
    vi.mocked(uploadFile).mockReset();
    vi.mocked(lectureService.listLectures).mockReset().mockResolvedValue([]);
    vi.mocked(lectureService.createLecture).mockReset();
    vi.mocked(uploadDuplicateService.checkUploadDuplicates).mockReset().mockResolvedValue(emptyDuplicateResult);
    useAuthStore.setState({
      teacher: {
        id: "teacher-1",
        schoolId: "school-1",
        subject: "数学",
        role: "teacher",
        affiliations: [],
      } as Teacher,
      loading: false,
      error: null,
    });
  });

  it("keeps all lecture public attributes in one six-column desktop grid", () => {
    renderPage("lecture");

    const grid = screen.getByRole("group", { name: "公共属性" });
    expect(grid).toHaveClass("grid", "md:grid-cols-3", "xl:grid-cols-6");

    for (const label of ["年级", "学年", "学期", "讲义类型", "来源", "题类"]) {
      expect(within(grid).getByLabelText(label)).toBeInTheDocument();
    }
  });

  it.each(["lecture", "examPaper"])("only exposes the chapter catalog for %s uploads", async (type) => {
    renderPage(type);

    expect(await screen.findByText("章节课目录")).toBeInTheDocument();
    expect(screen.queryByText("知识点目录")).not.toBeInTheDocument();
  });

  it("keeps the knowledge catalog for non-document uploads", async () => {
    renderPage("courseware");

    expect(await screen.findByText("章节课目录")).toBeInTheDocument();
    expect(screen.getByText("知识点目录")).toBeInTheDocument();
  });

  it("keeps the courseware type with the common attributes in one row", () => {
    renderPage("courseware");

    const grid = screen.getByRole("group", { name: "公共属性" });
    expect(grid).toHaveClass("grid", "md:grid-cols-2", "lg:grid-cols-4");

    for (const label of ["年级", "学年", "学期", "课件类型（默认）"]) {
      expect(within(grid).getByLabelText(label)).toBeInTheDocument();
    }
  });

  it("offers webpage, PDF and video categories and infers them for uploaded materials", async () => {
    const user = userEvent.setup();
    const { container } = renderPage("material");
    const defaultType = screen.getByLabelText("素材类型（默认）");
    expect(within(defaultType).getByRole("option", { name: "网页" })).toBeInTheDocument();
    expect(within(defaultType).getByRole("option", { name: "PDF" })).toBeInTheDocument();
    expect(within(defaultType).getByRole("option", { name: "视频" })).toBeInTheDocument();

    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');
    expect(fileInput).not.toBeNull();
    await user.upload(fileInput!, [
      new File(["<p>动画</p>"], "animation.html", { type: "text/html" }),
      new File(["pdf"], "reference.pdf", { type: "application/pdf" }),
      new File(["video"], "recording.mp4", { type: "video/mp4" }),
    ]);
    const types = screen.getAllByLabelText("素材类型");
    expect(types).toHaveLength(3);
    expect(types[0]).toHaveValue("webpage");
    expect(types[1]).toHaveValue("pdf");
    expect(types[2]).toHaveValue("video");
  });

  it("uploads documents for a personal identity using the personal resource scope", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({
      teacher: {
        id: "teacher-1",
        schoolId: null,
        subject: "数学",
        role: "teacher",
        affiliations: [{
          id: "aff-personal",
          schoolId: null,
          subject: "数学",
          status: "active",
          isCurrent: true,
        }],
        currentAffiliationId: "aff-personal",
      } as Teacher,
      loading: false,
      error: null,
    });
    vi.mocked(uploadFile).mockResolvedValue({
      id: "file-personal",
      ownerId: "teacher-1",
      schoolId: null,
      originalName: "个人讲义.pdf",
      mimeType: "application/pdf",
      size: 8,
      createdAt: "2026-09-28T00:00:00.000Z",
      url: "/api/files/file-personal",
    });
    vi.mocked(lectureService.createLecture).mockResolvedValue({
      id: "lecture-personal",
      teacherId: "teacher-1",
      schoolId: "personal-directory:teacher-1",
      title: "个人讲义",
      chapterIds: [],
      knowledgePointIds: [],
      grade: "高一",
      schoolYear: "2026-2027",
      semester: "上学期",
      classIds: [],
      studentIds: [],
      sections: [],
      version: 1,
      status: "draft",
      originalFileUrl: "/api/files/file-personal",
      originalFileName: "个人讲义.pdf",
      originalFileType: "pdf",
      originalFileSize: 8,
      createdAt: "2026-09-28T00:00:00.000Z",
      updatedAt: "2026-09-28T00:00:00.000Z",
    });

    const { container } = renderPage("lecture");
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input).not.toBeNull();
    await user.upload(input!, new File(["personal"], "个人讲义.pdf", { type: "application/pdf" }));
    await user.click(screen.getByRole("button", { name: "上传 1 个文件" }));

    await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(1));
    // 查重改由服务端统一判定，前端不再拉取全量资源列表。
    expect(lectureService.listLectures).not.toHaveBeenCalled();
    expect(uploadDuplicateService.checkUploadDuplicates).toHaveBeenCalledWith({
      resourceType: "lecture",
      fileName: "个人讲义.pdf",
      fileSize: 8,
    });
    expect(lectureService.createLecture).toHaveBeenCalledWith(
      "teacher-1",
      "personal-directory:teacher-1",
      expect.objectContaining({
        title: "个人讲义",
        originalFileUrl: "/api/files/file-personal",
      }),
    );
  });

  it("reviews a similar existing file before uploading and can discard the incoming file", async () => {
    const user = userEvent.setup();
    vi.mocked(uploadDuplicateService.checkUploadDuplicates).mockResolvedValue({
      nameThreshold: 0.8,
      sizeThreshold: 0.9,
      visibleMatches: [],
      collapsedMatches: [],
      matches: [{
        candidate: {
          id: "lecture-existing",
          resourceType: "lecture",
          title: "函数专题讲义",
          fileName: "函数专题讲义.docx",
          description: "资源库中的版本",
          fileSize: 1024,
          fileUrl: "/api/files/existing",
        },
        nameSimilarity: 1,
        sizeSimilarity: 1,
        similarity: 1,
      }],
    });

    const { container } = renderPage("lecture");
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input).not.toBeNull();
    await user.upload(input!, new File(["incoming"], "函数专题讲义.pdf", { type: "application/pdf" }));
    await user.click(screen.getByRole("button", { name: "上传 1 个文件" }));

    expect(await screen.findByText("发现同名或相似文件")).toBeInTheDocument();
    expect(screen.getByText("资源库中的版本")).toBeInTheDocument();
    expect(uploadDuplicateService.checkUploadDuplicates).toHaveBeenCalledWith({
      resourceType: "lecture",
      fileName: "函数专题讲义.pdf",
      fileSize: 8,
    });
    expect(uploadFile).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "放弃该文件" }));
    await user.click(screen.getByRole("button", { name: "继续处理上传" }));

    expect(uploadFile).not.toHaveBeenCalled();
    expect(screen.queryByText("发现同名或相似文件")).not.toBeInTheDocument();
  });

  it("uploads without prompting when the server reports no similar files", async () => {
    const user = userEvent.setup();
    vi.mocked(uploadFile).mockResolvedValue({
      id: "file-1",
      ownerId: "teacher-1",
      schoolId: "school-1",
      originalName: "函数专题讲义.pdf",
      mimeType: "application/pdf",
      size: 8,
      createdAt: "2026-09-28T00:00:00.000Z",
      url: "/api/files/file-1",
    });
    vi.mocked(lectureService.createLecture).mockResolvedValue({
      id: "lecture-1",
      teacherId: "teacher-1",
      schoolId: "school-1",
      title: "函数专题讲义",
      chapterIds: [],
      knowledgePointIds: [],
      grade: "高一",
      schoolYear: "2026-2027",
      semester: "上学期",
      classIds: [],
      studentIds: [],
      sections: [],
      version: 1,
      status: "draft",
      createdAt: "2026-09-28T00:00:00.000Z",
      updatedAt: "2026-09-28T00:00:00.000Z",
    });

    const { container } = renderPage("lecture");
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    await user.upload(input!, new File(["incoming"], "函数专题讲义.pdf", { type: "application/pdf" }));
    await user.click(screen.getByRole("button", { name: "上传 1 个文件" }));

    await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("发现同名或相似文件")).not.toBeInTheDocument();
  });
});
