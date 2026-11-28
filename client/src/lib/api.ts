export const API_BASE =
  import.meta.env.VITE_API_URL || "http://localhost:3000/api/v1";
const pendingReads = new Map<string, Promise<any>>();
export function api(path: string, method = "GET", body?: unknown) {
  const token = sessionStorage.getItem("flowlens-token");
  if (method !== "GET") return request(path, method, body, token);
  // StrictMode and overlapping dashboard effects can request the same view together.
  // Include the session token so requests never cross account boundaries.
  const key = JSON.stringify([token, path]);
  const existing = pendingReads.get(key);
  if (existing) return existing;
  const pending = request(path, method, body, token).finally(() => pendingReads.delete(key));
  pendingReads.set(key, pending);
  return pending;
}
async function request(path: string, method: string, body: unknown, token: string | null) {
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith("/auth/")) {
      sessionStorage.removeItem("flowlens-token");
      window.dispatchEvent(new Event("auth-expired"));
    }
    throw new Error(result.error || "The request could not be completed");
  }
  return result;
}
