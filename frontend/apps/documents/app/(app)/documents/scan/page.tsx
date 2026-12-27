'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError, openBlobInNewTab } from '@familyadmin/shared/api';
import { ErrorNote, HeadAction, LoadingRows, Page } from '@familyadmin/shared/design/Page';
import {
  Banner, Button, ButtonRow, EmptyState, Field, Group, KeyValue, Row, SectionHead, Status, TextAction,
} from '@familyadmin/shared/foundation/Design';
import { toast } from '@familyadmin/shared/foundation/toast';
import { useUser } from '@familyadmin/shared/user-context';
import { formatCostUsd, formatModelName } from '@/lib/documents';
import {
  approveScan, getScanFolders, getScanItems, getScanStatus, pollMail, reanalyzeScan, rejectScan, undoScan,
  type ScanInboxStatusInfo, type ScanItem,
} from '@/lib/scan-inbox';

const TAX_PREFIX = 'Behörden/Finanzamt/Steuerunterlagen';

function formatDate(iso: string | null) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('de-DE', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Zurich',
  });
}

function formatSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

const folderPath = (path: string) => path.split('/').join(' › ');

const INPUT_LABEL: Record<string, string> = {
  PDF_TEXT: 'vorhandener OCR-Text genutzt',
  DOCUMENT: 'Scan von der KI gelesen',
  IMAGE: 'Bild von der KI gelesen',
  NONE: 'nur nach Dateiname',
};


// ─── One file ────────────────────────────────────────────────────────────────

function ScanCard({ item, onChanged, onError }: {
  item: ScanItem;
  onChanged: (message?: string) => void;
  onError: (message: string) => void;
}) {
  const [mode, setMode] = useState<'view' | 'edit' | 'hint'>('view');
  const [folder, setFolder] = useState(item.suggestedFolder ?? '');
  const [filename, setFilename] = useState(item.suggestedFilename ?? item.sourceName);
  const [hint, setHint] = useState(item.userHint ?? '');
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>, message?: string) {
    setBusy(true);
    try {
      await action();
      setMode('view');
      onChanged(message);
    } catch (err) {
      onError(err instanceof ApiError && err.status === 409
        ? 'Status hat sich inzwischen geändert – bitte neu laden.' : 'Aktion fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  }

  const preview = () => item.previewUrl
    && openBlobInNewTab(item.previewUrl).catch(() => onError('Öffnen fehlgeschlagen.'));
  const tax = item.taxRelevant || item.suggestedFolder?.startsWith(TAX_PREFIX);
  const mail = item.source === 'MAIL';

  const buttons = (submitLabel: string, disabled = false) => (
    <ButtonRow align="start">
      <Button variant="primary" size="compact" type="submit" busy={busy} disabled={disabled}>{submitLabel}</Button>
      <Button size="compact" onClick={() => setMode('view')}>Abbrechen</Button>
    </ButtonRow>
  );

  return (
    <article className="fa-card fa-inbox">
      <div className="fa-inbox__head">
        <div>
          <h3 className="fa-heading">{item.sourceName}</h3>
          <p className="fa-quiet">
            {[mail ? 'E-Mail' : 'Scan', formatDate(mail ? item.mailDate : item.createdAt), formatSize(item.fileSize)].filter(Boolean).join(' · ')}
          </p>
          {mail && <p className="fa-quiet">{[item.mailFrom ?? 'Unbekannt', item.mailSubject].filter(Boolean).join(' · ')}</p>}
        </div>
        {item.previewUrl && <Button size="compact" icon="arrowUpRight" onClick={preview}>Ansehen</Button>}
      </div>

      {item.status === 'ANALYZING' ? <p className="ds-muted" role="status">Die KI liest das Dokument.</p> : (
        <div className="fa-lines">
          {item.suggestedFolder ? (
            <KeyValue items={[
              { label: 'Ordner', value: folderPath(item.suggestedFolder), stack: true },
              { label: 'Name', value: item.suggestedFilename, stack: true },
            ]} />
          ) : <p>Kein Vorschlag. Bitte Ordner und Namen selbst wählen.</p>}
          {item.suggestionReason && <p className="ds-muted">{item.suggestionReason}</p>}
          {tax && <Status tone="accent" icon="landmark">Für die Steuer</Status>}
          {item.worthKeeping === false && <p className="fa-warn">Laut KI wohl nicht aufbewahrenswert.</p>}
          {item.analysisError && <p className="fa-warn">{item.analysisError}</p>}
          {item.suggestionModel && (
            <p className="fa-quiet">
              {[
                formatModelName(item.suggestionModel),
                item.analysisInput && (INPUT_LABEL[item.analysisInput] ?? item.analysisInput),
                item.suggestionCostUsd != null && formatCostUsd(item.suggestionCostUsd),
                item.userHint && `Hinweis: „${item.userHint}“`,
              ].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
      )}
      {item.moveError && <Banner tone="negative">{mail ? 'Ablegen' : 'Verschieben'} auf dem Mac fehlgeschlagen: {item.moveError}</Banner>}

      {item.status === 'PENDING' && mode === 'edit' && (
        <form className="ds-stack" onSubmit={(e) => {
          e.preventDefault();
          run(() => approveScan(item.id, folder.trim(), filename.trim()), `„${filename.trim()}“ freigegeben`);
        }}>
          <Field label="Ordner (unter „Dokumente“)" list="scan-folders" autoComplete="off" required placeholder="z. B. Auto/2026"
            value={folder} onChange={(e) => setFolder(e.target.value)} help="Neue Unterordner werden angelegt." />
          <Field label="Dateiname" autoComplete="off" required value={filename} onChange={(e) => setFilename(e.target.value)}
            help="Die Dateiendung bleibt immer erhalten." />
          {buttons('So ablegen', !folder.trim() || !filename.trim())}
        </form>
      )}
      {item.status === 'PENDING' && mode === 'hint' && (
        <form className="ds-stack" onSubmit={(e) => { e.preventDefault(); run(() => reanalyzeScan(item.id, hint), 'Neue Analyse läuft'); }}>
          <Field label="Hinweis für die KI" value={hint} autoFocus placeholder="z. B. Steuer 2025, gehört zum Haus" onChange={(e) => setHint(e.target.value)} />
          {buttons('Neu analysieren')}
        </form>
      )}
      {item.status === 'PENDING' && mode === 'view' && (
        <ButtonRow align="start">
          {item.suggestedFolder && (
            <Button variant="primary" size="compact" busy={busy}
              onClick={() => run(() => approveScan(item.id), `„${item.suggestedFilename}“ freigegeben`)}>Ablegen</Button>
          )}
          <Button size="compact" disabled={busy} onClick={() => setMode('edit')}>Korrigieren</Button>
          <Button size="compact" disabled={busy} onClick={() => setMode('hint')}>Neu analysieren</Button>
          <Button size="compact" disabled={busy}
            onClick={() => run(() => rejectScan(item.id), mail ? `„${item.sourceName}“ verworfen` : `„${item.sourceName}“ bleibt in _Wohin?`)}>
            {mail ? 'Verwerfen' : 'Liegen lassen'}
          </Button>
        </ButtonRow>
      )}
    </article>
  );
}

// ─── Compact rows for approved / done / left alone ───────────────────────────

function SmallRow({ item, onChanged, onError }: {
  item: ScanItem;
  onChanged: (message?: string) => void;
  onError: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const path = item.status === 'DONE' ? item.finalPath
    : item.status === 'APPROVED' ? `${item.targetFolder}/${item.targetFilename}` : null;

  async function undo() {
    setBusy(true);
    try {
      await undoScan(item.id);
      onChanged();
    } catch {
      onError('Zurücknehmen nicht möglich – evtl. hat der Mac die Datei schon verschoben.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Row title={item.sourceName} wrap subtitleWrap subtitle={path && `Nach ${folderPath(path)}`}
      meta={item.status === 'DONE' ? formatDate(item.movedAt) : undefined}
      tags={item.status === 'DONE' && <Status tone={item.archived ? 'positive' : undefined}>{item.archived ? 'Im Archiv' : 'Noch nicht im Archiv'}</Status>}
      actions={item.status !== 'DONE' && (
        <TextAction disabled={busy} onClick={undo}>{item.status === 'APPROVED' ? 'Zurücknehmen' : 'Doch vorschlagen'}</TextAction>
      )} />
  );
}

function Section({ title, hint, items, onChanged, onError }: {
  title: string; hint?: string; items: ScanItem[]; onChanged: (m?: string) => void; onError: (m: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <section>
      <SectionHead title={title} count={items.length} />
      <Group label={title} foot={hint} long>
        {items.map((i) => <SmallRow key={i.id} item={i} onChanged={onChanged} onError={onError} />)}
      </Group>
    </section>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function ScanInboxPage() {
  const { user } = useUser();
  const [polling, setPolling] = useState(false);
  const [items, setItems] = useState<ScanItem[] | null>(null);
  const [folders, setFolders] = useState<string[]>([]);
  const [status, setStatus] = useState<ScanInboxStatusInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [list, s] = await Promise.all([getScanItems(), getScanStatus()]);
      setItems(list);
      setStatus(s);
    } catch {
      setError('Eingang konnte nicht geladen werden.');
      setItems((prev) => prev ?? []);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(load, 0);
    getScanFolders().then(setFolders).catch(() => {});
    return () => clearTimeout(t);
  }, [load]);

  // Refresh while the AI is still working on something.
  const analyzing = items?.some((i) => i.status === 'ANALYZING') ?? false;
  useEffect(() => {
    if (!analyzing) return;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [analyzing, load]);

  async function handlePollMail() {
    setPolling(true);
    try {
      const { created } = await pollMail();
      toast(created < 0 ? 'Abruf läuft bereits.'
        : created === 0 ? 'Keine neuen E-Mail-Anhänge.' : `${created} neue E-Mail-Anhänge`);
      load();
    } catch {
      setError('Postfach konnte nicht abgerufen werden.');
    } finally {
      setPolling(false);
    }
  }

  function changed(message?: string) {
    if (message) toast(message);
    load();
  }

  const open = items?.filter((i) => i.status === 'PENDING' || i.status === 'ANALYZING') ?? [];
  const approved = items?.filter((i) => i.status === 'APPROVED') ?? [];
  const rejected = items?.filter((i) => i.status === 'REJECTED') ?? [];
  const done = items?.filter((i) => i.status === 'DONE') ?? [];

  return (
    <Page title="Eingang" count={open.length || undefined}
      actions={user?.role === 'ADMIN' && status?.mailConfigured && (
        <HeadAction label="E-Mails abrufen" icon="refresh" busy={polling} onClick={handlePollMail} />
      )}>
      <p className="ds-muted">
        Scans aus iCloud „Dokumente/_Wohin?“{status?.mailConfigured && ' und Anhänge aus deinen E-Mails'} mit Vorschlag für Ordner und Namen.
        Erst nach „Ablegen“ legt dein Mac die Datei in iCloud ab.
      </p>
      {error && <ErrorNote onRetry={() => { setError(null); load(); }}>{error}</ErrorNote>}
      {status && !status.aiConfigured && <Banner tone="warning">Kein Anthropic-API-Key auf dem Server, Vorschläge sind nicht möglich.</Banner>}
      {status && !status.catalogUpdatedAt && (
        <Banner tone="warning">Der Mac hat noch keinen Ordnerbaum übertragen. Läuft <code>~/familyadmin-sync/inbox.py</code>?</Banner>
      )}
      <datalist id="scan-folders">{folders.map((f) => <option key={f} value={f} />)}</datalist>

      {items === null ? <LoadingRows /> : open.length === 0 ? (
        <EmptyState icon="inbox" title="Alles abgelegt" text="Scanne auf dem iPhone in der Dateien-App direkt nach „Dokumente/_Wohin?“." />
      ) : open.map((item) => (
        <ScanCard key={`${item.id}-${item.status}-${item.suggestedFilename}`} item={item} onChanged={changed} onError={setError} />
      ))}

      <Section title="Wartet auf den Mac" items={approved} hint="Der Mac legt die Dateien beim nächsten Lauf ab, sobald er wach ist."
        onChanged={changed} onError={setError} />
      <Section title="Liegen gelassen" items={rejected} onChanged={changed} onError={setError} />
      <Section title="Zuletzt abgelegt" items={done} onChanged={changed} onError={setError} />
    </Page>
  );
}
