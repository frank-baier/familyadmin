/**
 * API client utility for FamilyAdmin
 * - Stores access token in module-level variable (NOT localStorage)
 * - Includes Authorization Bearer header when token available
 * - Sets credentials: 'include' for HttpOnly cookie (refresh token)
 * - Auto-refresh on 401, retries once
 * - Recipes host: falls back to the one-year recipe session (recipes only)
 */

import { loginUrlForCurrentPage } from './login-redirect';
import { parseHost } from './modules';

// Module subdomains proxy /api themselves — use relative URLs there (same origin, no CORS).
const API_BASE =
  typeof window !== 'undefined' && parseHost(window.location.host).module
    && !window.location.hostname.endsWith('localhost')
    ? ''
    : process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080';

// Module-level token storage (memory only — survives page-level re-renders, lost on tab close)
let _accessToken: string | null = null;

// Singleton refresh promise — prevents concurrent /auth/refresh calls from racing
let _refreshPromise: Promise<RefreshResult> | null = null;

/** 'offline': the server could not be asked — the sign-in may still be valid. */
type RefreshResult = 'ok' | 'expired' | 'offline';

// The token comes from a recipe session: anything but the recipes needs the normal sign-in
let _recipesOnly = false;

export function getAccessToken(): string | null {
  return _accessToken;
}

export function setAccessToken(token: string): void {
  _accessToken = token;
  _recipesOnly = false;
}

export function clearAccessToken(): void {
  _accessToken = null;
  _recipesOnly = false;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly body?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/**
 * Builds the error message from the backend's error body: `{ error }` from the
 * GlobalExceptionHandler or `{ errors: { field: message } }` from bean validation.
 * Falls back to the HTTP status when the body has neither.
 */
function errorMessage(response: Response, body: unknown): string {
  if (body && typeof body === 'object') {
    const { error, errors } = body as { error?: unknown; errors?: unknown };
    if (typeof error === 'string' && error.trim()) return error;
    if (errors && typeof errors === 'object') {
      const parts = Object.entries(errors as Record<string, unknown>).map(([field, msg]) => `${field}: ${msg}`);
      if (parts.length) return parts.join(', ');
    }
  }
  return `API error ${response.status}: ${response.statusText}`;
}

async function doFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (_accessToken) {
    headers['Authorization'] = `Bearer ${_accessToken}`;
  }

  return fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: 'include', // Send HttpOnly refresh-token cookie
  });
}

/**
 * Main fetch wrapper. Handles 401 → auto-refresh → retry once.
 */
export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  let response = await doFetch(path, options);

  if (response.status === 401) {
    response = await retryAfterRefresh(() => doFetch(path, options));
  }

  if (!response.ok) {
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      body = undefined;
    }
    throw new ApiError(response.status, errorMessage(response, body), body);
  }

  // Handle empty responses (204 No Content, etc.)
  const contentType = response.headers.get('Content-Type') ?? '';
  if (!contentType.includes('application/json')) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

/**
 * Fetch wrapper for multipart/form-data (file uploads).
 * Like apiFetch but does NOT set Content-Type (browser sets it with boundary).
 * Handles 401 → auto-refresh → retry once.
 */
export async function apiFetchMultipart<T = unknown>(
  path: string,
  formData: FormData,
  method = 'POST',
): Promise<T> {
  const makeRequest = () => {
    const headers: Record<string, string> = {};
    if (_accessToken) headers['Authorization'] = `Bearer ${_accessToken}`;
    return fetch(`${API_BASE}${path}`, {
      method,
      body: formData,
      credentials: 'include',
      headers,
    });
  };

  let response = await makeRequest();

  if (response.status === 401) {
    response = await retryAfterRefresh(makeRequest);
  }

  if (!response.ok) {
    let body: unknown;
    try { body = await response.json(); } catch { body = undefined; }
    throw new ApiError(response.status, errorMessage(response, body), body);
  }

  const contentType = response.headers.get('Content-Type') ?? '';
  if (!contentType.includes('application/json')) return undefined as T;
  return (await response.json()) as T;
}

/**
 * Download a binary resource (PDF, etc.) with auth. Returns a Blob.
 * Handles 401 → auto-refresh → retry once, same as apiFetch.
 */
export async function apiFetchBlob(path: string): Promise<{ blob: Blob; filename: string }> {
  const makeRequest = () => {
    const headers: Record<string, string> = {};
    if (_accessToken) headers['Authorization'] = `Bearer ${_accessToken}`;
    return fetch(`${API_BASE}${path}`, { credentials: 'include', headers });
  };

  let response = await makeRequest();

  if (response.status === 401) {
    response = await retryAfterRefresh(makeRequest);
  }

  if (!response.ok) {
    throw new ApiError(response.status, `API error ${response.status}: ${response.statusText}`);
  }

  const disposition = response.headers.get('Content-Disposition') ?? '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match ? match[1] : path.split('/').pop() ?? 'download';
  return { blob: await response.blob(), filename };
}

function redirectToLogin(): void {
  clearAccessToken();
  if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
    window.location.href = loginUrlForCurrentPage();
  }
}

/** Renews the access token and repeats the request; without a valid sign-in goes to the login page. */
async function retryAfterRefresh(request: () => Promise<Response>): Promise<Response> {
  const result = await tryRefresh();
  if (result === 'offline') throw new ApiError(503, 'Keine Verbindung zum Server.');
  if (result === 'ok') {
    const response = await request();
    // A recipe session is refused (401) for everything that needs the normal sign-in
    if (response.status !== 401 || !_recipesOnly) return response;
  }
  redirectToLogin();
  throw new ApiError(401, 'Bitte neu anmelden.');
}

/**
 * Attempt to refresh the access token using the HttpOnly cookie.
 * Deduplicates concurrent calls — multiple callers share a single in-flight request.
 */
function tryRefresh(): Promise<RefreshResult> {
  if (_refreshPromise) return _refreshPromise;

  _refreshPromise = (async () => {
    try {
      const result = await requestToken('/api/auth/refresh');
      if (result !== 'expired' || parseHost(window.location.host).module?.key !== 'recipes') return result;
      const recipes = await requestToken('/api/auth/recipes/refresh');
      _recipesOnly = recipes === 'ok';
      return recipes;
    } finally {
      _refreshPromise = null;
    }
  })();

  return _refreshPromise;
}

async function requestToken(path: string): Promise<RefreshResult> {
  try {
    const response = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
    });
    // Only a clear "no" ends the session, not a server that is just restarting
    if (response.status === 401 || response.status === 403) return 'expired';
    if (!response.ok) return 'offline';

    const data = (await response.json()) as { accessToken?: string };
    if (!data.accessToken) return 'expired';
    setAccessToken(data.accessToken);
    return 'ok';
  } catch {
    return 'offline';
  }
}

/**
 * Open a binary resource (PDF, image, …) in a new tab with auth.
 * The tab is opened synchronously so mobile Safari doesn't block it as a popup;
 * the blob is loaded into it once the fetch completes.
 */
export async function openBlobInNewTab(path: string): Promise<void> {
  const win = window.open('', '_blank');
  try {
    const { blob } = await apiFetchBlob(path);
    const url = URL.createObjectURL(blob);
    if (win) win.location.href = url;
    else window.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    win?.close();
    throw err;
  }
}
