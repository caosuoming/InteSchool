import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FileText } from "lucide-react";
import {
  BasketMaterialListItem,
  DocumentResourceGroup,
  LinkedResourceRow,
  OriginalFileRow,
  QuestionListItem,
  ResourceCard,
} from "@/pages/resources/MyResourcesPage";
import { documentResourceUsageSummary, isIssuedUnusedDocumentResource } from "@/lib/document-resource-usage";
import type { AnyClass, Material, Question } from "@/types";

vi.mock("@/components/ui/MathHtml", () => ({
  MathHtml: ({ children, className }: { children: string; className?: string }) => (
    <span className={className}>{children}</span>
  ),
}));
vi.mock("@/pages/question-bank/QuestionBankPage", () => ({
  default: () => <div>题库</div>,
}));

describe("isIssuedUnusedDocumentResource", () => {
  it("matches documents with an audience and no answer records", () => {
    expect(isIssuedUnusedDocumentResource(
      { id: "paper-pending", classIds: ["class-1"], studentIds: [] },
      new Set(),
    )).toBe(true);
  });

  it("excludes documents that have already been used", () => {
    expect(isIssuedUnusedDocumentResource(
      { id: "paper-used", classIds: ["class-1"], studentIds: [] },
      new Set(["paper-used"]),
    )).toBe(false);
  });

  it("excludes documents that have not been issued to anyone", () => {
    expect(isIssuedUnusedDocumentResource(
      { id: "paper-unassigned", classIds: [], studentIds: [] },
      new Set(),
    )).toBe(false);
  });

  it("supports legacy direct-student audiences", () => {
    expect(isIssuedUnusedDocumentResource(
      { id: "lecture-legacy", classIds: [], studentIds: ["student-1"] },
      new Set(),
    )).toBe(true);
  });
});

describe("documentResourceUsageSummary", () => {
  const classes: AnyClass[] = [
    {
      id: "class-1",
      type: "school",
      schoolId: "school-1",
      name: "高一（1）班",
      grade: "高一",
      studentCount: 40,
      createdBy: "teacher-1",
      createdAt: "2026-08-01T00:00:00.000Z",
    },
    {
      id: "class-2",
      type: "school",
      schoolId: "school-1",
      name: "高一（2）班",
      grade: "高一",
      studentCount: 42,
      createdBy: "teacher-1",
      createdAt: "2026-08-01T00:00:00.000Z",
    },
  ];

  it("shows named applicable classes and unused state", () => {
    expect(documentResourceUsageSummary(
      { id: "paper-1", classIds: ["class-1", "class-2"] },
      classes,
      new Set(),
    )).toBe("适用对象：高一（1）班、高一（2）班 · 未用");
  });

  it("marks a document as used once answer status exists", () => {
    expect(documentResourceUsageSummary(
      { id: "lecture-1", classIds: ["class-1"] },
      classes,
      new Set(["lecture-1"]),
    )).toBe("适用对象：高一（1）班 · 已用");
  });

  it("still shows usage state before an applicable audience is selected", () => {
    expect(documentResourceUsageSummary(
      { id: "paper-1", classIds: [] },
      classes,
      new Set(["paper-1"]),
    )).toBe("已用");
    expect(documentResourceUsageSummary(
      { id: "paper-2", classIds: [] },
      classes,
      new Set(),
    )).toBe("未用");
  });

  it("falls back to a class count when old class metadata is unavailable", () => {
    expect(documentResourceUsageSummary(
      { id: "paper-1", classIds: ["deleted-class"] },
      classes,
      new Set(),
    )).toBe("适用对象：1 个班级 · 未用");
  });
});

describe("DocumentResourceGroup", () => {
  it("wraps related resources without a source label or category header", () => {
    render(
      <DocumentResourceGroup>
        <div>主资源卡片</div>
        <div>原稿行</div>
        <div>课件行</div>
      </DocumentResourceGroup>,
    );

    const group = screen.getByTestId("document-resource-group");
    expect(group).toHaveClass("border", "rounded-xl");
    expect(within(group).queryByText("同源文档")).not.toBeInTheDocument();
    expect(within(group).queryByText("拆解稿")).not.toBeInTheDocument();
    expect(within(group).getByText("主资源卡片")).toBeInTheDocument();
    expect(within(group).getByText("原稿行")).toBeInTheDocument();
    expect(within(group).getByText("课件行")).toBeInTheDocument();
  });
});

const question: Question = {
  id: "question-1",
  teacherId: "teacher-1",
  schoolId: "school-1",
  type: "short",
  stem: "第一段题干需要完整显示。\n\n第二段题干也必须保持原有段落。",
  answer: "答案",
  analysis: "解析",
  chapterIds: [],
  knowledgePointIds: [],
  difficulty: 3,
  recommendation: 3,
  usageCount: 0,
  remark: "",
  isShared: false,
  createdAt: "2026-07-30T00:00:00.000Z",
  updatedAt: "2026-07-30T00:00:00.000Z",
};

describe("QuestionListItem", () => {
  it("shows the complete question stem and preserves paragraph breaks while collapsed", () => {
    render(
      <QuestionListItem
        question={question}
        expanded={false}
        onToggle={vi.fn()}
        onShare={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    const stem = screen.getByText((_, element) => (
      element?.tagName === "SPAN" && element.textContent === question.stem
    ));
    expect(stem).not.toHaveClass("line-clamp-2");
    expect(stem).toHaveClass("whitespace-pre-wrap");
  });

  it("lays out short text choices on one row and image choices on two columns", () => {
    const { rerender } = render(
      <QuestionListItem
        question={{ ...question, type: "single", options: ["1", "2", "3", "4"] }}
        expanded
        onToggle={vi.fn()}
        onShare={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(screen.getByTestId(`resource-question-options-${question.id}`)).toHaveClass(
      "grid",
      "grid-cols-4",
      "gap-x-4",
    );

    rerender(
      <QuestionListItem
        question={{
          ...question,
          type: "single",
          options: [
            '<img src="/a.png" alt="A" />',
            '<img src="/b.png" alt="B" />',
            '<img src="/c.png" alt="C" />',
            '<img src="/d.png" alt="D" />',
          ],
        }}
        expanded
        onToggle={vi.fn()}
        onShare={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(screen.getByTestId(`resource-question-options-${question.id}`)).toHaveClass("grid-cols-2");
  });
});

describe("OriginalFileRow", () => {
  it("keeps a decomposed resource's original file on one compact row with only view and download actions", () => {
    const onView = vi.fn();

    render(
      <OriginalFileRow
        fileUrl="/api/files/original.docx"
        fileName="期末数学试卷.docx"
        icon={FileText}
        onView={onView}
      />,
    );

    expect(screen.getByText("原稿：")).toBeInTheDocument();
    expect(screen.getByText("期末数学试卷.docx")).toBeInTheDocument();
    expect(screen.getByText("期末数学试卷.docx").closest("div")).toHaveClass("ml-4");
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["查看", "下载"]);
    expect(screen.queryByText("原稿备份")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "查看" }));
    expect(onView).toHaveBeenCalledOnce();
  });
});

describe("LinkedResourceRow", () => {
  it("labels and opens a generated courseware link", () => {
    const onView = vi.fn();

    render(
      <LinkedResourceRow
        label="课件"
        title="函数单元测验（上课课件）"
        icon={FileText}
        onView={onView}
      />,
    );

    expect(screen.getByText("课件：")).toBeInTheDocument();
    expect(screen.getByText("函数单元测验（上课课件）")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", {
      name: "查看课件：函数单元测验（上课课件）",
    }));
    expect(onView).toHaveBeenCalledOnce();
  });
});

describe("ResourceCard", () => {
  beforeEach(() => {
    localStorage.removeItem("document-resource-action-prefs");
  });

  it("renders document actions beside the title without triggering the card action", () => {
    const onClick = vi.fn();
    const onDownload = vi.fn();
    const onExtract = vi.fn();

    render(
      <ResourceCard
        title="待拆解试卷"
        titleActions={(
          <>
            <button type="button" onClick={onDownload}>下载</button>
            <button type="button" onClick={onExtract}>文档拆解</button>
          </>
        )}
        meta={[]}
        updatedAt="2026-07-30T00:00:00.000Z"
        onClick={onClick}
      />,
    );

    const titleRow = screen.getByTestId("resource-card-title-row");
    const titleActions = screen.getByTestId("resource-card-title-actions");
    const downloadButton = screen.getByRole("button", { name: "下载" });
    const extractButton = screen.getByRole("button", { name: "文档拆解" });

    expect(titleRow).toContainElement(titleActions);
    expect(titleActions).toContainElement(downloadButton);
    expect(titleActions).toContainElement(extractButton);

    fireEvent.click(downloadButton);
    fireEvent.click(extractButton);

    expect(onDownload).toHaveBeenCalledOnce();
    expect(onExtract).toHaveBeenCalledOnce();
    expect(onClick).not.toHaveBeenCalled();
  });

  it("shows linked chapter lessons directly below the document title and hides empty labels", () => {
    const { rerender } = render(
      <ResourceCard
        title="函数单元试卷"
        chapterNames={["函数概念", "函数的单调性"]}
        knowledgeNames={["单调性", "奇偶性"]}
        remark="复习用"
        meta={[]}
        updatedAt="2026-07-30T00:00:00.000Z"
      />,
    );

    const chapterLabel = screen.getByTestId("resource-card-chapters");
    expect(chapterLabel).toHaveTextContent("章节课：函数概念、函数的单调性");
    expect(chapterLabel).toHaveAttribute("title", "函数概念、函数的单调性");
    expect(screen.getByTestId("resource-card-title-row").compareDocumentPosition(chapterLabel)
      & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(chapterLabel.nextElementSibling).toBe(screen.getByTestId("resource-card-knowledge"));

    const knowledgeLabel = screen.getByTestId("resource-card-knowledge");
    expect(knowledgeLabel).toHaveTextContent("知识点：单调性、奇偶性");
    expect(knowledgeLabel).toHaveAttribute("title", "单调性、奇偶性");
    expect(knowledgeLabel.nextElementSibling).toBe(screen.getByTestId("resource-card-remark"));

    rerender(<ResourceCard title="函数单元试卷" chapterNames={[]} knowledgeNames={[]} meta={[]}
      updatedAt="2026-07-30T00:00:00.000Z" />);
    expect(screen.queryByTestId("resource-card-chapters")).not.toBeInTheDocument();
    expect(screen.queryByTestId("resource-card-knowledge")).not.toBeInTheDocument();
  });

  it("shows all missing annotation counts immediately below the document title", () => {
    render(<ResourceCard title="函数单元试卷" meta={[]} updatedAt="2026-07-30T00:00:00.000Z"
      annotationSummary={{ totalQuestions: 5, missingChapterCount: 2, missingKnowledgePointCount: 3, missingThoughtMethodCount: 4 }} />);
    const summary = screen.getByLabelText("题目属性缺失统计");
    expect(screen.getByTestId("resource-card-title-row").nextElementSibling).toContainElement(summary);
    expect(summary).toHaveTextContent("无章节课 2 题");
    expect(summary).toHaveTextContent("无知识点 3 题");
    expect(summary).toHaveTextContent("无思想方法 4 题");
  });

  it("renders a document format marker before the resource title", () => {
    render(
      <ResourceCard
        title="函数讲义"
        titleIcon={<span aria-label="PDF 文档">PDF</span>}
        meta={[]}
        updatedAt="2026-07-30T00:00:00.000Z"
      />,
    );

    const title = screen.getByTestId("resource-card-title");
    const format = screen.getByLabelText("PDF 文档");
    expect(title.firstElementChild).toBe(format);
    expect(title).toHaveTextContent("PDF函数讲义");
  });

  it("shows compact lecture actions directly and keeps conversion in the action area", () => {
    const onConvertToExamPaper = vi.fn();

    render(
      <ResourceCard
        title="函数讲义"
        meta={[]}
        updatedAt="2026-07-30T00:00:00.000Z"
        onClick={vi.fn()}
        onShare={vi.fn()}
        onDelete={vi.fn()}
        onConvertToExamPaper={onConvertToExamPaper}
        alwaysShowActions
        compactActions
      />,
    );

    const actionArea = screen.getByTestId("resource-card-actions");
    const convertButton = screen.getByTitle("转试卷");

    expect(actionArea).toHaveClass("opacity-100", "gap-0.5");
    expect(actionArea).not.toHaveClass("opacity-0");
    expect(convertButton).toHaveClass("p-1");
    expect(actionArea).toContainElement(convertButton);

    fireEvent.click(convertButton);
    expect(onConvertToExamPaper).toHaveBeenCalledOnce();
  });

  it("renames a document inline from the always-visible action area", async () => {
    const onRename = vi.fn().mockResolvedValue(undefined);

    render(
      <ResourceCard
        title="原试卷名称"
        meta={[{ label: "类型", value: "月考" }]}
        updatedAt="2026-07-30T00:00:00.000Z"
        onRename={onRename}
        alwaysShowActions
      />,
    );

    const actionArea = screen.getByTestId("resource-card-actions");
    expect(actionArea).toHaveClass("opacity-100");

    fireEvent.click(screen.getByRole("button", { name: "修改名称：原试卷名称" }));
    const input = screen.getByRole("textbox", { name: "修改文档名称：原试卷名称" });
    fireEvent.change(input, { target: { value: "  新试卷名称  " } });
    fireEvent.click(screen.getByRole("button", { name: "保存名称" }));

    await waitFor(() => expect(onRename).toHaveBeenCalledWith("新试卷名称"));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "修改文档名称：原试卷名称" })).not.toBeInTheDocument());
  });

  it("opens document properties instead of inline rename and shows the remark below the title", () => {
    const onEditProperties = vi.fn();

    render(
      <ResourceCard
        title="函数单元测试卷"
        remark="用于第二次月考复习"
        meta={[]}
        updatedAt="2026-07-30T00:00:00.000Z"
        onEditProperties={onEditProperties}
        configurableActions
        alwaysShowActions
      />,
    );

    expect(screen.getByTestId("resource-card-remark")).toHaveTextContent("备注：用于第二次月考复习");
    expect(screen.queryByRole("button", { name: "修改名称：函数单元测试卷" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "修改属性：函数单元测试卷" }));
    expect(onEditProperties).toHaveBeenCalledOnce();
  });

  it("shows the selected student question status on its own line below usage", () => {
    const { rerender } = render(
      <ResourceCard
        title="函数单元测试卷"
        description="适用对象：高一一班 · 未用"
        studentProgress="做过 1 题 · 待做 2 题 · 未做 3 题"
        meta={[]}
        updatedAt="2026-07-30T00:00:00.000Z"
      />,
    );
    const progress = screen.getByTestId("resource-card-student-progress");
    expect(progress).toHaveTextContent("做过 1 题 · 待做 2 题 · 未做 3 题");
    expect(progress.previousElementSibling).toHaveTextContent("适用对象：高一一班 · 未用");
    expect(progress.previousElementSibling).not.toHaveTextContent("待做 2 题");

    rerender(
      <ResourceCard title="函数单元测试卷" description="未用" meta={[]} updatedAt="2026-07-30T00:00:00.000Z" />,
    );
    expect(screen.queryByTestId("resource-card-student-progress")).not.toBeInTheDocument();
  });

  it("renders document metadata below the main row at full card width", () => {
    render(
      <ResourceCard
        title="函数试卷"
        meta={[
          { label: "类型", value: "周练" },
          { label: "题目", value: "20 题" },
        ]}
        updatedAt="2026-07-30T00:00:00.000Z"
        onClick={vi.fn()}
        onDelete={vi.fn()}
        alwaysShowActions
      />,
    );

    const mainRow = screen.getByTestId("resource-card-main-row");
    const details = screen.getByTestId("resource-card-details");

    expect(details).toHaveClass("w-full");
    expect(mainRow).not.toContainElement(details);
    expect(mainRow.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(details).toHaveTextContent("类型：周练");
    expect(details).toHaveTextContent("题目：20 题");
  });

  it("hides document metadata and exposes it from the document title", () => {
    render(
      <ResourceCard
        title="函数单元测试卷"
        meta={[
          { label: "类型", value: "周练" },
          { label: "题目", value: "20 题" },
        ]}
        updatedAt="2026-07-30T00:00:00.000Z"
        detailsPresentation="titleTooltip"
      />,
    );

    expect(screen.queryByTestId("resource-card-details")).not.toBeInTheDocument();
    expect(screen.getByTestId("resource-card-title")).toHaveAttribute(
      "title",
      expect.stringContaining("类型：周练\n题目：20 题\n更新："),
    );
  });

  it("moves secondary document actions into a menu and persists pinning across cards", async () => {
    const onShareFirst = vi.fn();
    const onShareSecond = vi.fn();

    render(
      <>
        <ResourceCard
          title="第一份试卷"
          meta={[]}
          updatedAt="2026-07-30T00:00:00.000Z"
          onClick={vi.fn()}
          onRename={vi.fn()}
          onShare={onShareFirst}
          configurableActions
          alwaysShowActions
        />
        <ResourceCard
          title="第二份试卷"
          meta={[]}
          updatedAt="2026-07-30T00:00:00.000Z"
          onClick={vi.fn()}
          onRename={vi.fn()}
          onShare={onShareSecond}
          configurableActions
          alwaysShowActions
        />
      </>,
    );

    expect(screen.queryByRole("button", { name: "分享" })).not.toBeInTheDocument();
    const actionBars = screen.getAllByTestId("configurable-resource-actions");
    fireEvent.click(within(actionBars[0]).getByRole("button", { name: "更多操作" }));
    expect(screen.getByRole("menuitem", { name: "分享" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "直接显示：分享" }));
    await waitFor(() => expect(screen.getAllByRole("button", { name: "分享" })).toHaveLength(2));

    fireEvent.click(screen.getAllByRole("button", { name: "分享" })[0]);
    expect(onShareFirst).toHaveBeenCalledOnce();
    expect(onShareSecond).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem("document-resource-action-prefs") || "{}").collapsed)
      .not.toContain("share");
  });

  it("provides separate school and personal courseware actions for documents", () => {
    const toSchool = vi.fn();
    const toPersonal = vi.fn();
    render(<ResourceCard
      title="专题讲义"
      meta={[]}
      updatedAt="2026-07-30T00:00:00.000Z"
      onAddToLesson={toSchool}
      onAddToPersonalLesson={toPersonal}
      lessonActionLabel="添加到学校课件"
      showAddToLesson
      configurableActions
      alwaysShowActions
    />);
    fireEvent.click(screen.getByRole("button", { name: "添加到学校课件" }));
    fireEvent.click(screen.getByRole("button", { name: "添加到个人上课" }));
    expect(toSchool).toHaveBeenCalledOnce();
    expect(toPersonal).toHaveBeenCalledOnce();
  });

  it("allows direct document actions to be reordered", async () => {
    render(
      <ResourceCard
        title="函数讲义"
        meta={[]}
        updatedAt="2026-07-30T00:00:00.000Z"
        onClick={vi.fn()}
        onRename={vi.fn()}
        onAddToLesson={vi.fn()}
        showAddToLesson
        configurableActions
        alwaysShowActions
      />,
    );

    const actionBar = screen.getByTestId("configurable-resource-actions");
    expect(within(actionBar).getAllByRole("button").map((button) => button.getAttribute("aria-label")))
      .toEqual(["查看/编辑", "修改名称：函数讲义", "添加到上课", "更多操作"]);

    fireEvent.click(within(actionBar).getByRole("button", { name: "更多操作" }));
    fireEvent.click(screen.getByRole("button", { name: "自定义按钮与顺序" }));
    fireEvent.click(screen.getByRole("button", { name: "前移：添加到上课" }));
    fireEvent.click(screen.getByRole("button", { name: "关闭自定义操作" }));

    await waitFor(() => {
      expect(within(actionBar).getAllByRole("button").map((button) => button.getAttribute("aria-label")))
        .toEqual(["查看/编辑", "添加到上课", "修改名称：函数讲义", "更多操作"]);
    });
  });

  it("places prominent PPT push actions below the resource details", () => {
    render(
      <ResourceCard
        title="数列课件"
        meta={[{ label: "类型", value: "PPT" }]}
        updatedAt="2026-07-30T00:00:00.000Z"
        primaryActions={(
          <>
            <button type="button">推送到我的上课（二次编辑）</button>
            <button type="button">直接推送我要上课（PPT上课）</button>
          </>
        )}
        onClick={vi.fn()}
        onShare={vi.fn()}
        onDelete={vi.fn()}
        alwaysShowActions
      />,
    );

    const primaryActions = screen.getByTestId("resource-card-primary-actions");
    const mainRow = screen.getByTestId("resource-card-main-row");
    const iconActions = screen.getByTestId("resource-card-actions");
    const editableButton = screen.getByRole("button", { name: "推送到我的上课（二次编辑）" });

    expect(primaryActions).toHaveClass("mt-3", "justify-end", "border-t", "pt-3");
    expect(mainRow.compareDocumentPosition(primaryActions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(primaryActions).toContainElement(editableButton);
    expect(primaryActions).toContainElement(screen.getByRole("button", { name: "直接推送我要上课（PPT上课）" }));
    expect(iconActions).not.toContainElement(editableButton);
  });
});

const knowledgeMaterial: Material = {
  id: "material-knowledge-1",
  teacherId: "teacher-1",
  schoolId: "school-1",
  title: "二次函数知识块",
  chapterIds: [],
  knowledgePointIds: [],
  grade: "高一",
  schoolYear: "2026-2027",
  semester: "上学期",
  type: "knowledgeBlock",
  content: "第一行知识。\n第二行知识。\n第三行知识。\n第四行知识必须在完整预览中可见。",
  tags: [],
  createdAt: "2026-07-30T00:00:00.000Z",
  updatedAt: "2026-07-30T00:00:00.000Z",
};

const imageMaterial: Material = {
  ...knowledgeMaterial,
  id: "material-image-1",
  title: "函数图像",
  type: "image",
  content: "函数图像.png",
  fileUrl: "/api/files/function-image",
};

const audioMaterial: Material = {
  ...knowledgeMaterial,
  id: "material-audio-1",
  title: "函数讲解音频",
  type: "audio",
  content: "函数讲解.mp3",
  fileUrl: "/api/files/function-audio.mp3",
};

const videoMaterial: Material = {
  ...knowledgeMaterial,
  id: "material-video-1",
  title: "函数讲解视频",
  type: "video",
  content: "函数讲解.mp4",
  fileUrl: "/api/files/function-video.mp4",
};

describe("material previews", () => {
  it("expands a knowledge block inline in the material library without opening a modal", () => {
    render(
      <ResourceCard
        title={knowledgeMaterial.title}
        meta={[]}
        content={knowledgeMaterial.content}
        updatedAt={knowledgeMaterial.updatedAt}
        type={knowledgeMaterial.type}
      />,
    );

    const summary = screen.getByRole("button", { name: `展开知识块：${knowledgeMaterial.title}` });
    expect(summary).toHaveAttribute("aria-expanded", "false");
    expect(summary.querySelector(".line-clamp-3")).not.toBeNull();

    fireEvent.click(summary);
    const expanded = screen.getByRole("button", { name: `收起知识块：${knowledgeMaterial.title}` });
    expect(expanded).toHaveAttribute("aria-expanded", "true");
    expect(expanded.querySelector(".line-clamp-3")).toBeNull();
    expect(expanded).toHaveTextContent("第四行知识必须在完整预览中可见。");
    expect(screen.queryByTestId("material-preview-content")).not.toBeInTheDocument();
  });

  it("shows image thumbnails directly in both the material library and resource basket", () => {
    const { rerender } = render(
      <ResourceCard
        title={imageMaterial.title}
        meta={[]}
        content={imageMaterial.content}
        updatedAt={imageMaterial.updatedAt}
        type={imageMaterial.type}
        fileUrl={imageMaterial.fileUrl}
      />,
    );

    expect(screen.getByRole("button", { name: `预览图片：${imageMaterial.title}` }))
      .toContainElement(screen.getByRole("img", { name: imageMaterial.title }));

    rerender(
      <BasketMaterialListItem
        material={imageMaterial}
        selected={false}
        onToggleSelection={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

    const thumbnail = screen.getByRole("button", { name: `预览图片：${imageMaterial.title}` });
    expect(thumbnail).toContainElement(screen.getByRole("img", { name: imageMaterial.title }));
    expect(screen.getByRole("img", { name: imageMaterial.title })).toHaveAttribute(
      "src",
      imageMaterial.fileUrl,
    );
  });

  it("previews audio directly from the material library", () => {
    render(
      <ResourceCard
        title={audioMaterial.title}
        meta={[]}
        content={audioMaterial.content}
        updatedAt={audioMaterial.updatedAt}
        type={audioMaterial.type}
        fileUrl={audioMaterial.fileUrl}
      />,
    );

    fireEvent.click(screen.getByTitle("预览音频"));

    expect(screen.getByText("音频预览")).toBeInTheDocument();
    expect(screen.getByTestId("material-audio-preview")).toHaveAttribute("src", audioMaterial.fileUrl);
    expect(screen.getByTestId("material-audio-preview")).toHaveAttribute("controls");
  });

  it("previews video directly from the material library", () => {
    render(
      <ResourceCard
        title={videoMaterial.title}
        meta={[]}
        content={videoMaterial.content}
        updatedAt={videoMaterial.updatedAt}
        type={videoMaterial.type}
        fileUrl={videoMaterial.fileUrl}
      />,
    );

    fireEvent.click(screen.getByTitle("预览视频"));

    expect(screen.getByText("视频预览")).toBeInTheDocument();
    expect(screen.getByTestId("material-video-preview")).toHaveAttribute("src", videoMaterial.fileUrl);
    expect(screen.getByTestId("material-video-preview")).toHaveAttribute("controls");
  });

  it("previews audio and video from resource basket material titles", () => {
    const { rerender } = render(
      <BasketMaterialListItem
        material={audioMaterial}
        selected={false}
        onToggleSelection={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByText(audioMaterial.title));
    expect(screen.getByTestId("material-audio-preview")).toHaveAttribute("src", audioMaterial.fileUrl);
    fireEvent.click(screen.getByRole("button", { name: "关闭" }));

    rerender(
      <BasketMaterialListItem
        material={videoMaterial}
        selected={false}
        onToggleSelection={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByText(videoMaterial.title));
    expect(screen.getByTestId("material-video-preview")).toHaveAttribute("src", videoMaterial.fileUrl);
  });

  it("expands a knowledge block inline in the resource basket without opening a modal", () => {
    render(
      <BasketMaterialListItem
        material={knowledgeMaterial}
        selected={false}
        onToggleSelection={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

    const summary = screen.getByRole("button", { name: `展开知识块：${knowledgeMaterial.title}` });
    expect(summary).toHaveAttribute("aria-expanded", "false");
    expect(summary.querySelector(".line-clamp-3")).not.toBeNull();

    fireEvent.click(summary);
    const expanded = screen.getByRole("button", { name: `收起知识块：${knowledgeMaterial.title}` });
    expect(expanded).toHaveAttribute("aria-expanded", "true");
    expect(expanded.querySelector(".line-clamp-3")).toBeNull();
    expect(expanded).toHaveTextContent("第四行知识必须在完整预览中可见。");
    expect(screen.queryByTestId("material-preview-content")).not.toBeInTheDocument();
  });
});
