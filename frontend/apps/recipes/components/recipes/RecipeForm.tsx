'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ErrorNote, useSubmit } from '@familyadmin/shared/design/Page';
import { Button, ButtonRow, Field, FieldRow, NumberField, SectionHead, TextArea } from '@familyadmin/shared/foundation/Design';
import { FileButton } from '@familyadmin/shared/foundation/DesignFile';
import { toast } from '@familyadmin/shared/foundation/toast';
import { IngredientEditor, ingredientRowsToRequest, ingredientToRow } from './IngredientEditor';
import type { IngredientRow } from './IngredientEditor';
import { StepEditor } from './StepEditor';
import { createRecipe, updateRecipe, uploadPhoto } from '@/lib/recipes';
import type { Recipe, RecipeRequest } from '@/lib/recipes';

export function RecipeForm({ initialData, redirectTo }: { initialData?: Recipe | null; redirectTo?: string }) {
  const router = useRouter();
  const [title, setTitle] = useState(initialData?.title ?? '');
  const [description, setDescription] = useState(initialData?.description ?? '');
  const [servings, setServings] = useState(initialData?.servings ?? null);
  const [prepMinutes, setPrepMinutes] = useState(initialData?.prepMinutes ?? null);
  const [cookMinutes, setCookMinutes] = useState(initialData?.cookMinutes ?? null);
  const [tried, setTried] = useState(false);
  const [ingredients, setIngredients] = useState<IngredientRow[]>(
    initialData?.ingredients
      ? [...initialData.ingredients]
          .sort((a, b) => a.position - b.position)
          .map(ingredientToRow)
      : [],
  );
  const [steps, setSteps] = useState<string[]>(
    initialData?.steps
      ? [...initialData.steps]
          .sort((a, b) => a.position - b.position)
          .map((s) => s.text)
      : [],
  );

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(initialData?.photoUrl ?? null);

  function choosePhoto([file]: File[]) {
    setPhotoFile(file);
    const reader = new FileReader();
    reader.onload = () => setPhotoPreview(reader.result as string);
    reader.readAsDataURL(file);
  }

  const { error, busy, submit } = useSubmit(async () => {
    setTried(true);
    if (!title.trim() || (servings !== null && servings < 1)) return;
    const data: RecipeRequest = {
      title: title.trim(),
      description: description.trim() || undefined,
      servings: servings ?? undefined,
      prepMinutes: prepMinutes ?? undefined,
      cookMinutes: cookMinutes ?? undefined,
      // Not editable here, but PUT replaces all fields
      ...(initialData && {
        totalMinutes: initialData.totalMinutes ?? undefined,
        source: initialData.source ?? undefined,
        sourceUrl: initialData.sourceUrl ?? undefined,
        rating: initialData.rating ?? undefined,
        difficulty: initialData.difficulty ?? undefined,
        notes: initialData.notes ?? undefined,
        nutritionalInfo: initialData.nutritionalInfo ?? undefined,
        categories: initialData.categories ?? undefined,
      }),
      ingredients: ingredientRowsToRequest(ingredients),
      steps: steps.filter((s) => s.trim()).map((s, i) => ({ position: i, text: s.trim() })),
    };
    const recipe = initialData ? await updateRecipe(initialData.id, data) : await createRecipe(data);
    if (photoFile) await uploadPhoto(recipe.id, photoFile).catch(() => toast('Rezept gespeichert, aber das Foto nicht.'));
    router.push(redirectTo ?? `/recipes/${recipe.id}`);
  });

  return (
    <form onSubmit={submit} noValidate className="ds-stack">
      {error && <ErrorNote>{error}</ErrorNote>}
      <Field label="Titel" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus={!initialData} placeholder="z. B. Omas Spaghetti"
        error={tried && !title.trim() ? 'Bitte einen Titel eingeben.' : undefined} />
      <TextArea label="Beschreibung (optional)" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
      <NumberField label="Portionen" value={servings} onChange={setServings} locale="de-DE"
        error={servings !== null && servings < 1 ? 'Mindestens eine Portion.' : undefined} />
      <FieldRow>
        <NumberField label="Vorbereitung" unit="Min." value={prepMinutes} onChange={setPrepMinutes} locale="de-DE" />
        <NumberField label="Kochen" unit="Min." value={cookMinutes} onChange={setCookMinutes} locale="de-DE" />
      </FieldRow>
      <div className="fa-lines">
        {photoPreview && (
          <div className="fa-photo fa-photo--small">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="fa-cover" src={photoPreview} alt="Foto des Rezepts" />
          </div>
        )}
        <FileButton size="compact" icon="upload" accept="image/*" onFiles={choosePhoto}>{photoPreview ? 'Foto ändern' : 'Foto hinzufügen'}</FileButton>
      </div>
      <section>
        <SectionHead title="Zutaten" count={ingredients.filter((i) => i.name.trim()).length || undefined} />
        <IngredientEditor items={ingredients} onChange={setIngredients} />
      </section>
      <section>
        <SectionHead title="Zubereitung" />
        <StepEditor steps={steps} onChange={setSteps} />
      </section>
      <ButtonRow>
        <Button onClick={() => router.push(redirectTo ?? '/recipes')}>Abbrechen</Button>
        <Button variant="primary" type="submit" busy={busy}>Speichern</Button>
      </ButtonRow>
    </form>
  );
}
