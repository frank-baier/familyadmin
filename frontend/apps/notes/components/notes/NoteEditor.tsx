'use client';

import { useEffect, useRef, useState } from 'react';
import { Button, EmptyState } from '@familyadmin/shared/foundation/Design';
import type { NoteNode } from '@/lib/notes';

interface NoteEditorProps {
  node: NoteNode | null;
  onSave: (id: string, name: string, content: string) => Promise<void>;
  autoFocusName?: boolean;
  onAutoFocused?: () => void;
}

export function NoteEditor({ node, onSave, autoFocusName, onAutoFocused }: NoteEditorProps) {
  const [name, setName] = useState(node?.name ?? '');
  const [content, setContent] = useState(node?.content ?? '');
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setName(node?.name ?? '');
    setContent(node?.content ?? '');
    setDirty(false);

    if (autoFocusName && node) {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
      onAutoFocused?.();
    }
  }, [node?.id]);

  if (!node) return <EmptyState icon="pencil" title="Keine Notiz ausgewählt" text="Wähle links eine Notiz oder lege eine neue an." />;

  async function handleSave() {
    if (!node || !dirty) return;
    setSaving(true);
    try {
      await onSave(node.id, name.trim() || 'Unbenannt', content);
      setDirty(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fa-note ds-field">
      <input ref={nameInputRef} aria-label="Name der Notiz" placeholder="Name" value={name}
        onChange={(e) => { setName(e.target.value); setDirty(true); }} onBlur={handleSave} />
      <textarea aria-label="Notiz" placeholder="Notiz" value={content}
        onChange={(e) => { setContent(e.target.value); setDirty(true); }} onBlur={handleSave} />
      <div className="fa-line">
        <p className="fa-quiet">Geändert {new Date(node.updatedAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}</p>
        <Button variant="primary" size="compact" busy={saving} disabled={!dirty && !saving} onClick={handleSave}>Speichern</Button>
      </div>
    </div>
  );
}
