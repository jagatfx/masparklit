import type { APIRoute } from "astro";
import { currentUser } from "../../../lib/auth";

export const prerender = false;

export const GET: APIRoute = (ctx) => {
  const user = currentUser(ctx);
  return new Response(
    JSON.stringify({ user, signedIn: !!user }),
    { headers: { "content-type": "application/json" } },
  );
};
