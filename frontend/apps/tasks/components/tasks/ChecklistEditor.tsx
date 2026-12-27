'use client';

/** The lines of a checklist in a form: Enter adds one below, Backspace in an empty one removes it. */

import { useEffect, useRef, useState } from 'react';
import { Button, IconButton } from '@familyadmin/shared/foundation/Design';

export function ChecklistEditor({ label, items, onChange }: {
  label: string; items: string[]; onChange: (items: string[]) => void;
}) {
  const [focusIndex, setFocusIndex] = useState<number | null>(null);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (focusIndex === null) return;
    inputs.current[focusIndex]?.focus();
    setFocusIndex(null);
  }, [focusIndex]);

  function add(at: number) {
    onChange([...items.slice(0, at), '', ...items.slice(at)]);
    setFocusIndex(at);
  }

  function remove(index: number) {
    onChange(items.filter((_, i) => i !== index));
    if (index > 0) setFocusIndex(index - 1);
  }

  function handleKeyDown(e: React.KeyboardEvent, index: number) {
    if (e.key === 'Enter') {
      e.preventDefault();
      add(index + 1);
    } else if (e.key === 'Backspace' && items[index] === '' && items.length > 1) {
      e.preventDefault();
      remove(index);
    }
  }

  return (
    <fieldset className="ds-field fa-lines">
      <legend>{label}</legend>
      {items.map((item, index) => (
        <div key={index} className="fa-line">
          <input ref={(el) => { inputs.current[index] = el; }} type="text" value={item} placeholder={`Punkt ${index + 1}`}
            aria-label={`Punkt ${index + 1}`} onKeyDown={(e) => handleKeyDown(e, index)}
            onChange={(e) => onChange(items.map((old, i) => (i === index ? e.target.value : old)))} />
          <IconButton label={`Punkt ${index + 1} entfernen`} icon="x" onClick={() => remove(index)} />
        </div>
      ))}
      <Button size="compact" icon="plus" onClick={() => add(items.length)}>Punkt hinzufügen</Button>
    </fieldset>
  );
}
