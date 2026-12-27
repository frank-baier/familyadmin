'use client';

import { Button, IconButton, TextArea } from '@familyadmin/shared/foundation/Design';

/** The recipe's steps, numbered by their order. */
export function StepEditor({ steps, onChange }: { steps: string[]; onChange: (steps: string[]) => void }) {
  // After the new rows are rendered
  const focusRow = (index: number) => setTimeout(() => document.getElementById(`step-${index}`)?.focus(), 0);

  return (
    <div className="ds-stack">
      {steps.map((step, index) => (
        <div key={index} className="fa-ing fa-ing--step">
          <TextArea id={`step-${index}`} label={`Schritt ${index + 1}`} rows={2} value={step}
            onChange={(e) => onChange(steps.map((s, i) => (i === index ? e.target.value : s)))} />
          <IconButton label={`Schritt ${index + 1} entfernen`} icon="x"
            onClick={() => { onChange(steps.filter((_, i) => i !== index)); if (index > 0) focusRow(index - 1); }} />
        </div>
      ))}
      <div>
        <Button size="compact" icon="plus" onClick={() => { onChange([...steps, '']); focusRow(steps.length); }}>Schritt hinzufügen</Button>
      </div>
    </div>
  );
}
