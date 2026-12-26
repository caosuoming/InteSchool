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
  return { ...original, scannerService: { listPublishedAnswerSheets: vi.fn(), listDevices: vi.fn(), scan: vi.fn(), uploadPage: vi.fn(), saveThirdPartyCard: vi.fn(), listPages: vi.fn(), listSchoolTeachers: vi.fn() } };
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
function directoryPicker(written: string[] = []) {
  Object.defineProperty(window, "showDirectoryPicker", {
    configurable: true,
    value: vi.fn().mockResolvedValue({
      name: "扫描输出",
      getFileHandle: vi.fn(async (name: string) => ({ createWritable: async () => ({
        write: async () => { written.push(name); }, close: async () => undefined, abort: async () => undefined,
      }) })),
    }),
  });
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
    vi.mocked(scannerService.listSchoolTeachers).mockResolvedValue([
      { id: "t1", name: "李老师", subject: "数学" },
      { id: "t2", name: "王老师", subject: "语文" },
    ]);
    vi.mocked(classService.listStudentsBySchool).mockResolvedValue([]);
  });

  it("binds a school once and shows three scan entries plus the tiny emergency upload", async () => {
    const user = userEvent.setup();
    mount();
    expect(await screen.findByRole("heading", { name: "绑定学校" })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("学校"), "school-1");
    await user.click(screen.getByRole("button", { name: "确认绑定" }));
    expect(await screen.findByRole("button", { name: "未批扫描" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "手阅扫描" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "订正扫描" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "扫描" })).not.toBeInTheDocument();
    // 应急上传仍然可用，但只是一个很小的按钮。
    const upload = screen.getByRole("button", { name: "上传" });
    expect(upload).toBeInTheDocument();
    expect(upload).toHaveClass("text-[11px]");
    // #1805：应急上传紧贴三个扫描按钮右侧，位于“选择扫描保存位置”之前。
    const panel = screen.getByLabelText("批量扫描与上传");
    const order = Array.from(panel.querySelectorAll("button"))
      .map((button) => (button.textContent || "").trim());
    const lastScanIndex = Math.max(order.indexOf("未批扫描"), order.indexOf("手阅扫描"), order.indexOf("订正扫描"));
    expect(lastScanIndex).toBeGreaterThanOrEqual(0);
    const uploadIndex = order.indexOf("上传");
    expect(uploadIndex).toBeGreaterThan(lastScanIndex);
    // 应急上传不再独占一行：它排在“选择扫描保存位置 / 选择本地文件夹”之前。
    const folderIndex = order.findIndex((label) => label.includes("文件夹"));
    expect(folderIndex).toBeGreaterThan(uploadIndex);
    expect(screen.getByText("还没批改直接扫描，通常课代表执行，网阅也是这个入口")).toBeInTheDocument();
    expect(screen.getByText("老师手动批阅后扫描")).toBeInTheDocument();
    expect(screen.getByText("学生作业订正后扫描检查订正效果，通常课代表执行")).toBeInTheDocument();
    expect(localStorage.getItem(SCANNER_SCHOOL_KEY)).toBe("school-1");
    expect(scannerService.listPublishedAnswerSheets).toHaveBeenCalledWith("school-1");
  });

  it("offers the school teacher login right after the bound school name", async () => {
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    mount();
    await screen.findByRole("option", { name: /虹光640/ });
    const schoolHeading = screen.getByRole("heading", { name: "测试中学" });
    const authButton = screen.getByRole("button", { name: "本校任一老师登录认证" });
    expect(schoolHeading.compareDocumentPosition(authButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText(/认证后可启动扫描/)).toBeInTheDocument();
  });

  it("blocks every scan entry until a school teacher is authenticated", async () => {
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    directoryPicker();
    mount();
    await screen.findByRole("option", { name: /虹光640/ });
    for (const name of ["未批扫描", "手阅扫描", "订正扫描"]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }
    expect(screen.getByText(/暂不可扫描：.*本校任一老师登录认证/)).toBeInTheDocument();
    expect(screen.getByText(/尚未完成“本校任一老师登录认证”/)).toBeInTheDocument();
  });

  it("authenticates a school teacher and then allows scanning any subject and grade", async () => {
    const user = userEvent.setup();
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    directoryPicker();
    const scannerLogin = vi.fn().mockImplementation(async () => {
      const teacher = { id: "t1", schoolId: "school-1", name: "李老师" } as Teacher;
      useAuthStore.setState({ teacher });
      return teacher;
    });
    useAuthStore.setState({ scannerLogin });
    vi.mocked(scannerService.scan).mockResolvedValue([new Blob([pngBytes], { type: "image/png" })]);
    vi.mocked(scannerService.uploadPage).mockResolvedValue({ id: "page-1" } as never);
    mount();
    await screen.findByRole("option", { name: /虹光640/ });
    await user.click(screen.getByRole("button", { name: "本校任一老师登录认证" }));
    await user.type(screen.getByLabelText("用户名"), "li@example.com");
    await user.type(screen.getByLabelText("密码"), "SecretPass123");
    await user.click(screen.getByRole("button", { name: "登录认证" }));
    await waitFor(() => expect(scannerLogin).toHaveBeenCalledWith("school-1", "li@example.com", "SecretPass123"));
    expect(await screen.findByText(/已通过本校教师认证：李老师/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "选择扫描保存位置" }));
    // 认证后不再按学科或年级限制扫描范围。
    expect(screen.getByRole("button", { name: "未批扫描" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "手阅扫描" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "订正扫描" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "未批扫描" }));
    await waitFor(() => expect(scannerService.uploadPage).toHaveBeenCalledWith(
      expect.any(Blob), "school-1", sheets[0], "intes://answer-sheet/v1/exam-paper/p1", null, "ungraded",
    ));
  });

  it("keeps the wrong password out of the page and reports a generic failure", async () => {
    const user = userEvent.setup();
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    const scannerLogin = vi.fn().mockRejectedValue(new Error("用户名或密码错误"));
    useAuthStore.setState({ scannerLogin });
    mount();
    await screen.findByRole("option", { name: /虹光640/ });
    await user.click(screen.getByRole("button", { name: "本校任一老师登录认证" }));
    await user.type(screen.getByLabelText("用户名"), "li@example.com");
    await user.type(screen.getByLabelText("密码"), "wrong-password");
    await user.click(screen.getByRole("button", { name: "登录认证" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("用户名或密码错误");
    expect(screen.getByLabelText("密码")).toHaveValue("");
    expect(screen.queryByDisplayValue("wrong-password")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "未批扫描" })).toBeDisabled();
  });

  it("lists the scanner selector and local output folder", async () => {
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

  it("scans into the selected local folder, matches QR and student, then uploads as ungraded", async () => {
    const user = userEvent.setup();
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    useAuthStore.setState({ teacher: { id: "t1", schoolId: "school-1", name: "教师" } as Teacher });
    const written: string[] = [];
    directoryPicker(written);
    vi.mocked(classService.listStudentsBySchool).mockResolvedValue([
      { id: "s1", name: "张三", studentNo: "20260001", classId: "c1", schoolId: "school-1", grade: "高一" } as never,
    ]);
    vi.mocked(scannerService.scan).mockResolvedValue([new Blob([pngBytes], { type: "image/png" })]);
    vi.mocked(scannerService.uploadPage).mockResolvedValue({ id: "page-1", sheetId: "p1", sheetType: "paper", studentId: "s1" } as never);
    mount();
    await screen.findByRole("option", { name: /虹光640/ });
    await user.click(screen.getByRole("button", { name: "选择扫描保存位置" }));
    await user.click(await screen.findByRole("button", { name: "未批扫描" }));
    await waitFor(() => expect(scannerService.uploadPage).toHaveBeenCalledWith(
      expect.any(Blob), "school-1", sheets[0], "intes://answer-sheet/v1/exam-paper/p1", null, "ungraded",
    ));
    expect(written).toHaveLength(1);
    expect(await screen.findByText(/已上传 1 张/)).toBeInTheDocument();
  });

  it("archives manual and correction scans into their own categories", async () => {
    const user = userEvent.setup();
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    useAuthStore.setState({ teacher: { id: "t1", schoolId: "school-1", name: "教师" } as Teacher });
    directoryPicker();
    vi.mocked(scannerService.scan).mockResolvedValue([new Blob([pngBytes], { type: "image/png" })]);
    vi.mocked(scannerService.uploadPage).mockResolvedValue({ id: "page-1" } as never);
    mount();
    await screen.findByRole("option", { name: /虹光640/ });
    await user.click(screen.getByRole("button", { name: "选择扫描保存位置" }));
    await user.click(await screen.findByRole("button", { name: "手阅扫描" }));
    await waitFor(() => expect(scannerService.uploadPage).toHaveBeenLastCalledWith(
      expect.any(Blob), "school-1", sheets[0], "intes://answer-sheet/v1/exam-paper/p1", null, "manual",
    ));
    await user.click(screen.getByRole("button", { name: "订正扫描" }));
    await waitFor(() => expect(scannerService.uploadPage).toHaveBeenLastCalledWith(
      expect.any(Blob), "school-1", sheets[0], "intes://answer-sheet/v1/exam-paper/p1", null, "correction",
    ));
  });

  it("uploads a chosen local folder through the tiny emergency button", async () => {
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
      expect.any(Blob), "school-1", sheets[0], "intes://answer-sheet/v1/exam-paper/p1", null, "ungraded",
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

  it("keeps the emergency upload usable without a login while scans stay blocked", async () => {
    const user = userEvent.setup();
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    mount();
    await screen.findByRole("option", { name: /虹光640/ });
    expect(screen.getByRole("button", { name: "未批扫描" })).toBeDisabled();
    const uploadButton = screen.getByRole("button", { name: "上传" });
    expect(uploadButton).toBeDisabled();
    expect(screen.getByText(/未选择本地文件夹/)).toBeInTheDocument();
    const input = document.querySelector("input[webkitdirectory]") as HTMLInputElement;
    await user.upload(input, pngFile("a.png"));
    expect(screen.getByRole("button", { name: "上传" })).toBeEnabled();
    expect(screen.getByText(/已选择 1 张图片/)).toBeInTheDocument();
  });

  it("refuses to scan for a teacher of another school", async () => {
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    directoryPicker();
    useAuthStore.setState({ teacher: { id: "t1", schoolId: "school-2", name: "教师" } as Teacher });
    mount();
    await screen.findByRole("option", { name: /虹光640/ });
    expect(screen.getByRole("button", { name: "未批扫描" })).toBeDisabled();
    expect(screen.getByText(/当前教师账号属于其他学校/)).toBeInTheDocument();
    expect(scannerService.scan).not.toHaveBeenCalled();
  });

  it("treats the active affiliation as the current school for scan permission", async () => {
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

  it("keeps scan entries disabled with a reason when no scanner is available", async () => {
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    localStorage.setItem(SCANNER_DEVICE_KEY, "twain:AV640");
    useAuthStore.setState({ teacher: { id: "t1", schoolId: "school-1", name: "教师" } as Teacher });
    vi.mocked(scannerService.listDevices).mockRejectedValue(new Error("无法连接本机扫描服务"));
    mount();
    expect(await screen.findByText(/无法连接本机扫描服务/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "未批扫描" })).toBeDisabled();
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

  it("asks which user a scanned third-party card belongs to before saving it", async () => {
    const user = userEvent.setup();
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    useAuthStore.setState({ teacher: { id: "t1", schoolId: "school-1", name: "李老师" } as Teacher });
    vi.mocked(scannerService.scan).mockResolvedValue([new Blob([pngBytes], { type: "image/png" })]);
    vi.mocked(scannerService.saveThirdPartyCard).mockResolvedValue({
      id: "card-1", schoolId: "school-1", teacherId: "t2", fileId: "file-1", fileName: "第三方答题卡.png",
      imageUrl: "/api/files/file-1", regions: [], createdAt: "2026-10-20T00:00:00Z", updatedAt: "2026-10-20T00:00:00Z",
    });
    mount();
    await screen.findByRole("option", { name: /虹光640/ });
    await user.click(screen.getByRole("button", { name: "扫描第三方卡" }));
    expect(await screen.findByRole("heading", { name: "选择用户" })).toBeInTheDocument();
    await waitFor(() => expect(scannerService.listSchoolTeachers).toHaveBeenCalledWith("school-1"));
    // 候选名单只有本校教师；选择其他教师后保存到该用户名下。
    const options = screen.getAllByRole("option").map((option) => option.textContent);
    expect(options).toEqual(expect.arrayContaining(["李老师（数学）", "王老师（语文）"]));
    expect(options).not.toEqual(expect.arrayContaining([expect.stringContaining("外校")]));
    await user.selectOptions(screen.getByLabelText("用户"), "t2");
    await user.click(screen.getByRole("button", { name: "添加到该用户题卡库" }));
    await waitFor(() => expect(scannerService.saveThirdPartyCard).toHaveBeenCalledWith(expect.any(Blob), expect.any(String), "t2"));
    expect(await screen.findByText(/已添加到 王老师 的题卡库/)).toBeInTheDocument();
  });

  it("requires a school teacher authentication before scanning or importing a third-party card", async () => {
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    mount();
    await screen.findByRole("option", { name: /虹光640/ });
    expect(screen.getByRole("button", { name: "扫描第三方卡" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "导入第三方卡图片" })).toBeDisabled();
    expect(scannerService.scan).not.toHaveBeenCalled();
    expect(scannerService.listSchoolTeachers).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "选择用户" })).not.toBeInTheDocument();
  });

  // #1804：名单加载失败不能再报成“本校没有老师”，必须给出原因与重试入口。
  it("reports a teacher list failure instead of claiming the school has no teachers", async () => {
    const user = userEvent.setup();
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    useAuthStore.setState({ teacher: { id: "t1", schoolId: "school-1", name: "李老师" } as Teacher });
    vi.mocked(scannerService.scan).mockResolvedValue([new Blob([pngBytes], { type: "image/png" })]);
    vi.mocked(scannerService.listSchoolTeachers).mockRejectedValueOnce(new Error("无权访问其他学校的数据"));
    mount();
    await screen.findByRole("option", { name: /虹光640/ });
    await user.click(screen.getByRole("button", { name: "扫描第三方卡" }));
    expect(await screen.findByRole("heading", { name: "选择用户" })).toBeInTheDocument();
    expect(await screen.findByText(/本校教师名单加载失败，并非“本校没有老师”/)).toBeInTheDocument();
    expect(screen.getByText(/无权访问其他学校的数据/)).toBeInTheDocument();
    expect(screen.queryByText("本校暂无可选教师，请联系学校管理员。")).not.toBeInTheDocument();
    // 重试成功后恢复可选名单。
    vi.mocked(scannerService.listSchoolTeachers).mockResolvedValue([{ id: "t2", name: "王老师", subject: "语文" }]);
    await user.click(screen.getByRole("button", { name: "重新加载教师名单" }));
    expect(await screen.findByRole("option", { name: "王老师（语文）" })).toBeInTheDocument();
    expect(screen.queryByText(/本校教师名单加载失败/)).not.toBeInTheDocument();
  });

  // #1804：接口成功但确实没有在职教师时，才提示“本校暂无可选教师”。
  it("only claims no teachers when the list request succeeds with an empty result", async () => {
    const user = userEvent.setup();
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    useAuthStore.setState({ teacher: { id: "t1", schoolId: "school-1", name: "李老师" } as Teacher });
    vi.mocked(scannerService.scan).mockResolvedValue([new Blob([pngBytes], { type: "image/png" })]);
    vi.mocked(scannerService.listSchoolTeachers).mockResolvedValue([]);
    mount();
    await screen.findByRole("option", { name: /虹光640/ });
    await user.click(screen.getByRole("button", { name: "扫描第三方卡" }));
    expect(await screen.findByText("本校暂无可选教师，请联系学校管理员。")).toBeInTheDocument();
    expect(screen.queryByText(/本校教师名单加载失败/)).not.toBeInTheDocument();
  });

  // #1805：扫描一场的答题卡要能放大预览。
  it("shows a thumbnail for pending cards and opens a zoomed preview", async () => {
    const user = userEvent.setup();
    localStorage.setItem(SCANNER_SCHOOL_KEY, "school-1");
    useAuthStore.setState({ teacher: { id: "t1", schoolId: "school-1", name: "教师" } as Teacher });
    vi.mocked(readAnswerSheetQr).mockResolvedValue(null);
    mount();
    await screen.findByRole("option", { name: /虹光640/ });
    const input = document.querySelector("input[webkitdirectory]") as HTMLInputElement;
    await user.upload(input, pngFile("card-a.png"));
    await user.click(screen.getByRole("button", { name: "上传" }));
    expect(await screen.findByText(/待处理图片（1）/)).toBeInTheDocument();
    // 缩略图与“放大预览”入口同时存在。
    const thumbnail = screen.getByRole("button", { name: "放大预览 card-a.png" });
    expect(thumbnail.querySelector("img")).not.toBeNull();
    await user.click(screen.getByRole("button", { name: "放大预览" }));
    const preview = await screen.findByAltText("放大预览 card-a.png");
    expect(preview).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "上一张" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "下一张" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "关闭" }));
    await waitFor(() => expect(screen.queryByAltText("放大预览 card-a.png")).not.toBeInTheDocument());
  });
});
