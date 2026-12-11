export const API_URL = process.env.NEXT_PUBLIC_API_URL || "";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return sessionStorage.getItem("access_token");
}

export function setToken(token: string): void {
  sessionStorage.setItem("access_token", token);
}

export function clearToken(): void {
  sessionStorage.removeItem("access_token");
}
