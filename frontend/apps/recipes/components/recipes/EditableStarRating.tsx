'use client';

import { useState } from 'react';

interface EditableStarRatingProps {
  rating: number | null;
  onChange: (rating: number | null) => void | Promise<void>;
  size?: 'sm' | 'md';
  disabled?: boolean;
}

/** Interactive 5-star rating widget. Click a star to set the rating; click the active star again to clear it. */
export function EditableStarRating({ rating, onChange, size = 'sm', disabled = false }: EditableStarRatingProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const display = hovered ?? rating ?? 0;

  async function handleClick(e: React.MouseEvent, star: number) {
    e.preventDefault();
    e.stopPropagation();
    if (disabled || saving) return;
    const nextRating = rating === star ? null : star;
    setSaving(true);
    try {
      await onChange(nextRating);
    } finally {
      setSaving(false);
    }
  }

  return (
    <span className={`fa-stars fa-stars--${size}`} onClick={(e) => e.stopPropagation()} role="radiogroup" aria-label="Bewertung">
      {[1, 2, 3, 4, 5].map((star) => (
        <button key={star} type="button" role="radio" aria-checked={rating === star} aria-label={`${star} Stern${star !== 1 ? 'e' : ''}`}
          disabled={disabled || saving} data-on={star <= display || undefined}
          onClick={(e) => handleClick(e, star)} onMouseEnter={() => setHovered(star)} onMouseLeave={() => setHovered(null)}>
          <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
            <path d="M10 1.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.6 7.7l5.8-.8L10 1.6z" />
          </svg>
        </button>
      ))}
    </span>
  );
}
