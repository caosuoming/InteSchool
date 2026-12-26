import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  RECYCLE_BIN_FILTER_LABEL,
  RECYCLE_BIN_FILTER_VALUE,
  isRecycledResource,
  recycledAtLabel,
  supportsRecycleBin,
  withRecycleBinOption,
} from "@/lib/resource-recycle-bin";
import {
  ResourceRecycleBinPanel,
  type RecycleBinItem,
} from "@/components/resource/ResourceRecycleBinPanel";

describe("资源回收站筛选辅助", () => {
  it("把历史数据（无 deletedAt）视为未删除", () => {
    expect(isRecycledResource(undefined)).toBe(false);
    expect(isRecycledResource(null)).toBe(false);
    expect(isRecycledResource({})).toBe(false);
    expect(isRecycledResource({ deletedAt: "" })).toBe(false);
    expect(isRecycledResource({ deletedAt: "2026-02-01T00:00:00.000Z" })).toBe(true);
  });

  it("五个资源库都支持回收站", () => {
    for (const tab of ["examPaper", "lecture", "courseware", "material", "answerSheet"]) {
      expect(supportsRecycleBin(tab), tab).toBe(true);
    }
    expect(supportsRecycleBin("question")).toBe(false);
    expect(supportsRecycleBin("basket")).toBe(false);
    expect(supportsRecycleBin("board")).toBe(false);
  });

  it("把回收站入口追加到下拉最下面", () => {
    const options = [{ value: "uploaded", label: "上传原稿" }, { value: "extracted", label: "拆解稿" }];
    const withBin = withRecycleBinOption(options);
    expect(withBin).toHaveLength(3);
    expect(withBin[2]).toEqual({ value: RECYCLE_BIN_FILTER_VALUE, label: RECYCLE_BIN_FILTER_LABEL });
    // 原选项顺序不变。
    expect(withBin.slice(0, 2)).toEqual(options);
  });

  it("为已删除文档生成中文删除时间文案", () => {
    expect(recycledAtLabel(undefined)).toBe("删除时间未知");
    expect(recycledAtLabel("not-a-date")).toBe("删除时间未知");
    expect(recycledAtLabel("2026-02-01T00:00:00.000Z")).toContain("删除于");
  });
});

describe("ResourceRecycleBinPanel", () => {
  const items: RecycleBinItem[] = [
    { id: "paper-1", title: "函数单元测验", deletedAt: "2026-02-01T00:00:00.000Z", grade: "高一" },
    { id: "paper-2", title: "数列综合卷", deletedAt: "2026-02-02T00:00:00.000Z", grade: "高二" },
  ];

  it("回收站为空时给出中文空状态", () => {
    render(
      <ResourceRecycleBinPanel
        libraryLabel="试卷库"
        items={[]}
        loading={false}
        workingId={null}
        onRestore={vi.fn()}
        onPurge={vi.fn()}
      />,
    );

    expect(screen.getByText("试卷库回收站为空")).toBeInTheDocument();
    expect(screen.getByText(/撤销删除或彻底删除/)).toBeInTheDocument();
  });

  it("加载中展示加载指示", () => {
    render(
      <ResourceRecycleBinPanel
        libraryLabel="讲义库"
        items={[]}
        loading
        workingId={null}
        onRestore={vi.fn()}
        onPurge={vi.fn()}
      />,
    );

    expect(screen.getByTestId("resource-recycle-bin-loading")).toBeInTheDocument();
  });

  it("列出回收站文档并只提供撤销删除与彻底删除两个操作", () => {
    render(
      <ResourceRecycleBinPanel
        libraryLabel="试卷库"
        items={items}
        loading={false}
        workingId={null}
        onRestore={vi.fn()}
        onPurge={vi.fn()}
      />,
    );

    expect(screen.getByText("函数单元测验")).toBeInTheDocument();
    expect(screen.getByText("数列综合卷")).toBeInTheDocument();
    expect(screen.getByTestId("recycle-bin-summary")).toHaveTextContent("共 2 项");

    const first = screen.getByTestId("recycle-bin-item-paper-1");
    expect(within(first).getByRole("button", { name: "撤销删除：函数单元测验" })).toBeInTheDocument();
    expect(within(first).getByRole("button", { name: "彻底删除：函数单元测验" })).toBeInTheDocument();
    // 回收站条目不提供编辑、分享等常规操作。
    expect(within(first).queryByRole("button", { name: /分享|修改|编辑/ })).not.toBeInTheDocument();
  });

  it("点击撤销删除直接调用恢复接口", async () => {
    const onRestore = vi.fn().mockResolvedValue(undefined);
    render(
      <ResourceRecycleBinPanel
        libraryLabel="试卷库"
        items={items}
        loading={false}
        workingId={null}
        onRestore={onRestore}
        onPurge={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "撤销删除：函数单元测验" }));
    await waitFor(() => expect(onRestore).toHaveBeenCalledWith("paper-1"));
  });

  it("彻底删除需要二次确认，取消后不调用接口", async () => {
    const onPurge = vi.fn().mockResolvedValue(undefined);
    render(
      <ResourceRecycleBinPanel
        libraryLabel="试卷库"
        items={items}
        loading={false}
        workingId={null}
        onRestore={vi.fn()}
        onPurge={onPurge}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "彻底删除：函数单元测验" }));
    expect(screen.getByTestId("recycle-bin-purge-confirm"))
      .toHaveTextContent("确定彻底删除「函数单元测验」吗？");

    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    await waitFor(() => expect(screen.queryByTestId("recycle-bin-purge-confirm")).not.toBeInTheDocument());
    expect(onPurge).not.toHaveBeenCalled();
  });

  it("确认后调用彻底删除接口并关闭确认框", async () => {
    const onPurge = vi.fn().mockResolvedValue(undefined);
    render(
      <ResourceRecycleBinPanel
        libraryLabel="试卷库"
        items={items}
        loading={false}
        workingId={null}
        onRestore={vi.fn()}
        onPurge={onPurge}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "彻底删除：数列综合卷" }));
    fireEvent.click(screen.getByRole("button", { name: "确认彻底删除" }));

    await waitFor(() => expect(onPurge).toHaveBeenCalledWith("paper-2"));
    await waitFor(() => expect(screen.queryByTestId("recycle-bin-purge-confirm")).not.toBeInTheDocument());
  });

  it("处理中的条目禁用全部操作，避免重复提交", () => {
    render(
      <ResourceRecycleBinPanel
        libraryLabel="试卷库"
        items={items}
        loading={false}
        workingId="paper-1"
        onRestore={vi.fn()}
        onPurge={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: "撤销删除：函数单元测验" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "彻底删除：函数单元测验" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "撤销删除：数列综合卷" })).toBeDisabled();
  });

  it("撤销删除失败时保持列表并允许重试", async () => {
    const onRestore = vi.fn().mockRejectedValueOnce(new Error("无权撤销删除")).mockResolvedValueOnce(undefined);
    render(
      <ResourceRecycleBinPanel
        libraryLabel="试卷库"
        items={items}
        loading={false}
        workingId={null}
        onRestore={onRestore}
        onPurge={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "撤销删除：函数单元测验" }));
    await waitFor(() => expect(onRestore).toHaveBeenCalledTimes(1));
    expect(screen.getByText("函数单元测验")).toBeInTheDocument();
    const retry = screen.getByRole("button", { name: "撤销删除：函数单元测验" });
    await waitFor(() => expect(retry).not.toBeDisabled());

    fireEvent.click(retry);
    await waitFor(() => expect(onRestore).toHaveBeenCalledTimes(2));
  });

  it("彻底删除失败时保留确认框以便重试", async () => {
    const onPurge = vi.fn().mockRejectedValueOnce(new Error("无权彻底删除"));
    render(
      <ResourceRecycleBinPanel
        libraryLabel="试卷库"
        items={items}
        loading={false}
        workingId={null}
        onRestore={vi.fn()}
        onPurge={onPurge}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "彻底删除：函数单元测验" }));
    fireEvent.click(screen.getByRole("button", { name: "确认彻底删除" }));

    await waitFor(() => expect(onPurge).toHaveBeenCalledWith("paper-1"));
    expect(screen.getByTestId("recycle-bin-purge-confirm"))
      .toHaveTextContent("确定彻底删除「函数单元测验」吗？");
    await waitFor(() => expect(screen.getByRole("button", { name: "确认彻底删除" })).not.toBeDisabled());
  });

  it("未命名资源使用兜底标题", () => {
    render(
      <ResourceRecycleBinPanel
        libraryLabel="素材库"
        items={[{ id: "material-1", deletedAt: "2026-02-01T00:00:00.000Z" }]}
        loading={false}
        workingId={null}
        onRestore={vi.fn()}
        onPurge={vi.fn()}
      />,
    );

    expect(screen.getByText("未命名资源")).toBeInTheDocument();
  });
});
