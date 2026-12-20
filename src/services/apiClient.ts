import type { AppMode } from "../types/domain";

let inMemoryToken: string | null = null;
let activeMode: AppMode | null = null;

export function setInMemoryAuthToken(token: string | null, mode?: AppMode | null): void {
  inMemoryToken = token;
  if (mode !== undefined) {
    activeMode = mode;
  } else if (token === null) {
    activeMode = null;
  }
}

export function getInMemoryAuthToken(): string | null {
  return inMemoryToken;
}

export function setActiveApiMode(mode: AppMode | null): void {
  activeMode = mode;
}

export function getActiveApiMode(): AppMode | null {
  return activeMode;
}

export function getApiPrefix(): "/api/demo" | "/api/prod" {
  if (activeMode === "demo") return "/api/demo";
  if (activeMode === "real") return "/api/prod";
  if (typeof window !== "undefined" && window.location.pathname.startsWith("/demo")) {
    return "/api/demo";
  }
  return "/api/prod";
}

export async function apiFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("X-Requested-With", "MediTrace-Client");

  if (inMemoryToken && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${inMemoryToken}`);
  }

  return fetch(input, {
    ...init,
    credentials: "include",
    headers,
  });
}
