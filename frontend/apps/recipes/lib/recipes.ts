/**
 * Recipes API client for FamilyAdmin
 * All functions use apiFetch from lib/api.ts (auth token injected automatically).
 * Backend: Spring Boot at http://localhost:8080
 */

import { apiFetch, apiFetchMultipart } from '@familyadmin/shared/api';
import type { User } from '@familyadmin/shared/auth';

// ─── Types ─────────────────────────────────────────────────────────────────

export interface RecipeIngredient {
  id: string;
  name: string;
  amount: number | null;
  unit: string;
  position: number;
  section: string | null;
}

export interface RecipeStep {
  id: string;
  position: number;
  text: string;
}

export interface Recipe {
  id: string;
  title: string;
  description: string | null;
  servings: number | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  totalMinutes: number | null;
  source: string | null;
  sourceUrl: string | null;
  difficulty: string | null;
  nutritionalInfo: string | null;
  rating: number | null;
  notes: string | null;
  categories: string | null;
  photoUrl: string | null;
  shareToken: string | null;
  createdBy: Pick<User, 'id' | 'name'>;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
  lastCookedOn: string | null; // "YYYY-MM-DD", null = never cooked
  createdAt: string;   // ISO datetime string
  updatedAt: string;   // ISO datetime string
}

export interface RecipeIngredientRequest {
  name: string;
  amount?: number;
  unit?: string;
  position: number;
  section?: string;
}

export interface RecipeStepRequest {
  position: number;
  text: string;
}

export interface RecipeRequest {
  title: string;
  description?: string;
  servings?: number;
  prepMinutes?: number;
  cookMinutes?: number;
  // Not editable in the form, but must be sent back on update — PUT replaces all fields
  totalMinutes?: number;
  source?: string;
  sourceUrl?: string;
  rating?: number;
  difficulty?: string;
  notes?: string;
  nutritionalInfo?: string;
  categories?: string;
  ingredients?: RecipeIngredientRequest[];
  steps?: RecipeStepRequest[];
}

// ─── Paginated response ─────────────────────────────────────────────────────

export interface RecipePage {
  content: Recipe[];
  page: number;
  totalPages: number;
  hasNext: boolean;
}

// ─── API Functions ──────────────────────────────────────────────────────────

/** Get a page of recipes (24 per page by default) */
export async function getRecipes(page = 0, size = 24): Promise<RecipePage> {
  const params = new URLSearchParams({ page: String(page), size: String(size) });
  return apiFetch<RecipePage>(`/api/recipes?${params}`);
}

/** Search recipes by query */
export async function searchRecipes(q: string): Promise<Recipe[]> {
  const params = new URLSearchParams({ q });
  return apiFetch<Recipe[]>(`/api/recipes/search?${params}`);
}

/** Get a single recipe by id */
export async function getRecipe(id: string): Promise<Recipe> {
  return apiFetch<Recipe>(`/api/recipes/${id}`);
}

/** Create a new recipe */
export async function createRecipe(data: RecipeRequest): Promise<Recipe> {
  return apiFetch<Recipe>('/api/recipes', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

/** Update an existing recipe */
export async function updateRecipe(id: string, data: RecipeRequest): Promise<Recipe> {
  return apiFetch<Recipe>(`/api/recipes/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

/** Delete a recipe */
export async function deleteRecipe(id: string): Promise<void> {
  return apiFetch<void>(`/api/recipes/${id}`, {
    method: 'DELETE',
  });
}

/** Create (or return the existing) public share link token */
export async function enableRecipeSharing(id: string): Promise<Recipe> {
  return apiFetch<Recipe>(`/api/recipes/${id}/share`, { method: 'POST' });
}

/** Revoke the public share link — the old URL stops working */
export async function disableRecipeSharing(id: string): Promise<Recipe> {
  return apiFetch<Recipe>(`/api/recipes/${id}/share`, { method: 'DELETE' });
}

/** Rate a recipe from 1.0 to 5.0 in tenths, or null to clear */
export async function updateRecipeRating(id: string, rating: number | null): Promise<Recipe> {
  return apiFetch<Recipe>(`/api/recipes/${id}/rating`, {
    method: 'PATCH',
    body: JSON.stringify({ rating }),
  });
}

/** Upload a photo for a recipe. Returns the updated photoUrl. */
export async function uploadPhoto(id: string, file: File): Promise<{ photoUrl: string }> {
  const formData = new FormData();
  formData.append('file', file);
  return apiFetchMultipart<{ photoUrl: string }>(`/api/recipes/${id}/photo`, formData);
}

// ─── Cook session ───────────────────────────────────────────────────────────

/** Recipes cooked together with this one last time */
export async function getCompanions(id: string): Promise<{ id: string; title: string }[]> {
  return apiFetch(`/api/recipes/${id}/companions`);
}

/** Remember these recipes as belonging together; removedIds no longer belong to them */
export async function saveCookSession(recipeIds: string[], removedIds: string[] = []): Promise<void> {
  return apiFetch<void>('/api/recipes/cook-session', {
    method: 'PUT',
    body: JSON.stringify({ recipeIds, removedIds }),
  });
}

// ─── Cooking history ────────────────────────────────────────────────────────

export interface Cooking {
  id: string;
  cookedOn: string;          // "YYYY-MM-DD"
  cookedBy: string | null;
}

/** When a recipe was cooked, latest first */
export async function getCookings(id: string): Promise<Cooking[]> {
  return apiFetch<Cooking[]>(`/api/recipes/${id}/cookings`);
}

/** Note that these recipes are cooked today (once per recipe and day) */
export async function recordCookings(recipeIds: string[]): Promise<void> {
  return apiFetch<void>('/api/recipes/cookings', { method: 'POST', body: JSON.stringify({ recipeIds }) });
}

/** Undo today's entry if it is only minutes old */
export async function retractCooking(id: string): Promise<void> {
  return apiFetch<void>(`/api/recipes/${id}/cookings/recent`, { method: 'DELETE' });
}

export async function deleteCooking(id: string, cookingId: string): Promise<void> {
  return apiFetch<void>(`/api/recipes/${id}/cookings/${cookingId}`, { method: 'DELETE' });
}

// ─── Paprika Import ─────────────────────────────────────────────────────────

export interface PaprikaImportResult {
  id: string | null;
  title: string;
  status: 'success' | 'error';
  error: string | null;
}

/** Import recipes from a .paprikarecipes file. Returns per-recipe import results. */
export async function importPaprikaFile(file: File): Promise<PaprikaImportResult[]> {
  const formData = new FormData();
  formData.append('file', file);
  return apiFetchMultipart<PaprikaImportResult[]>('/api/recipes/import/paprika', formData);
}

// ─── URL Import ─────────────────────────────────────────────────────────────

export interface UrlImportResult {
  id: string | null;
  title: string;
  status: 'success' | 'duplicate' | 'error';  // duplicate: id/title of the existing recipe
  error: string | null;
}

/** Import a recipe from a URL (chefkoch.de, rezeptewelt.de, etc.) */
export async function importFromUrl(url: string): Promise<UrlImportResult> {
  return apiFetch<UrlImportResult>('/api/recipes/import/web', {
    method: 'POST',
    body: JSON.stringify({ url }),
  });
}

/** A day it was cooked without "Kochen" being pressed ("YYYY-MM-DD", not in the future). */
export async function addCooking(id: string, cookedOn: string): Promise<void> {
  return apiFetch<void>(`/api/recipes/${id}/cookings`, { method: 'POST', body: JSON.stringify({ cookedOn }) });
}
