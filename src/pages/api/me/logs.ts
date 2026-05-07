import type { APIRoute } from "astro";
import { jsonResponse, readJsonBody, requireUser } from "../../../lib/auth";
import { listLogs, upsertLog, type LogStatus } from "../../../lib/viewer-db";

export const prerender = false;

export const GET: APIRoute = (ctx) => {
  const user = requireUser(ctx);
  if (user instanceof Response) return user;
  return jsonResponse({ logs: listLogs(user.id) });
};

export const POST: APIRoute = async (ctx) => {
  const user = requireUser(ctx);
  if (user instanceof Response) return user;
  const body = await readJsonBody<{ workSlug: string; status: LogStatus; rating?: number; note?: string }>(ctx.request);
  if (!body || typeof body.workSlug !== "string" || !body.status) {
    return jsonResponse({ error: "invalid_body" }, { status: 400 });
  }
  if (!["planned", "consuming", "done"].includes(body.status)) {
    return jsonResponse({ error: "invalid_status" }, { status: 400 });
  }
  const log = upsertLog(user.id, body.workSlug, {
    status: body.status,
    rating: typeof body.rating === "number" ? body.rating : null,
    note: typeof body.note === "string" ? body.note : null,
  });
  return jsonResponse({ log });
};
