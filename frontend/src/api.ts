// The only place that talks to the backend (see docs/api.md).
const BASE = import.meta.env.VITE_API_BASE ?? "/api";
const TOKEN_KEY = "balbaa_token";

export type Me = {
  id: number;
  employee_code: string;
  name: string;
  role: string;
  sector_id: number | null;
  area_id: number | null;
  branch_id: number | null;
  allowed_branch_ids: number[];
};

export class ApiError extends Error {
  constructor(public status: number) {
    super(`HTTP ${status}`);
  }
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY) ?? sessionStorage.getItem(TOKEN_KEY);
}

export function saveToken(token: string, remember: boolean) {
  clearToken();
  (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let res: Response;
  try {
    res = await fetch(BASE + path, { ...init, headers });
  } catch {
    throw new ApiError(0); // backend not reachable
  }
  if (!res.ok) throw new ApiError(res.status);
  return res.json() as Promise<T>;
}

export function login(employee_code: string, password: string) {
  return request<{ access_token: string; token_type: string }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ employee_code, password }),
  });
}

export function me() {
  return request<Me>("/auth/me");
}
