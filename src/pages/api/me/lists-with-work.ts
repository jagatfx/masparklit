import type { APIRoute } from "astro";
import { jsonResponse, requireUser } from "../../../lib/auth";
import { listsContainingWork } from "../../../lib/viewer-db";

export const prerender = false;

export const GET: APIRoute = (ctx) => {
  const user = requireUser(ctx);
  if (user instanceof Response) return user;
  const slug = ctx.url.searchParams.get("workSlug");
  if (!slug) return jsonResponse({ error: "workSlug_required" }, { status: 400 });
  return jsonResponse({ lists: listsContainingWork(user.id, slug) });
};
