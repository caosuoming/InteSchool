import { describe, expect, it } from "vitest";
import type { ResourceFolder } from "../../src/types/index.js";
import { runWithState } from "../runtime-db.js";
import type { AppState } from "../types.js";
import { resourceFolderService } from "./resourceFolder.js";

function state(resourceFolders: ResourceFolder[] = []): AppState {
  return {
    teachers: [],
    currentTeacherId: null,
    resourceFolders,
  };
}

describe("resource folder persistence", () => {
  it("moves documents between folders and preserves manual order", async () => {
    const appState = state();

    await runWithState(appState, async () => {
      const first = await resourceFolderService.createFolder(
        "teacher-1",
        "school-1",
        "examPaper",
        "月考",
        ["paper-1", "paper-2"],
      );
      const second = await resourceFolderService.createFolder(
        "teacher-1",
        "school-1",
        "examPaper",
        "期中",
        ["paper-3"],
      );

      await resourceFolderService.moveResources(second.id, ["paper-2"]);
      await resourceFolderService.reorderResources(second.id, ["paper-2", "paper-3"]);

      const folders = await resourceFolderService.listFolders("teacher-1", "examPaper");
      expect(folders.find((folder) => folder.id === first.id)?.resourceIds).toEqual(["paper-1"]);
      expect(folders.find((folder) => folder.id === second.id)?.resourceIds).toEqual(["paper-2", "paper-3"]);
    });
  });

  it("sorts default documents by creation time and preserves explicit ordering", async () => {
    const appState = state();
    Object.assign(appState, { examPapers: [
      { id: "older", createdAt: "2026-01-01" },
      { id: "newer", createdAt: "2026-02-01" },
      { id: "latest", createdAt: "2026-03-01" },
    ] });
    await runWithState(appState, async () => {
      const folder = await resourceFolderService.createFolder("teacher-1", "school-1", "examPaper", "试卷", ["older", "newer"]);
      expect(folder.resourceIds).toEqual(["newer", "older"]);
      await resourceFolderService.moveResources(folder.id, ["latest", "latest"]);
      expect((await resourceFolderService.listFolders("teacher-1", "examPaper"))[0].resourceIds)
        .toEqual(["latest", "newer", "older"]);
      await resourceFolderService.reorderResources(folder.id, ["older", "newer", "latest"]);
      expect((await resourceFolderService.listFolders("teacher-1", "examPaper"))[0].resourceIds)
        .toEqual(["older", "newer", "latest"]);
    });
  });

  it("creates newest folders first, swaps them and deletes independently", async () => {
    const appState = state();

    await runWithState(appState, async () => {
      const first = await resourceFolderService.createFolder(
        "teacher-1",
        "school-1",
        "lecture",
        "第一章",
        ["lecture-1"],
      );
      const second = await resourceFolderService.createFolder(
        "teacher-1",
        "school-1",
        "lecture",
        "第二章",
        ["lecture-2"],
      );

      await resourceFolderService.updateFolder(second.id, { name: "重点章节" });
      expect((await resourceFolderService.listFolders("teacher-1", "lecture")).map((folder) => folder.id))
        .toEqual([second.id, first.id]);

      await resourceFolderService.swapFolders(second.id, first.id);
      expect((await resourceFolderService.listFolders("teacher-1", "lecture")).map((folder) => folder.id))
        .toEqual([first.id, second.id]);
      const third = await resourceFolderService.createFolder("teacher-1", "school-1", "lecture", "第三章", []);
      expect((await resourceFolderService.listFolders("teacher-1", "lecture")).map((folder) => folder.id))
        .toEqual([third.id, first.id, second.id]);
      await resourceFolderService.deleteFolder(third.id);
      await resourceFolderService.deleteFolder(second.id);
      expect(await resourceFolderService.listFolders("teacher-1", "lecture"))
        .toEqual([expect.objectContaining({ id: first.id, resourceIds: ["lecture-1"] })]);
    });
  });
});
