'use client';

import { useState, useEffect } from 'react';
import { ErrorNote, LoadingRows } from '@familyadmin/shared/design/Page';
import {
  AddField, EmptyState, Group, IconButton, Progress, Row, SectionHead, Select,
} from '@familyadmin/shared/foundation/Design';
import { toast } from '@familyadmin/shared/foundation/toast';
import {
  getPackingItems,
  addPackingItem,
  togglePackingItem,
  deletePackingItem,
} from '@/lib/travel';
import type { PackingItem } from '@/lib/travel';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function groupByCategory(items: PackingItem[]): [string, PackingItem[]][] {
  const map = new Map<string, PackingItem[]>();
  for (const item of items) {
    const key = item.category ?? 'Sonstiges';
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(item);
  }
  return Array.from(map.entries());
}

// ─── Category section ─────────────────────────────────────────────────────────

function CategorySection({ category, items, currentUserId, personal, onToggle, onDelete }: {
  category: string; items: PackingItem[]; currentUserId?: string; personal: boolean;
  onToggle: (item: PackingItem) => void; onDelete: (id: string) => void;
}) {
  const [open, setOpen] = useState(true);
  return (
    <section>
      <SectionHead title={category} count={`${items.filter((i) => i.packed).length} von ${items.length}`}
        fold={{ open, onToggle: () => setOpen(!open) }} />
      {open && (
        <Group label={category}>
          {items.map((item) => (
            <Row key={item.id} title={item.label} wrap done={item.packed ? 'strike' : undefined}
              check={{ checked: item.packed, onChange: () => onToggle(item) }}
              meta={!personal && item.addedBy.name && item.addedBy.name !== 'Unbekannt' ? item.addedBy.name.split(' ')[0] : undefined}
              endAction={(!currentUserId || item.addedBy.id === currentUserId || !item.addedBy.id) && (
                <IconButton label={`„${item.label}“ entfernen`} icon="x" onClick={() => onDelete(item.id)} />
              )} />
          ))}
        </Group>
      )}
    </section>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

interface PackingListProps {
  tripId: string;
  personal: boolean;
  currentUserId?: string;
}

const CATEGORY_OPTIONS = [
  'Elektronik & Strom',
  'Wohnmobil / Camping',
  'Sonnenschutz & Insekten',
  'Apotheke & Medizin',
  'Körperpflege & Kosmetik',
  'Praktisches',
  'Sonstiges',
];

export function PackingList({ tripId, personal, currentUserId }: PackingListProps) {
  const [items, setItems] = useState<PackingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newLabel, setNewLabel] = useState('');
  const [newCategory, setNewCategory] = useState('');

  useEffect(() => {
    load();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId, personal]);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const data = await getPackingItems(tripId, personal ? true : undefined);
      setItems(data);
    } catch {
      setError('Packliste konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }

  async function handleToggle(item: PackingItem) {
    const previous = items;
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, packed: !i.packed } : i)));
    try {
      const updated = await togglePackingItem(tripId, item.id);
      setItems((prev) => prev.map((i) => (i.id === item.id ? updated : i)));
    } catch {
      setItems(previous);
      toast('Änderung konnte nicht gespeichert werden.');
    }
  }

  async function handleDelete(itemId: string) {
    const previous = items;
    setItems((prev) => prev.filter((i) => i.id !== itemId));
    try {
      await deletePackingItem(tripId, itemId);
    } catch {
      setItems(previous);
      toast('Änderung konnte nicht gespeichert werden.');
    }
  }

  async function handleAdd(value: string) {
    const label = value.trim();
    if (!label) return;
    const position = items.filter((i) => (i.category ?? 'Sonstiges') === (newCategory || 'Sonstiges')).length;
    try {
      const item = await addPackingItem(tripId, { label, personal, category: newCategory || undefined, position });
      setItems((prev) => [...prev, item]);
      setNewLabel('');
    } catch {
      toast('Eintrag konnte nicht hinzugefügt werden.');
    }
  }

  const packedCount = items.filter((i) => i.packed).length;
  const total = items.length;
  const groups = groupByCategory(items);

  if (loading) return <LoadingRows label="Packliste wird geladen" />;
  if (error) return <ErrorNote onRetry={load}>{error}</ErrorNote>;

  return (
    <div className="ds-stack">
      <div className="fa-card fa-add">
        <Select label="Kategorie" value={newCategory} onChange={(e) => setNewCategory(e.target.value)}>
          <option value="">Ohne Kategorie</option>
          {CATEGORY_OPTIONS.map((c) => <option key={c}>{c}</option>)}
        </Select>
        <AddField label="Was soll mit?" placeholder="z. B. Ladekabel" addLabel="Hinzufügen" value={newLabel} onChange={setNewLabel} onAdd={handleAdd} />
      </div>
      {total > 0
        ? <Progress label="Eingepackt" value={packedCount} max={total} text={`${packedCount} von ${total}`} />
        : <EmptyState icon="listChecks" text="Noch nichts auf der Liste." />}
      {groups.map(([category, groupItems]) => (
        <CategorySection key={category} category={category} items={groupItems} currentUserId={currentUserId} personal={personal}
          onToggle={handleToggle} onDelete={handleDelete} />
      ))}
    </div>
  );
}
