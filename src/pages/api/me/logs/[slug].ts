import type { APIRoute } from "astro";
import { jsonResponse, requireUser } from "../../../../lib/auth";
import { deleteLog, getLog } from "../../../../lib/viewer-db";

export const prerender = false;

export const GET: APIRoute = (ctx) => {
  const user = requireUser(ctx);
  if (user instanceof Response) return user;
  const slug = ctx.params.slug;
  if (typeof slug !== "string") return jsonResponse({ error: "invalid_slug" }, { status: 400 });
  return jsonResponse({ log: getLog(user.id, slug) });
};

export const DELETE: APIRoute = (ctx) => {
  const user = requireUser(ctx);
  if (user instanceof Response) return user;
  const slug = ctx.params.slug;
  if (typeof slug !== "string") return jsonResponse({ error: "invalid_slug" }, { status: 400 });
  deleteLog(user.id, slug);
  return jsonResponse({ ok: true });
};
