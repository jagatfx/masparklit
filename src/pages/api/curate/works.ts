import type { APIRoute } from "astro";
import { jsonResponse, readJsonBody } from "../../../lib/auth";
import { requireCurator } from "../../../lib/curate-auth";
import { createWork, listAllWorksForCurator } from "../../../lib/curate-db";

export const prerender = false;

export const GET: APIRoute = (ctx) => {
  const user = requireCurator(ctx);
  if (user instanceof Response) return user;
  return jsonResponse({ works: listAllWorksForCurator() });
};

export const POST: APIRoute = async (ctx) => {
  const user = requireCurator(ctx);
  if (user instanceof Response) return user;
  const body = await readJsonBody<{
    title: string;
    year?: number | null;
    medium: string;
    summary?: string;
    technical_metadata?: unknown;
    primaryCreator?: { agentId?: string; newAgent?: { title: string; agent_type: string }; role: string };
  }>(ctx.request);
  if (!body || !body.title?.trim() || !body.medium) {
    return jsonResponse({ error: "title_and_medium_required" }, { status: 400 });
  }
  try {
    const work = createWork(user.id, {
      title: body.title.trim(),
      year: body.year ?? null,
      medium: body.medium,
      summary: body.summary?.trim() || null,
      technical_metadata: body.technical_metadata ?? null,
    });

    if (body.primaryCreator?.role) {
      const { createAgent, createContribution } = await import("../../../lib/curate-db");
      let agentId = body.primaryCreator.agentId ?? null;
      if (!agentId && body.primaryCreator.newAgent) {
        const agentType = ["person", "organization", "group"].includes(body.primaryCreator.newAgent.agent_type)
          ? (body.primaryCreator.newAgent.agent_type as "person" | "organization" | "group")
          : "person";
        const a = createAgent(user.id, {
          title: body.primaryCreator.newAgent.title.trim(),
          agent_type: agentType,
        });
        agentId = a.id;
      }
      if (agentId) {
        createContribution(user.id, {
          workId: work.id,
          agentId,
          role: body.primaryCreator.role.trim() || "Creator",
        });
      }
    }

    return jsonResponse({ work });
  } catch (e) {
    return jsonResponse({ error: (e as Error).message }, { status: 400 });
  }
};
