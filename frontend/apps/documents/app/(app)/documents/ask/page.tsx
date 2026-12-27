'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { ErrorNote, HeadAction, LoadingRows, Page } from '@familyadmin/shared/design/Page';
import {
  Button, Chip, ChipRow, Disclosure, DisclosureGroup, EmptyState, Icon, Segment, confirmSheet,
} from '@familyadmin/shared/foundation/Design';
import { PageFooter } from '@familyadmin/shared/foundation/DesignShell';
import {
  askQuestion, getOpenChatSession, closeChatSession, getChatHistory, deleteChatSession,
  formatModelName, formatCostUsd, formatDuration,
  type ChatHistoryEntry, type ChatSession,
} from '@/lib/documents';

const POLL_INTERVAL_MS = 2000;
const RETENTION_MONTHS = 3;

const EXAMPLES = [
  'Wann war die letzte Reparatur unseres Autos?',
  'Wie hoch war mein Gehalt letztes Jahr?',
  'Welche Versicherungen haben wir?',
];

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Zurich' });
}

/** One question with its answer. */
function ThreadEntry({ entry }: { entry: ChatHistoryEntry }) {
  const isPending = entry.status === 'PENDING';
  return (
    <>
      <p className="fa-chat__ask">{entry.question}</p>
      <div className="fa-chat__answer" aria-busy={isPending}>
        {isPending && !entry.answer ? <p className="ds-muted" role="status">Die KI liest deine Dokumente.</p> : (
          <p className={entry.status === 'ERROR' ? 'fa-pre fa-warn' : 'fa-pre'}>{entry.answer}</p>
        )}
        {!isPending && entry.sources.length > 0 && (
          <ul className="fa-chat__sources" aria-label="Quellen">
            {entry.sources.map((s) => <li key={s}><Icon name="file" />{s}</li>)}
          </ul>
        )}
        {!isPending && entry.status !== 'ERROR' && entry.model && (
          <p className="fa-quiet">
            {[
              formatModelName(entry.model),
              entry.costUsd != null && formatCostUsd(entry.costUsd),
              entry.durationMs != null && formatDuration(entry.durationMs),
            ].filter(Boolean).join(' · ')}
          </p>
        )}
      </div>
    </>
  );
}

function SessionCard({ session, onDelete }: { session: ChatSession; onDelete: () => void }) {
  const count = session.entries.length;
  const cost = session.entries.some((e) => e.costUsd != null) && session.entries.reduce((sum, e) => sum + (e.costUsd ?? 0), 0);
  return (
    <Disclosure title={session.entries[0]?.question ?? 'Leere Unterhaltung'}
      summary={[formatDate(session.createdAt), count === 1 ? '1 Frage' : `${count} Fragen`, cost !== false && formatCostUsd(cost)].filter(Boolean).join(' · ')}>
      <div className="fa-chat">
        {session.entries.map((e) => <ThreadEntry key={e.id} entry={e} />)}
        <div><Button size="compact" variant="danger" icon="trash" onClick={onDelete}>Unterhaltung löschen</Button></div>
      </div>
    </Disclosure>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function AskPage() {
  const [tab, setTab] = useState<'session' | 'history'>('session');
  const [input, setInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [session, setSession] = useState<ChatSession | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);

  const [history, setHistory] = useState<ChatSession[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);

  const entries = session?.entries ?? [];
  const hasPending = entries.some((e) => e.status === 'PENDING');

  const loadSession = useCallback(async () => {
    try {
      setSession(await getOpenChatSession());
    } catch {
      setError('Unterhaltung konnte nicht geladen werden.');
    } finally {
      setSessionLoaded(true);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      setHistory(await getChatHistory());
    } catch {
      setError('Verlauf konnte nicht geladen werden.');
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => { loadSession(); }, [loadSession]);

  useEffect(() => {
    if (tab === 'history') loadHistory();
  }, [tab, loadHistory]);

  // Poll the open session while an answer is being written.
  useEffect(() => {
    if (!hasPending) return;
    const id = setInterval(loadSession, POLL_INTERVAL_MS);
    return () => clearInterval(id);
  }, [hasPending, loadSession]);

  // Keep the newest question/answer in view.
  const lastAnswerLength = entries.at(-1)?.answer.length ?? 0;
  useEffect(() => {
    if (tab === 'session') threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [entries.length, lastAnswerLength, tab]);

  async function handleSubmit(e?: React.FormEvent) {
    e?.preventDefault();
    const question = input.trim();
    if (!question || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const pending = await askQuestion(question);
      setInput('');
      setSession((prev) => ({
        id: prev?.id ?? '',
        createdAt: prev?.createdAt ?? pending.createdAt,
        closedAt: null,
        entries: [...(prev?.entries ?? []), { ...pending, sources: [] }],
      }));
      loadSession();
    } catch {
      setError('Anfrage konnte nicht gesendet werden.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleNewSession() {
    setClosing(true);
    setError(null);
    try {
      await closeChatSession();
      setSession(null);
      setInput('');
      inputRef.current?.focus();
    } catch {
      setError('Neue Unterhaltung konnte nicht gestartet werden.');
    } finally {
      setClosing(false);
    }
  }

  async function handleDeleteSession(id: string) {
    if (!(await confirmSheet({ title: 'Unterhaltung löschen?', confirm: 'Löschen', danger: true }))) return;
    try {
      await deleteChatSession(id);
      setHistory((prev) => prev.filter((s) => s.id !== id));
    } catch {
      setError('Löschen fehlgeschlagen.');
    }
  }

  return (
    <Page title="KI fragen" subtitle="Fragen und Rückfragen zu deinen Dokumenten"
      actions={tab === 'session' && entries.length > 0 && (
        <HeadAction label="Neue Unterhaltung" icon="plus" busy={closing} onClick={handleNewSession} />
      )}>
      <Segment label="Ansicht" value={tab} onChange={setTab}
        options={[{ value: 'session', label: 'Aktuell' }, { value: 'history', label: 'Verlauf' }]} />
      {error && <ErrorNote>{error}</ErrorNote>}

      {tab === 'session' ? (
        <>
          {!sessionLoaded ? <LoadingRows rows={2} /> : entries.length === 0 ? (
            <>
              <EmptyState icon="help" title="Frage deine Dokumente"
                text="Rückfragen sind möglich. Du kannst die Seite verlassen, während die KI antwortet." />
              <ChipRow label="Beispiele" wrap>
                {EXAMPLES.map((q) => <Chip key={q} onClick={() => { setInput(q); inputRef.current?.focus(); }}>{q}</Chip>)}
              </ChipRow>
            </>
          ) : (
            <div className="fa-chat">
              {entries.map((e) => <ThreadEntry key={e.id} entry={e} />)}
              <div ref={threadEndRef} />
            </div>
          )}
          <PageFooter>
            <div className="fa-composer">
              <form onSubmit={handleSubmit} className="ds-field">
                <textarea ref={inputRef} rows={1} value={input} disabled={submitting} aria-label="Frage"
                  placeholder={entries.length > 0 ? 'Rückfrage stellen' : 'Frage stellen'}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSubmit(); } }} />
                <Button variant="primary" type="submit" icon="send" busy={submitting} disabled={!input.trim()}>Fragen</Button>
              </form>
            </div>
          </PageFooter>
        </>
      ) : (
        <>
          {historyLoading && history.length === 0 ? <LoadingRows rows={3} /> : history.length === 0 ? (
            <EmptyState icon="archive" text="Noch keine abgeschlossenen Unterhaltungen." />
          ) : (
            <DisclosureGroup>{history.map((s) => <SessionCard key={s.id} session={s} onDelete={() => handleDeleteSession(s.id)} />)}</DisclosureGroup>
          )}
          <p className="fa-quiet">Fragen, die älter als {RETENTION_MONTHS} Monate sind, werden automatisch gelöscht.</p>
        </>
      )}
    </Page>
  );
}
