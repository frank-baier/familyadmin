'use client';

import { useState } from 'react';
import { ErrorNote, LoadingRows } from '@familyadmin/shared/design/Page';
import {
  Button, Chip, ChipRow, EmptyState, Group, IconButton, Row, Search, SectionHead, Status,
} from '@familyadmin/shared/foundation/Design';
import { searchDocuments, formatFileSize, type SearchResult } from '@/lib/documents';

const EXAMPLES = ['Fernwärmevertrag', 'Rechnungen Fernwärme', 'Steuerbescheid 2024'];

/** "… der [[Fernwärme]] …" → text with highlighted matches, without injecting HTML. */
function Snippet({ text }: { text: string }) {
  return <>… {text.split(/\[\[|\]\]/).map((part, i) => (i % 2 === 1 ? <mark key={i} className="fa-mark">{part}</mark> : part))} …</>;
}

function path(hit: { category: string | null; subcategory: string | null }) {
  return [hit.category, hit.subcategory].filter(Boolean).join(' › ').replaceAll('/', ' › ');
}

export default function DocumentSearch({ onActiveChange, onOpen, onDownload }: {
  onActiveChange: (active: boolean) => void;
  onOpen: (url: string) => void;
  onDownload: (url: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<SearchResult | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(q: string) {
    const text = q.trim();
    if (!text) return;
    setQuery(text);
    setSearching(true);
    setError(null);
    onActiveChange(true);
    try {
      setResult(await searchDocuments(text));
    } catch {
      setError('Suche fehlgeschlagen.');
      setResult(null);
    } finally {
      setSearching(false);
    }
  }

  function clear() {
    setQuery('');
    setResult(null);
    setError(null);
    onActiveChange(false);
  }

  const active = searching || result !== null || error !== null;

  const facts = result && [
    result.terms.length > 0 && `gesucht nach ${result.terms.join(', ')}`,
    result.types.length > 0 && `Art: ${result.types[0]}`,
    result.years.length > 0 && `Jahr: ${result.years.join(', ')}`,
  ].filter(Boolean).join(' · ');

  return (
    <div className="ds-stack">
      <form className="fa-searchline" onSubmit={(e) => { e.preventDefault(); run(query); }}>
        <Search value={query} onChange={(value) => { setQuery(value); if (!value) clear(); }}
          placeholder="Dokumente suchen" clearLabel="Suche leeren" />
        <Button type="submit" size="compact" busy={searching} disabled={!query.trim()}>Suchen</Button>
      </form>
      {!active && (
        <ChipRow label="Beispiele">
          {EXAMPLES.map((ex) => <Chip key={ex} onClick={() => run(ex)}>{ex}</Chip>)}
        </ChipRow>
      )}
      {error && <ErrorNote onRetry={() => run(query)}>{error}</ErrorNote>}
      {searching && <LoadingRows label="Suche läuft" rows={3} />}
      {result && !searching && (result.results.length === 0 ? (
        <EmptyState icon="search" title="Nichts gefunden" text="Versuch es mit anderen Worten oder frag die KI." />
      ) : (
        <section>
          <SectionHead title="Treffer" count={result.results.length} hint={facts || undefined} />
          <Group label="Treffer" long>
            {result.results.map((hit) => (
              <Row key={hit.id} title={hit.filename} wrap onClick={() => onOpen(hit.downloadUrl)}
                subtitle={[path(hit) || 'Ohne Ordner', hit.year, formatFileSize(hit.fileSize)].filter(Boolean)}
                after={(hit.snippet || hit.alsoIn.length > 0) && (
                  <div className="fa-quiet">
                    {hit.snippet && <p><Snippet text={hit.snippet} /></p>}
                    {hit.alsoIn.length > 0 && <p>Auch in {hit.alsoIn.map((p) => p.replaceAll('/', ' › ')).join(', ')}</p>}
                  </div>
                )}
                tags={hit.matchedBy.map((m) => <Status key={m}>{m}</Status>)}
                endAction={<IconButton label={`„${hit.filename}“ herunterladen`} icon="arrowDownLeft" onClick={() => onDownload(hit.downloadUrl)} />} />
            ))}
          </Group>
        </section>
      ))}
    </div>
  );
}
