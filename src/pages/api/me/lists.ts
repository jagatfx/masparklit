import type { APIRoute } from "astro";
import { jsonResponse, readJsonBody, requireUser } from "../../../lib/auth";
import { createList, listLists, type ListKind } from "../../../lib/viewer-db";

export const prerender = false;

export const GET: APIRoute = (ctx) => {
  const user = requireUser(ctx);
  if (user instanceof Response) return user;
  return jsonResponse({ lists: listLists(user.id) });
};

export const POST: APIRoute = async (ctx) => {
  const user = requireUser(ctx);
  if (user instanceof Response) return user;
  const body = await readJsonBody<{ title: string; description?: string; kind?: ListKind }>(ctx.request);
  if (!body || typeof body.title !== "string" || !body.title.trim()) {
    return jsonResponse({ error: "title_required" }, { status: 400 });
  }
  const kind: ListKind = body.kind && ["recs", "movement", "group", "path"].includes(body.kind) ? body.kind : "recs";
  const list = createList(user.id, {
    title: body.title.trim(),
    description: body.description?.trim() || null,
    kind,
  });
  return jsonResponse({ list });
};
