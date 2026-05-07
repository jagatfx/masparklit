import type { APIRoute } from "astro";
import { jsonResponse, readJsonBody } from "../../../lib/auth";
import { requireCurator } from "../../../lib/curate-auth";
import { createAgent, listAllAgentsForCurator } from "../../../lib/curate-db";

export const prerender = false;

export const GET: APIRoute = (ctx) => {
  const user = requireCurator(ctx);
  if (user instanceof Response) return user;
  return jsonResponse({ agents: listAllAgentsForCurator() });
};

export const POST: APIRoute = async (ctx) => {
  const user = requireCurator(ctx);
  if (user instanceof Response) return user;
  const body = await readJsonBody<{
    title: string;
    agent_type: "person" | "organization" | "group";
    bio?: string;
    birth_year?: number | null;
    death_year?: number | null;
    nationality?: string;
  }>(ctx.request);
  if (!body || !body.title?.trim() || !body.agent_type) {
    return jsonResponse({ error: "title_and_agent_type_required" }, { status: 400 });
  }
  if (!["person", "organization", "group"].includes(body.agent_type)) {
    return jsonResponse({ error: "invalid_agent_type" }, { status: 400 });
  }
  try {
    const agent = createAgent(user.id, {
      title: body.title.trim(),
      agent_type: body.agent_type,
      bio: body.bio?.trim() || null,
      birth_year: body.birth_year ?? null,
      death_year: body.death_year ?? null,
      nationality: body.nationality?.trim() || null,
    });
    return jsonResponse({ agent });
  } catch (e) {
    return jsonResponse({ error: (e as Error).message }, { status: 400 });
  }
};
