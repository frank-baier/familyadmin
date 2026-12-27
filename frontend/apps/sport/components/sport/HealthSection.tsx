'use client';

/**
 * Apple Health — daily values pushed by an iOS Shortcuts automation (POST /api/health/ingest).
 * Per user only; never shown to anyone else.
 */

import { useCallback, useEffect, useState } from 'react';
import { formatDay } from '@familyadmin/shared/design/format';
import { ErrorNote } from '@familyadmin/shared/design/Page';
import {
  Banner, Button, ButtonRow, Disclosure, IconButton, SectionHead, Spark, Status, Table, TextAction, confirmSheet,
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

/** Health type, statistic and JSON key for the shortcut instructions (keys: backend HealthMetric). */
interface ShortcutValue { type: string; stat: string; key: string }
const SHORTCUT_VALUES: ShortcutValue[] = [
  { type: 'Schritte', stat: 'Summe', key: 'steps' },
  { type: 'Aktivitätsenergie', stat: 'Summe', key: 'active_energy_kcal' },
  { type: 'Strecke (Gehen und Laufen)', stat: 'Summe', key: 'walking_distance_km' },
  { type: 'Treppensteigen', stat: 'Summe', key: 'flights_climbed' },
  { type: 'Ruheherzfrequenz', stat: 'Durchschnitt', key: 'resting_hr' },
  { type: 'Herzfrequenzvariabilität', stat: 'Durchschnitt', key: 'hrv_ms' },
  { type: 'Schlaf', stat: 'Summe der Dauer', key: 'sleep_hours' },
  { type: 'Trainingsminuten', stat: 'Summe', key: 'exercise_minutes' },
  { type: 'Gewicht', stat: 'Neueste', key: 'weight_kg' },
  { type: 'Körperfettanteil', stat: 'Neueste', key: 'body_fat_pct' },
  { type: 'Cardiofitness', stat: 'Durchschnitt', key: 'vo2max' },
];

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
        <div className="ds-stack">
          <Banner tone="positive">
            Am einfachsten: den fertigen Kurzbefehl „FamilyAdmin Health“ per AirDrop übernehmen, beim Import den Token
            einfügen und bei Schritt 5 weitermachen.
          </Banner>
          <p className="ds-muted">Selbst bauen geht so, <b>ein</b> Kurzbefehl reicht für alle Werte:</p>
          <ol className="fa-steps">
            <li>
              <b>Zeitraum festlegen.</b> App <b>Kurzbefehle</b> → <b>+</b>. Mit <b>Datum anpassen</b> den Tagesanfang von
              heute holen, dann mit einer zweiten Aktion 1 Tag abziehen (= Beginn gestern). Diesen Wert mit{' '}
              <b>Datum formatieren</b> als <code>yyyy-MM-dd</code> ausgeben.
            </li>
            <li>
              <b>Pro Wert diese Aktionen untereinander anlegen</b> (gedrückt halten → Duplizieren spart Arbeit):{' '}
              <b>Health-Messungen suchen</b> (Typ wählen, Startdatum zwischen Beginn gestern und Beginn heute, in{' '}
              <b>allen Health-Messungen</b> suchen, nicht im Ergebnis der vorigen Aktion) → <b>Zählen</b> →{' '}
              <b>Wenn</b> Anzahl größer als 0 → darin <b>Statistik berechnen</b> und das Ergebnis mit{' '}
              <b>Variable festlegen</b> speichern. So werden Tage ohne Messung übersprungen.
            </li>
          </ol>
          <Table<ShortcutValue> label="Werte für den Kurzbefehl" rows={SHORTCUT_VALUES} rowKey={(v) => v.key} columns={[
            { id: 'type', head: 'Typ', cell: (v) => v.type },
            { id: 'stat', head: 'Statistik', cell: (v) => v.stat, width: 'medium' },
            { id: 'key', head: 'Schlüssel', cell: (v) => <code>{v.key}</code>, width: 'medium' },
          ]} />
          <p className="fa-quiet">
            Alle Werte sind optional. „Neueste“: nach Startdatum sortieren, neueste zuerst, Limit 1. Schlaf geht auch als{' '}
            <code>sleep_minutes</code>; nur echte Schlafphasen addieren, ohne „Wach“ und „Im Bett“.
          </p>
          <ol className="fa-steps" start={3}>
            <li>
              <b>Senden.</b> <b>Inhalte von URL abrufen</b>: URL oben, Methode POST, Header <code>X-Health-Token</code> mit
              deinem Token, Haupttext JSON. Die Felder direkt dort anlegen, jeweils als Text: <code>date</code> (formatiertes
              Datum) und die Schlüssel aus der Tabelle mit ihrer Variable.
            </li>
            <li>
              <b>Unsichere Werte zuletzt.</b> Meldet iOS schon bei der Suche einen Fehler, bricht der ganze Kurzbefehl ab.
              Trainingsminuten, Gewicht, Körperfett und Cardiofitness deshalb erst nach dem ersten Senden abfragen und einzeln
              mit <code>date</code> senden. Was du nicht erfasst, weglassen.
            </li>
            <li>
              <b>Erlauben und testen.</b> Einstellungen → Apps → Kurzbefehle → Erweitert →{' '}
              <b>Teilen großer Datenmengen erlauben</b>. „Ausführen von Skripten“ ist nicht nötig. Kurzbefehl mit ▶ starten
              und die Fragen zu Health und zur Adresse mit <b>Immer erlauben</b> bestätigen. Die Antwort{' '}
              <code>{'{"saved":7,"warnings":[]}'}</code> nennt die Zahl der gespeicherten Werte.
            </li>
            <li>
              <b>Automatisch ausführen.</b> Tab <b>Automation</b> (ab iOS 26 klappt die Leiste unten beim Scrollen ein:
              nach oben scrollen oder auf die kleine Leiste tippen) → <b>+</b> → <b>Tageszeit</b> (z. B. 9:00, täglich) →{' '}
              <b>Sofort ausführen</b> → diesen Kurzbefehl wählen. Optional eine zweite Automation, z. B. beim Öffnen einer
              oft genutzten App.
            </li>
          </ol>
          <p className="fa-quiet">
            iOS gibt Health-Daten nur bei entsperrtem iPhone frei: eine Zeit wählen, zu der du das Telefon meist nutzt.
            Mehrfaches Senden desselben Tages überschreibt nur, nichts wird doppelt gezählt. Mehrere Tage auf einmal:{' '}
            <code>{'{"days":[{"date":…},…]}'}</code>.
          </p>
        </div>
      </Disclosure>
      <Disclosure title="Wenn etwas nicht stimmt">
        <ul className="fa-steps" style={{ listStyle: 'disc' }}>
          <li>
            <b>Kein Abgleich:</b> Läuft die Automation, während das iPhone gesperrt ist, kommen keine Health-Daten. In der
            App Kurzbefehle unter Automation prüfen, ob „Sofort ausführen“ an ist.
          </li>
          <li>
            <b>Ein Wert fehlt:</b> In der Health-App prüfen, ob es für gestern eine Messung gibt. Falls ja, den Typ in der
            Suche neu auswählen und die Freigabe prüfen (Einstellungen → Datenschutz &amp; Sicherheit → Health → Kurzbefehle).
          </li>
          <li><b>Cardiofitness (VO₂max)</b> misst die Apple Watch nur beim Gehen, Laufen oder Wandern im Freien, nicht täglich.</li>
          <li>
            <b>Schritte oder Strecke zu hoch:</b> iPhone und Apple Watch werden doppelt gezählt. In der Suche den Filter
            „Quelle“ auf die Apple Watch setzen.
          </li>
        </ul>
      </Disclosure>
    </div>
  );
}
