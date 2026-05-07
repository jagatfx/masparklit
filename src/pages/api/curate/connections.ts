import type { APIRoute } from "astro";
import { jsonResponse, readJsonBody } from "../../../lib/auth";
import { requireCurator } from "../../../lib/curate-auth";
import { createConnection } from "../../../lib/curate-db";

export const prerender = false;

export const POST: APIRoute = async (ctx) => {
  const user = requireCurator(ctx);
  if (user instanceof Response) return user;
  const body = await readJsonBody<{
    sourceWorkId: string;
    targetWorkId: string;
    connectionType: string;
    theory?: string;
    confidence?: number | null;
  }>(ctx.request);
  if (!body || !body.sourceWorkId || !body.targetWorkId || !body.connectionType) {
    return jsonResponse({ error: "source_target_type_required" }, { status: 400 });
  }
  if (body.sourceWorkId === body.targetWorkId) {
    return jsonResponse({ error: "self_connection_not_allowed" }, { status: 400 });
  }
  try {
    const c = createConnection(user.id, {
      sourceWorkId: body.sourceWorkId,
      targetWorkId: body.targetWorkId,
      connectionType: body.connectionType,
      theory: body.theory ?? null,
      confidence: body.confidence ?? null,
    });
    return jsonResponse({ connection: c });
  } catch (e) {
    return jsonResponse({ error: (e as Error).message }, { status: 400 });
  }
};
