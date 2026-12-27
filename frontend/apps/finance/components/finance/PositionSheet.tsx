'use client';

/** One position in a sheet: its figures, and the form to add, change or delete it. */

import { useState } from 'react';
import { Change, Eur, formatDay } from '@familyadmin/shared/design/format';
import {
  Banner, Button, Field, FieldRow, KeyValue, NumberField, Select, Sheet, confirmSheet,
} from '@familyadmin/shared/foundation/Design';
import { DatePicker } from '@familyadmin/shared/foundation/DesignForm';
import { toast } from '@familyadmin/shared/foundation/toast';
import { addPosition, deletePosition, getPortfolio, updatePosition } from '@/lib/portfolio';
import type { Portfolio, PortfolioPosition } from '@/lib/portfolio';

const CURRENCIES = ['EUR', 'USD', 'CHF', 'GBP', 'JPY', 'CAD', 'AUD'];
const FORM_ID = 'position-form';

interface Props {
  portfolioId: string;
  target: PortfolioPosition | 'new' | null;
  canEdit: boolean;
  onClose: () => void;
  onChanged: (portfolio: Portfolio) => void;
}

export function PositionSheet({ portfolioId, target, canEdit, onClose, onChanged }: Props) {
  const [mode, setMode] = useState<'view' | 'edit'>('view');
  const [busy, setBusy] = useState(false);
  const position = target === 'new' ? null : target;
  const form = target === 'new' || mode === 'edit';

  function close() {
    setMode('view');
    onClose();
  }

  async function remove() {
    if (!position || !(await confirmSheet({
      title: `„${position.name ?? position.ticker}“ löschen?`, confirm: 'Löschen', danger: true,
    }))) return;
    try {
      await deletePosition(portfolioId, position.id);
      onChanged(await getPortfolio(portfolioId));
      close();
      toast('Position gelöscht');
    } catch (err) {
      console.error(err);
      toast('Position konnte nicht gelöscht werden.');
    }
  }

  return (
    <Sheet open={target !== null} onClose={close} closeLabel="Schließen"
      title={position ? position.name ?? position.ticker : 'Position hinzufügen'} subtitle={position?.ticker}
      foot={!canEdit ? undefined : form ? (
        <Button variant="primary" type="submit" form={FORM_ID} busy={busy}>Speichern</Button>
      ) : (
        <>
          <Button variant="danger" icon="trash" onClick={remove}>Löschen</Button>
          <Button icon="pencil" onClick={() => setMode('edit')}>Bearbeiten</Button>
        </>
      )}>
      {form ? (
        <PositionForm key={position?.id ?? 'new'} portfolioId={portfolioId} position={position} setBusy={setBusy}
          onSaved={(p) => { onChanged(p); close(); toast('Position gespeichert'); }} />
      ) : position && (
        <KeyValue label="Position" items={[
          { label: 'Wert', value: position.currentValue === null ? 'Kein Kurs' : <Eur value={position.currentValue} /> },
          { label: 'Kurs', value: position.currentPrice === null ? 'Kein Kurs' : <Eur value={position.currentPrice} /> },
          { label: 'Stück', value: position.shares.toLocaleString('de-DE') },
          { label: 'Kaufpreis', value: <Eur value={position.purchasePrice} /> },
          { label: 'Gekauft am', value: formatDay(position.purchaseDate, true) },
          { label: 'Gewinn', value: position.gainLoss === null ? '–' : <Eur value={position.gainLoss} signed tone={position.gainLoss < 0 ? 'negative' : 'positive'} /> },
          { label: 'Seit Kauf', value: position.gainLossPercent === null ? '–' : <Change value={position.gainLossPercent} /> },
        ]} />
      )}
    </Sheet>
  );
}

function PositionForm({ portfolioId, position, setBusy, onSaved }: {
  portfolioId: string; position: PortfolioPosition | null; setBusy: (busy: boolean) => void; onSaved: (p: Portfolio) => void;
}) {
  const [ticker, setTicker] = useState(position?.ticker ?? '');
  const [name, setName] = useState(position?.name ?? '');
  const [shares, setShares] = useState<number | null>(position?.shares ?? null);
  const [price, setPrice] = useState<number | null>(position?.purchasePrice ?? null);
  const [currency, setCurrency] = useState('EUR'); // stored prices are already in euros
  const [date, setDate] = useState<string | null>(position?.purchaseDate ?? null);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!ticker.trim() || !shares || price === null || !date) return;
    setBusy(true);
    setError(null);
    const data = {
      ticker: ticker.trim(), name: name.trim() || undefined, shares,
      purchasePrice: price, purchaseDate: date, purchaseCurrency: currency,
    };
    try {
      onSaved(position ? await updatePosition(portfolioId, position.id, data) : await addPosition(portfolioId, data));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form id={FORM_ID} className="ds-stack" noValidate onSubmit={save}>
      {error && <Banner tone="negative">{error}</Banner>}
      <FieldRow>
        <Field label="Ticker" value={ticker} onChange={(e) => setTicker(e.target.value)} placeholder="z. B. VWCE.DE" autoComplete="off"
          error={tried && !ticker.trim() ? 'Bitte einen Ticker eingeben.' : undefined} />
        <Field label="Name (optional)" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
      </FieldRow>
      <FieldRow>
        <NumberField label="Stück" value={shares} onChange={setShares} locale="de-DE"
          error={tried && !shares ? 'Bitte die Stückzahl eingeben.' : undefined} />
        <DatePicker label="Kaufdatum" value={date} onChange={setDate} locale="de-DE" max={new Date().toLocaleDateString('sv-SE')}
          error={tried && !date ? 'Bitte das Kaufdatum wählen.' : undefined} />
      </FieldRow>
      <FieldRow>
        <NumberField label="Kaufpreis je Stück" value={price} onChange={setPrice} decimals={2} locale="de-DE"
          error={tried && price === null ? 'Bitte den Kaufpreis eingeben.' : undefined} />
        <Select label="Währung" value={currency} onChange={(e) => setCurrency(e.target.value)}
          help={currency === 'EUR' ? undefined : 'Wird in Euro umgerechnet.'}>
          {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
        </Select>
      </FieldRow>
    </form>
  );
}
