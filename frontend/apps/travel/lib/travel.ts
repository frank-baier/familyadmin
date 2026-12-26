/**
 * Travel API client for FamilyAdmin
 * All functions use apiFetch from lib/api.ts (auth token injected automatically).
 * Backend: Spring Boot at http://localhost:8080
 */

import { apiFetch } from '@familyadmin/shared/api';
import type { User } from '@familyadmin/shared/auth';

// ─── Types ─────────────────────────────────────────────────────────────────

export interface TripKeyInfo {
  id: string;
  label: string;
  value: string;
  position: number;
}

export interface ItineraryEntry {
  id: string;
  date: string;         // ISO date string
  title: string;
  description: string | null;
  position: number;
}

export interface Trip {
  id: string;
  title: string;
  destination: string;
  country: string | null;
  startDate: string;    // ISO date string "YYYY-MM-DD"
  endDate: string;      // ISO date string "YYYY-MM-DD"
  description: string | null;
  coverPhotoUrl: string | null;
  emailToken: string;
  createdBy: User;
  keyInfos: TripKeyInfo[];
  itinerary: ItineraryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface PackingItem {
  id: string;
  label: string;
  packed: boolean;
  personal: boolean;
  category: string | null;
  position: number;
  addedBy: { id: string | null; name: string };
  createdAt: string;
}

export interface TripRequest {
  title: string;
  destination: string;
  startDate: string;    // "YYYY-MM-DD"
  endDate: string;      // "YYYY-MM-DD"
  description?: string;
}

export interface PackingItemRequest {
  label: string;
  personal?: boolean;
  category?: string;
  position?: number;
}

export interface MergeSuggestion {
  country: string;
  proposedTitle: string;
  startDate: string;
  endDate: string;
  targetTripId: string;
  trips: {
    id: string;
    title: string;
    destination: string;
    startDate: string;
    endDate: string;
    documentCount: number;
  }[];
}

// ─── API Functions ──────────────────────────────────────────────────────────

/** Get all trips */
export async function getTrips(): Promise<Trip[]> {
  return apiFetch<Trip[]>('/api/trips');
}

/** Get a single trip by id */
export async function getTrip(id: string): Promise<Trip> {
  return apiFetch<Trip>(`/api/trips/${id}`);
}

/** Create a new trip */
export async function createTrip(data: TripRequest): Promise<Trip> {
  return apiFetch<Trip>('/api/trips', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

/** Delete a trip */
export async function deleteTrip(id: string): Promise<void> {
  return apiFetch<void>(`/api/trips/${id}`, {
    method: 'DELETE',
  });
}

/** Get packing items for a trip. Pass personal=true for personal items only. */
export async function getPackingItems(tripId: string, personal?: boolean): Promise<PackingItem[]> {
  const path =
    personal !== undefined
      ? `/api/trips/${tripId}/packing?personal=${personal}`
      : `/api/trips/${tripId}/packing`;
  return apiFetch<PackingItem[]>(path);
}

/** Add a packing item to a trip */
export async function addPackingItem(
  tripId: string,
  data: PackingItemRequest,
): Promise<PackingItem> {
  return apiFetch<PackingItem>(`/api/trips/${tripId}/packing`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...data, position: data.position ?? 0 }),
  });
}

/** Toggle the packed status of a packing item */
export async function togglePackingItem(
  tripId: string,
  itemId: string,
): Promise<PackingItem> {
  return apiFetch<PackingItem>(`/api/trips/${tripId}/packing/${itemId}/toggle`, {
    method: 'PATCH',
  });
}

/** Delete a packing item */
export async function deletePackingItem(tripId: string, itemId: string): Promise<void> {
  return apiFetch<void>(`/api/trips/${tripId}/packing/${itemId}`, {
    method: 'DELETE',
  });
}

/** Trips to the same country within four weeks of each other, proposed as one trip */
export async function getMergeSuggestions(): Promise<MergeSuggestion[]> {
  return apiFetch<MergeSuggestion[]>('/api/trips/merge-suggestions');
}

/** Merge several trips into one (documents, flights, lists move over) */
export async function mergeTrips(tripIds: string[], title?: string): Promise<Trip> {
  return apiFetch<Trip>('/api/trips/merge', {
    method: 'POST',
    body: JSON.stringify({ tripIds, title }),
  });
}

/** Do not suggest merging these trips again */
export async function dismissMergeSuggestion(tripIds: string[]): Promise<void> {
  return apiFetch<void>('/api/trips/merge-suggestions/dismiss', {
    method: 'POST',
    body: JSON.stringify({ tripIds }),
  });
}
