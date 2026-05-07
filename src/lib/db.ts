import Database from "better-sqlite3";
import path from "node:path";

let _db: Database.Database | null = null;

function db(): Database.Database {
  if (_db) return _db;
  const dbPath = path.resolve(process.cwd(), "data.db");
  _db = new Database(dbPath, { readonly: false, fileMustExist: true });
  _db.pragma("journal_mode = WAL");
  return _db;
}

export type Work = {
  id: string;
  slug: string;
  title: string;
  year: number | null;
  medium: string;
  summary: string | null;
  cover_image: string | null;
};

export type Agent = {
  id: string;
  slug: string;
  title: string;
  agent_type: string;
  bio: string | null;
  birth_year: number | null;
  death_year: number | null;
  nationality: string | null;
};

export type Connection = {
  id: string;
  slug: string;
  title: string;
  source_work: string;
  target_work: string;
  connection_type: string;
  theory: unknown | null;
  confidence: number | null;
};

export type Contribution = {
  id: string;
  slug: string;
  title: string;
  work: string;
  agent: string;
  role: string;
  context: string | null;
};

const PUBLISHED = "status = 'published' AND deleted_at IS NULL";

export type WorkStats = Work & {
  primaryCreator: { title: string; slug: string; role: string } | null;
  inboundCount: number;
  outboundCount: number;
};

export function enrichWork(work: Work): WorkStats {
  const creator = db()
    .prepare(
      `SELECT a.title, a.slug, c.role
       FROM ec_contributions c
       JOIN ec_agents a ON a.id = c.agent
       WHERE c.work = ? AND c.status = 'published' AND c.deleted_at IS NULL
         AND a.status = 'published' AND a.deleted_at IS NULL
       ORDER BY c.created_at ASC LIMIT 1`,
    )
    .get(work.id) as { title: string; slug: string; role: string } | undefined;

  const counts = db()
    .prepare(
      `SELECT
         SUM(CASE WHEN target_work = ? THEN 1 ELSE 0 END) AS inbound,
         SUM(CASE WHEN source_work = ? THEN 1 ELSE 0 END) AS outbound
       FROM ec_connections WHERE ${PUBLISHED}`,
    )
    .get(work.id, work.id) as { inbound: number | null; outbound: number | null };

  return {
    ...work,
    primaryCreator: creator ?? null,
    inboundCount: counts.inbound ?? 0,
    outboundCount: counts.outbound ?? 0,
  };
}

export function enrichWorks(works: Work[]): WorkStats[] {
  return works.map(enrichWork);
}

export function getAllWorks(): Work[] {
  return db()
    .prepare(`SELECT id, slug, title, year, medium, summary, cover_image FROM ec_works WHERE ${PUBLISHED} ORDER BY year ASC, title ASC`)
    .all() as Work[];
}

export function getWorkBySlug(slug: string): Work | null {
  return (db()
    .prepare(`SELECT id, slug, title, year, medium, summary, cover_image FROM ec_works WHERE slug = ? AND ${PUBLISHED}`)
    .get(slug) as Work | undefined) ?? null;
}

export function getWorkById(id: string): Work | null {
  return (db()
    .prepare(`SELECT id, slug, title, year, medium, summary, cover_image FROM ec_works WHERE id = ? AND ${PUBLISHED}`)
    .get(id) as Work | undefined) ?? null;
}

export function getConnectionsForWorkId(workId: string): Connection[] {
  return db()
    .prepare(
      `SELECT id, slug, title, source_work, target_work, connection_type, theory, confidence
       FROM ec_connections
       WHERE (source_work = ? OR target_work = ?) AND ${PUBLISHED}`,
    )
    .all(workId, workId) as Connection[];
}

export function getAllConnections(): Connection[] {
  return db()
    .prepare(
      `SELECT id, slug, title, source_work, target_work, connection_type, theory, confidence
       FROM ec_connections WHERE ${PUBLISHED}`,
    )
    .all() as Connection[];
}

export function getContributionsForWorkId(workId: string): (Contribution & { agent_title: string; agent_slug: string })[] {
  return db()
    .prepare(
      `SELECT c.id, c.slug, c.title, c.work, c.agent, c.role, c.context,
              a.title AS agent_title, a.slug AS agent_slug
       FROM ec_contributions c
       JOIN ec_agents a ON a.id = c.agent
       WHERE c.work = ? AND c.${"status"} = 'published' AND c.deleted_at IS NULL`,
    )
    .all(workId) as (Contribution & { agent_title: string; agent_slug: string })[];
}

export type GraphNode = { id: string; slug: string; title: string; medium: string; year: number | null };
export type GraphEdge = { id: string; source: string; target: string; type: string; title: string; theoryHtml: string | null };

export function neighborhoodGraph(workId: string, hops = 1): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const visited = new Set<string>();
  const frontier = new Set<string>([workId]);
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];

  for (let depth = 0; depth <= hops; depth++) {
    const ids = [...frontier].filter((id) => !visited.has(id));
    if (ids.length === 0) break;

    const placeholders = ids.map(() => "?").join(",");
    const works = db()
      .prepare(
        `SELECT id, slug, title, medium, year FROM ec_works WHERE id IN (${placeholders}) AND ${PUBLISHED}`,
      )
      .all(...ids) as GraphNode[];
    nodes.push(...works);
    ids.forEach((id) => visited.add(id));
    frontier.clear();

    if (depth === hops) break;

    const conns = db()
      .prepare(
        `SELECT id, source_work, target_work, connection_type, title, theory
         FROM ec_connections
         WHERE (source_work IN (${placeholders}) OR target_work IN (${placeholders})) AND ${PUBLISHED}`,
      )
      .all(...ids, ...ids) as Array<{
        id: string;
        source_work: string;
        target_work: string;
        connection_type: string;
        title: string;
        theory: string | null;
      }>;

    for (const c of conns) {
      const edgeKey = c.id;
      if (edges.some((e) => e.id === edgeKey)) continue;
      edges.push({
        id: c.id,
        source: c.source_work,
        target: c.target_work,
        type: c.connection_type,
        title: c.title,
        theoryHtml: portableTextToHtml(c.theory),
      });
      if (!visited.has(c.source_work)) frontier.add(c.source_work);
      if (!visited.has(c.target_work)) frontier.add(c.target_work);
    }
  }

  return { nodes, edges };
}

export function portableTextToHtml(raw: unknown): string | null {
  if (!raw) return null;
  let blocks: any[];
  try {
    blocks = typeof raw === "string" ? JSON.parse(raw) : (raw as any[]);
  } catch {
    return null;
  }
  if (!Array.isArray(blocks)) return null;
  return blocks
    .map((b) => {
      if (b?._type !== "block" || !Array.isArray(b.children)) return "";
      const text = b.children
        .map((c: any) => (c?._type === "span" ? String(c.text ?? "") : ""))
        .join("");
      return `<p>${escapeHtml(text)}</p>`;
    })
    .join("");
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
