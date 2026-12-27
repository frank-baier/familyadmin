/**
 * Auth helpers for FamilyAdmin
 * - login / logout / getCurrentUser / refreshToken
 * - Uses apiFetch wrapper (credentials: include for HttpOnly refresh cookie)
 */

import { apiFetch, clearAccessToken, setAccessToken } from './api';

export interface User {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'MEMBER';
  /** Module apps this user may open (admins: all). */
  modules?: string[];
  /** A Google account is linked for "Mit Google anmelden". */
  googleLinked?: boolean;
}

interface LoginResponse {
  accessToken: string;
  user: User;
}

/**
 * Authenticate with email + password.
 * Stores access token in memory on success.
 * Returns the authenticated User object.
 */
export async function login(email: string, password: string): Promise<User> {
  const data = await apiFetch<LoginResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });

  setAccessToken(data.accessToken);
  return data.user;
}

/** Whether Google sign-in is configured on the server, and its OAuth client ID. */
export async function getGoogleConfig(): Promise<{ enabled: boolean; clientId: string | null }> {
  return apiFetch('/api/auth/google/config');
}

/** Sign in with the ID token Google Identity Services returned. */
export async function loginWithGoogle(credential: string): Promise<User> {
  const data = await apiFetch<LoginResponse>('/api/auth/google', {
    method: 'POST',
    body: JSON.stringify({ credential }),
  });
  setAccessToken(data.accessToken);
  return data.user;
}

/** Link the signed-in user to a Google account (when the Google address differs from the app's). */
export async function linkGoogle(credential: string): Promise<User> {
  return apiFetch<User>('/api/auth/google/link', {
    method: 'POST',
    body: JSON.stringify({ credential }),
  });
}

export async function unlinkGoogle(): Promise<User> {
  return apiFetch<User>('/api/auth/google/link', { method: 'DELETE' });
}

/**
 * Log out the current user.
 * Clears the in-memory access token. Backend invalidates the refresh-token cookie.
 */
export async function logout(): Promise<void> {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  } finally {
    clearAccessToken();
  }
}

/** Sign the current user out on every device, this one included. */
export async function logoutAllDevices(): Promise<void> {
  await apiFetch('/api/auth/logout-all', { method: 'POST' });
  clearAccessToken();
}

/**
 * Refresh the access token using the HttpOnly refresh-token cookie.
 * Updates the in-memory token.
 */
export async function refreshToken(): Promise<string> {
  const data = await apiFetch<{ accessToken: string }>('/api/auth/refresh', {
    method: 'POST',
  });
  setAccessToken(data.accessToken);
  return data.accessToken;
}

/**
 * Get the currently authenticated user.
 * Returns null if not authenticated.
 */
export async function getCurrentUser(): Promise<User | null> {
  try {
    return await apiFetch<User>('/api/auth/me');
  } catch {
    return null;
  }
}
