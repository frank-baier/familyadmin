'use client';

import { useState, useEffect, useRef } from 'react';
import { ApiError, apiFetchBlob, openBlobInNewTab } from '@familyadmin/shared/api';
import { formatDay } from '@familyadmin/shared/design/format';
import { appLink } from '@familyadmin/shared/design/links';
import { ErrorNote, LoadingRows, Page, useDesk, useSubmit } from '@familyadmin/shared/design/Page';
import {
  getMyShares, getShareableUsers, shareWith, revokeShare, type ShareableUser,
} from '@familyadmin/shared/document-shares';
import {
  Avatar, Button, ButtonRow, ContextMenu, EmptyState, Field, Group, Icon, IconButton, IconChip, Row, SectionHead, Sheet, TextAction, confirmSheet,
} from '@familyadmin/shared/foundation/Design';
import { DropHint, FileButton, useFileDrop } from '@familyadmin/shared/foundation/DesignFile';
import { toast } from '@familyadmin/shared/foundation/toast';
import DocumentSearch from '@/components/DocumentSearch';
import {
  getDocuments, getDocumentTree, getUnindexedDocuments, acceptUnindexedDocuments, uploadDocument, deleteDocument, reindexUnindexed,
  formatFileSize, getRelocations, relocateDocument, cancelRelocation, documentFolder, getIcloudMissing, keepIcloudMissing,
  type Document, type Relocation, type DocumentTreeNode,
} from '@/lib/documents';
import { getScanFolders, getScanStatus } from '@/lib/scan-inbox';

const fileIcon = (type: string) => (/pdf/i.test(type) ? 'fileCheck' : /image/i.test(type) ? 'scan' : 'file');

/** What can be done with a document, wherever it is listed. */
interface DocActions {
  open: (doc: Document) => void;
  download: (doc: Document) => void;
  move: (doc: Document) => void;
  remove: (doc: Document) => void;
  cancelMove: (docId: string) => void;
}

// ─── Tree types ───────────────────────────────────────────────────────────────

interface DocFilter {
  category: string | null;
  year?: number;
  subcategory?: string;
  subcategoryPrefix?: string;
}

interface TreeNode {
  key: string;
  name: string;
  totalCount: number;
  children: TreeNode[];
  isCategory: boolean;
  filter: DocFilter;
}

function buildNestedNodes(
  nodes: DocumentTreeNode[],
  category: string | null,
  absoluteBase: string,
): TreeNode[] {
  const folderMap = new Map<string, DocumentTreeNode[]>();
  const directNodes: DocumentTreeNode[] = [];

  for (const node of nodes) {
    const sub = node.subcategory ?? null;
    if (!sub) {
      directNodes.push(node);
    } else {
      const segs = sub.split('/');
      const first = segs[0];
      const rest = segs.slice(1).join('/') || null;
      if (!folderMap.has(first)) folderMap.set(first, []);
      folderMap.get(first)!.push({ ...node, subcategory: rest });
    }
  }

  const result: TreeNode[] = [];

  for (const node of directNodes) {
    if (node.year !== null) {
      result.push({
        key: `year:${category}:${absoluteBase}:${node.year}`,
        name: String(node.year),
        totalCount: node.count,
        children: [],
        isCategory: false,
        filter: { category, subcategory: absoluteBase || undefined, year: node.year ?? undefined },
      });
    }
  }

  const directNullCount = directNodes
    .filter((n) => n.year === null)
    .reduce((s, n) => s + n.count, 0);
  if (directNullCount > 0 && folderMap.size > 0) {
    result.push({
      key: `allgemein:${category}:${absoluteBase}`,
      name: 'Allgemein',
      totalCount: directNullCount,
      children: [],
      isCategory: false,
      filter: { category, subcategory: absoluteBase || undefined },
    });
  }

  for (const [folderName, children] of folderMap) {
    const abs = absoluteBase ? `${absoluteBase}/${folderName}` : folderName;
    const total = children.reduce((s, n) => s + n.count, 0);
    result.push({
      key: `folder:${category}:${abs}`,
      name: folderName,
      totalCount: total,
      children: buildNestedNodes(children, category, abs),
      isCategory: false,
      filter: { category, subcategoryPrefix: abs },
    });
  }

  result.sort((a, b) => {
    if (a.name === 'Allgemein') return 1;
    if (b.name === 'Allgemein') return -1;
    const aIsYear = /^\d{4}$/.test(a.name);
    const bIsYear = /^\d{4}$/.test(b.name);
    if (!aIsYear && bIsYear) return -1;
    if (aIsYear && !bIsYear) return 1;
    if (aIsYear && bIsYear) return parseInt(b.name) - parseInt(a.name);
    return a.name.localeCompare(b.name, 'de');
  });

  return result;
}

function buildTree(nodes: DocumentTreeNode[]): TreeNode[] {
  const catMap = new Map<string, DocumentTreeNode[]>();
  for (const node of nodes) {
    const key = node.category ?? '__none__';
    if (!catMap.has(key)) catMap.set(key, []);
    catMap.get(key)!.push(node);
  }
  return Array.from(catMap.entries())
    .map(([, catNodes]) => {
      const catName = catNodes[0].category ?? null;
      const total = catNodes.reduce((s, n) => s + n.count, 0);
      return {
        key: `cat:${catName ?? '__none__'}`,
        name: catName ?? 'Nicht kategorisiert',
        totalCount: total,
        children: buildNestedNodes(catNodes, catName, ''),
        isCategory: true,
        filter: { category: catName },
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

// ─── Moving (archive ↔ iCloud) ────────────────────────────────────────────────

function MoveSheet({ doc, folders, onClose, onSaved }: {
  doc: Document | null; folders: string[]; onClose: () => void; onSaved: () => void;
}) {
  const [folder, setFolder] = useState(doc ? documentFolder(doc) : '');
  const [filename, setFilename] = useState(doc?.filename ?? '');
  const { error, busy, submit } = useSubmit(async () => {
    await relocateDocument(doc!.id, folder.trim(), filename.trim());
    onSaved();
  }, 'Server nicht erreichbar.');

  return (
    <Sheet open={doc !== null} onClose={onClose} title="Verschieben oder umbenennen" closeLabel="Schließen"
      foot={<Button variant="primary" type="submit" form="move-form" busy={busy} disabled={!folder.trim() || !filename.trim()}>Verschieben</Button>}>
      <form id="move-form" onSubmit={submit} className="ds-stack">
        <p className="ds-muted">Der Mac verschiebt die Datei in iCloud „Dokumente“ genauso. Danach erscheint sie hier im neuen Ordner.</p>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Field label="Ordner (unter „Dokumente“)" list="move-folders" autoComplete="off" required value={folder} onChange={(e) => setFolder(e.target.value)} />
        <datalist id="move-folders">{folders.map((f) => <option key={f} value={f} />)}</datalist>
        <Field label="Dateiname" autoComplete="off" required value={filename} onChange={(e) => setFilename(e.target.value)} />
      </form>
    </Sheet>
  );
}

// ─── Files without a text index ───────────────────────────────────────────────

function UnindexedPanel({ docs, onOpen, onDeleteMultiple, onAcceptAll }: {
  docs: Document[]; onOpen: (d: Document) => void; onDeleteMultiple: (ids: string[]) => Promise<void>; onAcceptAll: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  if (docs.length === 0) return null;
  const chosen = docs.filter((d) => selected.has(d.id)).map((d) => d.id);

  async function reindex() {
    setReindexing(true);
    try {
      toast(`Texterkennung für ${(await reindexUnindexed()).queued} Dokumente gestartet`);
    } catch {
      toast('Texterkennung konnte nicht gestartet werden.');
    } finally {
      setReindexing(false);
    }
  }

  return (
    <section>
      <SectionHead title="Nicht durchsuchbar" count={docs.length} hint="Dokumente ohne erkannten Text" fold={{ open, onToggle: () => setOpen(!open) }} />
      {open && (
        <div className="ds-stack">
          <ButtonRow align="start">
            <Button size="compact" busy={reindexing} onClick={reindex}>Texterkennung nachholen</Button>
            <Button size="compact" busy={accepting} onClick={() => { setAccepting(true); onAcceptAll().finally(() => setAccepting(false)); }}>
              So lassen
            </Button>
            <Button size="compact" onClick={() => setSelected(chosen.length === docs.length ? new Set() : new Set(docs.map((d) => d.id)))}>
              {chosen.length === docs.length ? 'Alle abwählen' : 'Alle auswählen'}
            </Button>
            {chosen.length > 0 && (
              <Button size="compact" variant="danger" busy={deleting}
                onClick={() => { setDeleting(true); onDeleteMultiple(chosen).finally(() => setDeleting(false)); }}>
                {chosen.length} löschen
              </Button>
            )}
          </ButtonRow>
          <Group label="Nicht durchsuchbar" long>
            {docs.map((doc) => (
              <Row key={doc.id} title={doc.filename} wrap
                subtitle={[doc.category, doc.subcategory, doc.year, formatFileSize(doc.fileSize), formatDay(doc.createdAt, true)].filter(Boolean)}
                select={{
                  selected: selected.has(doc.id),
                  onChange: (on) => setSelected((prev) => { const next = new Set(prev); if (on) next.add(doc.id); else next.delete(doc.id); return next; }),
                }}
                endAction={<IconButton label={`„${doc.filename}“ öffnen`} icon="arrowUpRight" onClick={() => onOpen(doc)} />} />
            ))}
          </Group>
        </div>
      )}
    </section>
  );
}

// ─── Archive tree ─────────────────────────────────────────────────────────────

function DocRow({ doc, depth, move, actions }: { doc: Document; depth: number; move?: Relocation; actions: DocActions }) {
  return (
    <li>
      <div className="fa-tree__row fa-tree__row--doc" style={{ '--depth': depth } as React.CSSProperties}>
        <span className="fa-tree__fold" />
        <button type="button" className="fa-tree__label" onClick={() => actions.open(doc)}>
          <Icon name={fileIcon(doc.contentType)} />
          <span>
            {doc.filename}
            <small>{formatFileSize(doc.fileSize)} · {formatDay(doc.createdAt, true)}</small>
            {move && (
              <small data-failed={move.status === 'FAILED' || undefined}>
                {move.status === 'FAILED'
                  ? `Verschieben fehlgeschlagen: ${move.error ?? 'unbekannter Fehler'}`
                  : `Wird in iCloud verschoben nach ${move.targetFolder}/${move.targetFilename}`}
              </small>
            )}
          </span>
        </button>
        <ContextMenu label={`Aktionen für „${doc.filename}“`} groups={[
          [
            { label: 'Öffnen', icon: 'arrowUpRight', onSelect: () => actions.open(doc) },
            { label: 'Herunterladen', icon: 'arrowDownLeft', onSelect: () => actions.download(doc) },
            { label: 'Verschieben oder umbenennen', icon: 'folder', onSelect: () => actions.move(doc) },
            ...(move ? [{
              label: move.status === 'FAILED' ? 'Fehler verwerfen' : 'Verschieben abbrechen', icon: 'undo',
              onSelect: () => actions.cancelMove(doc.id),
            }] : []),
          ],
          [{ label: 'Löschen', icon: 'trash', tone: 'negative' as const, onSelect: () => actions.remove(doc) }],
        ]} />
      </div>
    </li>
  );
}

interface Leaf { docs: Document[]; total: number; nextPage: number }

function TreeNodeRow({ node, depth, ...shared }: {
  node: TreeNode; depth: number;
  expanded: Set<string>;
  toggle: (node: TreeNode) => void;
  docsMap: Map<string, Leaf>;
  loadingLeaf: Set<string>;
  loadMore: (key: string, filter: DocFilter, page: number) => void;
  moves: Map<string, Relocation>;
  actions: DocActions;
}) {
  const { expanded, toggle, docsMap, loadingLeaf, loadMore, moves, actions } = shared;
  const isOpen = expanded.has(node.key);
  const isLeaf = node.children.length === 0;
  const leaf = isLeaf ? docsMap.get(node.key) : undefined;
  const loading = loadingLeaf.has(node.key);
  const rest = leaf ? leaf.total - leaf.docs.length : 0;

  return (
    <li>
      <div className={node.isCategory ? 'fa-tree__row fa-tree__row--top' : 'fa-tree__row'} style={{ '--depth': depth } as React.CSSProperties}>
        <button type="button" className="fa-tree__label" aria-expanded={isOpen} onClick={() => toggle(node)}>
          <span className="fa-tree__fold" data-open={isOpen || undefined}><Icon name="chevR" /></span>
          <Icon name={/^\d{4}$/.test(node.name) ? 'calendar' : 'folder'} />
          <span>{node.name}</span>
        </button>
        <span className="fa-tree__count">{node.totalCount}</span>
      </div>
      {isOpen && (
        <ul>
          {node.children.map((child) => <TreeNodeRow key={child.key} node={child} depth={depth + 1} {...shared} />)}
          {leaf?.docs.map((doc) => <DocRow key={doc.id} doc={doc} depth={depth + 1} move={moves.get(doc.id)} actions={actions} />)}
          {(loading || rest > 0) && (
            <li className="fa-tree__row" style={{ '--depth': depth + 2 } as React.CSSProperties}>
              {loading ? <span className="fa-quiet" role="status">Wird geladen</span>
                : <TextAction onClick={() => loadMore(node.key, node.filter, leaf!.nextPage)}>{rest} weitere anzeigen</TextAction>}
            </li>
          )}
        </ul>
      )}
    </li>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function DocumentsPage() {
  const desk = useDesk();
  const [tree, setTree] = useState<TreeNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanPending, setScanPending] = useState(0);
  const [searchActive, setSearchActive] = useState(false);

  useEffect(() => {
    getScanStatus().then((s) => setScanPending(s.pending)).catch(() => {});
  }, []);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Moves (archive ↔ iCloud)
  const [relocations, setRelocations] = useState<Relocation[]>([]);
  const [moveDoc, setMoveDoc] = useState<Document | null>(null);
  const [folders, setFolders] = useState<string[]>([]);
  const pendingCount = useRef(0);
  const [icloudMissing, setIcloudMissing] = useState<Document[]>([]);

  // Unindexed documents
  const [unindexed, setUnindexed] = useState<Document[]>([]);

  // Sharing
  const [shares, setShares] = useState<ShareableUser[]>([]);
  const [shareableUsers, setShareableUsers] = useState<ShareableUser[]>([]);

  // Expanded state: Set of keys like "cat:Reisen", "year:Reisen:2026", "sub:Reisen:2026:Australien"
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  // Loaded documents per leaf key  { docs, total, nextPage }
  const [docsMap, setDocsMap] = useState<Map<string, { docs: Document[]; total: number; nextPage: number }>>(new Map());
  const [loadingLeaf, setLoadingLeaf] = useState<Set<string>>(new Set());

  useEffect(() => {
    loadTree();
    loadUnindexed();
    loadShares();
    loadRelocations();
    getIcloudMissing().then(setIcloudMissing).catch((e) => console.warn('getIcloudMissing failed:', e));
  }, []);

  async function handleKeepMissing(id: string) {
    try {
      await keepIcloudMissing(id);
      setIcloudMissing((prev) => prev.filter((d) => d.id !== id));
    } catch { setError('Speichern fehlgeschlagen.'); }
  }

  // While the Mac still has moves to do, look again every 30 s; when one is done the
  // document sits in its new folder → reload the tree.
  const hasPending = relocations.some((r) => r.status === 'PENDING');
  useEffect(() => {
    if (!hasPending) return;
    const t = setInterval(loadRelocations, 30_000);
    return () => clearInterval(t);
  }, [hasPending]);

  async function loadRelocations() {
    try {
      const list = await getRelocations();
      const pending = list.filter((r) => r.status === 'PENDING').length;
      if (pending < pendingCount.current) {
        setDocsMap(new Map());
        loadTree();
      }
      pendingCount.current = pending;
      setRelocations(list);
    } catch (e) {
      console.warn('loadRelocations failed:', e);
    }
  }

  function openMove(doc: Document) {
    setMoveDoc(doc);
    if (folders.length === 0) getScanFolders().then(setFolders).catch(() => {});
  }

  async function handleCancelMove(docId: string) {
    try {
      await cancelRelocation(docId);
      await loadRelocations();
    } catch { setError('Abbrechen fehlgeschlagen.'); }
  }

  const moves = new Map(relocations.map((r) => [r.documentId, r]));

  async function loadTree() {
    setLoading(true);
    try {
      const nodes = await getDocumentTree();
      setTree(buildTree(nodes));
    } catch {
      setError('Dokumentenstruktur konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }

  async function loadUnindexed() {
    try {
      const result = await getUnindexedDocuments();
      setUnindexed(result.content);
    } catch (e) {
      console.warn('loadUnindexed failed:', e);
    }
  }

  async function handleAcceptAll() {
    try {
      await acceptUnindexedDocuments();
      setUnindexed([]);
    } catch { setError('Speichern fehlgeschlagen.'); }
  }

  async function loadShares() {
    try {
      const [myShares, others] = await Promise.all([getMyShares(), getShareableUsers()]);
      setShares(myShares);
      setShareableUsers(others);
    } catch (e) {
      console.warn('loadShares failed:', e);
    }
  }

  async function handleShare(userId: string) {
    try {
      await shareWith(userId);
      await loadShares();
    } catch { setError('Freigabe fehlgeschlagen.'); }
  }

  async function handleRevoke(userId: string) {
    try {
      await revokeShare(userId);
      setShares((prev) => prev.filter((u) => u.id !== userId));
    } catch { setError('Freigabe konnte nicht entfernt werden.'); }
  }

  function toggle(key: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) { next.delete(key); } else { next.add(key); }
      return next;
    });
  }

  async function loadDocs(leafKey: string, filter: DocFilter, page = 0) {
    if (page === 0 && docsMap.has(leafKey)) return;
    setLoadingLeaf((prev) => new Set(prev).add(leafKey));
    try {
      const result = await getDocuments({
        category: filter.category ?? undefined,
        year: filter.year,
        subcategory: filter.subcategory,
        subcategoryPrefix: filter.subcategoryPrefix,
        page,
      });
      setDocsMap((prev) => {
        const existing = prev.get(leafKey);
        const merged = page === 0 ? result.content : [...(existing?.docs ?? []), ...result.content];
        return new Map(prev).set(leafKey, { docs: merged, total: result.totalElements, nextPage: page + 1 });
      });
    } catch {
      setError('Dokumente konnten nicht geladen werden.');
    } finally {
      setLoadingLeaf((prev) => { const s = new Set(prev); s.delete(leafKey); return s; });
    }
  }

  function openLeaf(leafKey: string, filter: DocFilter) {
    toggle(leafKey);
    if (!expanded.has(leafKey)) {
      loadDocs(leafKey, filter, 0);
    }
  }

  async function handleUpload(files: File[]) {
    setUploading(true); setError(null);
    try {
      for (const file of files) await uploadDocument(file);
      toast(files.length === 1 ? 'Dokument hochgeladen' : `${files.length} Dokumente hochgeladen`);
      setDocsMap(new Map());
      await loadTree();
    } catch (err) {
      setError(err instanceof ApiError
        ? `Upload fehlgeschlagen (${err.status}).`
        : 'Upload fehlgeschlagen — Server nicht erreichbar?');
    } finally {
      setUploading(false);
    }
  }

  async function handleOpen(doc: Document) {
    try {
      await openBlobInNewTab(doc.downloadUrl);
    } catch { setError('Öffnen fehlgeschlagen.'); }
  }

  async function handleDownload(doc: Document) {
    try {
      const { blob, filename } = await apiFetchBlob(doc.downloadUrl);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename; a.click();
      URL.revokeObjectURL(url);
    } catch { setError('Download fehlgeschlagen.'); }
  }

  async function handleDelete(doc: Document) {
    const { id } = doc;
    if (!(await confirmSheet({ title: `„${doc.filename}“ löschen?`, confirm: 'Löschen', danger: true }))) return;
    try {
      await deleteDocument(id);
      setDocsMap((prev) => {
        const next = new Map(prev);
        next.forEach((entry, key) => next.set(key, {
          ...entry,
          docs: entry.docs.filter((d) => d.id !== id),
          total: entry.total - 1,
        }));
        return next;
      });
      setUnindexed((prev) => prev.filter((d) => d.id !== id));
      setIcloudMissing((prev) => prev.filter((d) => d.id !== id));
      await loadTree();
    } catch { setError('Löschen fehlgeschlagen.'); }
  }

  async function handleDeleteMultiple(ids: string[]) {
    if (!(await confirmSheet({ title: `${ids.length} ${ids.length === 1 ? 'Dokument' : 'Dokumente'} löschen?`, confirm: 'Löschen', danger: true }))) return;
    const results = await Promise.allSettled(ids.map((id) => deleteDocument(id)));
    const deleted = ids.filter((_, i) => results[i].status === 'fulfilled');
    const failedCount = ids.length - deleted.length;
    if (deleted.length > 0) {
      setDocsMap((prev) => {
        const next = new Map(prev);
        next.forEach((entry, key) => {
          const remaining = entry.docs.filter((d) => !deleted.includes(d.id));
          next.set(key, { ...entry, docs: remaining, total: entry.total - (entry.docs.length - remaining.length) });
        });
        return next;
      });
      setUnindexed((prev) => prev.filter((d) => !deleted.includes(d.id)));
      await loadTree();
    }
    if (failedCount > 0) setError(`${failedCount} Datei(en) konnten nicht gelöscht werden.`);
  }

  const actions: DocActions = { open: handleOpen, download: handleDownload, move: openMove, remove: handleDelete, cancelMove: handleCancelMove };
  const { over } = useFileDrop(handleUpload, { disabled: uploading });

  return (
    <Page title="Dokumente">
      <DropHint show={over} title="Zum Hochladen ablegen" />
      <DocumentSearch
        onActiveChange={setSearchActive}
        onOpen={(url) => openBlobInNewTab(url).catch(() => setError('Öffnen fehlgeschlagen.'))}
        onDownload={(url) => handleDownload({ downloadUrl: url } as Document)}
      />
      {error && <ErrorNote>{error}</ErrorNote>}
      {!searchActive && (
        <>
          {(scanPending > 0 || !desk) && (
            <Group label="Zu erledigen">
              {scanPending > 0 && (
                <Row lead={<IconChip icon="inbox" color="accent" size="md" />} title={`${scanPending} ${scanPending === 1 ? 'Datei' : 'Dateien'} im Eingang`}
                  subtitle="Ablage prüfen" href="/documents/scan" link={appLink} chevron />
              )}
              {!desk && <Row lead={<IconChip icon="landmark" color="neutral" size="md" />} title="Steuern" href="/documents/steuer" link={appLink} chevron />}
            </Group>
          )}

          {icloudMissing.length > 0 && (
            <section>
              <SectionHead title="In iCloud gelöscht" count={icloudMissing.length} />
              <Group label="In iCloud gelöscht" foot="Diese Dateien gibt es in iCloud nicht mehr. Hier behalten oder auch löschen?">
                {icloudMissing.map((doc) => (
                  <Row key={doc.id} title={doc.filename} wrap subtitle={documentFolder(doc)} onClick={() => handleOpen(doc)}
                    actions={(
                      <>
                        <TextAction onClick={() => handleKeepMissing(doc.id)}>Behalten</TextAction>
                        <TextAction onClick={() => handleDelete(doc)}>Auch hier löschen</TextAction>
                      </>
                    )} />
                ))}
              </Group>
            </section>
          )}

          <section>
            <SectionHead title="Archiv" action={<FileButton size="small" icon="upload" multiple busy={uploading} onFiles={handleUpload}>Hochladen</FileButton>} />
            {loading && tree.length === 0 ? <LoadingRows /> : tree.length === 0 ? (
              <EmptyState icon="folder" title="Noch keine Dokumente" text="Lade dein erstes Dokument hoch oder zieh es auf diese Seite." />
            ) : (
              <ul className="fa-card fa-tree">
                {tree.map((node) => (
                  <TreeNodeRow key={node.key} node={node} depth={0} expanded={expanded} docsMap={docsMap} loadingLeaf={loadingLeaf}
                    toggle={(n) => (n.children.length > 0 ? toggle(n.key) : openLeaf(n.key, n.filter))}
                    loadMore={loadDocs} moves={moves} actions={actions} />
                ))}
              </ul>
            )}
          </section>

          <UnindexedPanel docs={unindexed} onOpen={handleOpen} onDeleteMultiple={handleDeleteMultiple} onAcceptAll={handleAcceptAll} />

          {shareableUsers.length > 0 && (
            <section>
              <SectionHead title="Freigabe" />
              <Group label="Freigabe" foot="Wer hier eingeschaltet ist, sieht alle deine Dokumente.">
                {shareableUsers.map((u) => (
                  <Row key={u.id} lead={<Avatar name={u.name} />} title={u.name}
                    toggle={{ checked: shares.some((s) => s.id === u.id), onChange: (on) => (on ? handleShare(u.id) : handleRevoke(u.id)) }} />
                ))}
              </Group>
            </section>
          )}
        </>
      )}
      <MoveSheet key={moveDoc?.id ?? 'none'} doc={moveDoc} folders={folders} onClose={() => setMoveDoc(null)}
        onSaved={() => { setMoveDoc(null); loadRelocations(); }} />
    </Page>
  );
}
