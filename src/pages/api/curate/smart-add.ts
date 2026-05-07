import type { APIRoute } from "astro";
import { jsonResponse, readJsonBody } from "../../../lib/auth";
import { requireCurator } from "../../../lib/curate-auth";
import { smartAdd, SmartAddError } from "../../../lib/smart-add";
import {
  createWork,
  createAgent,
  createContribution,
  createConnection,
  findAgentByName,
  type CreateWorkInput,
  type CreateAgentInput,
} from "../../../lib/curate-db";

export const prerender = false;

// Stage 1: extract proposal from URL.
export const POST: APIRoute = async (ctx) => {
  const user = requireCurator(ctx);
  if (user instanceof Response) return user;
  const body = await readJsonBody<{ url?: string; commit?: any }>(ctx.request);
  if (!body) return jsonResponse({ error: "invalid_body" }, { status: 400 });

  // Stage 2: commit a previously-extracted (and edited) proposal.
  if (body.commit) {
    return commitProposal(user.id, body.commit);
  }

  if (!body.url) return jsonResponse({ error: "url_required" }, { status: 400 });

  try {
    const proposal = await smartAdd(body.url);
    return jsonResponse({ proposal });
  } catch (e) {
    if (e instanceof SmartAddError) {
      return jsonResponse({ error: e.message, code: e.code }, { status: 400 });
    }
    return jsonResponse({ error: (e as Error).message ?? "smart_add_failed" }, { status: 500 });
  }
};

interface CommitInput {
  primaryWork?: CreateWorkInput & { include?: boolean };
  agents?: Array<{ name: string; type: "person" | "organization" | "group"; role: string; include?: boolean }>;
  relatedWorks?: Array<{
    title: string;
    year: number | null;
    medium: string;
    relationship: string;
    rationale?: string;
    include?: boolean;
  }>;
}

async function commitProposal(userId: string, input: CommitInput): Promise<Response> {
  const created: { workId?: string; relatedWorkIds: string[]; agentIds: string[]; contributionIds: string[]; connectionIds: string[] } = {
    relatedWorkIds: [],
    agentIds: [],
    contributionIds: [],
    connectionIds: [],
  };

  let primaryWorkId: string | undefined;
  if (input.primaryWork && input.primaryWork.include !== false) {
    const w = createWork(userId, {
      title: input.primaryWork.title,
      year: input.primaryWork.year ?? null,
      medium: input.primaryWork.medium,
      summary: input.primaryWork.summary ?? null,
    });
    primaryWorkId = w.id;
    created.workId = w.id;
  }

  if (input.agents && primaryWorkId) {
    for (const a of input.agents.filter((x) => x.include !== false && x.name?.trim())) {
      let agentId: string;
      const existing = findAgentByName(a.name);
      if (existing) {
        agentId = existing.id;
      } else {
        const created2 = createAgent(userId, {
          title: a.name.trim(),
          agent_type: a.type,
        });
        agentId = created2.id;
        created.agentIds.push(agentId);
      }
      const contrib = createContribution(userId, {
        workId: primaryWorkId,
        agentId,
        role: a.role || "Creator",
      });
      created.contributionIds.push(contrib.id);
    }
  }

  if (input.relatedWorks && primaryWorkId) {
    for (const rw of input.relatedWorks.filter((x) => x.include !== false && x.title?.trim())) {
      const created2 = createWork(userId, {
        title: rw.title.trim(),
        year: rw.year ?? null,
        medium: rw.medium,
        summary: null,
      });
      created.relatedWorkIds.push(created2.id);
      const conn = createConnection(userId, {
        // Related work influenced the primary work — source is the related, target is primary.
        sourceWorkId: created2.id,
        targetWorkId: primaryWorkId,
        connectionType: rw.relationship,
        theory: rw.rationale ?? null,
        confidence: null,
      });
      created.connectionIds.push(conn.id);
    }
  }

  return jsonResponse({ ok: true, created });
}
