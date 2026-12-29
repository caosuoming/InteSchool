import type { ResourceFolder, ResourceFolderType } from "../src/types/index.js";
import type { ResourceRecord } from "./resource-page.js";
import type { AppState, TeacherRecord } from "./types.js";
import { isSubjectScopedResource } from "./lib/resource-subject.js";

export const ALBUM_COLLECTIONS = {
  examPapers: "examPaper",
  lectures: "lecture",
  coursewares: "courseware",
} as const;

export type AlbumCollection = keyof typeof ALBUM_COLLECTIONS;
export type ResourceAlbum = ResourceFolder;
export type AlbumListRow = { kind: "album"; id: string } | { kind: "document"; id: string };

export function albumCollection(collection: string): AlbumCollection | undefined {
  return Object.hasOwn(ALBUM_COLLECTIONS, collection) ? collection as AlbumCollection : undefined;
}

export function resourceTypeForAlbum(collection: AlbumCollection): ResourceFolderType {
  return ALBUM_COLLECTIONS[collection];
}

export function compareAlbums(left: ResourceAlbum, right: ResourceAlbum): number {
  return (left.sortOrder ?? 0) - (right.sortOrder ?? 0)
    || right.createdAt.localeCompare(left.createdAt) || left.id.localeCompare(right.id);
}

export function orderedAlbumResourceIds(
  state: AppState,
  collection: AlbumCollection,
  album: ResourceAlbum,
): string[] {
  const ids = [...new Set(album.resourceIds)];
  if (album.manualResourceOrder) return ids;
  const dates = new Map(((state[collection] || []) as ResourceRecord[])
    .map((item) => [item.id, item.createdAt]));
  return ids.sort((left, right) => (dates.get(right) || "").localeCompare(dates.get(left) || ""));
}

export function visibleAlbums(
  state: AppState,
  collection: AlbumCollection,
  teacher: TeacherRecord,
  documentIds: ReadonlySet<string>,
): ResourceAlbum[] {
  const resourceType = resourceTypeForAlbum(collection);
  return ((state.resourceFolders || []) as ResourceAlbum[])
    .filter((album) => album.teacherId === teacher.id && album.resourceType === resourceType
      && isSubjectScopedResource(state, teacher, album as unknown as Record<string, unknown>)
      && orderedAlbumResourceIds(state, collection, album).some((id) => documentIds.has(id)))
    .sort(compareAlbums);
}
