'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ErrorNote, useSubmit } from '@familyadmin/shared/design/Page';
import { Banner, Button, Field, SectionHead, Sheet } from '@familyadmin/shared/foundation/Design';
import { FileButton } from '@familyadmin/shared/foundation/DesignFile';
import { importFromUrl, importPaprikaFile } from '@/lib/recipes';
import type { PaprikaImportResult, UrlImportResult } from '@/lib/recipes';

/** Recipes from a web page or from a Paprika export. */
export function ImportSheet({ open, onClose, onImported }: { open: boolean; onClose: () => void; onImported: () => void }) {
  const [url, setUrl] = useState('');
  const [fromUrl, setFromUrl] = useState<UrlImportResult | null>(null);
  const [fromFile, setFromFile] = useState<PaprikaImportResult[] | null>(null);
  const [fileError, setFileError] = useState(false);
  const [reading, setReading] = useState(false);

  const { error, busy, submit } = useSubmit(async () => {
    setFromUrl(null);
    const result = await importFromUrl(url.trim());
    if (result.status === 'error') throw new Error(result.error ?? 'Import fehlgeschlagen.');
    setFromUrl(result);
    setUrl('');
    if (result.status === 'success') onImported();
  }, 'Import fehlgeschlagen. Bitte die Adresse prüfen.');

  async function readFile([file]: File[]) {
    setReading(true);
    setFileError(false);
    setFromFile(null);
    try {
      setFromFile(await importPaprikaFile(file));
      onImported();
    } catch {
      setFileError(true);
    } finally {
      setReading(false);
    }
  }

  const failed = fromFile?.filter((r) => r.status === 'error') ?? [];

  return (
    <Sheet open={open} onClose={onClose} title="Rezepte importieren" closeLabel="Schließen">
      <div className="ds-stack">
        <form onSubmit={submit} className="ds-stack">
          <Field label="Adresse der Webseite" type="url" required value={url} onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.chefkoch.de/rezepte/…"
            action={<Button variant="primary" size="compact" type="submit" busy={busy} disabled={!url.trim()}>Importieren</Button>} />
          {error && <ErrorNote>{error}</ErrorNote>}
          {fromUrl && (
            <Banner tone={fromUrl.status === 'success' ? 'positive' : undefined}
              action={fromUrl.id && <Link className="fa-link" href={`/recipes/${fromUrl.id}`}>Öffnen</Link>}>
              {fromUrl.status === 'success' ? `„${fromUrl.title}“ wurde importiert.` : `„${fromUrl.title}“ ist schon vorhanden.`}
            </Banner>
          )}
        </form>
        <section className="ds-stack">
          <SectionHead title="Aus Paprika" />
          <div><FileButton icon="upload" accept=".paprikarecipes" busy={reading} onFiles={readFile}>Paprika-Datei wählen</FileButton></div>
          {fileError && <ErrorNote>Import fehlgeschlagen. Bitte die Datei prüfen.</ErrorNote>}
          {fromFile && <Banner tone="positive">{fromFile.filter((r) => r.status === 'success').length} Rezepte importiert.</Banner>}
          {failed.length > 0 && <Banner tone="warning">{failed.map((r) => `${r.title}: ${r.error}`).join(', ')}</Banner>}
        </section>
      </div>
    </Sheet>
  );
}
