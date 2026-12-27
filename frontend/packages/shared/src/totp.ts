/**
 * Admin emergency access: password login with a TOTP second factor, and its setup in the profile.
 */

import { apiFetch, ApiError, setAccessToken } from './api';
import type { User } from './auth';

/** The server wants the second factor (password was right) or its setup first. */
export type SecondFactorNeed = 'code' | 'setup' | null;

/** Which second-factor step a failed password login asks for, if any. */
export function secondFactorNeed(e: unknown): SecondFactorNeed {
  if (!(e instanceof ApiError) || e.status !== 403 || !e.body || typeof e.body !== 'object') return null;
  const body = e.body as { totpRequired?: boolean; totpSetupRequired?: boolean };
  if (body.totpRequired) return 'code';
  if (body.totpSetupRequired) return 'setup';
  return null;
}

/** Password login (admins only); `code` is the TOTP or backup code once the server asked for it. */
export async function loginWithPassword(email: string, password: string, code?: string): Promise<User> {
  const data = await apiFetch<{ accessToken: string; user: User }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password, code: code || null }),
  });
  setAccessToken(data.accessToken);
  return data.user;
}

export interface TotpStatus {
  enabled: boolean;
  enabledAt: string | null;
  backupCodesLeft: number;
  pendingSetup: boolean;
  /** From this day the password emergency access needs the second factor. */
  requiredFrom: string;
}

export function getTotpStatus(): Promise<TotpStatus> {
  return apiFetch<TotpStatus>('/api/auth/totp');
}

export function startTotpSetup(): Promise<{ secret: string; otpauthUri: string }> {
  return apiFetch('/api/auth/totp/setup', { method: 'POST' });
}

export async function confirmTotp(code: string): Promise<string[]> {
  const r = await apiFetch<{ backupCodes: string[] }>('/api/auth/totp/confirm', {
    method: 'POST', body: JSON.stringify({ code }),
  });
  return r.backupCodes;
}

export async function regenerateBackupCodes(code: string): Promise<string[]> {
  const r = await apiFetch<{ backupCodes: string[] }>('/api/auth/totp/backup-codes', {
    method: 'POST', body: JSON.stringify({ code }),
  });
  return r.backupCodes;
}

export async function disableTotp(code: string): Promise<void> {
  await apiFetch('/api/auth/totp/disable', { method: 'POST', body: JSON.stringify({ code }) });
}
