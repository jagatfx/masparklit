import type { APIRoute } from "astro";
import { jsonResponse, readJsonBody } from "../../../../lib/auth";
import { requireCurator } from "../../../../lib/curate-auth";
import { deleteConnection, updateConnection } from "../../../../lib/curate-db";

export const prerender = false;

export const PATCH: APIRoute = async (ctx) => {
  const user = requireCurator(ctx);
  if (user instanceof Response) return user;
  const id = ctx.params.id;
  if (typeof id !== "string") return jsonResponse({ error: "invalid_id" }, { status: 400 });
  const body = await readJsonBody<any>(ctx.request);
  if (!body) return jsonResponse({ error: "invalid_body" }, { status: 400 });
  try {
    updateConnection({ id, ...body });
    return jsonResponse({ ok: true });
  } catch (e) {
    return jsonResponse({ error: (e as Error).message }, { status: 400 });
  }
};

export const DELETE: APIRoute = (ctx) => {
  const user = requireCurator(ctx);
  if (user instanceof Response) return user;
  const id = ctx.params.id;
  if (typeof id !== "string") return jsonResponse({ error: "invalid_id" }, { status: 400 });
  deleteConnection(id);
  return jsonResponse({ ok: true });
};
