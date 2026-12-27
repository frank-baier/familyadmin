'use client';

import { useState, useEffect, use } from 'react';
import { ErrorNote, LoadingRows, Page } from '@familyadmin/shared/design/Page';
import { RecipeForm } from '@/components/recipes/RecipeForm';
import { getRecipe } from '@/lib/recipes';
import type { Recipe } from '@/lib/recipes';

export default function EditRecipePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    getRecipe(id).then(setRecipe).catch(() => setFailed(true));
  }, [id]);

  return (
    <Page narrow title="Rezept bearbeiten" back={{ label: recipe?.title ?? 'Rezept', href: `/recipes/${id}` }}>
      {failed ? <ErrorNote>Rezept nicht gefunden oder kein Zugriff.</ErrorNote>
        : recipe ? <RecipeForm initialData={recipe} redirectTo={`/recipes/${id}`} /> : <LoadingRows />}
    </Page>
  );
}
