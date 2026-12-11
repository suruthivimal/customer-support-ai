export const API_URL = process.env.NEXT_PUBLIC_API_URL || "";

export function apiFetch(
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  // Use same-origin relative /api/... in the browser so HttpOnly cookies work
  // seamlessly even when frontend is localhost:3000 and backend is 127.0.0.1:8000.
  const url = typeof window !== "undefined" ? path : `${API_URL}${path}`;
  return fetch(url, {
    ...init,
    credentials: "include",
  });
}

export async function logout(): Promise<void> {
  try {
    await apiFetch("/api/v1/auth/logout", { method: "POST" });
  } catch {
    // Ignore network errors during logout redirect
  }
}
