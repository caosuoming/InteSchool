import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ResourceSubjectClassificationModal } from "@/components/resource/ResourceSubjectClassificationModal";
import { ResourceSubjectPicker } from "@/components/resource/ResourceSubjectPicker";
import { documentCategory, documentCategoryLabel, documentCategoryOptions } from "@/lib/document-resource";
import { resourceReclassificationService } from "@/services/resourceReclassification";
import { useAuthStore } from "@/stores/auth";
import type { Teacher } from "@/types";

vi.mock("@/services/resourceReclassification", () => ({
  resourceReclassificationService: { listPending: vi.fn(), assignSubjects: vi.fn() },
}));
vi.mock("@/stores/ui", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

const teacher = {
  id: "teacher-1", schoolId: "school-1", subject: "数学", currentAffiliationId: "aff-1",
  affiliations: [{ id: "aff-1", schoolId: "school-1", subject: "数学", subjects: ["数学", "语文"], status: "active", isCurrent: true }],
} as Teacher;
const pending = [{ resourceType: "material" as const, resourceId: "material-1", title: "历史素材", subject: "数学", subjectReviewRequired: true }];

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({ teacher });
  vi.mocked(resourceReclassificationService.listPending).mockResolvedValue({ items: pending, total: 1, page: 1, pageSize: 50, approvedSubjects: ["数学", "语文"] });
  vi.mocked(resourceReclassificationService.assignSubjects).mockResolvedValue({ updated: 1, resources: [] });
});

describe("issue #1861 subject classification UI", () => {
  it("closes after confirmed classification and refreshes without reopening pending items", async () => {
    const onSaved = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(<ResourceSubjectClassificationModal onClose={onClose} onSaved={onSaved} />);
    expect(await screen.findByText("历史素材")).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "英语" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("为历史素材选择学科"), { target: { value: "语文" } });
    fireEvent.click(screen.getByRole("button", { name: "归类所选 1 项" }));
    await waitFor(() => expect(resourceReclassificationService.assignSubjects).toHaveBeenCalledWith([{ resourceType: "material", resourceId: "material-1", subject: "语文" }]));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(resourceReclassificationService.listPending).toHaveBeenCalledOnce();
  });

  it("applies one approved subject to every pending item on the current page", async () => {
    render(<ResourceSubjectClassificationModal onClose={vi.fn()} onSaved={vi.fn()} />);
    await screen.findByText("历史素材");
    fireEvent.change(screen.getByLabelText("批量选择学科"), { target: { value: "语文" } });
    fireEvent.click(screen.getByRole("button", { name: "应用到本页全部" }));
    fireEvent.click(screen.getByRole("button", { name: "归类所选 1 项" }));
    await waitFor(() => expect(resourceReclassificationService.assignSubjects).toHaveBeenCalledWith([expect.objectContaining({ subject: "语文" })]));
  });

  it("switches an existing resource to another approved subject", async () => {
    const onSaved = vi.fn().mockResolvedValue(undefined);
    render(<ResourceSubjectPicker target={{ resourceType: "material", resourceId: "material-1", title: "已有素材", subject: "数学" }} onClose={vi.fn()} onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText("资源学科"), { target: { value: "语文" } });
    fireEvent.click(screen.getByRole("button", { name: "确认切换" }));
    await waitFor(() => expect(resourceReclassificationService.assignSubjects).toHaveBeenCalledWith([{ resourceType: "material", resourceId: "material-1", subject: "语文" }]));
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it("does not fall back to every catalog subject for a personal or pending affiliation", () => {
    useAuthStore.setState({ teacher: { ...teacher, schoolId: null, affiliations: [{
      ...teacher.affiliations[0], schoolId: null, subject: "", subjects: [],
    }] } });
    const { unmount } = render(<ResourceSubjectPicker target={{ resourceType: "material", resourceId: "material-1", title: "个人素材" }} onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(screen.getByRole("button", { name: "确认切换" })).toBeDisabled();
    expect(screen.queryByRole("option", { name: "数学" })).not.toBeInTheDocument();
    unmount();

    useAuthStore.setState({ teacher: { ...teacher, affiliations: [{ ...teacher.affiliations[0], status: "pending" }] } });
    render(<ResourceSubjectPicker target={{ resourceType: "material", resourceId: "material-1", title: "待审批素材" }} onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(screen.queryByRole("option", { name: "数学" })).not.toBeInTheDocument();
  });
});

describe("未拆解原稿标签与筛选兼容", () => {
  it("renames only the uploaded label and retains values and category rules", () => {
    expect(documentCategoryOptions).toContainEqual({ value: "uploaded", label: "未拆解原稿" });
    expect(documentCategoryLabel("uploaded")).toBe("未拆解原稿");
    expect(documentCategoryOptions.some((item) => item.label === "上传原稿")).toBe(false);
    const uploaded = { id: "pending", originalFileUrl: "/pending.docx" };
    const extracted = { id: "done", originalFileUrl: "/done.docx", extractStatus: "done" as const };
    expect(documentCategory(uploaded, [uploaded, extracted])).toBe("uploaded");
    expect(documentCategory(extracted, [uploaded, extracted])).toBe("extracted");
    expect(documentCategory({ id: "authored" }, [])).toBe("authored");
  });
});
