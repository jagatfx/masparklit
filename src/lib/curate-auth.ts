import type { APIContext, AstroGlobal } from "astro";
import { currentUser, jsonResponse, type ViewerUser } from "./auth";

// EmDash role values: Administrator > Editor > Author > Contributor.
// We saw role=50 for the first registered admin; 30+ should comfortably cover
// any curator-tier role. Tweak if EmDash's mapping turns out different.
export const CURATOR_ROLE_THRESHOLD = 30;

export function isCurator(user: ViewerUser | null): user is ViewerUser {
  if (!user) return false;
  if (typeof user.role === "number") return user.role >= CURATOR_ROLE_THRESHOLD;
  // If role is missing on the locals shape, fall back to "any signed-in user can curate"
  // for v0 sole-curator scenario. Lock down later if we add public viewer signups.
  return true;
}

export function requireCurator(ctx: APIContext): ViewerUser | Response {
  const user = currentUser(ctx);
  if (!user) return jsonResponse({ error: "unauthorized" }, { status: 401 });
  if (!isCurator(user)) return jsonResponse({ error: "forbidden", reason: "not_curator" }, { status: 403 });
  return user;
}

export function curatorFromAstro(ctx: AstroGlobal): ViewerUser | null {
  const user = currentUser(ctx);
  if (!user) return null;
  return isCurator(user) ? user : null;
}
