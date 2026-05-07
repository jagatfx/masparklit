import type { APIContext, AstroGlobal } from "astro";

export interface ViewerUser {
  id: string;
  email?: string;
  name?: string;
  role?: number;
}

/**
 * Pull the current authenticated user out of Astro.locals (populated by EmDash middleware).
 * Returns null when no session is present. Defensive against EmDash version drift —
 * accepts a few likely shapes rather than locking to one.
 */
export function currentUser(ctx: AstroGlobal | APIContext): ViewerUser | null {
  const locals = (ctx as any).locals ?? {};
  const candidates: any[] = [
    locals.user,
    locals.viewer,
    locals.session?.user,
    locals.auth?.user,
    locals.emdash?.user,
  ];
  for (const c of candidates) {
    if (c && typeof c.id === "string" && c.id.length > 0) {
      return {
        id: c.id,
        email: typeof c.email === "string" ? c.email : undefined,
        name: typeof c.name === "string" ? c.name : undefined,
        role: typeof c.role === "number" ? c.role : undefined,
      };
    }
  }
  return null;
}

export function requireUser(ctx: APIContext): ViewerUser | Response {
  const user = currentUser(ctx);
  if (!user) {
    return new Response(JSON.stringify({ error: "unauthorized" }), {
      status: 401,
      headers: { "content-type": "application/json" },
    });
  }
  return user;
}

export async function readJsonBody<T = unknown>(req: Request): Promise<T | null> {
  try {
    const text = await req.text();
    if (!text) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export function jsonResponse(data: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(data), {
    ...init,
    headers: { "content-type": "application/json", ...(init.headers ?? {}) },
  });
}
