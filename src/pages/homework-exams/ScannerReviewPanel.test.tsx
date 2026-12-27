import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ScannerReviewPanel } from "./ScannerReviewPanel";
import { scannerService } from "@/services/scanner";
import type { ScannerPageRecord } from "@/services/scanner";
import type { Student } from "@/types";

vi.mock("@/services/scanner", () => ({ scannerService: { listPages: vi.fn(), assignPage: vi.fn(), updatePage: vi.fn(), getAnswerSheetScanStructure: vi.fn() } }));
const scanned: ScannerPageRecord = {
  id: "scan-1", schoolId: "sch-1", teacherId: "tch-1", sheetType: "paper", sheetId: "p-1",
  fileId: "file-1", qrPayload: null, verified: false, studentId: null, status: "pending", createdAt: "2026-10-20T03:00:00Z",
};
const students = [{ id: "student-1", schoolId: "sch-1", studentNo: "101", name: "王同学" }] as Student[];

describe("ScannerReviewPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(scannerService.listPages).mockResolvedValue([scanned]);
    vi.mocked(scannerService.assignPage).mockResolvedValue({ ...scanned, studentId: "student-1", status: "assigned" });
    vi.mocked(scannerService.getAnswerSheetScanStructure).mockResolvedValue({
      documentId: "p-1", documentType: "paper", revisionId: "r-1", title: "函数阶段测验",
      identity: { mode: "studentNo", digits: 3, prefix: "", region: { id: "number", type: "studentNumber", page: 0, x: 0.5, y: 0.1, width: 0.2, height: 0.08 } },
      nameRegion: { id: "name", type: "name", page: 0, x: 0.1, y: 0.2, width: 0.2, height: 0.1 }, regions: [],
    });
    vi.mocked(scannerService.updatePage).mockImplementation((_id, patch) => Promise.resolve({ ...scanned, studentId: patch.studentId ?? null, status: patch.studentId ? "assigned" : "pending", reviewedAt: patch.reviewed ? "2026-10-21T00:00:00Z" : null }));
  });

  it("retains unreadable QR pages for later manual student matching", async () => {
    const user = userEvent.setup();
    render(<ScannerReviewPanel schoolId="sch-1" students={students} />);
    const panel = await screen.findByRole("region", { name: "扫描件处理" });
    expect(within(panel).getByText("二维码缺失，待核对")).toBeInTheDocument();
    expect(within(panel).getByText("尚未匹配学生（异常卷）")).toBeInTheDocument();
    expect(await within(panel).findByAltText("“姓名”区截图")).toBeInTheDocument();
    expect(within(panel).getByTestId("sheet-title-scan-1")).toHaveTextContent("试卷：函数阶段测验");
    expect(within(panel).getByAltText("“姓名”区截图")).toHaveAttribute("src", "/api/files/file-1");
    expect(within(panel).getByAltText("“学号或研题号”区截图")).toHaveStyle({ width: "500%", height: "1250%" });
    expect(within(panel).getByRole("combobox", { name: "匹配学生 scan-1" })).toHaveAttribute("list", "student-options-scan-1");
    expect(document.querySelector("#student-options-scan-1 option")).toHaveAttribute("value", "王同学");
    const fileImage = within(panel).getByAltText("扫描卷原图");
    expect(fileImage).toHaveAttribute("src", "/api/files/file-1");
    await user.type(within(panel).getByLabelText("匹配学生 scan-1"), "王同学");
    await user.click(within(panel).getByRole("button", { name: "保存匹配" }));
    await waitFor(() => expect(scannerService.updatePage).toHaveBeenCalledWith("scan-1", { studentId: "student-1" }));
    expect(await within(panel).findByText("已关联：王同学")).toBeInTheDocument();
    await user.clear(within(panel).getByLabelText("匹配学生 scan-1"));
    await user.type(within(panel).getByLabelText("匹配学生 scan-1"), "王同学");
    await user.click(within(panel).getByRole("button", { name: "确认复查" }));
    await waitFor(() => expect(scannerService.updatePage).toHaveBeenCalledWith("scan-1", { studentId: "student-1", reviewed: true }));
    expect(within(panel).getByRole("button", { name: "撤销复查" })).toBeInTheDocument();
  });

  it("允许自由输入但不会把未知或重名学生误匹配", async () => {
    const user = userEvent.setup();
    render(<ScannerReviewPanel schoolId="sch-1" students={students} />);
    const input = await screen.findByRole("combobox", { name: "匹配学生 scan-1" });
    await user.type(input, "名册中不存在的学生");
    expect(screen.getByRole("status")).toHaveTextContent("未唯一匹配到学生");
    await user.click(screen.getByRole("button", { name: "保存匹配" }));
    await waitFor(() => expect(scannerService.updatePage).toHaveBeenCalledWith("scan-1", { studentId: null }));
  });

  it("显示学号类型并按快照展示选择、填空和解答题位置", async () => {
    const user = userEvent.setup();
    const regions = [
      { id: "choice", type: "choice" as const, questionId: "q1", page: 0, optionCount: 4, direction: "horizontal" as const, x: 0.1, y: 0.3, width: 0.3, height: 0.1 },
      { id: "fill", type: "fill" as const, questionId: "q2", page: 0, x: 0.1, y: 0.5, width: 0.3, height: 0.1 },
      { id: "essay", type: "essay" as const, questionId: "q3", page: 1, x: 0.1, y: 0.1, width: 0.8, height: 0.7 },
    ];
    vi.mocked(scannerService.listPages).mockResolvedValue([{ ...scanned, recognizedIdentity: { mode: "studentNo", digits: "101", value: "101" }, recognizedRegions: regions }]);
    vi.mocked(scannerService.getAnswerSheetScanStructure).mockResolvedValue({ documentId: "p-1", documentType: "paper", revisionId: null, identity: { mode: "studentNo", digits: 3, prefix: "" }, regions });
    render(<ScannerReviewPanel schoolId="sch-1" students={students} />);
    expect(await screen.findByText("识别学号：101 · 请在原图核对位置")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "图像识别学号/研题号" }));
    await waitFor(() => expect(scannerService.getAnswerSheetScanStructure).toHaveBeenCalled());
    await user.click(screen.getByRole("button", { name: "查看答题区域" }));
    expect(screen.getByTestId("recognized-choice-region")).toBeInTheDocument();
    expect(screen.getByTestId("recognized-fill-region")).toBeInTheDocument();
    expect(screen.getByTestId("recognized-essay-region")).toBeInTheDocument();
    await user.type(screen.getByLabelText("学号或研题号 scan-1"), "101");
    await user.click(screen.getByRole("button", { name: "按学号/研题号匹配" }));
    expect(screen.getByLabelText("匹配学生 scan-1")).toHaveValue("王同学");
  });

  it("groups scans into 作业和答题卡·答题原图 and 试卷和答题卡·手阅原图/订正图象", async () => {
    vi.mocked(scannerService.listPages).mockResolvedValue([
      { ...scanned, id: "scan-ungraded" },
      { ...scanned, id: "scan-manual", scanKind: "manual" },
      { ...scanned, id: "scan-correction", scanKind: "correction" },
    ]);
    render(<ScannerReviewPanel schoolId="sch-1" students={students} />);
    const panel = await screen.findByRole("region", { name: "扫描件处理" });
    expect(await within(panel).findByRole("heading", { name: "作业和答题卡 · 答题原图（1 张）" })).toBeInTheDocument();
    expect(within(panel).getByRole("heading", { name: "试卷和答题卡 · 手阅原图（1 张）" })).toBeInTheDocument();
    expect(within(panel).getByRole("heading", { name: "试卷和答题卡 · 订正图象（1 张）" })).toBeInTheDocument();
    // 历史记录没有 scanKind 时按“未批扫描”归类。
    expect(within(panel).getAllByText("归类：作业和答题卡 · 答题原图")).toHaveLength(1);
  });

  it("shows only the requested categories when the caller filters by kind", async () => {
    vi.mocked(scannerService.listPages).mockResolvedValue([
      { ...scanned, id: "scan-ungraded" },
      { ...scanned, id: "scan-manual", scanKind: "manual" },
    ]);
    render(<ScannerReviewPanel schoolId="sch-1" students={students} kinds={["manual", "correction"]} />);
    const panel = await screen.findByRole("region", { name: "扫描件处理" });
    expect(await within(panel).findByRole("heading", { name: "试卷和答题卡 · 手阅原图（1 张）" })).toBeInTheDocument();
    expect(within(panel).queryByRole("heading", { name: /答题原图/ })).not.toBeInTheDocument();
    expect(within(panel).getByText("扫描件处理（1 张，异常 1 张）")).toBeInTheDocument();
  });
});
