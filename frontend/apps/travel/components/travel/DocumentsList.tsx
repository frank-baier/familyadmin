'use client';

import { useState, useEffect } from 'react';
import { ErrorNote, LoadingRows } from '@familyadmin/shared/design/Page';
import {
  ButtonRow, Disclosure, EmptyState, Group, IconButton, IconChip, Row, SectionHead, Segment, confirmSheet,
} from '@familyadmin/shared/foundation/Design';
import { FileButton } from '@familyadmin/shared/foundation/DesignFile';
import { toast } from '@familyadmin/shared/foundation/toast';
import {
  getDocuments,
  uploadDocument,
  deleteDocument,
  formatFileSize,
  type TripDocument,
} from '@/lib/travel-documents';
import { apiFetchBlob, openBlobInNewTab } from '@familyadmin/shared/api';

const docIcon = (type: string) => (type === 'application/pdf' ? 'fileCheck' : type.startsWith('image/') ? 'scan' : 'clip');

// ─── Main component ───────────────────────────────────────────────────────────

interface DocumentsListProps {
  tripId: string;
  emailToken: string;
}

export function DocumentsList({ tripId, emailToken }: DocumentsListProps) {
  const [docs, setDocs] = useState<TripDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sortBy, setSortBy] = useState<'date' | 'name'>('date');

  const inboundDomain = process.env.NEXT_PUBLIC_INBOUND_EMAIL_DOMAIN ?? 'familyadmin.local';
  const emailAddress = `trip+${emailToken}@${inboundDomain}`;

  useEffect(() => {
    load();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId]);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      setDocs(await getDocuments(tripId));
    } catch {
      setError('Dokumente konnten nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }

  async function handleUpload([file]: File[]) {
    setUploading(true);
    setError(null);
    try {
      const doc = await uploadDocument(tripId, file);
      setDocs((prev) => [doc, ...prev]);
    } catch {
      setError('Upload fehlgeschlagen.');
    } finally {
      setUploading(false);
    }
  }

  async function handleOpen(doc: TripDocument) {
    try {
      await openBlobInNewTab(doc.downloadUrl);
    } catch {
      setError('Öffnen fehlgeschlagen.');
    }
  }

  async function handleDownload(doc: TripDocument) {
    try {
      const { blob, filename } = await apiFetchBlob(doc.downloadUrl);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('Download fehlgeschlagen.');
    }
  }

  async function handleDelete(doc: TripDocument) {
    if (!(await confirmSheet({ title: `„${doc.filename}“ löschen?`, confirm: 'Löschen', danger: true }))) return;
    try {
      await deleteDocument(tripId, doc.id);
      setDocs((prev) => prev.filter((d) => d.id !== doc.id));
    } catch {
      setError('Löschen fehlgeschlagen.');
    }
  }

  async function copyEmail() {
    await navigator.clipboard.writeText(emailAddress);
    toast('Adresse kopiert');
  }

  function formatDate(iso: string) {
    return new Date(iso).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Zurich' });
  }

  const sorted = [...docs].sort((a, b) => (sortBy === 'name'
    ? a.filename.localeCompare(b.filename, 'de', { sensitivity: 'base' })
    : new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));

  // Per booking only the most important document is shown; the rest is folded away
  const main = sorted.filter((d) => d.primary !== false);
  const more = sorted.filter((d) => d.primary === false);

  const renderRow = (doc: TripDocument) => (
    <Row key={doc.id} lead={<IconChip icon={docIcon(doc.contentType)} color="neutral" size="md" />} title={doc.filename}
                subtitle={[formatFileSize(doc.fileSize), formatDate(doc.createdAt), doc.source === 'EMAIL' && 'per E-Mail'].filter(Boolean)}
                onClick={() => handleOpen(doc)}
                endAction={(
                  <>
                    <IconButton label={`„${doc.filename}“ herunterladen`} icon="arrowDownLeft" onClick={() => handleDownload(doc)} />
                    <IconButton label={`„${doc.filename}“ löschen`} icon="trash" onClick={() => handleDelete(doc)} />
                  </>
                )} />
  );

  return (
    <div className="ds-stack">
      <ButtonRow align="start">
        <FileButton icon="upload" busy={uploading} onFiles={handleUpload}>Hochladen</FileButton>
      </ButtonRow>
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading ? <LoadingRows label="Dokumente werden geladen" /> : docs.length === 0 ? (
        <EmptyState icon="folder" title="Noch keine Dokumente" text="Lade eine Datei hoch oder leite eine Buchungsmail weiter." />
      ) : (
        <section>
          <SectionHead title="Dokumente" count={main.length} action={docs.length > 1 && (
            <Segment small inline label="Sortierung" value={sortBy} onChange={setSortBy}
              options={[{ value: 'date', label: 'Datum' }, { value: 'name', label: 'A–Z' }]} />
          )} />
          <Group label="Dokumente" long>
            {main.map(renderRow)}
          </Group>
          {more.length > 0 && (
            <Disclosure className="mt-3" icon="clip" title="Weitere Belege"
              summary={`${more.length} Bestätigung${more.length !== 1 ? 'en' : ''}, Zahlungsbelege und Infos zu denselben Buchungen`}>
              <Group label="Weitere Belege" long>
                {more.map(renderRow)}
              </Group>
            </Disclosure>
          )}
        </section>
      )}
      <Group label="Per E-Mail" foot="Buchungsbestätigungen an diese Adresse weiterleiten, dann erscheinen sie hier.">
        <Row title={emailAddress} lead={<IconChip icon="mail" color="neutral" size="md" />} wrap
          endAction={<IconButton label="Adresse kopieren" icon="copy" onClick={copyEmail} />} />
      </Group>
    </div>
  );
}
