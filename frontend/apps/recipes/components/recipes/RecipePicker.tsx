'use client';

import { useState } from 'react';
import { LoadingRows } from '@familyadmin/shared/design/Page';
import { EmptyState, Group, Row, Search, Sheet } from '@familyadmin/shared/foundation/Design';
import { RecipePhoto } from './RecipePhoto';
import type { RecipeSummary } from '@/lib/recipes-mealplan';

/** A sheet to choose one recipe. */
export function RecipePicker({ open, title, recipes, loading, onSelect, onClose }: {
  open: boolean; title: string; recipes: RecipeSummary[]; loading: boolean; onSelect: (recipe: RecipeSummary) => void; onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const found = q ? recipes.filter((r) => r.name.toLowerCase().includes(q)) : recipes;
  const close = () => { setQuery(''); onClose(); };

  return (
    <Sheet open={open} onClose={close} title={title} closeLabel="Schließen" tall>
      <div className="ds-stack">
        <Search value={query} onChange={setQuery} placeholder="Rezept suchen" clearLabel="Suche leeren" />
        {loading ? <LoadingRows /> : found.length === 0 ? <EmptyState icon="search" text="Kein Rezept gefunden." /> : (
          <Group label="Rezepte" long>
            {found.map((r) => (
              <Row key={r.id} title={r.name} wrap size="media" onClick={() => { setQuery(''); onSelect(r); }}
                lead={<span className="fa-thumb fa-thumb--photo"><RecipePhoto url={r.imageUrl} sizes="64px" /></span>} />
            ))}
          </Group>
        )}
      </div>
    </Sheet>
  );
}
