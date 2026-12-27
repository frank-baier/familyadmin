'use client';

/**
 * Cook session: the recipes being cooked together right now.
 * Stored in localStorage, so it survives reloads and screen locks but stays on this device.
 * Which recipes were cooked together is remembered on the server, for all devices.
 */

import { useSyncExternalStore } from 'react';
import { pageScroller } from '@familyadmin/shared/design/scroll';
import { getCompanions, recordCookings, retractCooking, saveCookSession } from './recipes';
import type { Recipe } from './recipes';

export interface CookSessionEntry {
  id: string;
  title: string;
}

const STORAGE_KEY = 'recipes:cook-session';
const EMPTY: CookSessionEntry[] = [];

const listeners = new Set<() => void>();
let entries: CookSessionEntry[] | null = null;

function read(): CookSessionEntry[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(parsed) ? (parsed as CookSessionEntry[]) : EMPTY;
  } catch {
    return EMPTY;
  }
}

function getSnapshot(): CookSessionEntry[] {
  return (entries ??= read());
}

function write(next: CookSessionEntry[]) {
  entries = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // storage unavailable (private mode) — session lives until the page is reloaded
  }
  listeners.forEach((notify) => notify());
}

function onStorage(e: StorageEvent) {
  if (e.key !== STORAGE_KEY && e.key !== null) return;
  entries = read();
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  if (listeners.size === 0) window.addEventListener('storage', onStorage);
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
    if (listeners.size === 0) window.removeEventListener('storage', onStorage);
  };
}

export function useCookSession(): CookSessionEntry[] {
  return useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
}

// One after the other, so that an older set never overwrites a newer one
let saving: Promise<void> = Promise.resolve();

function remember(session: CookSessionEntry[], removedIds: string[] = []) {
  if (session.length === 0) return;
  const ids = session.map((e) => e.id);
  saving = saving.then(() => saveCookSession(ids, removedIds)).catch((err) => {
    console.error('Failed to remember cook session', err);
  });
}

/** Joining the session counts as cooking; leaving it again within minutes takes that back (server). */
function logCooking(ids: string[], cooking: boolean) {
  if (ids.length === 0) return;
  saving = saving
    .then(async () => { if (cooking) await recordCookings(ids); else await Promise.all(ids.map(retractCooking)); })
    .catch((err) => { console.error('Failed to log cooking', err); });
}

/** Resolves once everything about the session has reached the server. */
export const cookSessionSaved = () => saving;

/** Appends recipes in the given order; recipes already in the session keep their place. */
export function addToCookSession(added: CookSessionEntry[], companionsDismissed = false) {
  const current = getSnapshot();
  const known = new Set(current.map((e) => e.id));
  const joining = added.filter((e) => !known.has(e.id));
  const next = [...current, ...joining];
  logCooking(joining.map((e) => e.id), true);
  write(next);
  // A recipe cooked alone keeps its companions, unless the user turned them down
  if (next.length > 1 || companionsDismissed) remember(next);
}

/** Adds a recipe together with the ones it was cooked with last time. */
export async function addWithCompanions(entry: CookSessionEntry) {
  logCooking([entry.id], true);
  write([...getSnapshot().filter((e) => e.id !== entry.id), entry]);
  const companions = await getCompanions(entry.id).catch(() => null);
  // Unknown companions (offline) must not be overwritten; the recipe may also be gone again by now
  if (companions && getSnapshot().some((e) => e.id === entry.id)) addToCookSession(companions);
}

export function removeFromCookSession(ids: string[]) {
  const current = getSnapshot();
  const next = current.filter((e) => !ids.includes(e.id));
  if (next.length === current.length) return;
  ids.forEach((id) => scrollPositions.delete(id));
  logCooking(current.filter((e) => ids.includes(e.id)).map((e) => e.id), false);
  write(next);
  remember(next, ids);
}

export function endCookSession() {
  scrollPositions.clear();
  write([]);
}

// ─── Instant switching (in memory only) ─────────────────────────────────────

/** Recipes loaded so far, so that switching shows the recipe without a loading state. */
export const recipeCache = new Map<string, Recipe>();

const scrollPositions = new Map<string, number>();
let pendingJump: string | null = null;

/** Call when leaving `fromId` (if on a recipe) for `toId` via the session bar. */
export function startJump(toId: string, fromId?: string) {
  if (fromId) scrollPositions.set(fromId, pageScroller().scrollTop);
  pendingJump = toId;
}

/** Scrolls to where the user left off, if this recipe was opened via the session bar. */
export function finishJump(id: string) {
  if (pendingJump !== id) return;
  pendingJump = null;
  pageScroller().scrollTop = scrollPositions.get(id) ?? 0;
}
