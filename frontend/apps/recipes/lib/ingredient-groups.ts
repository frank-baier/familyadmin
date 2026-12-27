/** Splits a position-sorted ingredient list into consecutive groups by `section` ("Für die Gremolata"). */
export function groupIngredients<T extends { section?: string | null }>(
  ingredients: T[],
): { section: string | null; items: T[] }[] {
  const groups: { section: string | null; items: T[] }[] = [];
  for (const ing of ingredients) {
    const section = ing.section ?? null;
    const last = groups[groups.length - 1];
    if (last && last.section === section) last.items.push(ing);
    else groups.push({ section, items: [ing] });
  }
  return groups;
}

/** Units the form offers that are stored in English. */
export const UNIT_LABEL: Record<string, string> = { tbsp: 'EL', tsp: 'TL', pcs: 'Stück', handful: 'Handvoll', pinch: 'Prise' };

/** 1.5 + "kg" → "1,5 kg", 2 + "tbsp" → "2 EL" */
export function formatAmount(amount: number | null, unit: string | null): string {
  const figure = amount?.toLocaleString('de-DE', { maximumFractionDigits: 2 });
  return [figure, unit && (UNIT_LABEL[unit] ?? unit)].filter(Boolean).join(' ');
}

/** 80 → "1 Std. 20 Min." */
export function formatMinutes(minutes: number | null | undefined): string | null {
  if (!minutes) return null;
  return [minutes >= 60 && `${Math.floor(minutes / 60)} Std.`, minutes % 60 > 0 && `${minutes % 60} Min.`].filter(Boolean).join(' ');
}

/** "15 Min. Vorbereitung · 30 Min. Kochen · 45 Min. gesamt · 4 Portionen" */
export function recipeFacts(r: {
  prepMinutes: number | null; cookMinutes: number | null; totalMinutes: number | null; servings: number | null; difficulty?: string | null;
}): string {
  const prep = formatMinutes(r.prepMinutes);
  const cook = formatMinutes(r.cookMinutes);
  const total = formatMinutes(r.totalMinutes ?? (r.prepMinutes ?? 0) + (r.cookMinutes ?? 0));
  return [
    prep && `${prep} Vorbereitung`,
    cook && `${cook} Kochen`,
    total && total !== prep && total !== cook && `${total} gesamt`,
    r.servings && `${r.servings} ${r.servings === 1 ? 'Portion' : 'Portionen'}`,
    r.difficulty,
  ].filter(Boolean).join(' · ');
}
