// Client-side fetch wrapper around the auth-gated /api/me/* endpoints.
// 401 means "not signed in" — UI should show a sign-in CTA in that case.

export type LogStatus = "planned" | "consuming" | "done";
export type ListKind = "recs" | "movement" | "group" | "path";

export interface ViewerLog {
  workSlug: string;
  status: LogStatus;
  rating: number | null;
  note: string | null;
  addedAt: number;
  updatedAt: number;
}

export interface ViewerList {
  id: string;
  title: string;
  description: string | null;
  kind: ListKind;
  itemCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface SessionInfo {
  signedIn: boolean;
  user: { id: string; email?: string; name?: string } | null;
}

export const LIST_KIND_LABELS: Record<ListKind, string> = {
  recs: "Recommendations",
  movement: "Movement",
  group: "Group / Circle",
  path: "Viewing Path",
};

class UnauthorizedError extends Error {
  constructor() { super("unauthorized"); }
}
export { UnauthorizedError };

async function call<T>(input: string, init?: RequestInit): Promise<T> {
  const res = await fetch(input, {
    ...init,
    credentials: "include",
    headers: {
      "content-type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 401) throw new UnauthorizedError();
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(text || `HTTP ${res.status}`);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

function notify() {
  window.dispatchEvent(new CustomEvent("masparklit:state-change"));
}

export async function getSession(): Promise<SessionInfo> {
  return call<SessionInfo>("/api/me/session");
}

export async function listLogs(): Promise<ViewerLog[]> {
  const r = await call<{ logs: ViewerLog[] }>("/api/me/logs");
  return r.logs;
}

export async function getLog(workSlug: string): Promise<ViewerLog | null> {
  const r = await call<{ log: ViewerLog | null }>(`/api/me/logs/${encodeURIComponent(workSlug)}`);
  return r.log;
}

export async function setLog(workSlug: string, patch: { status: LogStatus; rating?: number; note?: string }): Promise<ViewerLog> {
  const r = await call<{ log: ViewerLog }>("/api/me/logs", {
    method: "POST",
    body: JSON.stringify({ workSlug, ...patch }),
  });
  notify();
  return r.log;
}

export async function removeLog(workSlug: string): Promise<void> {
  await call(`/api/me/logs/${encodeURIComponent(workSlug)}`, { method: "DELETE" });
  notify();
}

export async function listLists(): Promise<ViewerList[]> {
  const r = await call<{ lists: ViewerList[] }>("/api/me/lists");
  return r.lists;
}

export async function listsContainingWork(workSlug: string): Promise<ViewerList[]> {
  const r = await call<{ lists: ViewerList[] }>(`/api/me/lists-with-work?workSlug=${encodeURIComponent(workSlug)}`);
  return r.lists;
}

export async function createList(input: { title: string; description?: string; kind: ListKind }): Promise<ViewerList> {
  const r = await call<{ list: ViewerList }>("/api/me/lists", {
    method: "POST",
    body: JSON.stringify(input),
  });
  notify();
  return r.list;
}

export async function deleteList(id: string): Promise<void> {
  await call(`/api/me/lists/${encodeURIComponent(id)}`, { method: "DELETE" });
  notify();
}

export async function getListWithItems(id: string): Promise<{ list: ViewerList; items: { workSlug: string; note: string | null; position: number; addedAt: number }[] }> {
  return call<{ list: ViewerList; items: { workSlug: string; note: string | null; position: number; addedAt: number }[] }>(
    `/api/me/lists/${encodeURIComponent(id)}`,
  );
}

export async function addToList(listId: string, workSlug: string, note?: string): Promise<void> {
  await call(`/api/me/lists/${encodeURIComponent(listId)}/items`, {
    method: "POST",
    body: JSON.stringify({ workSlug, note }),
  });
  notify();
}

export async function removeFromList(listId: string, workSlug: string): Promise<void> {
  await call(`/api/me/lists/${encodeURIComponent(listId)}/items`, {
    method: "DELETE",
    body: JSON.stringify({ workSlug }),
  });
  notify();
}
