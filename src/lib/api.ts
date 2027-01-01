const TOKEN_STORAGE_KEY = 'schoolos_session_token';

// Persistent session token holder so refresh/reopen does not auto-logout users.
let sessionToken: string | null = (() => {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(TOKEN_STORAGE_KEY) : null;
  } catch {
    return null;
  }
})();

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function setAuthToken(token: string | null) {
  sessionToken = token;
  try {
    if (typeof window !== 'undefined') {
      if (token) window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
      else window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted browsing modes
  }
}

export function getAuthToken(): string | null {
  if (sessionToken) return sessionToken;
  try {
    if (typeof window !== 'undefined') {
      sessionToken = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
  return sessionToken;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  const token = getAuthToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(path, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) {
    const message = typeof data === 'object' && data && 'error' in data ? String((data as { error: unknown }).error) : `Request failed (${res.status})`;
    throw new ApiError(message, res.status);
  }
  return data as T;
}

export async function uploadFileDataUrl(
  dataUrl: string,
  category: 'logo' | 'stamp' | 'signature' | 'cover' | 'student' | 'staff' | 'receipt' | 'notice',
): Promise<string> {
  const res = await apiRequest<{ url: string }>('/api/uploads', {
    method: 'POST',
    body: JSON.stringify({ dataUrl, category }),
  });
  return res.url;
}
