/**
 * Meal plan types and API client for FamilyAdmin.
 */

import { apiFetch } from '@familyadmin/shared/api';
import type { Recipe } from './recipes';

// ─── Types ──────────────────────────────────────────────────────────────────

export type MealSlot = 'BREAKFAST' | 'LUNCH' | 'DINNER' | 'SNACK';

/**
 * Minimal recipe shape needed by the meal planner.
 * Compatible with the full Recipe type from recipes.ts — use name/title bridging below.
 */
export interface RecipeSummary {
  id: string;
  name: string;
  imageUrl?: string | null;
}

export interface MealPlan {
  id: string;
  date: string;         // "YYYY-MM-DD"
  slot: MealSlot;
  recipe: RecipeSummary;
  notes?: string | null;
}

// ─── API Functions ───────────────────────────────────────────────────────────

interface MealPlanResponse {
  id: string;
  planDate: string;
  slot: MealSlot;
  recipe: Recipe;
  notes: string | null;
}

const toMealPlan = ({ planDate, recipe, ...rest }: MealPlanResponse): MealPlan => ({
  ...rest, date: planDate, recipe: { id: recipe.id, name: recipe.title, imageUrl: recipe.photoUrl },
});

/** All meal plan entries between two ISO dates (inclusive). */
export async function getMealPlan(from: string, to: string): Promise<MealPlan[]> {
  return (await apiFetch<MealPlanResponse[]>(`/api/meal-plan?from=${from}&to=${to}`)).map(toMealPlan);
}

/** Assigns a recipe to a meal slot. */
export async function setMealPlan(date: string, slot: MealSlot, recipeId: string, notes?: string): Promise<MealPlan> {
  return toMealPlan(await apiFetch<MealPlanResponse>(`/api/meal-plan/${date}/${slot}`, {
    method: 'PUT',
    body: JSON.stringify({ planDate: date, slot, recipeId, notes }),
  }));
}

export async function removeMealPlan(date: string, slot: MealSlot): Promise<void> {
  return apiFetch<void>(`/api/meal-plan/${date}/${slot}`, { method: 'DELETE' });
}

// ─── Date Helpers ────────────────────────────────────────────────────────────

/** Returns the Monday of the week containing the given date (local time). */
export function getMondayOf(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  // getDay(): 0=Sun, 1=Mon, …, 6=Sat
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day; // roll back to Monday
  d.setDate(d.getDate() + diff);
  return d;
}

/** Format a Date as "YYYY-MM-DD" (local time). */
export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Add `days` days to a date and return a new Date. */
export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/** Returns true if two dates fall on the same calendar day. */
export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** Short label like "Mo. 6. Jan.". */
export function formatDayLabel(date: Date): string {
  const days = ['So.', 'Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.'];
  const months = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'];
  return `${days[date.getDay()]} ${date.getDate()}. ${months[date.getMonth()]}`;
}

/** Human-readable week range like "30. März – 5. Apr. 2026". */
export function formatWeekRange(monday: Date): string {
  const sunday = addDays(monday, 6);
  const months = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'];
  const startMonth = monday.getMonth() !== sunday.getMonth() ? ` ${months[monday.getMonth()]}` : '';
  return `${monday.getDate()}.${startMonth} – ${sunday.getDate()}. ${months[sunday.getMonth()]} ${sunday.getFullYear()}`;
}

/** Ordered meal slots for grid rows */
export const MEAL_SLOTS: MealSlot[] = ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'];

/** Display labels for meal slots */
export const MEAL_SLOT_LABELS: Record<MealSlot, string> = {
  BREAKFAST: 'Frühstück',
  LUNCH: 'Mittagessen',
  DINNER: 'Abendessen',
  SNACK: 'Snack',
};
