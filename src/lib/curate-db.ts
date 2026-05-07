import Database from "better-sqlite3";
import path from "node:path";
import { randomUUID } from "node:crypto";

let _db: Database.Database | null = null;
function db(): Database.Database {
  if (_db) return _db;
  const dbPath = path.resolve(process.cwd(), "data.db");
  _db = new Database(dbPath, { readonly: false, fileMustExist: true });
  _db.pragma("journal_mode = WAL");
  _db.pragma("foreign_keys = ON");
  return _db;
}

function nowIso(): string {
  return new Date().toISOString();
}

function newId(): string {
  // EmDash uses ULIDs; UUID4 also works as TEXT primary key. Lowercase + no dashes for compactness.
  return randomUUID().replace(/-/g, "").toLowerCase();
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function uniqueSlug(table: string, base: string, excludeId?: string): string {
  let slug = base || "untitled";
  let n = 1;
  const stmt = db().prepare(`SELECT 1 FROM ${table} WHERE slug = ? AND (id != ? OR ? = '')`);
  while (stmt.get(slug, excludeId ?? "", excludeId ?? "")) {
    n += 1;
    slug = `${base || "untitled"}-${n}`;
  }
  return slug;
}

// ----- Works -----

export interface CreateWorkInput {
  title: string;
  year?: number | null;
  medium: string;
  summary?: string | null;
  cover_image?: string | null;
  technical_metadata?: unknown;
}

export interface UpdateWorkInput extends Partial<CreateWorkInput> {
  id: string;
}

export function createWork(authorId: string, input: CreateWorkInput): { id: string; slug: string } {
  const id = newId();
  const slug = uniqueSlug("ec_works", slugify(input.title));
  const now = nowIso();
  db()
    .prepare(
      `INSERT INTO ec_works
        (id, slug, status, author_id, created_at, updated_at, published_at, locale, version,
         title, year, medium, summary, cover_image, technical_metadata)
       VALUES (?, ?, 'published', ?, ?, ?, ?, 'en', 1, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      slug,
      authorId,
      now,
      now,
      now,
      input.title,
      input.year ?? null,
      input.medium,
      input.summary ?? null,
      input.cover_image ?? null,
      input.technical_metadata != null ? JSON.stringify(input.technical_metadata) : null,
    );
  return { id, slug };
}

export function updateWork(input: UpdateWorkInput): void {
  const sets: string[] = [];
  const vals: any[] = [];
  if (input.title !== undefined) { sets.push("title = ?"); vals.push(input.title); }
  if (input.year !== undefined) { sets.push("year = ?"); vals.push(input.year); }
  if (input.medium !== undefined) { sets.push("medium = ?"); vals.push(input.medium); }
  if (input.summary !== undefined) { sets.push("summary = ?"); vals.push(input.summary); }
  if (input.cover_image !== undefined) { sets.push("cover_image = ?"); vals.push(input.cover_image); }
  if (input.technical_metadata !== undefined) {
    sets.push("technical_metadata = ?");
    vals.push(input.technical_metadata != null ? JSON.stringify(input.technical_metadata) : null);
  }
  if (input.title !== undefined) {
    sets.push("slug = ?");
    vals.push(uniqueSlug("ec_works", slugify(input.title), input.id));
  }
  sets.push("updated_at = ?");
  vals.push(nowIso());
  vals.push(input.id);
  db().prepare(`UPDATE ec_works SET ${sets.join(", ")} WHERE id = ?`).run(...vals);
}

export function deleteWork(id: string): void {
  // Soft delete: EmDash respects deleted_at IS NULL filter
  db().prepare(`UPDATE ec_works SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(nowIso(), nowIso(), id);
  // Hard-delete dependent connections + contributions (don't want orphans clogging graph)
  db().prepare(`UPDATE ec_connections SET deleted_at = ?, updated_at = ? WHERE source_work = ? OR target_work = ?`)
    .run(nowIso(), nowIso(), id, id);
  db().prepare(`UPDATE ec_contributions SET deleted_at = ?, updated_at = ? WHERE work = ?`)
    .run(nowIso(), nowIso(), id);
}

// ----- Agents -----

export interface CreateAgentInput {
  title: string; // name
  agent_type: "person" | "organization" | "group";
  bio?: string | null;
  birth_year?: number | null;
  death_year?: number | null;
  nationality?: string | null;
  portrait?: string | null;
}

export interface UpdateAgentInput extends Partial<CreateAgentInput> {
  id: string;
}

export function createAgent(authorId: string, input: CreateAgentInput): { id: string; slug: string } {
  const id = newId();
  const slug = uniqueSlug("ec_agents", slugify(input.title));
  const now = nowIso();
  db()
    .prepare(
      `INSERT INTO ec_agents
        (id, slug, status, author_id, created_at, updated_at, published_at, locale, version,
         title, agent_type, bio, birth_year, death_year, nationality, portrait)
       VALUES (?, ?, 'published', ?, ?, ?, ?, 'en', 1, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      slug,
      authorId,
      now,
      now,
      now,
      input.title,
      input.agent_type,
      input.bio ?? null,
      input.birth_year ?? null,
      input.death_year ?? null,
      input.nationality ?? null,
      input.portrait ?? null,
    );
  return { id, slug };
}

export function updateAgent(input: UpdateAgentInput): void {
  const sets: string[] = [];
  const vals: any[] = [];
  for (const k of ["title", "agent_type", "bio", "birth_year", "death_year", "nationality", "portrait"] as const) {
    if (input[k] !== undefined) {
      sets.push(`${k} = ?`);
      vals.push(input[k] ?? null);
    }
  }
  if (input.title !== undefined) {
    sets.push("slug = ?");
    vals.push(uniqueSlug("ec_agents", slugify(input.title), input.id));
  }
  sets.push("updated_at = ?");
  vals.push(nowIso());
  vals.push(input.id);
  db().prepare(`UPDATE ec_agents SET ${sets.join(", ")} WHERE id = ?`).run(...vals);
}

export function deleteAgent(id: string): void {
  db().prepare(`UPDATE ec_agents SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(nowIso(), nowIso(), id);
  db().prepare(`UPDATE ec_contributions SET deleted_at = ?, updated_at = ? WHERE agent = ?`)
    .run(nowIso(), nowIso(), id);
}

// ----- Contributions -----

export interface CreateContributionInput {
  workId: string;
  agentId: string;
  role: string;
  context?: string | null;
}

export function createContribution(authorId: string, input: CreateContributionInput): { id: string } {
  const id = newId();
  // Derive title automatically
  const work = db().prepare(`SELECT title FROM ec_works WHERE id = ?`).get(input.workId) as { title: string } | undefined;
  const agent = db().prepare(`SELECT title FROM ec_agents WHERE id = ?`).get(input.agentId) as { title: string } | undefined;
  const title = `${agent?.title ?? "Agent"} as ${input.role} of ${work?.title ?? "Work"}`;
  const slug = uniqueSlug("ec_contributions", slugify(title));
  const now = nowIso();
  db()
    .prepare(
      `INSERT INTO ec_contributions
        (id, slug, status, author_id, created_at, updated_at, published_at, locale, version,
         title, work, agent, role, context)
       VALUES (?, ?, 'published', ?, ?, ?, ?, 'en', 1, ?, ?, ?, ?, ?)`,
    )
    .run(id, slug, authorId, now, now, now, title, input.workId, input.agentId, input.role, input.context ?? null);
  return { id };
}

export function deleteContribution(id: string): void {
  db().prepare(`UPDATE ec_contributions SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(nowIso(), nowIso(), id);
}

// ----- Connections -----

export interface CreateConnectionInput {
  sourceWorkId: string;
  targetWorkId: string;
  connectionType: string;
  theory?: string | null; // plain text; we wrap into portable text
  confidence?: number | null;
}

export interface UpdateConnectionInput extends Partial<Omit<CreateConnectionInput, "sourceWorkId" | "targetWorkId">> {
  id: string;
  sourceWorkId?: string;
  targetWorkId?: string;
}

function wrapTheory(text: string | null | undefined): string | null {
  if (!text || !text.trim()) return null;
  // Split on blank lines into paragraphs
  const paragraphs = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return JSON.stringify(
    paragraphs.map((p, idx) => ({
      _type: "block",
      _key: `b${Date.now().toString(36)}${idx}`,
      style: "normal",
      children: [{ _type: "span", _key: `s${Date.now().toString(36)}${idx}`, text: p }],
    })),
  );
}

export function createConnection(authorId: string, input: CreateConnectionInput): { id: string } {
  const id = newId();
  const source = db().prepare(`SELECT title FROM ec_works WHERE id = ?`).get(input.sourceWorkId) as { title: string } | undefined;
  const target = db().prepare(`SELECT title FROM ec_works WHERE id = ?`).get(input.targetWorkId) as { title: string } | undefined;
  const title = `${source?.title ?? "Source"} → ${target?.title ?? "Target"}`;
  const slug = uniqueSlug("ec_connections", slugify(title));
  const now = nowIso();
  db()
    .prepare(
      `INSERT INTO ec_connections
        (id, slug, status, author_id, created_at, updated_at, published_at, locale, version,
         title, source_work, target_work, connection_type, theory, confidence)
       VALUES (?, ?, 'published', ?, ?, ?, ?, 'en', 1, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id, slug, authorId, now, now, now,
      title,
      input.sourceWorkId,
      input.targetWorkId,
      input.connectionType,
      wrapTheory(input.theory),
      input.confidence ?? null,
    );
  return { id };
}

export function updateConnection(input: UpdateConnectionInput): void {
  const sets: string[] = [];
  const vals: any[] = [];
  if (input.sourceWorkId !== undefined) { sets.push("source_work = ?"); vals.push(input.sourceWorkId); }
  if (input.targetWorkId !== undefined) { sets.push("target_work = ?"); vals.push(input.targetWorkId); }
  if (input.connectionType !== undefined) { sets.push("connection_type = ?"); vals.push(input.connectionType); }
  if (input.theory !== undefined) { sets.push("theory = ?"); vals.push(wrapTheory(input.theory)); }
  if (input.confidence !== undefined) { sets.push("confidence = ?"); vals.push(input.confidence); }
  sets.push("updated_at = ?");
  vals.push(nowIso());
  vals.push(input.id);
  db().prepare(`UPDATE ec_connections SET ${sets.join(", ")} WHERE id = ?`).run(...vals);
}

export function deleteConnection(id: string): void {
  db().prepare(`UPDATE ec_connections SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(nowIso(), nowIso(), id);
}

// ----- Listings (curator views — including drafts and own content) -----

export interface CurateWork {
  id: string;
  slug: string;
  title: string;
  year: number | null;
  medium: string;
  summary: string | null;
  primaryCreator: string | null;
  inboundCount: number;
  outboundCount: number;
  updated_at: string;
}

export function listAllWorksForCurator(): CurateWork[] {
  const rows = db()
    .prepare(
      `SELECT w.id, w.slug, w.title, w.year, w.medium, w.summary, w.updated_at,
              (SELECT a.title FROM ec_contributions c
                 JOIN ec_agents a ON a.id = c.agent
                 WHERE c.work = w.id AND c.deleted_at IS NULL AND a.deleted_at IS NULL
                 ORDER BY c.created_at ASC LIMIT 1) AS primaryCreator,
              (SELECT COUNT(*) FROM ec_connections WHERE target_work = w.id AND deleted_at IS NULL) AS inboundCount,
              (SELECT COUNT(*) FROM ec_connections WHERE source_work = w.id AND deleted_at IS NULL) AS outboundCount
       FROM ec_works w WHERE w.deleted_at IS NULL
       ORDER BY w.updated_at DESC`,
    )
    .all() as CurateWork[];
  return rows;
}

export interface CurateAgent {
  id: string;
  slug: string;
  title: string;
  agent_type: string;
  bio: string | null;
  birth_year: number | null;
  death_year: number | null;
  nationality: string | null;
  workCount: number;
  updated_at: string;
}

export function listAllAgentsForCurator(): CurateAgent[] {
  return db()
    .prepare(
      `SELECT a.id, a.slug, a.title, a.agent_type, a.bio, a.birth_year, a.death_year, a.nationality, a.updated_at,
              (SELECT COUNT(*) FROM ec_contributions c WHERE c.agent = a.id AND c.deleted_at IS NULL) AS workCount
       FROM ec_agents a WHERE a.deleted_at IS NULL
       ORDER BY a.updated_at DESC`,
    )
    .all() as CurateAgent[];
}

export function findAgentByName(name: string): { id: string; title: string } | null {
  return (db()
    .prepare(`SELECT id, title FROM ec_agents WHERE LOWER(title) = LOWER(?) AND deleted_at IS NULL`)
    .get(name.trim()) as { id: string; title: string } | undefined) ?? null;
}
