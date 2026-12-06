/**
 * Reads GPS tracks out of the Strava export entirely in the browser, so the (often multi-GB) ZIP never has to be
 * uploaded: only a simplified polyline per activity (a few KB) goes to the server.
 *
 * Input is either the export ZIP (streamed, never fully in memory) or the files of the unzipped export folder.
 * Supported track formats: .gpx, .tcx, .fit — each optionally .gz-compressed, as Strava ships them.
 */

import { gunzipSync, strFromU8, Unzip, UnzipInflate } from 'fflate';
import { Decoder, Stream } from '@garmin/fitsdk';
import { encodePolyline, type TrackUpload } from '@/lib/routes';

const TRACK_RE = /\.(gpx|tcx|fit)(\.gz)?$/i;

export function isTrackFile(name: string): boolean {
  return TRACK_RE.test(name) && /(^|\/)activities\//i.test(name.replace(/\\/g, '/'));
}

export function isActivitiesCsv(name: string): boolean {
  return /(^|\/)activities\.csv$/i.test(name.replace(/\\/g, '/'));
}

export function stem(name: string): string {
  const base = name.replace(/\\/g, '/').split('/').pop()!.toLowerCase();
  const dot = base.indexOf('.');
  return dot > 0 ? base.slice(0, dot) : base;
}

// ─── Parsing ─────────────────────────────────────────────────────────────────

type Pt = [number, number];
interface Parsed { points: Pt[]; start: Date | null }

function parseXml(text: string, pointTag: string, latOf: (el: Element) => string | null, lngOf: (el: Element) => string | null): Parsed {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const nodes = doc.getElementsByTagName(pointTag);
  const points: Pt[] = [];
  let start: Date | null = null;
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    const lat = Number(latOf(el)), lng = Number(lngOf(el));
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) continue;
    if (!start) {
      const t = el.getElementsByTagName('time')[0]?.textContent ?? el.getElementsByTagName('Time')[0]?.textContent;
      if (t) start = new Date(t);
    }
    points.push([lat, lng]);
  }
  return { points, start };
}

function parseGpx(text: string): Parsed {
  return parseXml(text, 'trkpt', (el) => el.getAttribute('lat'), (el) => el.getAttribute('lon'));
}

function parseTcx(text: string): Parsed {
  return parseXml(text, 'Trackpoint',
    (el) => el.getElementsByTagName('LatitudeDegrees')[0]?.textContent ?? null,
    (el) => el.getElementsByTagName('LongitudeDegrees')[0]?.textContent ?? null);
}

const SEMICIRCLE = 180 / 2 ** 31;

function parseFit(bytes: Uint8Array): Parsed {
  const decoder = new Decoder(Stream.fromArrayBuffer(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer));
  if (!decoder.isFIT()) return { points: [], start: null };
  const { messages } = decoder.read({ convertDateTimesToDates: true, includeUnknownData: false, mergeHeartRates: false });
  const points: Pt[] = [];
  let start: Date | null = null;
  for (const r of (messages.recordMesgs ?? []) as { positionLat?: number; positionLong?: number; timestamp?: Date }[]) {
    if (r.positionLat == null || r.positionLong == null) continue;
    if (!start && r.timestamp) start = r.timestamp;
    points.push([r.positionLat * SEMICIRCLE, r.positionLong * SEMICIRCLE]);
  }
  const session = (messages.sessionMesgs ?? [])[0] as { startTime?: Date } | undefined;
  return { points, start: session?.startTime ?? start };
}

export function parseTrack(name: string, raw: Uint8Array): Parsed {
  let bytes = raw;
  let lower = name.toLowerCase();
  if (lower.endsWith('.gz')) {
    bytes = gunzipSync(raw);
    lower = lower.slice(0, -3);
  }
  if (lower.endsWith('.fit')) return parseFit(bytes);
  const text = strFromU8(bytes).trimStart();
  return lower.endsWith('.tcx') ? parseTcx(text) : parseGpx(text);
}

// ─── Simplification (Ramer–Douglas–Peucker in metres) ────────────────────────

function simplify(points: Pt[], toleranceM: number): Pt[] {
  if (points.length < 3) return points;
  const lat0 = points[0][0] * Math.PI / 180;
  const kx = 111_320 * Math.cos(lat0), ky = 110_574;
  const xy = points.map(([la, ln]) => [ln * kx, la * ky]);
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  const tol2 = toleranceM * toleranceM;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = xy[a], [bx, by] = xy[b];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1e-9;
    let maxD = -1, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const t = Math.max(0, Math.min(1, ((xy[i][0] - ax) * dx + (xy[i][1] - ay) * dy) / len2));
      const ex = ax + t * dx - xy[i][0], ey = ay + t * dy - xy[i][1];
      const d = ex * ex + ey * ey;
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > tol2 && idx > 0) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

export function toUpload(name: string, parsed: Parsed): TrackUpload | null {
  if (parsed.points.length < 10) return null; // indoor / no GPS
  let simple = simplify(parsed.points, 5);
  if (simple.length > 4000) simple = simplify(parsed.points, 15);
  return { fileName: name, startTime: parsed.start ? parsed.start.toISOString() : null, polyline: encodePolyline(simple) };
}

// ─── Sources ─────────────────────────────────────────────────────────────────

export interface Progress { bytesRead: number; totalBytes: number; filesSeen: number; tracksFound: number }

type Wanted = (name: string) => boolean;
type OnFile = (name: string, bytes: Uint8Array) => Promise<void>;

const yieldToUi = () => new Promise((r) => setTimeout(r, 0));

/** Streams the export ZIP; calls onFile for every entry wanted() accepts. */
export async function readZip(file: File, wanted: Wanted, onFile: OnFile, onProgress: (p: Partial<Progress>) => void): Promise<void> {
  const pending: { name: string; bytes: Uint8Array }[] = [];
  let failure: Error | null = null;
  let filesSeen = 0;
  const unzip = new Unzip((entry) => {
    filesSeen++;
    if (!wanted(entry.name)) return; // not started → skipped without inflating
    const chunks: Uint8Array[] = [];
    entry.ondata = (err, data, final) => {
      if (err) { failure = err; return; }
      chunks.push(data);
      if (final) {
        const size = chunks.reduce((s, c) => s + c.length, 0);
        const all = new Uint8Array(size);
        let o = 0;
        for (const c of chunks) { all.set(c, o); o += c.length; }
        pending.push({ name: entry.name, bytes: all });
      }
    };
    entry.start();
  });
  unzip.register(UnzipInflate);

  const reader = file.stream().getReader();
  let bytesRead = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) { unzip.push(new Uint8Array(0), true); }
    else { unzip.push(value); bytesRead += value.length; }
    if (failure) throw failure;
    while (pending.length) {
      const f = pending.shift()!;
      await onFile(f.name, f.bytes);
    }
    onProgress({ bytesRead, filesSeen });
    if (done) break;
    await yieldToUi();
  }
}

/** Files of the unzipped export folder (picked with a directory input). */
export async function readFolder(files: File[], wanted: Wanted, onFile: OnFile, onProgress: (p: Partial<Progress>) => void): Promise<void> {
  let bytesRead = 0, filesSeen = 0;
  for (const f of files) {
    const name = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
    filesSeen++;
    if (wanted(name)) await onFile(name, new Uint8Array(await f.arrayBuffer()));
    bytesRead += f.size;
    onProgress({ bytesRead, filesSeen });
    if (filesSeen % 20 === 0) await yieldToUi();
  }
}
