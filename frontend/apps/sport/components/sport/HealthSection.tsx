'use client';

/**
 * Apple Health — daily values pushed by an iOS Shortcuts automation (POST /api/health/ingest).
 * Per user only; never shown to anyone else.
 */

import { useCallback, useEffect, useState } from 'react';
import { formatDay } from '@familyadmin/shared/design/format';
import { ErrorNote } from '@familyadmin/shared/design/Page';
import {
  Button, ButtonRow, Disclosure, IconButton, SectionHead, Spark, Status, TextAction, confirmSheet,
} from '@familyadmin/shared/foundation/Design';
import { toast } from '@familyadmin/shared/foundation/toast';
import type { HealthDaily, HealthToken } from '@/lib/health';
import { HEALTH_METRICS, getHealthDaily, getHealthToken, revokeHealthToken, rotateHealthToken } from '@/lib/health';
import { errorMessage } from '@/lib/sport';

const dtf = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function avg(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

function fmt(v: number, decimals: number): string {
  return new Intl.NumberFormat('de-DE', { maximumFractionDigits: decimals, minimumFractionDigits: decimals }).format(v);
}

export function HealthSection() {
  const [data, setData] = useState<HealthDaily | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showSetup, setShowSetup] = useState(false);

  const load = useCallback(() => {
    getHealthDaily(90)
      .then((d) => { setData(d); setError(null); })
      .catch((err) => setError(errorMessage(err, 'Health-Daten konnten nicht geladen werden.')));
  }, []);

  useEffect(load, [load]);

  const days = data?.days ?? [];
  const hasData = days.length > 0;

  // Last 30 calendar days, so gaps show as gaps in the sparkline.
  const last30: string[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    last30.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  const byDate = new Map(days.map((d) => [d.date, d.metrics]));

  const tiles = HEALTH_METRICS.flatMap((m) => {
    const series = last30.map((date) => byDate.get(date)?.[m.key] ?? null);
    const all = days.filter((d) => d.metrics[m.key] != null);
    if (all.length === 0) return [];
    const latest = all[all.length - 1];
    const avg7 = avg(series.slice(-7).filter((v): v is number => v != null));
    const avg30 = avg(series.filter((v): v is number => v != null));
    return [{ m, series, latest, avg7, avg30 }];
  });

  return (
    <section>
      <SectionHead title="Apple Health"
        hint={data?.lastSyncAt ? `Letzter Abgleich ${dtf.format(new Date(data.lastSyncAt))}` : 'Noch nicht abgeglichen'}
        action={hasData && <TextAction onClick={() => setShowSetup(!showSetup)}>{showSetup ? 'Fertig' : 'iPhone-Abgleich'}</TextAction>} />
      <div className="ds-stack">
        {error && <ErrorNote onRetry={load}>{error}</ErrorNote>}
        {(!hasData || showSetup) && data && <HealthSyncSetup onChanged={load} />}
        {hasData && (
          <div className="fa-tiles">
            {tiles.map(({ m, series, latest, avg7, avg30 }) => {
              const delta = avg7 != null && avg30 != null && avg30 !== 0 ? (avg7 - avg30) / avg30 : null;
              const up = delta != null && delta > 0.02, down = delta != null && delta < -0.02;
              const good = !m.neutral && (m.lowerIsBetter ? down : up);
              const bad = !m.neutral && (m.lowerIsBetter ? up : down);
              return (
                <div key={m.key} className="fa-card fa-tile">
                  <p className="fa-quiet">{m.label}</p>
                  <p className="fa-tile__value">{fmt(latest.metrics[m.key], m.decimals)}{m.unit && <small> {m.unit}</small>}</p>
                  {(up || down)
                    ? <Status tone={good ? 'positive' : bad ? 'warning' : undefined} icon={up ? 'arrowUpRight' : 'arrowDownLeft'}>Ø 7 Tage {fmt(avg7!, m.decimals)}</Status>
                    : <p className="fa-quiet">{avg7 != null ? `Ø 7 Tage ${fmt(avg7, m.decimals)}` : formatDay(latest.date)}</p>}
                  {series.filter((v) => v != null).length > 1 && <Spark values={series} label={`${m.label}, letzte 30 Tage`} />}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

function HealthSyncSetup({ onChanged }: { onChanged: () => void }) {
  const [status, setStatus] = useState<HealthToken | null>(null);
  const [newToken, setNewToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { getHealthToken().then(setStatus).catch(() => setStatus(null)); }, []);

  const endpoint = typeof window !== 'undefined' ? `${window.location.origin}/api/health/ingest` : '/api/health/ingest';

  async function generate() {
    if (status?.exists && !(await confirmSheet({
      title: 'Neuen Token erzeugen?', text: 'Der bisherige Kurzbefehl funktioniert danach erst wieder mit dem neuen Token.', confirm: 'Erzeugen',
    }))) return;
    setBusy(true);
    setError(null);
    try {
      const t = await rotateHealthToken();
      setNewToken(t.token);
      setStatus({ ...t, token: null });
    } catch (err) {
      setError(errorMessage(err, 'Token konnte nicht erzeugt werden.'));
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    if (!(await confirmSheet({
      title: 'Token widerrufen?', text: 'Der Kurzbefehl kann danach keine Daten mehr senden.', confirm: 'Widerrufen', danger: true,
    }))) return;
    await revokeHealthToken();
    setStatus({ exists: false, createdAt: null, lastUsedAt: null, token: null });
    setNewToken(null);
    onChanged();
  }

  async function copy(text: string) {
    await navigator.clipboard.writeText(text);
    toast('Kopiert');
  }

  return (
    <div className="fa-card ds-stack">
      <p className="ds-muted">Ein Kurzbefehl auf deinem iPhone liest täglich deine Health-Werte und schickt sie hierher. Kostenlos, ohne Zusatz-App.</p>
      {error && <ErrorNote>{error}</ErrorNote>}
      <div>
        <p className="fa-quiet">1. Adresse (URL)</p>
        <div className="fa-line">
          <code className="fa-code">{endpoint}</code>
          <IconButton label="Adresse kopieren" icon="copy" onClick={() => copy(endpoint)} />
        </div>
      </div>
      <div>
        <p className="fa-quiet">2. Token (Header <code>X-Health-Token</code>)</p>
        {newToken ? (
          <>
            <div className="fa-line">
              <code className="fa-code">{newToken}</code>
              <IconButton label="Token kopieren" icon="copy" onClick={() => copy(newToken)} />
            </div>
            <p className="fa-quiet">Wird nur jetzt angezeigt. Trage ihn gleich im Kurzbefehl ein.</p>
          </>
        ) : (
          <>
            <p>
              {status?.exists
                ? `Aktiv seit ${dtf.format(new Date(status.createdAt!))}, ${status.lastUsedAt ? `zuletzt genutzt ${dtf.format(new Date(status.lastUsedAt))}` : 'noch nie genutzt'}`
                : 'Noch kein Token'}
            </p>
            <ButtonRow align="start">
              <Button size="compact" busy={busy} onClick={generate}>{status?.exists ? 'Neuer Token' : 'Token erzeugen'}</Button>
              {status?.exists && <Button size="compact" variant="danger" onClick={revoke}>Widerrufen</Button>}
            </ButtonRow>
          </>
        )}
      </div>
      <Disclosure title="3. Kurzbefehl einrichten">
        <ol className="fa-steps">
            <li>App <b>Kurzbefehle</b> → neuer Kurzbefehl „FamilyAdmin Health“.</li>
            <li>Je Wert: <b>Health-Beispiele suchen</b> (Typ z. B. Schritte, Startdatum „ist gestern“) → <b>Statistik berechnen</b> (Summe für Schritte/Energie/Minuten, Durchschnitt für Ruhepuls/HRV, für Gewicht „Neueste“ und Limit 1).</li>
            <li><b>Datum formatieren</b>: gestern, benutzerdefiniert <code>yyyy-MM-dd</code>.</li>
            <li><b>Wörterbuch</b> mit <code>date</code> und den Werten: <code>steps</code>, <code>active_energy_kcal</code>, <code>exercise_minutes</code>, <code>walking_distance_km</code>, <code>flights_climbed</code>, <code>resting_hr</code>, <code>hrv_ms</code>, <code>vo2max</code>, <code>sleep_hours</code> (oder <code>sleep_minutes</code>), <code>weight_kg</code>, <code>body_fat_pct</code>. Alle optional.</li>
            <li><b>Inhalte von URL abrufen</b>: URL oben, Methode POST, Header <code>X-Health-Token</code>, Hauptteil JSON → das Wörterbuch.</li>
            <li>Tab <b>Automation</b> → <b>Tageszeit</b> (z. B. 9:00, täglich) → „Sofort ausführen“. Optional eine zweite Automation, z. B. beim Öffnen einer oft genutzten App.</li>
          </ol>
        <p className="fa-quiet">
            iOS gibt Health-Daten nur bei entsperrtem iPhone frei. Wähle eine Zeit, zu der du das Telefon meist nutzt. Mehrfaches Senden desselben Tages überschreibt nur, nichts wird doppelt gezählt.
            Mehrere Tage auf einmal: <code>{'{"days":[{"date":…},…]}'}</code>.
          </p>
      </Disclosure>
    </div>
  );
}
