'use client';

import { useState, useEffect } from 'react';
import { ErrorNote, LoadingRows } from '@familyadmin/shared/design/Page';
import {
  Banner, Button, ButtonRow, EmptyState, Field, FieldRow, IconButton, IconChip, KeyValue, SectionHead, Select, Sheet, Status,
  TextArea, confirmSheet,
} from '@familyadmin/shared/foundation/Design';
import { DatePicker } from '@familyadmin/shared/foundation/DesignForm';
import { toast } from '@familyadmin/shared/foundation/toast';
import {
  getLegs,
  addLeg,
  updateLeg,
  deleteLeg,
  refreshFlightStatus,
  lookupFlight,
  formatInstant,
  toDatetimeLocalValue,
  fromDatetimeLocalValue,
  TRANSPORT_TYPE_LABELS,
  type TransportLeg,
  type TransportLegRequest,
  type TransportType,
} from '@/lib/travel-transport';

// ─── Form ─────────────────────────────────────────────────────────────────────

const FORM_ID = 'leg-form';
const TYPES: TransportType[] = ['FLIGHT', 'TRAIN', 'BUS', 'CAR', 'FERRY', 'OTHER'];

interface LegFormProps {
  tripId: string;
  nextPosition: number;
  initial?: TransportLeg;
  onSaved: (leg: TransportLeg) => void;
  setSaving: (saving: boolean) => void;
}

function LegForm({ tripId, nextPosition, initial, onSaved, setSaving }: LegFormProps) {
  const [type, setType] = useState<TransportType>(initial?.type ?? 'FLIGHT');
  const [flightNumber, setFlightNumber] = useState(initial?.flightNumber ?? '');
  const [flightDate, setFlightDate] = useState('');
  const [fromLocation, setFromLocation] = useState(initial?.fromLocation ?? '');
  const [toLocation, setToLocation] = useState(initial?.toLocation ?? '');
  const [departureAt, setDepartureAt] = useState(toDatetimeLocalValue(initial?.departureAt ?? null));
  const [arrivalAt, setArrivalAt] = useState(toDatetimeLocalValue(initial?.arrivalAt ?? null));
  const [carrier, setCarrier] = useState(initial?.carrier ?? '');
  const [bookingReference, setBookingReference] = useState(initial?.bookingReference ?? '');
  const [seat, setSeat] = useState(initial?.seat ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [baggageAllowance, setBaggageAllowance] = useState(initial?.baggageAllowance ?? '');
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  async function handleLookup() {
    if (!flightNumber.trim()) return;
    setLooking(true);
    setLookupError(null);
    try {
      const result = await lookupFlight(flightNumber.trim(), flightDate || undefined);
      setFromLocation(`${result.depCity} (${result.depCode})`);
      setToLocation(`${result.arrCity} (${result.arrCode})`);
      if (result.airlineName) setCarrier(result.airlineName);
      if (result.departureAt) setDepartureAt(toDatetimeLocalValue(result.departureAt));
      if (result.arrivalAt) setArrivalAt(toDatetimeLocalValue(result.arrivalAt));
    } catch {
      setLookupError('Flugdaten konnten nicht geladen werden.');
    } finally {
      setLooking(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!fromLocation.trim() || !toLocation.trim() || !departureAt || !arrivalAt) {
      setError('Bitte alle Pflichtfelder ausfüllen.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const req: TransportLegRequest = {
        type,
        fromLocation: fromLocation.trim(),
        toLocation: toLocation.trim(),
        departureAt: fromDatetimeLocalValue(departureAt),
        arrivalAt: fromDatetimeLocalValue(arrivalAt),
        carrier: carrier.trim() || undefined,
        bookingReference: bookingReference.trim() || undefined,
        seat: seat.trim() || undefined,
        flightNumber: type === 'FLIGHT' ? (flightNumber.trim() || undefined) : undefined,
        notes: notes.trim() || undefined,
        baggageAllowance: baggageAllowance.trim() || undefined,
        position: initial?.position ?? nextPosition,
      };
      const saved = initial
        ? await updateLeg(tripId, initial.id, req)
        : await addLeg(tripId, req);
      onSaved(saved);
    } catch {
      setError('Speichern fehlgeschlagen.');
    } finally {
      setSaving(false);
    }
  }

  const datetime = (label: string, value: string, onChange: (v: string) => void) => (
    <Field label={label} type="datetime-local" value={value} onChange={(e) => onChange(e.target.value)} required />
  );

  return (
    <form id={FORM_ID} onSubmit={handleSubmit} className="ds-stack">
      {error && <ErrorNote>{error}</ErrorNote>}
      <Select label="Art" value={type} onChange={(e) => setType(e.target.value as TransportType)}>
        {TYPES.map((t) => <option key={t} value={t}>{TRANSPORT_TYPE_LABELS[t]}</option>)}
      </Select>
      {type === 'FLIGHT' && (
        <>
          <FieldRow>
            <Field label="Flugnummer" value={flightNumber} onChange={(e) => setFlightNumber(e.target.value.toUpperCase())} placeholder="LH401" autoComplete="off" />
            <DatePicker label="Reisedatum" value={flightDate || null} onChange={(d) => setFlightDate(d ?? '')} locale="de-DE" />
          </FieldRow>
          <ButtonRow align="start">
            <Button size="compact" icon="search" busy={looking} disabled={!flightNumber.trim()} onClick={handleLookup}>Flugdaten holen</Button>
          </ButtonRow>
          {lookupError && <Banner tone="warning">{lookupError}</Banner>}
        </>
      )}
      <FieldRow>
        <Field label="Von" value={fromLocation} onChange={(e) => setFromLocation(e.target.value)} placeholder="Frankfurt (FRA)" required />
        <Field label="Nach" value={toLocation} onChange={(e) => setToLocation(e.target.value)} placeholder="New York (JFK)" required />
      </FieldRow>
      <FieldRow>
        {datetime('Abfahrt', departureAt, setDepartureAt)}
        {datetime('Ankunft', arrivalAt, setArrivalAt)}
      </FieldRow>
      <FieldRow>
        <Field label="Anbieter" value={carrier} onChange={(e) => setCarrier(e.target.value)} placeholder="Lufthansa" />
        <Field label="Buchungsnummer" value={bookingReference} onChange={(e) => setBookingReference(e.target.value)} placeholder="ABCDEF" autoComplete="off" />
      </FieldRow>
      <FieldRow>
        <Field label="Sitzplatz" value={seat} onChange={(e) => setSeat(e.target.value)} placeholder="23A" />
        <Field label="Gepäck" value={baggageAllowance} onChange={(e) => setBaggageAllowance(e.target.value)} placeholder="1 × 25 kg, 1 × 7 kg Handgepäck" />
      </FieldRow>
      <TextArea label="Notizen" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
    </form>
  );
}

const FLIGHT_STATUS: Record<string, { label: string; tone?: 'positive' | 'negative' | 'warning' | 'accent' }> = {
  scheduled: { label: 'Planmäßig', tone: 'accent' },
  active: { label: 'Im Flug', tone: 'positive' },
  landed: { label: 'Gelandet' },
  cancelled: { label: 'Gestrichen', tone: 'negative' },
  incident: { label: 'Zwischenfall', tone: 'negative' },
  diverted: { label: 'Umgeleitet', tone: 'warning' },
  not_found: { label: 'Flug nicht gefunden' },
};

const TYPE_ICON: Record<TransportType, string> = {
  FLIGHT: 'plane', TRAIN: 'arrowRight', BUS: 'arrowRight', CAR: 'fuel', FERRY: 'arrowRight', OTHER: 'mapPin',
};

// ─── Leg card ─────────────────────────────────────────────────────────────────

function LegCard({ leg, tripId, onUpdated, onDeleted, onEdit }: {
  leg: TransportLeg; tripId: string; onUpdated: (leg: TransportLeg) => void; onDeleted: (id: string) => void; onEdit: () => void;
}) {
  const [refreshing, setRefreshing] = useState(false);
  const status = leg.flightStatus ? FLIGHT_STATUS[leg.flightStatus.toLowerCase()] ?? { label: leg.flightStatus } : null;
  const place = (terminal: string | null, gate: string | null) =>
    [terminal && `Terminal ${terminal}`, gate && `Gate ${gate}`].filter(Boolean).join(', ');
  const departure = place(leg.departureTerminal, leg.departureGate);
  const arrival = place(leg.arrivalTerminal, leg.arrivalGate);
  const farAhead = leg.flightStatus && leg.flightStatus !== 'not_found'
    && new Date(leg.departureAt) > new Date(Date.now() + 24 * 60 * 60 * 1000);

  async function handleDelete() {
    if (!(await confirmSheet({ title: `„${leg.fromLocation} – ${leg.toLocation}“ löschen?`, confirm: 'Löschen', danger: true }))) return;
    try {
      await deleteLeg(tripId, leg.id);
      onDeleted(leg.id);
    } catch {
      toast('Abschnitt konnte nicht gelöscht werden.');
    }
  }

  async function handleRefreshFlight() {
    setRefreshing(true);
    try {
      onUpdated(await refreshFlightStatus(tripId, leg.id));
    } catch {
      toast('Flugstatus konnte nicht geladen werden.');
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <article className="fa-card ds-stack">
      <div className="fa-leg">
        <IconChip icon={TYPE_ICON[leg.type]} label={TRANSPORT_TYPE_LABELS[leg.type]} color="accent" size="md" />
        <div>
          <h3 className="fa-heading">{leg.fromLocation} – {leg.toLocation}</h3>
          <p className="fa-quiet">{formatInstant(leg.departureAt)} bis {formatInstant(leg.arrivalAt)}</p>
        </div>
        <span className="fa-leg__actions">
          <IconButton label="Bearbeiten" icon="pencil" onClick={onEdit} />
          <IconButton label="Löschen" icon="trash" onClick={handleDelete} />
        </span>
      </div>
      <KeyValue dense items={[
        { label: 'Anbieter', value: [leg.carrier, leg.flightNumber].filter(Boolean).join(' ') },
        { label: 'Buchung', value: leg.bookingReference },
        { label: 'Sitz', value: leg.seat },
        { label: 'Gepäck', value: leg.baggageAllowance },
        { label: 'Abflug', value: departure },
        { label: 'Ankunft', value: arrival },
        { label: 'Status', value: status && (
          <Status tone={status.tone}>{status.label}{leg.delayMinutes ? `, ${leg.delayMinutes} Min. verspätet` : ''}</Status>
        ) },
        { label: 'Notiz', value: leg.notes && <span className="fa-pre">{leg.notes}</span>, stack: true },
      ].filter((i) => i.value)} />
      {leg.type === 'FLIGHT' && leg.flightNumber && (
        <div>
          <Button size="small" icon="refresh" busy={refreshing} onClick={handleRefreshFlight}>Flugstatus</Button>
          {leg.statusCheckedAt && <p className="fa-quiet">Zuletzt geprüft: {formatInstant(leg.statusCheckedAt)}</p>}
          {farAhead && (
            <p className="fa-quiet">
              Der Status gilt für den heutigen Flug {leg.flightNumber}, nicht für deinen gebuchten am{' '}
              {new Date(leg.departureAt).toLocaleDateString('de-DE')}.
            </p>
          )}
        </div>
      )}
    </article>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

interface TransportListProps {
  tripId: string;
}

export function TransportList({ tripId }: TransportListProps) {
  const [legs, setLegs] = useState<TransportLeg[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<TransportLeg | 'new' | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    load();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId]);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      setLegs(await getLegs(tripId));
    } catch {
      setError('Transport konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }

  function handleAdded(leg: TransportLeg) {
    setLegs((prev) => [...prev, leg].sort((a, b) =>
      new Date(a.departureAt).getTime() - new Date(b.departureAt).getTime()
    ));
  }

  function handleUpdated(leg: TransportLeg) {
    setLegs((prev) =>
      prev.map((l) => (l.id === leg.id ? leg : l))
        .sort((a, b) => new Date(a.departureAt).getTime() - new Date(b.departureAt).getTime())
    );
  }

  function handleDeleted(id: string) {
    setLegs((prev) => prev.filter((l) => l.id !== id));
  }

  return (
    <div className="ds-stack">
      <SectionHead title="Abschnitte" count={legs.length || undefined}
        action={<Button size="small" icon="plus" onClick={() => setTarget('new')}>Hinzufügen</Button>} />
      {error && <ErrorNote onRetry={load}>{error}</ErrorNote>}
      {loading ? <LoadingRows label="Transport wird geladen" rows={2} /> : legs.length === 0 && !error ? (
        <EmptyState icon="plane" text="Noch keine Flüge, Züge oder andere Verbindungen." />
      ) : legs.map((leg) => (
        <LegCard key={leg.id} leg={leg} tripId={tripId} onUpdated={handleUpdated} onDeleted={handleDeleted} onEdit={() => setTarget(leg)} />
      ))}
      <Sheet open={target !== null} onClose={() => setTarget(null)} closeLabel="Schließen" tall
        title={target === 'new' ? 'Abschnitt hinzufügen' : 'Abschnitt bearbeiten'}
        foot={<Button variant="primary" type="submit" form={FORM_ID} busy={saving}>Speichern</Button>}>
        {target && (
          <LegForm key={target === 'new' ? 'new' : target.id} tripId={tripId} nextPosition={legs.length} setSaving={setSaving}
            initial={target === 'new' ? undefined : target}
            onSaved={(leg) => { (target === 'new' ? handleAdded : handleUpdated)(leg); setTarget(null); }} />
        )}
      </Sheet>
    </div>
  );
}
