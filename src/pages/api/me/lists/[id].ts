import type { APIRoute } from "astro";
import { jsonResponse, requireUser } from "../../../../lib/auth";
import { deleteList, getList, getListItems } from "../../../../lib/viewer-db";

export const prerender = false;

export const GET: APIRoute = (ctx) => {
  const user = requireUser(ctx);
  if (user instanceof Response) return user;
  const id = ctx.params.id;
  if (typeof id !== "string") return jsonResponse({ error: "invalid_id" }, { status: 400 });
  const list = getList(user.id, id);
  if (!list) return jsonResponse({ error: "not_found" }, { status: 404 });
  const items = getListItems(id);
  return jsonResponse({ list, items });
};

export const DELETE: APIRoute = (ctx) => {
  const user = requireUser(ctx);
  if (user instanceof Response) return user;
  const id = ctx.params.id;
  if (typeof id !== "string") return jsonResponse({ error: "invalid_id" }, { status: 400 });
  deleteList(user.id, id);
  return jsonResponse({ ok: true });
};
