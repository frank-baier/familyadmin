'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError, openBlobInNewTab } from '@familyadmin/shared/api';
import { ErrorNote, LoadingRows, Page, useSubmit } from '@familyadmin/shared/design/Page';
import {
  Banner, Button, ButtonRow, Chip, ChipRow, Disclosure, DisclosureGroup, EmptyState, Field, Group, IconChip, Row, SectionHead, Select, Sheet,
  StatBand, TextAction,
} from '@familyadmin/shared/foundation/Design';
import { FileButton } from '@familyadmin/shared/foundation/DesignFile';
import { toast } from '@familyadmin/shared/foundation/toast';
import { formatCostUsd } from '@/lib/documents';
import {
  addTaxItem, copyHint, deleteTaxItem, dismissHint, getTaxOverview, importPriorReturn, refreshChecklist,
  scanHints, setTaxItemStatus, undoHint,
  type JobInfo, type TaxHint, type TaxItem, type TaxOverview, type UserStatus,
} from '@/lib/tax';


const SOURCE_LABEL: Record<TaxItem['source'], string> = {
  PRIOR_YEAR: 'wie Vorjahr',
  RETURN: 'aus Steuererklärung',
  BASELINE: 'Grenzgänger-Tipp',
  MANUAL: 'eigener Eintrag',
};

function formatDate(iso: string | null) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('de-DE', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    timeZone: 'Europe/Berlin',
  });
}

function fileName(path: string) {
  return path.split('/').pop() ?? path;
}

/** "Behörden/Finanzamt/Steuerunterlagen 2025/02 …" → "02 …" */
function shortFolder(path: string | null, year: number) {
  if (!path) return '';
  const prefix = `Behörden/Finanzamt/Steuerunterlagen ${year}`;
  return path === prefix ? `Steuerunterlagen ${year}` : path.startsWith(prefix + '/') ? path.slice(prefix.length + 1) : path;
}

type ItemState = 'done' | 'skip' | 'found' | 'partial' | 'missing' | 'unknown';

function itemState(i: TaxItem): ItemState {
  if (i.userStatus === 'DONE') return 'done';
  if (i.userStatus === 'NOT_NEEDED') return 'skip';
  return ({ FOUND: 'found', PARTIAL: 'partial', MISSING: 'missing', UNKNOWN: 'unknown' } as const)[i.aiStatus];
}

const STATE: Record<ItemState, { icon: string; color: 2 | 7 | 'neutral'; label: string }> = {
  found: { icon: 'check', color: 2, label: 'liegt im Ordner' },
  done: { icon: 'checkCircle', color: 2, label: 'von dir erledigt' },
  partial: { icon: 'clock', color: 7, label: 'teilweise da' },
  missing: { icon: 'alert', color: 7, label: 'fehlt noch' },
  unknown: { icon: 'help', color: 'neutral', label: 'noch nicht abgeglichen' },
  skip: { icon: 'minus', color: 'neutral', label: 'entfällt' },
};

/** Nothing left to do: found in the folder, done by hand or not needed. */
const isClosed = (s: ItemState) => s === 'found' || s === 'done' || s === 'skip';

const ORDER: Record<ItemState, number> = { missing: 0, partial: 1, unknown: 2, found: 3, done: 4, skip: 5 };

function JobLine({ job, running, label }: { job: JobInfo; running: string; label: string }) {
  if (job.status === 'RUNNING') return <p className="ds-muted" role="status">{running}</p>;
  if (job.status === 'ERROR') return <ErrorNote>{job.error}</ErrorNote>;
  if (!job.finishedAt) return null;
  return <p className="fa-quiet">{label} {formatDate(job.finishedAt)}{job.costUsd != null && ` · ${formatCostUsd(job.costUsd)}`}</p>;
}

// ─── Checklist ───────────────────────────────────────────────────────────────

function ItemRow({ item, onChanged, onError }: {
  item: TaxItem; onChanged: () => void; onError: (m: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [showPrior, setShowPrior] = useState(false);
  const state = itemState(item);
  const look = STATE[state];
  const closed = state === 'done' || state === 'skip';

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
      onChanged();
    } catch {
      onError('Aktion fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  }
  const set = (s: UserStatus | null) => run(() => setTaxItemStatus(item.id, s));

  return (
    <Row lead={<IconChip icon={look.icon} color={look.color} soft size="md" />} leadAlign="start" title={item.title} wrap
      done={closed} meta={item.person ?? undefined} subtitleWrap
      subtitle={(
        <>
          {!closed && item.note && <span className="fa-block">{item.note}</span>}
          {item.matchedFiles.length > 0 && <span className="fa-block">{item.matchedFiles.map(fileName).join(', ')}</span>}
          <span className="fa-block">{look.label}, {SOURCE_LABEL[item.source]}</span>
          {showPrior && item.priorFiles.map((f) => <span key={f} className="fa-block">{f}</span>)}
        </>
      )}
      actions={(
        <>
          {closed ? <TextAction disabled={busy} onClick={() => set(null)}>Wieder offen</TextAction> : (
            <>
              <TextAction disabled={busy} onClick={() => set('DONE')}>Erledigt</TextAction>
              <TextAction disabled={busy} onClick={() => set('NOT_NEEDED')}>Entfällt</TextAction>
            </>
          )}
          {item.priorFiles.length > 0 && (
            <TextAction onClick={() => setShowPrior((v) => !v)}>{showPrior ? 'Vorjahr ausblenden' : `Vorjahr (${item.priorFiles.length})`}</TextAction>
          )}
          {item.source === 'MANUAL' && <TextAction disabled={busy} onClick={() => run(() => deleteTaxItem(item.id))}>Löschen</TextAction>}
        </>
      )} />
  );
}

function AddItemSheet({ open, onClose, year, rubrics, onDone }: {
  open: boolean; onClose: () => void; year: number; rubrics: string[]; onDone: () => void;
}) {
  const [rubric, setRubric] = useState(rubrics[0] ?? '');
  const [title, setTitle] = useState('');
  const [person, setPerson] = useState('');
  const { error, busy, submit } = useSubmit(async () => {
    await addTaxItem(year, { rubric, title: title.trim(), person: person.trim() || undefined });
    setTitle('');
    setPerson('');
    onClose();
    onDone();
  }, 'Eintrag konnte nicht angelegt werden.');

  return (
    <Sheet open={open} onClose={onClose} title="Eigener Eintrag" closeLabel="Schließen"
      foot={<Button variant="primary" type="submit" form="tax-item-form" busy={busy} disabled={!title.trim()}>Hinzufügen</Button>}>
      <form id="tax-item-form" onSubmit={submit} className="ds-stack">
        {error && <ErrorNote>{error}</ErrorNote>}
        <Select label="Rubrik" value={rubric} onChange={(e) => setRubric(e.target.value)}>
          {rubrics.map((r) => <option key={r}>{r}</option>)}
        </Select>
        <Field label="Was?" required value={title} placeholder="z. B. Kita-Rechnungen" onChange={(e) => setTitle(e.target.value)} />
        <Field label="Person (optional)" value={person} onChange={(e) => setPerson(e.target.value)} />
      </form>
    </Sheet>
  );
}

// ─── Hints ───────────────────────────────────────────────────────────────────

function HintCard({ hint, year, onChanged, onError }: {
  hint: TaxHint; year: number; onChanged: (m?: string) => void; onError: (m: string) => void;
}) {
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>, message?: string) {
    setBusy(true);
    try {
      await action();
      onChanged(message);
    } catch (err) {
      onError(err instanceof ApiError && err.status === 409
        ? 'Status hat sich inzwischen geändert – bitte neu laden.' : 'Aktion fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  }
  const open = () => openBlobInNewTab(`/api/documents/${hint.documentId}/download`)
    .catch(() => onError('Öffnen fehlgeschlagen.'));

  if (hint.status !== 'PENDING') {
    const text = hint.status === 'COPIED' ? `Kopiert nach ${shortFolder(hint.finalPath, year)}`
      : hint.status === 'COPY_REQUESTED' ? `Wird kopiert nach ${shortFolder(hint.targetFolder, year)}`
        : 'Nicht relevant';
    return (
      <Row title={hint.filename} wrap subtitle={text} subtitleWrap done onClick={open}
        actions={hint.status !== 'COPIED' && <TextAction disabled={busy} onClick={() => run(() => undoHint(hint.id))}>Zurücknehmen</TextAction>} />
    );
  }

  return (
    <Row title={hint.filename} wrap onClick={open} subtitleWrap
      subtitle={(
        <>
          {hint.documentPath && <span className="fa-block">Liegt in {hint.documentPath}</span>}
          {hint.rubric && <span className="fa-block">Rubrik: {hint.rubric}</span>}
          {hint.reason && <span className="fa-block">{hint.reason}</span>}
          {hint.copyError && <span className="fa-block fa-warn">Kopieren auf dem Mac fehlgeschlagen: {hint.copyError}</span>}
        </>
      )}
      actions={(
        <>
          <TextAction disabled={busy} onClick={() => run(() => copyHint(hint.id), `„${hint.filename}“ wird in den Steuerordner kopiert`)}>
            In Steuerordner kopieren
          </TextAction>
          <TextAction disabled={busy} onClick={() => run(() => dismissHint(hint.id))}>Nicht relevant</TextAction>
        </>
      )} />
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function TaxPage() {
  const [year, setYear] = useState<number | undefined>(undefined);
  const [data, setData] = useState<TaxOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hideDone, setHideDone] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setHideDone(localStorage.getItem('tax.hideDone') === '1'), 0);
    return () => clearTimeout(t);
  }, []);

  function toggleHideDone() {
    setHideDone((v) => {
      localStorage.setItem('tax.hideDone', v ? '0' : '1');
      return !v;
    });
  }

  const load = useCallback(async () => {
    try {
      setData(await getTaxOverview(year));
    } catch {
      setError('Steuerdaten konnten nicht geladen werden.');
    }
  }, [year]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const running = !!data && [data.checklist, data.hints, data.priorReturn].some((j) => j.status === 'RUNNING');
  useEffect(() => {
    if (!running) return;
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [running, load]);

  async function start(action: () => Promise<unknown>, message: string) {
    setBusy(true);
    try {
      await action();
      toast(message);
      await load();
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409 ? 'Läuft schon.' : 'Start fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  }

  const groups = useMemo(() => {
    if (!data) return [];
    const byRubric = new Map<string, TaxItem[]>();
    for (const i of data.items) {
      if (hideDone && isClosed(itemState(i))) continue;
      const r = i.rubric ?? 'Sonstiges';
      byRubric.set(r, [...(byRubric.get(r) ?? []), i]);
    }
    return [...byRubric.entries()]
      .sort(([a], [b]) => a.localeCompare(b, 'de'))
      .map(([rubric, items]) => [rubric, [...items].sort((a, b) => ORDER[itemState(a)] - ORDER[itemState(b)])] as const);
  }, [data, hideDone]);

  const filesByRubric = useMemo(() => {
    const m = new Map<string, number>();
    data?.files.forEach((f) => m.set(f.rubric, (m.get(f.rubric) ?? 0) + 1));
    return m;
  }, [data]);

  if (!data) {
    return <Page title="Steuern">{error ? <ErrorNote onRetry={() => { setError(null); load(); }}>{error}</ErrorNote> : <LoadingRows />}</Page>;
  }

  const states = data.items.map(itemState);
  const missing = states.filter((s) => s === 'missing' || s === 'partial').length;
  const ok = states.filter((s) => s === 'found' || s === 'done').length;
  const closedCount = states.filter(isClosed).length;
  const pendingHints = data.hintItems.filter((h) => h.status === 'PENDING');
  const decidedHints = data.hintItems.filter((h) => h.status !== 'PENDING');
  const y = data.year;

  const hintCards = (hints: TaxHint[]) => hints.map((h) => (
    <HintCard key={`${h.id}-${h.status}`} hint={h} year={y} onChanged={(m) => { if (m) toast(m); load(); }} onError={setError} />
  ));

  return (
    <Page title={`Steuern ${y}`} subtitle={`Was liegt schon in „Steuerunterlagen ${y}“, was fehlt noch?`}>
      {data.years.length > 1 && (
        <ChipRow label="Steuerjahr" single>
          {data.years.map((yy) => <Chip key={yy} selected={yy === y} onClick={() => setYear(yy)}>{yy}</Chip>)}
        </ChipRow>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
      {!data.aiConfigured && <Banner tone="warning">Kein Anthropic-API-Key auf dem Server, Abgleich und Hinweise sind nicht möglich.</Banner>}
      {!data.listingUpdatedAt && (
        <Banner tone="warning">
          Dein Mac hat für {y} noch keine Ordnerliste geschickt. Das macht <code>~/familyadmin-sync/inbox.py</code> alle paar Minuten, wenn er wach ist.
        </Banner>
      )}
      <StatBand items={[
        { label: 'Belege da', value: ok },
        { label: 'Fehlen noch', value: missing },
        { label: 'Hinweise', value: pendingHints.length, context: 'aus dem Archiv' },
      ]} />

      <section>
        <SectionHead title="Checkliste"
          hint={`Aus dem Ordner ${y - 1}${data.priorReturnFilename ? ` und der Steuererklärung ${y - 1}` : ''}, abgeglichen mit ${y}`}
          action={closedCount > 0 && <TextAction onClick={toggleHideDone}>{hideDone ? `Erledigte zeigen (${closedCount})` : 'Erledigte ausblenden'}</TextAction>} />
        <div className="ds-stack">
          {data.checklistStale && data.checklist.status !== 'RUNNING' && (
            <Banner tone="warning">Im Ordner hat sich seit dem letzten Abgleich etwas geändert.</Banner>
          )}
          {data.checklistSummary && <p className="fa-pre">{data.checklistSummary}</p>}
          <JobLine job={data.checklist} running="Die KI gleicht ab. Das dauert ein bis zwei Minuten." label="Abgeglichen" />
          <ButtonRow align="start">
            <Button variant="primary" size="compact" busy={data.checklist.status === 'RUNNING'} disabled={busy || !data.aiConfigured}
              onClick={() => start(() => refreshChecklist(y), 'Abgleich gestartet')}>
              {data.items.some((i) => i.source !== 'MANUAL') ? 'Neu abgleichen' : 'Checkliste erstellen'}
            </Button>
            <Button size="compact" icon="plus" onClick={() => setAdding(true)}>Eigener Eintrag</Button>
          </ButtonRow>
          {groups.length === 0 && (
            <EmptyState icon="listChecks" text={hideDone && closedCount > 0 ? 'Alles erledigt.' : `Noch keine Checkliste für ${y}.`} />
          )}
          {groups.map(([rubric, items]) => (
            <Group key={rubric} label={rubric}>
              {items.map((i) => <ItemRow key={`${i.id}-${i.userStatus}-${i.aiStatus}`} item={i} onChanged={load} onError={setError} />)}
            </Group>
          ))}
        </div>
      </section>

      <section>
        <SectionHead title="Hinweise aus dem Archiv" count={pendingHints.length || undefined} />
        <div className="ds-stack">
          <p className="ds-muted">
            Dokumente aus {y}, die steuerrelevant sein könnten. Kopieren legt eine Kopie in den Steuerordner, das Original bleibt.
          </p>
          <JobLine job={data.hints} running="Die KI prüft deine Dokumente." label="Zuletzt geprüft" />
          <div>
            <Button size="compact" busy={data.hints.status === 'RUNNING'} disabled={busy || !data.aiConfigured || data.uncheckedDocuments === 0}
              onClick={() => start(() => scanHints(y), 'Suche gestartet')}>
              {data.uncheckedDocuments > 0 ? `${data.uncheckedDocuments} Dokumente prüfen` : 'Alles geprüft'}
            </Button>
          </div>
          {pendingHints.length > 0 && <Group label="Offene Hinweise" long>{hintCards(pendingHints)}</Group>}
          {decidedHints.length > 0 && <Group label="Entschieden" long>{hintCards(decidedHints)}</Group>}
        </div>
      </section>

      <section>
        <SectionHead title={`Steuererklärung ${y - 1}`} />
        <div className="ds-stack">
          <p className="ds-muted">
            Aus dem PDF der Erklärung oder des Bescheids liest die KI, welche Belege {y} wieder nötig sind. Die Datei wird nicht gespeichert.
          </p>
          {data.priorReturnFilename && data.priorReturn.status !== 'RUNNING' && <p>Importiert: {data.priorReturnFilename}</p>}
          <JobLine job={data.priorReturn} running="Die KI liest die Steuererklärung, danach wird neu abgeglichen." label="Gelesen" />
          <div>
            <FileButton size="compact" icon="upload" accept="application/pdf,.pdf" busy={data.priorReturn.status === 'RUNNING'} disabled={busy || !data.aiConfigured}
              onFiles={([f]) => start(() => importPriorReturn(y, f), `„${f.name}“ wird gelesen`)}>PDF hochladen</FileButton>
          </div>
          {data.priorReturnSummary && <p className="fa-pre">{data.priorReturnSummary}</p>}
        </div>
      </section>

      {data.files.length > 0 && (
        <section>
          <SectionHead title="Im Steuerordner" count={data.files.length} hint={data.listingUpdatedAt ? `Stand vom Mac: ${formatDate(data.listingUpdatedAt)}` : undefined} />
          <DisclosureGroup>
            {[...filesByRubric.keys()].sort((a, b) => a.localeCompare(b, 'de')).map((rubric) => (
              <Disclosure key={rubric} title={rubric} summary={`${filesByRubric.get(rubric)} ${filesByRubric.get(rubric) === 1 ? 'Datei' : 'Dateien'}`}>
                <ul className="fa-lines fa-wrap">
                  {data.files.filter((f) => f.rubric === rubric).map((f) => <li key={f.path}>{f.name}</li>)}
                </ul>
              </Disclosure>
            ))}
          </DisclosureGroup>
        </section>
      )}
      <AddItemSheet open={adding} onClose={() => setAdding(false)} year={y} rubrics={data.rubrics} onDone={load} />
    </Page>
  );
}
