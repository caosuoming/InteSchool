import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ScannerPage from "./ScannerPage";
import { useAuthStore } from "@/stores/auth";
import type { Teacher } from "@/types";
import { schoolService } from "@/services/school";
import { classService } from "@/services/class";
import { SCANNER_DEVICE_KEY, SCANNER_SCHOOL_KEY, scannerService } from "@/services/scanner";
import { readAnswerSheetQr } from "@/lib/scanner-qr";

vi.mock("@/lib/scanner-qr", () => ({ readAnswerSheetQr: vi.fn() }));
vi.mock("@/services/school", () => ({ schoolService: { listSchools: vi.fn() } }));
vi.mock("@/services/class", () => ({ classService: { listStudentsBySchool: vi.fn() } }));
vi.mock("@/services/scanner", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/services/scanner")>();
  return { ...original, scannerService: { listPublishedAnswerSheets: vi.fn(), listDevices: vi.fn(), scan: vi.fn(), uploadPage: vi.fn(), saveThirdPartyCard: vi.fn(), listPages: vi.fn() } };
});

function mount() {
  return render(<MemoryRouter initialEntries={["/scanner"]}><Routes>
    <Route path="/scanner" element={<ScannerPage />} />
    <Route path="/login" element={<div>登录页</div>} />
  </Routes></MemoryRouter>);
}

const sheets = [{ id: "p1", type: "paper" as const, title: "函数试卷", grade: "高一", schoolYear: "2026-2027", publishedAt: "2026-10-18T00:00:00Z", subject: "数学", classes: [{ id: "c1", name: "高一 · 一班" }] }];
const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
const pngFile = (name: string, bytes = pngBytes) => new File([bytes], name, { type: "image/png" });
async function hashOf(file: File) {
  const { hashImageContent } = await import("@/lib/scanner-match");
  return hashImageContent(file);
}

describe("ScannerPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useAuthStore.setState({ teacher: null });
    vi.mocked(readAnswerSheetQr).mockResolvedValue("intes://answer-sheet/v1/exam-paper/p1");
    vi.mocked(scannerService.listDevices).mockResolvedValue({ devices: [{ id: "twain:AV640", name: "虹光640", driver: "TWAIN", duplex: true }], diagnostics: [] });
    vi.mocked(schoolService.listSchools).mockResolvedValue([{
      id: "school-1", name: "测试中学", city: "南京", code: "TEST", logo: "测",
      description: "", teacherCount: 0, studentCount: 0,
    }]);
    vi.mocked(scannerService.listPublishedAnswerSheets).mockResolvedValue(sheets);
    vi.mocked(scannerService.listPages).mockResolvedValue([]);
    vi.mocked(classService.listStudentsBySchool).mockResolvedValue([]);
  });

  it("binds a school once and shows only the two scan entry buttons afterwards", async () => {
    const user = userEvent.setup();
    mount();
    expect(await screen.findByRole("heading", { name: "绑定学校" })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("学校"), "school-1");
    await user.click(screen.getByRole("button", { name: "确认绑定" }));
    expect(await screen.findByRole("button", { name: "扫描" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "上传" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /使用扫描仪采集/ })).not.toBeInTheDocument();
    expect(localStorage.getItem(SCANNER_SCHOOL_KEY)).toBe("school-1");
    expect(scannerService.listPublishedAnswerSheets).toHaveBeenCalledWith("school-1");
  });

  it("lists the scanner selector and local output folder under Scan only", async () => {
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    const picker = vi.fn().mockResolvedValue({ name: "扫描输出" });
    Object.defineProperty(window, "showDirectoryPicker", { configurable: true, value: picker });
    const user = userEvent.setup();
    mount();
    expect(await screen.findByRole("option", { name: /虹光640/ })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "选择扫描保存位置" }));
    expect(await screen.findByRole("button", { name: /扫描输出/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "选择本地文件夹" })).toBeInTheDocument();
  });

  it("scans into the selected local folder, matches QR and student, then uploads", async () => {
    const user = userEvent.setup();
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    useAuthStore.setState({ teacher: { id: "t1", schoolId: "school-1", name: "教师" } as Teacher });
    const written: string[] = [];
    Object.defineProperty(window, "showDirectoryPicker", {
      configurable: true,
      value: vi.fn().mockResolvedValue({
        name: "扫描输出",
        getFileHandle: vi.fn(async (name: string) => ({ createWritable: async () => ({
          write: async () => { written.push(name); }, close: async () => undefined, abort: async () => undefined,
        }) })),
      }),
    });
    vi.mocked(classService.listStudentsBySchool).mockResolvedValue([
      { id: "s1", name: "张三", studentNo: "20260001", classId: "c1", schoolId: "school-1", grade: "高一" } as never,
    ]);
    vi.mocked(scannerService.scan).mockResolvedValue([new Blob([pngBytes], { type: "image/png" })]);
    vi.mocked(scannerService.uploadPage).mockResolvedValue({ id: "page-1", sheetId: "p1", sheetType: "paper", studentId: "s1" } as never);
    mount();
    await screen.findByRole("option", { name: /虹光640/ });
    await user.click(screen.getByRole("button", { name: "选择扫描保存位置" }));
    await user.click(await screen.findByRole("button", { name: "扫描" }));
    await waitFor(() => expect(scannerService.uploadPage).toHaveBeenCalledWith(
      expect.any(Blob), "school-1", sheets[0], "intes://answer-sheet/v1/exam-paper/p1", null,
    ));
    expect(written).toHaveLength(1);
    expect(await screen.findByText(/已上传 1 张/)).toBeInTheDocument();
  });

  it("uploads a chosen local folder and archives by QR code", async () => {
    const user = userEvent.setup();
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    useAuthStore.setState({ teacher: { id: "t1", schoolId: "school-1", name: "教师" } as Teacher });
    vi.mocked(scannerService.uploadPage).mockResolvedValue({ id: "page-1" } as never);
    mount();
    await screen.findByRole("option", { name: /虹光640/ });
    const input = document.querySelector("input[webkitdirectory]") as HTMLInputElement;
    await user.upload(input, pngFile("a.png"));
    expect(screen.getByRole("button", { name: "本地文件夹：1 张图片" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "上传" }));
    await waitFor(() => expect(scannerService.uploadPage).toHaveBeenCalledWith(
      expect.any(Blob), "school-1", sheets[0], "intes://answer-sheet/v1/exam-paper/p1", null,
    ));
    expect(await screen.findByText(/已上传 1 张/)).toBeInTheDocument();
  });

  it("informs the upload button once a duplicate is detected and lets the teacher skip it", async () => {
    const user = userEvent.setup();
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    useAuthStore.setState({ teacher: { id: "t1", schoolId: "school-1", name: "教师" } as Teacher });
    vi.mocked(scannerService.listPages).mockResolvedValue([{ id: "old", contentHash: await hashOf(pngFile("dup.png")) } as never]);
    mount();
    await screen.findByRole("option", { name: /虹光640/ });
    const file = pngFile("dup.png");
    const input = document.querySelector("input[webkitdirectory]") as HTMLInputElement;
    await user.upload(input, file);
    await user.click(screen.getByRole("button", { name: "上传" }));
    expect(await screen.findByText(/已上传过/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "跳过重复图片" }));
    await waitFor(() => expect(scannerService.uploadPage).not.toHaveBeenCalled());
    expect(await screen.findByText(/跳过重复 1 张/)).toBeInTheDocument();
  });

  it("enables Scan and Upload once the scanner is connected and folders are chosen, even without a login", async () => {
    const user = userEvent.setup();
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    Object.defineProperty(window, "showDirectoryPicker", {
      configurable: true,
      value: vi.fn().mockResolvedValue({ name: "扫描输出", getFileHandle: vi.fn() }),
    });
    mount();
    await screen.findByRole("option", { name: /虹光640/ });
    const scanButton = screen.getByRole("button", { name: "扫描" });
    expect(scanButton).toBeDisabled();
    expect(screen.getByText(/未选择扫描保存位置/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "选择扫描保存位置" }));
    await screen.findByRole("button", { name: /扫描输出/ });
    expect(screen.getByRole("button", { name: "扫描" })).toBeEnabled();
    expect(screen.getByText(/扫描仪与保存位置已就绪/)).toBeInTheDocument();

    const uploadButton = screen.getByRole("button", { name: "上传" });
    expect(uploadButton).toBeDisabled();
    expect(screen.getByText(/未选择本地文件夹/)).toBeInTheDocument();
    const input = document.querySelector("input[webkitdirectory]") as HTMLInputElement;
    await user.upload(input, pngFile("a.png"));
    expect(screen.getByRole("button", { name: "上传" })).toBeEnabled();
    expect(screen.getByText(/已选择 1 张图片/)).toBeInTheDocument();
  });

  it("scans without a login and classifies the pages locally by QR code", async () => {
    const user = userEvent.setup();
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    const written: string[] = [];
    Object.defineProperty(window, "showDirectoryPicker", {
      configurable: true,
      value: vi.fn().mockResolvedValue({
        name: "扫描输出",
        getFileHandle: vi.fn(async (name: string) => ({ createWritable: async () => ({
          write: async () => { written.push(name); }, close: async () => undefined, abort: async () => undefined,
        }) })),
      }),
    });
    vi.mocked(scannerService.scan).mockResolvedValue([new Blob([pngBytes], { type: "image/png" })]);
    mount();
    await screen.findByRole("option", { name: /虹光640/ });
    await user.click(screen.getByRole("button", { name: "选择扫描保存位置" }));
    await user.click(await screen.findByRole("button", { name: "扫描" }));
    expect(await screen.findByText(/按二维码识别出 1 张对应试卷/)).toBeInTheDocument();
    expect(screen.getByText(/已按二维码识别为「函数试卷」/)).toBeInTheDocument();
    expect(written).toHaveLength(1);
    expect(scannerService.uploadPage).not.toHaveBeenCalled();
    expect(scannerService.listPages).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "重试待处理图片" })).toBeDisabled();
  });

  it("keeps Upload disabled with a login hint when the teacher belongs to another school", async () => {
    const user = userEvent.setup();
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    useAuthStore.setState({ teacher: { id: "t1", schoolId: "school-2", name: "教师" } as Teacher });
    mount();
    await screen.findByRole("option", { name: /虹光640/ });
    const input = document.querySelector("input[webkitdirectory]") as HTMLInputElement;
    await user.upload(input, pngFile("a.png"));
    await user.click(screen.getByRole("button", { name: "上传" }));
    expect(await screen.findByText(/已采集 1 张/)).toBeInTheDocument();
    expect(scannerService.uploadPage).not.toHaveBeenCalled();
    expect(screen.getByText(/暂不可重试：.*登录本校教师账号/)).toBeInTheDocument();
    expect(screen.getByText(/当前教师账号属于其他学校/)).toBeInTheDocument();
  });

  it("treats the active affiliation as the current school for upload permission", async () => {
    const user = userEvent.setup();
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    useAuthStore.setState({ teacher: {
      id: "t1", schoolId: null, name: "教师", currentAffiliationId: "aff-1",
      affiliations: [{ id: "aff-1", teacherId: "t1", schoolId: "school-1", schoolName: "测试中学", subject: "数学", status: "active", role: "teacher", roles: ["teacher"], subjectGroupIds: [], prepGroupIds: [], isCurrent: true }],
    } as unknown as Teacher });
    vi.mocked(scannerService.uploadPage).mockResolvedValue({ id: "page-1" } as never);
    mount();
    await screen.findByRole("option", { name: /虹光640/ });
    const input = document.querySelector("input[webkitdirectory]") as HTMLInputElement;
    await user.upload(input, pngFile("a.png"));
    await user.click(screen.getByRole("button", { name: "上传" }));
    await waitFor(() => expect(scannerService.uploadPage).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/已上传 1 张/)).toBeInTheDocument();
  });

  it("keeps Scan disabled with a reason when no scanner is available", async () => {
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    localStorage.setItem(SCANNER_DEVICE_KEY, "twain:AV640");
    vi.mocked(scannerService.listDevices).mockRejectedValue(new Error("无法连接本机扫描服务"));
    mount();
    expect(await screen.findByText(/无法连接本机扫描服务/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "扫描" })).toBeDisabled();
    expect(screen.getByText(/暂不可扫描：.*未选择扫描仪/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "上传" })).toBeDisabled();
    expect(screen.getByText(/暂不可上传：.*未选择本地文件夹/)).toBeInTheDocument();
  });

  it("keeps unreadable QR images in the pending list for manual sheet selection", async () => {
    const user = userEvent.setup();
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    useAuthStore.setState({ teacher: { id: "t1", schoolId: "school-1", name: "教师" } as Teacher });
    vi.mocked(readAnswerSheetQr).mockResolvedValue(null);
    mount();
    await screen.findByRole("option", { name: /虹光640/ });
    const input = document.querySelector("input[webkitdirectory]") as HTMLInputElement;
    await user.upload(input, pngFile("bad-qr.png"));
    await user.click(screen.getByRole("button", { name: "上传" }));
    expect(await screen.findByText(/待处理图片（1）/)).toBeInTheDocument();
    expect(screen.getByText(/二维码未匹配当前发布的试卷/)).toBeInTheDocument();
    expect(scannerService.uploadPage).not.toHaveBeenCalled();
  });
});
