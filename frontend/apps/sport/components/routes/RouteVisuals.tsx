'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { CATEGORY_META, fmtDate, type SportCategory } from '@/lib/sport';
import { decodePolyline } from '@/lib/routes';
import { INK, niceTicks, Tooltip, useWidth } from '@/components/sport/chart-kit';

/** Route outline as a small SVG — no map tiles needed in the list. */
export function RouteThumb({ polyline, category, size = 96 }: { polyline: string | null; category: SportCategory; size?: number }) {
  const d = useMemo(() => {
    if (!polyline) return '';
    const pts = decodePolyline(polyline);
    if (pts.length < 2) return '';
    const cos = Math.cos((pts[0][0] * Math.PI) / 180);
    const xs = pts.map((p) => p[1] * cos), ys = pts.map((p) => -p[0]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const span = Math.max(maxX - minX, maxY - minY) || 1;
    const pad = 8, inner = size - 2 * pad;
    const ox = pad + (inner - ((maxX - minX) / span) * inner) / 2, oy = pad + (inner - ((maxY - minY) / span) * inner) / 2;
    return xs.map((x, i) => `${i ? 'L' : 'M'}${(ox + ((x - minX) / span) * inner).toFixed(1)},${(oy + ((ys[i] - minY) / span) * inner).toFixed(1)}`).join('');
  }, [polyline, size]);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="shrink-0 rounded-2xl bg-stone-50">
      {d && <path d={d} fill="none" stroke={CATEGORY_META[category].color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
    </svg>
  );
}

/** OpenStreetMap with the route line, start (filled) and finish (ring). */
export function RouteMap({ polyline, category }: { polyline: string; category: SportCategory }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let map: import('leaflet').Map | null = null;
    let cancelled = false;
    (async () => {
      const L = (await import('leaflet')).default;
      await import('leaflet/dist/leaflet.css');
      if (cancelled || !ref.current) return;
      const pts = decodePolyline(polyline);
      map = L.map(ref.current, { zoomControl: true, scrollWheelZoom: false });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 18,
      }).addTo(map);
      const color = CATEGORY_META[category].color;
      const line = L.polyline(pts, { color: '#ffffff', weight: 7, opacity: 0.9 }).addTo(map);
      L.polyline(pts, { color, weight: 4 }).addTo(map);
      L.circleMarker(pts[0], { radius: 6, color: '#ffffff', weight: 2, fillColor: color, fillOpacity: 1 }).addTo(map).bindTooltip('Start');
      L.circleMarker(pts[pts.length - 1], { radius: 6, color, weight: 3, fillColor: '#ffffff', fillOpacity: 1 }).addTo(map).bindTooltip('Ziel');
      map.fitBounds(line.getBounds(), { padding: [20, 20] });
    })();
    return () => { cancelled = true; map?.remove(); };
  }, [polyline, category]);
  return <div ref={ref} className="w-full h-72 md:h-96 rounded-2xl overflow-hidden bg-stone-100" role="img" aria-label="Karte der Strecke" />;
}

/** One value per ride over time (x = date). Best value gets the accent and a label. */
export function DateDotChart({ points, format, lowerIsBetter, ariaLabel, color = '#2a78d6' }: {
  points: { date: string; value: number; label: string }[];
  format: (v: number) => string;
  lowerIsBetter: boolean;
  ariaLabel: string;
  color?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const height = 200, padL = 52, padR = 12, padT = 16, padB = 22;
  const innerW = Math.max(0, width - padL - padR), plotH = height - padT - padB;

  const ts = points.map((p) => new Date(p.date).getTime());
  const t0 = Math.min(...ts), t1 = Math.max(...ts);
  const vals = points.map((p) => p.value);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = (hi - lo) * 0.1 || hi * 0.05 || 1;
  const ticks = niceTicks(hi + pad, 4, Math.max(0, lo - pad));
  const yMin = ticks[0], yMax = ticks[ticks.length - 1];
  const x = (t: number) => padL + (t1 === t0 ? innerW / 2 : ((t - t0) / (t1 - t0)) * innerW);
  const y = (v: number) => padT + plotH - ((v - yMin) / (yMax - yMin || 1)) * plotH;
  const bestIdx = vals.indexOf(lowerIsBetter ? lo : hi);

  // Rolling median of the last 5 rides as a trend line
  const order = points.map((_, i) => i).sort((a, b) => ts[a] - ts[b]);
  const trend = order.map((idx, k) => {
    const win = order.slice(Math.max(0, k - 4), k + 1).map((i) => vals[i]).sort((a, b) => a - b);
    return [ts[idx], win[Math.floor(win.length / 2)]] as const;
  });

  if (points.length < 2) return <p className="text-sm text-slate-400 py-6 text-center">Noch zu wenig Fahrten für einen Verlauf.</p>;

  const years: number[] = [];
  for (let yr = new Date(t0).getFullYear() + 1; yr <= new Date(t1).getFullYear(); yr++) years.push(yr);

  return (
    <div ref={ref} className="relative w-full">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={ariaLabel}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={padL} x2={padL + innerW} y1={y(t)} y2={y(t)} stroke={INK.grid} />
              <text x={padL - 6} y={y(t)} dy="0.32em" textAnchor="end" fontSize={10} fill={INK.muted}>{format(t)}</text>
            </g>
          ))}
          {years.map((yr) => {
            const xv = x(new Date(yr, 0, 1).getTime());
            return (
              <g key={yr}>
                <line x1={xv} x2={xv} y1={padT} y2={padT + plotH} stroke={INK.grid} />
                <text x={xv + 3} y={height - 6} fontSize={10} fill={INK.muted}>{yr}</text>
              </g>
            );
          })}
          {years.length === 0 && (
            <text x={padL} y={height - 6} fontSize={10} fill={INK.muted}>{new Date(t0).getFullYear()}</text>
          )}
          {points.length >= 5 && (
            <path d={trend.map(([t, v], i) => `${i ? 'L' : 'M'}${x(t).toFixed(1)},${y(v).toFixed(1)}`).join('')}
              fill="none" stroke={INK.secondary} strokeWidth={1.5} strokeLinejoin="round" opacity={0.6} />
          )}
          {points.map((p, i) => (
            <circle key={i} cx={x(ts[i])} cy={y(p.value)} r={i === bestIdx ? 6 : 4.5}
              fill={i === bestIdx ? color : '#9ec5f4'} stroke="#fff" strokeWidth={2} />
          ))}
          {bestIdx >= 0 && (
            <text x={Math.min(x(ts[bestIdx]) + 9, padL + innerW - 60)} y={y(vals[bestIdx])} dy="0.32em" fontSize={11} fill={INK.secondary}>
              Bestwert
            </text>
          )}
          {points.map((p, i) => (
            <circle key={`h${i}`} cx={x(ts[i])} cy={y(p.value)} r={11} fill="transparent"
              onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} />
          ))}
        </svg>
      )}
      {hover != null && (
        <Tooltip x={x(ts[hover])} y={y(points[hover].value) - 10} width={width}>
          <p className="font-semibold text-slate-900">{fmtDate(points[hover].date)}</p>
          <p className="text-slate-700 tabular-nums">{format(points[hover].value)}</p>
          <p className="text-slate-400 truncate max-w-48">{points[hover].label}</p>
        </Tooltip>
      )}
      <p className="text-[11px] text-slate-400 mt-1">
        {lowerIsBetter ? 'Tiefer = schneller.' : 'Höher = besser.'} {points.length >= 5 ? 'Graue Linie: Median der letzten 5 Fahrten.' : ''}
      </p>
    </div>
  );
}
