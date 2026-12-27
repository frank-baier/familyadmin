'use client';

import { Amount, Trend, type AmountProps } from '../foundation/Design';

const LOCALE = 'de-DE';

/** An amount in euros, German style: 1.234,56 €. */
export function Eur(props: Omit<AmountProps, 'unit' | 'locale'>) {
  return <Amount unit="€" locale={LOCALE} {...props} />;
}

/** A change in percent, German style. */
export function Change({ value, label }: { value: number; label?: string }) {
  return <Trend value={value} label={label} locale={LOCALE} />;
}

const day = (iso: string) => new Date(`${iso}T00:00:00`);

export function formatDay(iso: string, year = false): string {
  return day(iso).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', ...(year && { year: 'numeric' }) });
}

/** "3.–10. Mai 2027", "28. Mai – 4. Juni 2027". */
export function formatSpan(start: string, end: string): string {
  if (start === end) return formatDay(start, true);
  return new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' })
    .formatRange(day(start), day(end));
}

/** Whole days from today to the date; negative in the past. */
export function daysUntil(iso: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((day(iso).getTime() - today.getTime()) / 86_400_000);
}

/** "heute", "morgen", "in 5 Tagen", "vor 3 Tagen". */
export function relativeDay(iso: string): string {
  return new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto' }).format(daysUntil(iso), 'day');
}
