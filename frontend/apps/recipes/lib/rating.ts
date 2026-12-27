/** Ratings go from 1.0 to 5.0 in tenths; null = not rated. */

export const formatRating = (rating: number) => rating.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** The choices of the rating filter: a range of ratings, or the unrated ones. */
export const RATING_FILTERS = [
  { value: 'none', label: 'Unbewertet' },
  { value: '4-5', label: '4,0 bis 5,0' },
  { value: '3-3.9', label: '3,0 bis 3,9' },
  { value: '2-2.9', label: '2,0 bis 2,9' },
  { value: '1-1.9', label: '1,0 bis 1,9' },
  { value: '3-5', label: 'ab 3,0' },
  { value: '2-5', label: 'ab 2,0' },
];

/** `filter` is a value of RATING_FILTERS, or '' for all recipes. */
export function matchesRating(rating: number | null, filter: string): boolean {
  if (!filter) return true;
  if (filter === 'none' || rating == null) return filter === 'none' && rating == null;
  const [from, to] = filter.split('-').map(Number);
  return rating >= from && rating <= to;
}
