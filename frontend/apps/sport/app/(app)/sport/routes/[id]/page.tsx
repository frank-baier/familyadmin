'use client';

/**
 * Strecke — /sport/routes/[id]
 * Map, all rides on this route, time and efficiency trends, rename, remove wrong matches.
 */

import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ErrorNote, HeadAction, LoadingRows, Page, useDesk, useSubmit } from '@familyadmin/shared/design/Page';
import {
  Button, Field, Group, IconButton, Row, Sheet, StatBand, Table, confirmSheet,
} from '@familyadmin/shared/foundation/Design';
import { errorMessage, fmt0, fmt1, fmtDate } from '@/lib/sport';
import { clock, getRoute, removeFromRoute, renameRoute, type RouteDetail } from '@/lib/routes';
import { Card } from '@/components/sport/chart-kit';
import { Insights } from '@/components/sport/Overview';
import { DateDotChart, RouteMap } from '@/components/routes/RouteVisuals';

type Effort = RouteDetail['efforts'][number];
const BACK = { label: 'Strecken', href: '/sport/routes' };

export default function RouteDetailPage() {
  const desk = useDesk();
  const { id } = useParams<{ id: string }>();
  const [route, setRoute] = useState<RouteDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const load = useCallback(() => getRoute(id)
    .then(setRoute)
    .catch((err) => setError(errorMessage(err, 'Strecke konnte nicht geladen werden.'))), [id]);
  useEffect(() => { load(); }, [load]);

  async function remove(activityId: string, label: string) {
    if (!(await confirmSheet({
      title: `„${label}“ entfernen?`, text: 'Sie wird dieser Strecke danach nicht mehr automatisch zugeordnet.', confirm: 'Entfernen', danger: true,
    }))) return;
    try {
      await removeFromRoute(id, activityId);
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Entfernen fehlgeschlagen.'));
    }
  }

  if (!route) {
    return <Page title="Strecke" back={BACK}>{error ? <ErrorNote>{error}</ErrorNote> : <LoadingRows />}</Page>;
  }

  const s = route.summary;
  const seconds = (e: Effort) => e.movingSeconds ?? e.elapsedSeconds;
  const timed = route.efforts.filter((e) => seconds(e) != null);
  const withHr = route.efforts.filter((e) => e.metersPerBeat != null);
  const label = (e: Effort) => e.name ?? fmtDate(e.start);
  const time = (e: Effort) => (seconds(e) != null ? clock(seconds(e)!) : '–');
  const removeButton = (e: Effort) => (
    <IconButton label={`„${label(e)}“ vom ${fmtDate(e.start)} entfernen`} icon="trash" onClick={() => remove(e.activityId, label(e))} />
  );

  return (
    <Page title={s.name} back={BACK}
      subtitle={[s.loop ? 'Rundkurs' : 'Strecke', `${fmt1(s.distanceKm)} km`, s.elevationM >= 50 && `${fmt0(s.elevationM)} hm`].filter(Boolean).join(' · ')}
      actions={<HeadAction label="Umbenennen" icon="pencil" onClick={() => setEditing(true)} />}>
      {error && <ErrorNote>{error}</ErrorNote>}
      <StatBand items={[
        { label: 'Bestzeit', value: s.bestSeconds != null ? clock(s.bestSeconds) : '–', context: s.bestDate ? fmtDate(s.bestDate) : undefined },
        { label: 'Median', value: s.medianSeconds != null ? clock(s.medianSeconds) : '–', context: `aus ${timed.length} Fahrten` },
        { label: 'Zuletzt', value: s.latestSeconds != null ? clock(s.latestSeconds) : '–', context: s.lastDate ? fmtDate(s.lastDate) : undefined },
        { label: 'Fahrten', value: s.count, context: route.years.map((y) => `${y.year}: ${y.count}`).slice(-2).join(' · ') },
      ]} />
      {route.polyline && <RouteMap polyline={route.polyline} category={s.category} />}
      <Insights insights={route.insights} />
      <div className="fa-two">
        <Card title="Fahrzeit pro Fahrt" subtitle="Bewegungszeit, jeder Punkt ist eine Fahrt">
          <DateDotChart points={timed.map((e) => ({ date: e.start, value: seconds(e)! / 60, label: e.name ?? '' }))}
            format={(m) => clock(m * 60)} lowerIsBetter ariaLabel="Fahrzeiten über die Zeit" />
        </Card>
        <Card title="Meter pro Herzschlag" subtitle="Steigt der Wert, bist du fitter">
          {withHr.length < 2
            ? <p className="ds-muted">Braucht mindestens zwei Fahrten mit Pulsdaten.</p>
            : <DateDotChart points={withHr.map((e) => ({ date: e.start, value: e.metersPerBeat!, label: e.name ?? '' }))}
                format={(v) => fmt1(v)} lowerIsBetter={false} ariaLabel="Meter pro Herzschlag über die Zeit" />}
        </Card>
      </div>
      <Card bare title="Alle Fahrten" subtitle="Rang nach Bewegungszeit">
        {desk ? (
          <Table<Effort> label="Alle Fahrten" rows={route.efforts} rowKey={(e) => e.activityId} columns={[
            { id: 'date', head: 'Fahrt', wrap: true, cell: (e) => <>{fmtDate(e.start, { day: 'numeric', month: 'short', year: 'numeric' })}<br /><span className="ds-muted">{e.name}</span></> },
            { id: 'rank', head: 'Rang', num: true, width: 'short', cell: (e) => e.rank ?? '–' },
            { id: 'time', head: 'Zeit', num: true, width: 'short', cell: time },
            { id: 'gap', head: 'Rückstand', num: true, width: 'short', cell: (e) => (e.gapToBestSeconds ? `+${clock(e.gapToBestSeconds)}` : '') },
            { id: 'kmh', head: 'Ø km/h', num: true, width: 'short', drop: 1, cell: (e) => (e.avgKmh != null ? fmt1(e.avgKmh) : '–') },
            { id: 'hr', head: 'Ø Puls', num: true, width: 'short', cell: (e) => (e.avgHr != null ? fmt0(e.avgHr) : '–') },
            { id: 'watts', head: 'Ø Watt', num: true, width: 'short', drop: 2, cell: (e) => (e.avgWatts != null ? fmt0(e.avgWatts) : '–') },
            { id: 'climb', head: 'hm', num: true, width: 'short', drop: 2, cell: (e) => fmt0(e.elevationM) },
            { id: 'remove', head: '', width: 'short', cell: removeButton },
          ]} />
        ) : (
          <Group label="Alle Fahrten" long>
            {route.efforts.map((e) => (
              <Row key={e.activityId} title={fmtDate(e.start, { day: 'numeric', month: 'short', year: 'numeric' })}
                subtitleWrap subtitle={[e.rank != null && `Rang ${e.rank}`, e.avgKmh != null && `${fmt1(e.avgKmh)} km/h`, e.avgHr != null && `Puls ${fmt0(e.avgHr)}`].filter(Boolean)}
                value={time(e)} meta={e.gapToBestSeconds ? `+${clock(e.gapToBestSeconds)}` : undefined} endAction={removeButton(e)} />
            ))}
          </Group>
        )}
      </Card>
      <RenameSheet key={s.name} open={editing} onClose={() => setEditing(false)} name={s.name === s.defaultName ? '' : s.name} placeholder={s.defaultName}
        onSave={async (name) => { await renameRoute(id, name || null); await load(); setEditing(false); }} />
    </Page>
  );
}

function RenameSheet({ open, onClose, name: initial, placeholder, onSave }: {
  open: boolean; onClose: () => void; name: string; placeholder: string; onSave: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(initial);
  const { error, busy, submit } = useSubmit(() => onSave(name.trim()), 'Umbenennen fehlgeschlagen.');
  return (
    <Sheet open={open} onClose={onClose} title="Strecke umbenennen" closeLabel="Schließen"
      foot={<Button variant="primary" type="submit" form="rename-form" busy={busy}>Speichern</Button>}>
      <form id="rename-form" onSubmit={submit}>
        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder={placeholder} maxLength={200}
          help="Leer lassen für den automatischen Namen" error={error} />
      </form>
    </Sheet>
  );
}
