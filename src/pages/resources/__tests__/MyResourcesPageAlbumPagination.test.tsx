import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MyResourcesPage from "@/pages/resources/MyResourcesPage";
import { useAuthStore } from "@/stores/auth";
import { lectureService } from "@/services/lecture";
import { resourceFolderService } from "@/services/resourceFolder";
import type { Lecture, ResourceFilter, ResourceFolder, ResourcePage, Teacher } from "@/types";

vi.mock("@/hooks/useSchoolResourceOptions", () => ({
  useSchoolResourceOptions: () => ({ gradeOptions: [], schoolYearOptions: [], semesterOptions: [], ready: true }),
}));
vi.mock("@/hooks/useQuestionTypeOptions", () => ({ useQuestionTypeOptions: () => ({ options: [], getLabel: (value: string) => value }) }));
vi.mock("@/pages/question-bank/QuestionBankPage", () => ({ default: () => <div>题库</div> }));
vi.mock("@/components/ui/MathHtml", () => ({ MathHtml: ({ children }: { children: string }) => <span>{children}</span> }));
vi.mock("@/components/tree/SearchableTree", () => ({ SearchableTree: () => <div /> }));
vi.mock("@/services/question", () => ({ questionService: { listQuestions: vi.fn().mockResolvedValue([]) } }));
vi.mock("@/services/examPaper", () => ({ examPaperService: { listPaperPage: vi.fn(), listAnswerSheetPapers: vi.fn(), listPapers: vi.fn().mockResolvedValue([]), listPaperRecycleBin: vi.fn().mockResolvedValue([]) } }));
vi.mock("@/services/lecture", () => ({ lectureService: { listLecturePage: vi.fn(), listAnswerSheetPage: vi.fn(), listAnswerSheetLectures: vi.fn(), listLectures: vi.fn().mockResolvedValue([]), listLectureRecycleBin: vi.fn().mockResolvedValue([]) } }));
vi.mock("@/services/courseware", () => ({ coursewareService: { listCoursewarePage: vi.fn().mockResolvedValue({ items: [], total: 0 }), listCoursewares: vi.fn().mockResolvedValue([]), listCoursewareRecycleBin: vi.fn().mockResolvedValue([]) } }));
vi.mock("@/services/material", () => ({ materialService: { listMaterialPage: vi.fn(), listMaterials: vi.fn().mockResolvedValue([]), listMaterialRecycleBin: vi.fn().mockResolvedValue([]) } }));
vi.mock("@/services/lessonCourseware", () => ({ lessonCoursewareService: { listCoursewares: vi.fn().mockResolvedValue([]) } }));
vi.mock("@/services/donation", () => ({ donationService: { listTeacherDonations: vi.fn().mockResolvedValue([]) } }));
vi.mock("@/services/knowledge", () => ({ knowledgeService: { getChapterTree: vi.fn().mockResolvedValue(null), getKnowledgeTree: vi.fn().mockResolvedValue(null), getMethodTree: vi.fn().mockResolvedValue(null), getErrorReasonTree: vi.fn().mockResolvedValue(null) } }));
vi.mock("@/services/basket", () => ({ basketService: { listBaskets: vi.fn().mockResolvedValue([]), getBasket: vi.fn().mockResolvedValue(null) } }));
vi.mock("@/services/class", () => ({ classService: { listAllClasses: vi.fn().mockResolvedValue([]), listAudienceClasses: vi.fn().mockResolvedValue([]), listMyClasses: vi.fn().mockResolvedValue([]), listMyStudents: vi.fn().mockResolvedValue([]), listResourceStudentChoices: vi.fn().mockResolvedValue([]) } }));
vi.mock("@/services/analytics", () => ({ analyticsService: { listUsedDocumentIds: vi.fn().mockResolvedValue([]), listAnswerRecordsByStudents: vi.fn().mockResolvedValue([]), listPendingQuestionAssignments: vi.fn().mockResolvedValue([]) } }));
vi.mock("@/services/reflection", () => ({ reflectionService: { listByTeacher: vi.fn().mockResolvedValue([]) } }));
vi.mock("@/services/resourceFolder", () => ({ resourceFolderService: { listFolders: vi.fn(), updateFolder: vi.fn(), swapFolders: vi.fn(), deleteFolder: vi.fn(), moveResources: vi.fn(), removeResource: vi.fn(), reorderResources: vi.fn(), removeResourceFromAll: vi.fn() } }));
vi.mock("@/services/api", () => ({ uploadFile: vi.fn() }));
vi.mock("@/stores/ui", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));

const timestamp = (index: number) => new Date(Date.UTC(2026, 11, 28, 0, 0, index)).toISOString();
function lecture(id: string, index: number): Lecture {
  return {
    id, teacherId: "teacher-1", schoolId: "school-1", subject: "数学", title: id,
    description: "", chapterIds: [], knowledgePointIds: [], grade: "高一", schoolYear: "2026-2027",
    classIds: [], studentIds: [], sections: [], status: "draft", createdAt: timestamp(index), updatedAt: timestamp(index),
  } as Lecture;
}
const albumDocuments = Array.from({ length: 110 }, (_, index) => lecture(`专辑文档-${index + 1}`, index));
const outerDocuments = Array.from({ length: 25 }, (_, index) => lecture(`外部文档-${index + 1}`, index + 200));
const folder: ResourceFolder = {
  id: "folder-110", teacherId: "teacher-1", schoolId: "school-1", subject: "数学", resourceType: "lecture",
  name: "完整专辑", resourceIds: albumDocuments.map((item) => item.id), pinned: false,
  sortOrder: 0, createdAt: timestamp(0), updatedAt: timestamp(0),
};
const allDocuments = [...outerDocuments, ...albumDocuments];

function page(filter: ResourceFilter, pageNumber: number, pageSize: number): ResourcePage<Lecture> {
  const sorted = [...allDocuments].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  if (filter.albumId) {
    const ids = new Set(folder.resourceIds);
    const items = sorted.filter((item) => ids.has(item.id));
    return { items: items.slice((pageNumber - 1) * pageSize, pageNumber * pageSize), total: items.length, relatedItems: [], directoryCounts: {} };
  }
  const ids = new Set(folder.resourceIds);
  const outer = sorted.filter((item) => !ids.has(item.id));
  const rows: Array<{ album?: ResourceFolder; document?: Lecture }> = [{ album: folder }, ...outer.map((document) => ({ document }))];
  const current = rows.slice((pageNumber - 1) * pageSize, pageNumber * pageSize);
  return {
    items: current.flatMap((item) => item.document ? [item.document] : []), total: rows.length,
    albums: current.flatMap((item) => item.album ? [item.album] : []), albumTotals: { [folder.id]: 110 },
    albumResourceDates: Object.fromEntries(allDocuments.map((item) => [item.id, item.createdAt])),
    relatedItems: [], directoryCounts: {},
  };
}

describe("issue 1850 专辑列表独立分页", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useAuthStore.setState({ teacher: { id: "teacher-1", schoolId: "school-1", subject: "数学" } as Teacher, loading: false, error: null });
    vi.mocked(resourceFolderService.listFolders).mockResolvedValue([folder]);
    vi.mocked(lectureService.listLecturePage).mockImplementation(async (filter, pageNumber, pageSize) => page(filter, pageNumber, pageSize));
  });

  it("外层专辑只占一项，110 个成员可在专辑内完整翻页", async () => {
    render(<MemoryRouter><MyResourcesPage initialTab="lecture" /></MemoryRouter>);
    expect(await screen.findByRole("group", { name: "专辑：完整专辑" })).toHaveTextContent("110 个文档");
    expect(screen.getAllByText("显示 1-20 项，共 26 项")).toHaveLength(2);
    expect(screen.getAllByText(/外部文档-/)).toHaveLength(19);
    expect(screen.queryByText(/专辑文档-/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "完整专辑" }));
    expect(await screen.findByText("专辑文档-110")).toBeInTheDocument();
    expect(screen.getAllByText(/专辑文档-/)).toHaveLength(20);
    expect(screen.getAllByText("显示 1-20 项，共 110 项")).toHaveLength(2);
    await waitFor(() => expect(lectureService.listLecturePage).toHaveBeenLastCalledWith(
      expect.objectContaining({ albumId: "folder-110" }), 1, 20, "updated",
    ));

    const lastPageButtons = screen.getAllByRole("button", { name: "6" });
    fireEvent.click(lastPageButtons[0]);
    await waitFor(() => expect(lectureService.listLecturePage).toHaveBeenLastCalledWith(
      expect.objectContaining({ albumId: "folder-110" }), 6, 20, "updated",
    ));
    expect(await screen.findByText("专辑文档-10")).toBeInTheDocument();
    expect(screen.getAllByText(/专辑文档-/)).toHaveLength(10);
    expect(screen.getAllByText("显示 101-110 项，共 110 项")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "返回资源列表" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "返回资源列表" })).not.toBeInTheDocument());
    expect(await screen.findByText("外部文档-25")).toBeInTheDocument();
    expect(screen.getAllByText(/外部文档-/)).toHaveLength(19);
    expect(screen.getByRole("group", { name: "专辑：完整专辑" })).toHaveTextContent("110 个文档");
  });
});
