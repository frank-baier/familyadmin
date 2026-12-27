'use client';

/**
 * IngredientEditor — dynamic ingredient list builder for the recipe form.
 * Features:
 * - Add/remove ingredients
 * - Fields: name (text), amount (number), unit (select)
 * - Enter key on name field adds new row
 */

import { Button, Field, IconButton, Select } from '@familyadmin/shared/foundation/Design';
import { UNIT_LABEL } from '@/lib/ingredient-groups';

// ─── Unit options ────────────────────────────────────────────────────────────

const UNITS = ['', 'g', 'kg', 'ml', 'l', 'tbsp', 'tsp', 'pcs', 'handful', 'pinch'] as const;
type Unit = (typeof UNITS)[number];

// ─── Types ───────────────────────────────────────────────────────────────────

export interface IngredientRow {
  name: string;
  amount: string; // string for input, parsed to number on submit
  unit: Unit;
  section?: string | null; // group heading from import, kept as-is when editing
}

interface IngredientEditorProps {
  items: IngredientRow[];
  onChange: (items: IngredientRow[]) => void;
}

// ─── Component ───────────────────────────────────────────────────────────────

export function IngredientEditor({ items, onChange }: IngredientEditorProps) {
  // After the new rows are rendered
  const focusRow = (index: number) => setTimeout(() => document.getElementById(`ingredient-${index}`)?.focus(), 0);

  function addItem(afterIndex?: number) {
    const newItems = [...items];
    const insertAt = afterIndex !== undefined ? afterIndex + 1 : items.length;
    // New rows join the group of the row they're inserted after
    const section = items[insertAt - 1]?.section ?? null;
    newItems.splice(insertAt, 0, { name: '', amount: '', unit: '', section });
    onChange(newItems);
    focusRow(insertAt);
  }

  function removeItem(index: number) {
    const newItems = items.filter((_, i) => i !== index);
    onChange(newItems);
    if (index > 0) focusRow(index - 1);
  }

  const update = (index: number, change: Partial<IngredientRow>) =>
    onChange(items.map((item, i) => (i === index ? { ...item, ...change } : item)));

  function handleNameKeyDown(e: React.KeyboardEvent<HTMLInputElement>, index: number) {
    if (e.key === 'Enter') {
      e.preventDefault();
      addItem(index);
    } else if (e.key === 'Backspace' && items[index].name === '' && items.length > 1) {
      e.preventDefault();
      removeItem(index);
    }
  }

  return (
    <div className="ds-stack">
      {items.map((item, index) => (
        <div key={index} className="fa-ing">
          <Field className="ds-field--hidelabel" label={`Menge für Zutat ${index + 1}`} placeholder="Menge" type="number" min="0" step="any"
            value={item.amount} onChange={(e) => update(index, { amount: e.target.value })} />
          <Select hideLabel label={`Einheit für Zutat ${index + 1}`} value={item.unit} onChange={(e) => update(index, { unit: e.target.value as Unit })}>
            {!(UNITS as readonly string[]).includes(item.unit) && <option value={item.unit}>{item.unit}</option>}
            {UNITS.map((u) => <option key={u} value={u}>{u ? UNIT_LABEL[u] ?? u : 'ohne'}</option>)}
          </Select>
          <Field id={`ingredient-${index}`} className="ds-field--hidelabel" label={`Zutat ${index + 1}`} placeholder={`Zutat ${index + 1}`}
            value={item.name} onChange={(e) => update(index, { name: e.target.value })} onKeyDown={(e) => handleNameKeyDown(e, index)} />
          <IconButton label={`Zutat ${index + 1} entfernen`} icon="x" onClick={() => removeItem(index)} />
        </div>
      ))}
      <div><Button size="compact" icon="plus" onClick={() => addItem()}>Zutat hinzufügen</Button></div>
    </div>
  );
}

// ─── Helpers for form submission ─────────────────────────────────────────────

export function ingredientRowsToRequest(rows: IngredientRow[]): import('@/lib/recipes').RecipeIngredientRequest[] {
  return rows
    .filter((r) => r.name.trim().length > 0)
    .map((r, position) => ({
      name: r.name.trim(),
      amount: r.amount ? parseFloat(r.amount) : undefined,
      unit: r.unit || undefined,
      position,
      section: r.section || undefined,
    }));
}

export function ingredientToRow(ing: import('@/lib/recipes').RecipeIngredient): IngredientRow {
  return {
    name: ing.name,
    amount: ing.amount != null ? String(ing.amount) : '',
    unit: (ing.unit as Unit) ?? '',
    section: ing.section,
  };
}
