import Database from "better-sqlite3";
import path from "node:path";

let _db: Database.Database | null = null;
function db(): Database.Database {
  if (_db) return _db;
  const dbPath = path.resolve(process.cwd(), "data.db");
  _db = new Database(dbPath, { readonly: false, fileMustExist: true });
  _db.pragma("journal_mode = WAL");
  _db.pragma("foreign_keys = ON");
  return _db;
}

export type LogStatus = "planned" | "consuming" | "done";
export type ListKind = "recs" | "movement" | "group" | "path";

export interface ViewerLog {
  workSlug: string;
  status: LogStatus;
  rating: number | null;
  note: string | null;
  addedAt: number;
  updatedAt: number;
}

export interface ViewerList {
  id: string;
  title: string;
  description: string | null;
  kind: ListKind;
  createdAt: number;
  updatedAt: number;
  itemCount: number;
}

export interface ViewerListItem {
  listId: string;
  workSlug: string;
  note: string | null;
  position: number;
  addedAt: number;
}

export function listLogs(userId: string): ViewerLog[] {
  return db()
    .prepare(
      `SELECT work_slug AS workSlug, status, rating, note, added_at AS addedAt, updated_at AS updatedAt
       FROM ml_logs WHERE user_id = ? ORDER BY updated_at DESC`,
    )
    .all(userId) as ViewerLog[];
}

export function getLog(userId: string, workSlug: string): ViewerLog | null {
  return (
    (db()
      .prepare(
        `SELECT work_slug AS workSlug, status, rating, note, added_at AS addedAt, updated_at AS updatedAt
         FROM ml_logs WHERE user_id = ? AND work_slug = ?`,
      )
      .get(userId, workSlug) as ViewerLog | undefined) ?? null
  );
}

export function upsertLog(
  userId: string,
  workSlug: string,
  patch: { status: LogStatus; rating?: number | null; note?: string | null },
): ViewerLog {
  const now = Date.now();
  db()
    .prepare(
      `INSERT INTO ml_logs (user_id, work_slug, status, rating, note, added_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, work_slug) DO UPDATE SET
         status = excluded.status,
         rating = COALESCE(excluded.rating, ml_logs.rating),
         note = COALESCE(excluded.note, ml_logs.note),
         updated_at = excluded.updated_at`,
    )
    .run(userId, workSlug, patch.status, patch.rating ?? null, patch.note ?? null, now, now);
  return getLog(userId, workSlug)!;
}

export function deleteLog(userId: string, workSlug: string): void {
  db().prepare(`DELETE FROM ml_logs WHERE user_id = ? AND work_slug = ?`).run(userId, workSlug);
}

export function listLists(userId: string): ViewerList[] {
  return db()
    .prepare(
      `SELECT l.id, l.title, l.description, l.kind, l.created_at AS createdAt, l.updated_at AS updatedAt,
              COALESCE((SELECT COUNT(*) FROM ml_list_items i WHERE i.list_id = l.id), 0) AS itemCount
       FROM ml_lists l
       WHERE l.user_id = ?
       ORDER BY l.updated_at DESC`,
    )
    .all(userId) as ViewerList[];
}

export function getList(userId: string, listId: string): ViewerList | null {
  return (
    (db()
      .prepare(
        `SELECT id, title, description, kind, created_at AS createdAt, updated_at AS updatedAt,
                COALESCE((SELECT COUNT(*) FROM ml_list_items i WHERE i.list_id = ml_lists.id), 0) AS itemCount
         FROM ml_lists WHERE id = ? AND user_id = ?`,
      )
      .get(listId, userId) as ViewerList | undefined) ?? null
  );
}

export function getListItems(listId: string): ViewerListItem[] {
  return db()
    .prepare(
      `SELECT list_id AS listId, work_slug AS workSlug, note, position, added_at AS addedAt
       FROM ml_list_items WHERE list_id = ? ORDER BY position ASC`,
    )
    .all(listId) as ViewerListItem[];
}

export function createList(
  userId: string,
  input: { title: string; description?: string | null; kind: ListKind },
): ViewerList {
  const id = generateListId(input.title);
  const now = Date.now();
  db()
    .prepare(
      `INSERT INTO ml_lists (id, user_id, title, description, kind, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, userId, input.title, input.description ?? null, input.kind, now, now);
  return getList(userId, id)!;
}

export function deleteList(userId: string, listId: string): void {
  db().prepare(`DELETE FROM ml_list_items WHERE list_id IN (SELECT id FROM ml_lists WHERE id = ? AND user_id = ?)`)
    .run(listId, userId);
  db().prepare(`DELETE FROM ml_lists WHERE id = ? AND user_id = ?`).run(listId, userId);
}

export function addListItem(userId: string, listId: string, workSlug: string, note?: string | null): void {
  const list = getList(userId, listId);
  if (!list) throw new Error("List not found");
  const existing = db()
    .prepare(`SELECT 1 FROM ml_list_items WHERE list_id = ? AND work_slug = ?`)
    .get(listId, workSlug);
  if (existing) return;
  const positionRow = db()
    .prepare(`SELECT COALESCE(MAX(position) + 1, 0) AS next FROM ml_list_items WHERE list_id = ?`)
    .get(listId) as { next: number };
  const now = Date.now();
  db()
    .prepare(
      `INSERT INTO ml_list_items (list_id, work_slug, note, position, added_at) VALUES (?, ?, ?, ?, ?)`,
    )
    .run(listId, workSlug, note ?? null, positionRow.next, now);
  db().prepare(`UPDATE ml_lists SET updated_at = ? WHERE id = ? AND user_id = ?`).run(now, listId, userId);
}

export function removeListItem(userId: string, listId: string, workSlug: string): void {
  const list = getList(userId, listId);
  if (!list) throw new Error("List not found");
  db().prepare(`DELETE FROM ml_list_items WHERE list_id = ? AND work_slug = ?`).run(listId, workSlug);
  // resequence positions
  const items = getListItems(listId);
  const tx = db().transaction(() => {
    items.forEach((it, idx) => {
      db().prepare(`UPDATE ml_list_items SET position = ? WHERE list_id = ? AND work_slug = ?`).run(idx, listId, it.workSlug);
    });
    db().prepare(`UPDATE ml_lists SET updated_at = ? WHERE id = ? AND user_id = ?`).run(Date.now(), listId, userId);
  });
  tx();
}

export function listsContainingWork(userId: string, workSlug: string): ViewerList[] {
  return db()
    .prepare(
      `SELECT l.id, l.title, l.description, l.kind, l.created_at AS createdAt, l.updated_at AS updatedAt,
              COALESCE((SELECT COUNT(*) FROM ml_list_items i2 WHERE i2.list_id = l.id), 0) AS itemCount
       FROM ml_lists l
       WHERE l.user_id = ? AND EXISTS (
         SELECT 1 FROM ml_list_items i WHERE i.list_id = l.id AND i.work_slug = ?
       )
       ORDER BY l.updated_at DESC`,
    )
    .all(userId, workSlug) as ViewerList[];
}

function generateListId(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const suffix = Math.random().toString(36).slice(2, 8);
  return slug ? `${slug}-${suffix}` : `list-${suffix}`;
}

export const LIST_KIND_LABELS: Record<ListKind, string> = {
  recs: "Recommendations",
  movement: "Movement",
  group: "Group / Circle",
  path: "Viewing Path",
};
