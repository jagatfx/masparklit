import type { APIRoute } from "astro";
import { jsonResponse, readJsonBody, requireUser } from "../../../../../lib/auth";
import { addListItem, removeListItem } from "../../../../../lib/viewer-db";

export const prerender = false;

export const POST: APIRoute = async (ctx) => {
  const user = requireUser(ctx);
  if (user instanceof Response) return user;
  const id = ctx.params.id;
  if (typeof id !== "string") return jsonResponse({ error: "invalid_id" }, { status: 400 });
  const body = await readJsonBody<{ workSlug: string; note?: string }>(ctx.request);
  if (!body || typeof body.workSlug !== "string") {
    return jsonResponse({ error: "workSlug_required" }, { status: 400 });
  }
  try {
    addListItem(user.id, id, body.workSlug, body.note ?? null);
    return jsonResponse({ ok: true });
  } catch (e) {
    return jsonResponse({ error: (e as Error).message }, { status: 400 });
  }
};

export const DELETE: APIRoute = async (ctx) => {
  const user = requireUser(ctx);
  if (user instanceof Response) return user;
  const id = ctx.params.id;
  if (typeof id !== "string") return jsonResponse({ error: "invalid_id" }, { status: 400 });
  const body = await readJsonBody<{ workSlug: string }>(ctx.request);
  if (!body || typeof body.workSlug !== "string") {
    return jsonResponse({ error: "workSlug_required" }, { status: 400 });
  }
  try {
    removeListItem(user.id, id, body.workSlug);
    return jsonResponse({ ok: true });
  } catch (e) {
    return jsonResponse({ error: (e as Error).message }, { status: 400 });
  }
};
