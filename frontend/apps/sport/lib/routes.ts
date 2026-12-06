import { apiFetch } from '@familyadmin/shared/api';
import type { Insight, SportCategory } from '@/lib/sport';

export interface TrackStatus { activities: number; withTrack: number; routes: number; missingFiles: string[] }
export interface TrackUpload { fileName: string; startTime: string | null; polyline: string }
export interface TrackBatchResult { saved: number; unmatched: number; unmatchedFiles: string[] }
export interface DetectResult { routes: number; newRoutes: number; assigned: number; tracks: number }

export interface RouteSummary {
  id: string; name: string; defaultName: string; category: SportCategory; loop: boolean;
  count: number; distanceKm: number; elevationM: number;
  bestSeconds: number | null; bestDate: string | null; latestSeconds: number | null; lastDate: string | null;
  medianSeconds: number | null; thumbnail: string | null;
}

export interface Effort {
  activityId: string; name: string | null; start: string; movingSeconds: number | null; elapsedSeconds: number | null;
  distanceKm: number; elevationM: number; avgKmh: number | null; avgHr: number | null; avgWatts: number | null;
  rank: number | null; gapToBestSeconds: number | null; metersPerBeat: number | null;
}

export interface YearMedian { year: number; count: number; medianSeconds: number; metersPerBeat: number | null }

export interface RouteDetail { summary: RouteSummary; polyline: string | null; efforts: Effort[]; years: YearMedian[]; insights: Insight[] }

export const getTrackStatus = () => apiFetch<TrackStatus>('/api/sport/tracks/status');
export const uploadTracks = (tracks: TrackUpload[]) =>
  apiFetch<TrackBatchResult>('/api/sport/tracks', { method: 'POST', body: JSON.stringify({ tracks }) });
export const detectRoutes = () => apiFetch<DetectResult>('/api/sport/routes/detect', { method: 'POST' });
export const getRoutes = () => apiFetch<RouteSummary[]>('/api/sport/routes');
export const getRoute = (id: string) => apiFetch<RouteDetail>(`/api/sport/routes/${id}`);
export const renameRoute = (id: string, name: string | null) =>
  apiFetch<RouteSummary>(`/api/sport/routes/${id}`, { method: 'PUT', body: JSON.stringify({ name }) });
export const removeFromRoute = (id: string, activityId: string) =>
  apiFetch<void>(`/api/sport/routes/${id}/activities/${activityId}`, { method: 'DELETE' });

/** Seconds → "1:12:05" / "48:30". */
export function clock(seconds: number): string {
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = Math.round(seconds % 60);
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

/** Google encoded polyline (precision 5) → [lat, lng][] */
export function decodePolyline(encoded: string): [number, number][] {
  const pts: [number, number][] = [];
  let i = 0, lat = 0, lng = 0;
  const next = () => {
    let result = 0, shift = 0, b: number;
    do { b = encoded.charCodeAt(i++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < encoded.length) {
    lat += next();
    lng += next();
    pts.push([lat / 1e5, lng / 1e5]);
  }
  return pts;
}

export function encodePolyline(pts: [number, number][]): string {
  let out = '', pLat = 0, pLng = 0;
  const put = (v: number) => {
    let x = v < 0 ? ~(v << 1) : v << 1;
    while (x >= 0x20) { out += String.fromCharCode((0x20 | (x & 0x1f)) + 63); x >>= 5; }
    out += String.fromCharCode(x + 63);
  };
  for (const [la, ln] of pts) {
    const lat = Math.round(la * 1e5), lng = Math.round(ln * 1e5);
    put(lat - pLat);
    put(lng - pLng);
    pLat = lat;
    pLng = lng;
  }
  return out;
}
