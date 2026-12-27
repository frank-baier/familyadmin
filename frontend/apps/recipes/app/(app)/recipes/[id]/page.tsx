'use client';

import { useState, useEffect, useLayoutEffect, use } from 'react';
import { useRouter } from 'next/navigation';
import { ErrorNote, HeadAction, LoadingRows, Page } from '@familyadmin/shared/design/Page';
import { Banner, Button, SectionHead, TextAction, confirmSheet } from '@familyadmin/shared/foundation/Design';
import { toast } from '@familyadmin/shared/foundation/toast';
import { CookSessionBar } from '@/components/recipes/CookSessionBar';
import { CookingHistory } from '@/components/recipes/CookingHistory';
import { RatingButton } from '@/components/recipes/RatingButton';
import { RecipeBody } from '@/components/recipes/RecipeBody';
import { RecipePhoto } from '@/components/recipes/RecipePhoto';
import {
  addWithCompanions, finishJump, recipeCache, removeFromCookSession, useCookSession,
} from '@/lib/cook-session';
import { recipeFacts } from '@/lib/ingredient-groups';
import { getRecipe, deleteRecipe, updateRecipeRating, enableRecipeSharing, disableRecipeSharing } from '@/lib/recipes';
import type { Recipe } from '@/lib/recipes';

const BACK = { label: 'Rezepte', href: '/recipes' };

interface PageProps {
  params: Promise<{ id: string }>;
}

export default function RecipeDetailPage({ params }: PageProps) {
  const { id } = use(params);
  return (
    <>
      <RecipeDetail key={id} id={id} />
      <CookSessionBar currentId={id} />
    </>
  );
}

function RecipeDetail({ id }: { id: string }) {
  const router = useRouter();
  const inCookSession = useCookSession().some((e) => e.id === id);

  const [recipe, setRecipe] = useState<Recipe | null>(() => recipeCache.get(id) ?? null);
  const [loading, setLoading] = useState(!recipe);
  const [error, setError] = useState<string | null>(null);
  const [shareBusy, setShareBusy] = useState(false);

  useEffect(() => {
    getRecipe(id)
      .then((r) => {
        recipeCache.set(id, r);
        setRecipe(r);
      })
      .catch(() => {
        // Keep showing the cached recipe if only the refresh failed (e.g. Wi-Fi gap while cooking)
        if (!recipeCache.has(id)) setError('Rezept nicht gefunden oder kein Zugriff.');
      })
      .finally(() => setLoading(false));
  }, [id]);

  // Opened via the cook session bar: continue where the user left off in this recipe
  useLayoutEffect(() => {
    if (!loading) finishJump(id);
  }, [id, loading]);

  async function handleRatingChange(newRating: number | null) {
    if (!recipe) return;
    const previous = recipe.rating;
    setRecipe({ ...recipe, rating: newRating });
    try {
      const updated = await updateRecipeRating(recipe.id, newRating);
      setRecipe(updated);
    } catch {
      setRecipe({ ...recipe, rating: previous });
      toast('Bewertung konnte nicht gespeichert werden.');
    }
  }

  function shareUrl(token: string): string {
    return `${window.location.origin}/share/recipes/${token}`;
  }

  async function handleShare() {
    if (!recipe || shareBusy) return;
    setShareBusy(true);
    try {
      const shared = recipe.shareToken ? recipe : await enableRecipeSharing(recipe.id);
      setRecipe(shared);
      const url = shareUrl(shared.shareToken!);
      // Native share sheet on mobile (→ WhatsApp etc.), clipboard fallback on desktop
      if (navigator.share) {
        await navigator.share({ title: shared.title, url }).catch(() => {});
      } else {
        await navigator.clipboard.writeText(url);
        toast('Link kopiert');
      }
    } catch {
      toast('Teilen fehlgeschlagen.');
    } finally {
      setShareBusy(false);
    }
  }

  async function handleRevokeShare() {
    if (!recipe || shareBusy) return;
    setShareBusy(true);
    try {
      setRecipe(await disableRecipeSharing(recipe.id));
    } catch {
      toast('Link konnte nicht widerrufen werden.');
    } finally {
      setShareBusy(false);
    }
  }

  async function handleDelete() {
    if (!recipe || !(await confirmSheet({ title: `„${recipe.title}“ löschen?`, confirm: 'Löschen', danger: true }))) return;
    try {
      await deleteRecipe(recipe.id);
      recipeCache.delete(recipe.id);
      removeFromCookSession([recipe.id]);
      router.push('/recipes');
    } catch {
      toast('Rezept konnte nicht gelöscht werden.');
    }
  }

  if (!recipe) {
    return <Page title="Rezept" back={BACK}>{loading ? <LoadingRows /> : <ErrorNote>{error ?? 'Rezept nicht gefunden.'}</ErrorNote>}</Page>;
  }

  return (
    <Page title={recipe.title} barTitle="Rezept" back={BACK} subtitle={recipeFacts(recipe)}
      actions={(
        <>
          <HeadAction label="Teilen" icon="share" busy={shareBusy} onClick={handleShare} />
          <HeadAction label="Bearbeiten" icon="pencil" onClick={() => router.push(`/recipes/${recipe.id}/edit`)} />
        </>
      )}>
      {recipe.photoUrl && <div className="fa-photo"><RecipePhoto url={recipe.photoUrl} sizes="(max-width: 899px) 100vw, 900px" priority /></div>}
      <div className="fa-line fa-line--wrap">
        <RatingButton title={recipe.title} rating={recipe.rating} onChange={handleRatingChange} />
        <Button icon={inCookSession ? 'check' : 'chefHat'} aria-pressed={inCookSession}
          onClick={() => (inCookSession ? removeFromCookSession([recipe.id]) : addWithCompanions({ id: recipe.id, title: recipe.title }))}>
          {inCookSession ? 'In der Kochsession' : 'Kochen'}
        </Button>
      </div>
      {recipe.shareToken && (
        <Banner action={<TextAction onClick={handleRevokeShare}>Link widerrufen</TextAction>}>
          Öffentlicher Link aktiv. Wer ihn hat, kann das Rezept sehen.
        </Banner>
      )}
      {recipe.description && <p className="fa-pre">{recipe.description}</p>}
      {recipe.notes && (
        <section>
          <SectionHead title="Notizen" />
          <p className="fa-pre">{recipe.notes}</p>
        </section>
      )}
      <RecipeBody ingredients={recipe.ingredients} steps={recipe.steps} />
      <CookingHistory recipeId={recipe.id} cooking={inCookSession} />
      <div className="fa-line fa-end">
        <p className="fa-quiet">Angelegt von {recipe.createdBy.name}</p>
        <Button variant="danger" size="compact" icon="trash" onClick={handleDelete}>Löschen</Button>
      </div>
    </Page>
  );
}
