'use client';

/**
 * Notes page — /notes
 * Personal, per-user categories each holding a free-form tree of note nodes.
 * Every request is scoped to the logged-in user on the backend — no cross-user visibility.
 */

import { useState, useEffect } from 'react';
import { ErrorNote, HeadAction, LoadingRows, Page, useDesk } from '@familyadmin/shared/design/Page';
import {
  Button, Chip, ChipRow, EmptyState, Field, Group, IconButton, Row, Search, SectionHead, Sheet, TextAction, confirmSheet,
} from '@familyadmin/shared/foundation/Design';
import { NoteTree } from '@/components/notes/NoteTree';
import { NoteEditor } from '@/components/notes/NoteEditor';
import {
  getNoteCategories,
  createNoteCategory,
  deleteNoteCategory,
  getNoteNodes,
  createNoteNode,
  updateNoteNode,
  deleteNoteNode,
  searchNoteNodes,
} from '@/lib/notes';
import type { NoteCategory, NoteNode } from '@/lib/notes';

function snippet(content: string | null, max = 80): string {
  const flat = (content ?? '').replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function NotesPage() {
  const desk = useDesk();
  const [categories, setCategories] = useState<NoteCategory[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [nodes, setNodes] = useState<NoteNode[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [justCreatedNodeId, setJustCreatedNodeId] = useState<string | null>(null);

  const [loadingCategories, setLoadingCategories] = useState(true);
  const [loadingNodes, setLoadingNodes] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showAddCategory, setShowAddCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [addingCategory, setAddingCategory] = useState(false);
  const [addCategoryError, setAddCategoryError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<NoteNode[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    loadCategories();
  }, []);

  useEffect(() => {
    const query = searchQuery.trim();
    if (!query) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timeout = setTimeout(async () => {
      try {
        const results = await searchNoteNodes(query);
        setSearchResults(results);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(timeout);
  }, [searchQuery]);

  useEffect(() => {
    if (selectedCategoryId) {
      loadNodes(selectedCategoryId);
    } else {
      setNodes([]);
      setSelectedNodeId(null);
    }
  }, [selectedCategoryId]);

  async function loadCategories() {
    setLoadingCategories(true);
    setError(null);
    try {
      const data = await getNoteCategories();
      setCategories(data);
      if (data.length > 0 && !selectedCategoryId) {
        setSelectedCategoryId(data[0].id);
      }
    } catch {
      setError('Kategorien konnten nicht geladen werden.');
    } finally {
      setLoadingCategories(false);
    }
  }

  async function loadNodes(categoryId: string) {
    setLoadingNodes(true);
    try {
      const data = await getNoteNodes(categoryId);
      setNodes(data);
    } catch {
      setError('Notizen konnten nicht geladen werden.');
    } finally {
      setLoadingNodes(false);
    }
  }

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    const name = newCategoryName.trim();
    if (!name) return;
    setAddingCategory(true);
    setAddCategoryError(null);
    try {
      const category = await createNoteCategory(name);
      setCategories((prev) => [...prev, category]);
      setSelectedCategoryId(category.id);
      setNewCategoryName('');
      setShowAddCategory(false);
    } catch {
      setAddCategoryError('Kategorie konnte nicht erstellt werden (Name evtl. bereits vergeben).');
    } finally {
      setAddingCategory(false);
    }
  }

  async function handleDeleteCategory(categoryId: string) {
    const name = categories.find((c) => c.id === categoryId)?.name;
    if (!(await confirmSheet({
      title: `Kategorie „${name}“ löschen?`, text: 'Alle Notizen darin werden mit gelöscht.', confirm: 'Löschen', danger: true,
    }))) return;
    try {
      await deleteNoteCategory(categoryId);
      const remaining = categories.filter((c) => c.id !== categoryId);
      setCategories(remaining);
      setSelectedCategoryId(remaining.length > 0 ? remaining[0].id : null);
    } catch {
      setError('Kategorie konnte nicht gelöscht werden.');
    }
  }

  function handleSelectSearchResult(result: NoteNode) {
    setSelectedCategoryId(result.categoryId);
    setSelectedNodeId(result.id);
    setSearchQuery('');
    setSearchResults([]);
  }

  async function handleAddNode(parentId: string | null) {
    if (!selectedCategoryId) return;
    try {
      const node = await createNoteNode(selectedCategoryId, { parentId, name: 'Neue Notiz' });
      setNodes((prev) => [...prev, node]);
      setSelectedNodeId(node.id);
      setJustCreatedNodeId(node.id);
    } catch {
      setError('Notiz konnte nicht erstellt werden.');
    }
  }

  async function handleSaveNode(id: string, name: string, content: string) {
    const existing = nodes.find((n) => n.id === id);
    const updated = await updateNoteNode(id, { parentId: existing?.parentId ?? null, name, content });
    setNodes((prev) => prev.map((n) => (n.id === id ? updated : n)));
  }

  async function handleDeleteNode(id: string) {
    const name = nodes.find((n) => n.id === id)?.name;
    const below = collectDescendantIds(nodes, id).size - 1;
    if (!(await confirmSheet({
      title: `„${name}“ löschen?`, confirm: 'Löschen', danger: true,
      text: below > 0 ? `${below === 1 ? 'Die Unternotiz wird' : `Die ${below} Unternotizen werden`} mit gelöscht.` : undefined,
    }))) return;
    try {
      await deleteNoteNode(id);
      const idsToRemove = collectDescendantIds(nodes, id);
      setNodes((prev) => prev.filter((n) => !idsToRemove.has(n.id)));
      if (selectedNodeId && idsToRemove.has(selectedNodeId)) {
        setSelectedNodeId(null);
      }
    } catch {
      setError('Notiz konnte nicht gelöscht werden.');
    }
  }

  async function handleMoveNode(nodeId: string, newParentId: string | null) {
    const node = nodes.find((n) => n.id === nodeId);
    if (!node || node.parentId === newParentId) return;
    try {
      const updated = await updateNoteNode(nodeId, { parentId: newParentId, name: node.name, content: node.content });
      setNodes((prev) => prev.map((n) => (n.id === nodeId ? updated : n)));
    } catch {
      setError('Notiz konnte nicht verschoben werden (evtl. Zielort ungültig).');
    }
  }

  async function handleMoveNodeToCategory(nodeId: string, targetCategoryId: string) {
    const node = nodes.find((n) => n.id === nodeId);
    if (!node || node.categoryId === targetCategoryId) return;
    try {
      await updateNoteNode(nodeId, { categoryId: targetCategoryId, parentId: null, name: node.name, content: node.content });
      // The node and its whole subtree now live in the target category — drop them from this view.
      const idsToRemove = collectDescendantIds(nodes, nodeId);
      setNodes((prev) => prev.filter((n) => !idsToRemove.has(n.id)));
      if (selectedNodeId && idsToRemove.has(selectedNodeId)) {
        setSelectedNodeId(null);
      }
    } catch {
      setError('Notiz konnte nicht in die andere Kategorie verschoben werden.');
    }
  }

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) ?? null;
  const category = categories.find((c) => c.id === selectedCategoryId);
  // On a phone the note takes the place of the tree
  const showTree = desk || !selectedNode;

  return (
    <Page title="Notizen" subtitle="Nur für dich sichtbar"
      actions={<HeadAction label="Neue Kategorie" icon="folder" onClick={() => setShowAddCategory(true)} />}>
      <Search value={searchQuery} onChange={setSearchQuery} placeholder="Notizen durchsuchen" clearLabel="Suche leeren" />
      {error && <ErrorNote>{error}</ErrorNote>}

      {searchQuery.trim() ? (
        searching ? <LoadingRows label="Suche läuft" rows={2} /> : searchResults.length === 0 ? (
          <EmptyState icon="search" text="Keine Notiz gefunden." />
        ) : (
          <Group label="Treffer">
            {searchResults.map((r) => (
              <Row key={r.id} title={r.name} subtitle={snippet(r.content) || undefined}
                meta={categories.find((c) => c.id === r.categoryId)?.name} onClick={() => handleSelectSearchResult(r)} />
            ))}
          </Group>
        )
      ) : loadingCategories ? <LoadingRows /> : categories.length === 0 ? (
        <EmptyState icon="pencil" title="Noch keine Kategorien" text="Lege eine Kategorie an, zum Beispiel „Personen“."
          action={<Button icon="plus" onClick={() => setShowAddCategory(true)}>Kategorie anlegen</Button>} />
      ) : (
        <>
          <ChipRow label="Kategorien" wrap>
            {categories.map((c) => (
              <DropZone key={c.id} onDropNode={(nodeId) => handleMoveNodeToCategory(nodeId, c.id)}>
                <Chip selected={c.id === selectedCategoryId} onClick={() => setSelectedCategoryId(c.id)}>{c.name}</Chip>
              </DropZone>
            ))}
          </ChipRow>
          {category && (
            <div className="fa-notes">
              {showTree && (
                <section>
                  <SectionHead title={category.name} count={nodes.length}
                    action={<IconButton label="Kategorie löschen" icon="trash" onClick={() => handleDeleteCategory(category.id)} />} />
                  {loadingNodes ? <LoadingRows rows={3} /> : (
                    <NoteTree nodes={nodes} selectedId={selectedNodeId} onSelect={setSelectedNodeId}
                      onAddChild={handleAddNode} onDelete={handleDeleteNode} onMove={handleMoveNode} />
                  )}
                </section>
              )}
              {(desk || selectedNode) && (
                <div>
                  {!desk && <TextAction icon="chevL" onClick={() => setSelectedNodeId(null)}>Alle Notizen</TextAction>}
                  <NoteEditor node={selectedNode} onSave={handleSaveNode}
                    autoFocusName={selectedNode?.id === justCreatedNodeId} onAutoFocused={() => setJustCreatedNodeId(null)} />
                </div>
              )}
            </div>
          )}
        </>
      )}

      <Sheet open={showAddCategory} title="Neue Kategorie" closeLabel="Schließen"
        onClose={() => { setShowAddCategory(false); setNewCategoryName(''); setAddCategoryError(null); }}
        foot={<Button variant="primary" type="submit" form="category-form" busy={addingCategory}>Anlegen</Button>}>
        <form id="category-form" onSubmit={handleAddCategory}>
          <Field label="Name" value={newCategoryName} onChange={(e) => setNewCategoryName(e.target.value)}
            placeholder="z. B. Personen" required error={addCategoryError} />
        </form>
      </Sheet>
    </Page>
  );
}

/** A category takes notes dragged onto it from the tree. */
function DropZone({ onDropNode, children }: { onDropNode: (nodeId: string) => void; children: React.ReactNode }) {
  const [over, setOver] = useState(false);
  return (
    <span className="fa-drop" data-over={over || undefined}
      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const nodeId = e.dataTransfer.getData('text/plain');
        if (nodeId) onDropNode(nodeId);
      }}>
      {children}
    </span>
  );
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function collectDescendantIds(nodes: NoteNode[], rootId: string): Set<string> {
  const ids = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of nodes) {
      if (node.parentId && ids.has(node.parentId) && !ids.has(node.id)) {
        ids.add(node.id);
        changed = true;
      }
    }
  }
  return ids;
}
