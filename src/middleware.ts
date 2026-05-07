import { defineMiddleware, sequence } from "astro:middleware";

/**
 * Auth allowlist gate.
 *
 * Restricts the email-based sign-in vector (EmDash's magic-link `send` endpoint)
 * to a list of pre-approved addresses. Without this, anyone who hits
 * /_emdash/admin can submit an email and create a new user account.
 *
 * Configure via env: `MASPARKLIT_ALLOWED_EMAILS=you@example.com,other@example.com`.
 *
 * Behavior:
 * - When the env var is unset or empty → no restriction (dev-friendly default).
 * - When set → only listed emails can request a magic link.
 *
 * Passkey login is implicitly safe: it requires a credential already bound to
 * an existing user, so an attacker can't enroll a new account through it.
 */
const RESTRICTED_PATHS = new Set([
  "/_emdash/api/auth/magic-link/send",
]);

const allowlistGate = defineMiddleware(async (ctx, next) => {
  const raw = process.env.MASPARKLIT_ALLOWED_EMAILS ?? "";
  const allowlist = raw
    .split(/[,\s]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  if (allowlist.length === 0) return next();

  const url = new URL(ctx.request.url);
  if (!RESTRICTED_PATHS.has(url.pathname)) return next();
  if (ctx.request.method !== "POST") return next();

  try {
    const cloned = ctx.request.clone();
    const body = (await cloned.json().catch(() => null)) as
      | { email?: unknown; identifier?: unknown; username?: unknown }
      | null;
    const candidate =
      (typeof body?.email === "string" && body.email) ||
      (typeof body?.identifier === "string" && body.identifier) ||
      (typeof body?.username === "string" && body.username) ||
      "";
    const normalized = String(candidate).trim().toLowerCase();
    if (normalized && !allowlist.includes(normalized)) {
      return new Response(
        JSON.stringify({
          error: "sign_in_restricted",
          message:
            "This site's sign-in is restricted. Contact the owner if you need access.",
        }),
        { status: 403, headers: { "content-type": "application/json" } },
      );
    }
  } catch {
    // If parsing the body fails, default to allow so we don't break legit flows.
    // EmDash will validate the request itself downstream.
  }

  return next();
});

export const onRequest = sequence(allowlistGate);
