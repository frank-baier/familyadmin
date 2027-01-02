'use client';

import { useRef } from 'react';
import { Button, Icon, IconButton, TextArea } from '@familyadmin/shared/foundation/Design';

/** Lucide chevron-up / chevron-down: the set has no arrow up and down. */
const GLYPHS = {
  up: '<path d="m18 15-6-6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
};

let nextKey = 0;
const newKey = () => `s${++nextKey}`;

/** The recipe's steps, numbered by their order; each can move up or down, new ones too. */
export function StepEditor({ steps, onChange }: { steps: string[]; onChange: (steps: string[]) => void }) {
  // A key per step that moves with it, so text, focus and cursor stay with the step when it moves
  const keys = useRef<string[]>([]);
  while (keys.current.length < steps.length) keys.current.push(newKey());
  if (keys.current.length > steps.length) keys.current.length = steps.length;

  // After the rows are rendered again
  const focus = (id: string) => setTimeout(() => document.getElementById(id)?.focus(), 0);

  function move(index: number, by: -1 | 1, button: 'up' | 'down') {
    const to = index + by;
    if (to < 0 || to >= steps.length) return;
    const nextSteps = [...steps];
    [nextSteps[index], nextSteps[to]] = [nextSteps[to], nextSteps[index]];
    const k = keys.current;
    [k[index], k[to]] = [k[to], k[index]];
    onChange(nextSteps);
    // The focus stays on the button that was pressed, now in the step's new place
    focus(`step-${k[to]}-${button}`);
  }

  function remove(index: number) {
    keys.current.splice(index, 1);
    onChange(steps.filter((_, i) => i !== index));
    if (index > 0) focus(`step-${keys.current[index - 1]}`);
  }

  function add() {
    keys.current.push(newKey());
    onChange([...steps, '']);
    focus(`step-${keys.current[keys.current.length - 1]}`);
  }

  return (
    <div className="ds-stack">
      {steps.map((step, index) => {
        const key = keys.current[index];
        const first = index === 0;
        const last = index === steps.length - 1;
        return (
          <div key={key} className="fa-ing fa-ing--step">
            <TextArea id={`step-${key}`} label={`Schritt ${index + 1}`} rows={2} value={step}
              onChange={(e) => onChange(steps.map((s, i) => (i === index ? e.target.value : s)))} />
            <div className="fa-ing__tools">
              {/* aria-disabled, not disabled: a disabled button would drop the focus after the last move */}
              <IconButton id={`step-${key}-up`} size="sm" label={`Schritt ${index + 1} nach oben`}
                icon={<Icon name="up" extra={GLYPHS} />} aria-disabled={first || undefined}
                onClick={() => move(index, -1, 'up')} />
              <IconButton id={`step-${key}-down`} size="sm" label={`Schritt ${index + 1} nach unten`}
                icon={<Icon name="down" extra={GLYPHS} />} aria-disabled={last || undefined}
                onClick={() => move(index, 1, 'down')} />
              <IconButton size="sm" label={`Schritt ${index + 1} entfernen`} icon="x" onClick={() => remove(index)} />
            </div>
          </div>
        );
      })}
      <div>
        <Button size="compact" icon="plus" onClick={add}>Schritt hinzufügen</Button>
      </div>
    </div>
  );
}
