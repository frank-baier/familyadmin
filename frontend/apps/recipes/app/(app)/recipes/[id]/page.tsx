'use client';

/**
 * Recipe detail page — /recipes/[id]
 * Shows: photo header, metadata (time, servings), ingredients list, numbered steps.
 * Edit and Delete buttons shown (creator or admin only — currently always shown, auth check can be added).
 */

import { useState, useEffect, useLayoutEffect, use } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { getRecipe, deleteRecipe, updateRecipeRating, enableRecipeSharing, disableRecipeSharing } from '@/lib/recipes';
import type { Recipe } from '@/lib/recipes';
import { EditableStarRating } from '@/components/recipes/EditableStarRating';
import { CookSessionBar } from '@/components/recipes/CookSessionBar';
import { groupIngredients } from '@/lib/ingredient-groups';
import {
  addToCookSession, finishJump, recipeCache, removeFromCookSession, useCookSession,
} from '@/lib/cook-session';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatTime(minutes: number | null): string | null {
  if (!minutes) return null;
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function getInitials(name: string): string {
  return name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2);
}

function formatAmount(amount: number | null, unit: string): string {
  if (amount == null) return unit || '';
  const amtStr = Number.isInteger(amount) ? String(amount) : amount.toFixed(1).replace(/\.0$/, '');
  return unit ? `${amtStr} ${unit}` : amtStr;
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function RecipeDetailSkeleton() {
  return (
    <div className="max-w-3xl mx-auto animate-pulse">
      <div className="h-4 w-24 bg-slate-100 rounded mb-8" />
      <div className="aspect-[16/7] bg-slate-100 rounded-2xl mb-6" />
      <div className="space-y-3">
        <div className="h-7 w-2/3 bg-slate-100 rounded" />
        <div className="flex gap-4">
          <div className="h-5 w-20 bg-slate-100 rounded-full" />
          <div className="h-5 w-20 bg-slate-100 rounded-full" />
          <div className="h-5 w-16 bg-slate-100 rounded-full" />
        </div>
        <div className="h-4 w-full bg-slate-50 rounded mt-2" />
        <div className="h-4 w-5/6 bg-slate-50 rounded" />
      </div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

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
  const [deleting, setDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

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
        setShareCopied(true);
        setTimeout(() => setShareCopied(false), 2000);
      }
    } catch {
      console.error('Failed to share recipe');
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
      console.error('Failed to revoke share link');
    } finally {
      setShareBusy(false);
    }
  }

  async function handleDelete() {
    if (!recipe || deleting) return;
    setDeleting(true);
    try {
      await deleteRecipe(recipe.id);
      recipeCache.delete(recipe.id);
      removeFromCookSession([recipe.id]);
      router.push('/recipes');
    } catch {
      console.error('Failed to delete recipe');
      setDeleting(false);
      setShowDeleteConfirm(false);
    }
  }

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto">
        <RecipeDetailSkeleton />
      </div>
    );
  }

  if (error || !recipe) {
    return (
      <div className="max-w-3xl mx-auto">
        <Link
          href="/recipes"
          className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900
                     transition-colors mb-8 focus:outline-none focus:ring-2 focus:ring-indigo-500 rounded"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
          </svg>
          Zurück zu Rezepten
        </Link>
        <div className="rounded-xl bg-red-50 border border-red-200 px-5 py-4 text-red-700 text-sm">
          {error ?? 'Rezept nicht gefunden.'}
        </div>
      </div>
    );
  }

  const sortedIngredients = [...recipe.ingredients].sort((a, b) => a.position - b.position);
  const sortedSteps = [...recipe.steps].sort((a, b) => a.position - b.position);
  const totalMinutes = (recipe.prepMinutes ?? 0) + (recipe.cookMinutes ?? 0);

  return (
    <div className="max-w-3xl mx-auto">
      {/* Back link */}
      <Link
        href="/recipes"
        className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900
                   transition-colors mb-6 focus:outline-none focus:ring-2 focus:ring-indigo-500 rounded"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
        </svg>
        Zurück zu Rezepten
      </Link>

      {/* Photo header */}
      <div className="relative w-full aspect-[16/7] rounded-2xl overflow-hidden bg-slate-100 mb-6">
        {recipe.photoUrl ? (
          <Image
            src={recipe.photoUrl}
            alt={recipe.title}
            fill unoptimized
            className="object-cover"
            priority
            sizes="(max-width: 768px) 100vw, 768px"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-slate-100">
            <span className="text-6xl select-none" aria-label="Recipe placeholder">🍴</span>
          </div>
        )}
      </div>

      {/* Main card */}
      <div className="glass rounded-3xl overflow-hidden">
        {/* Header */}
        <div className="px-6 pt-6 pb-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4">
            <h1 className="text-xl font-bold text-slate-900 leading-snug tracking-tight">
              {recipe.title}
            </h1>

            <div className="shrink-0 flex flex-wrap items-center gap-2">
            {/* Cook session toggle */}
            <button
              onClick={() => inCookSession
                ? removeFromCookSession([recipe.id])
                : addToCookSession([{ id: recipe.id, title: recipe.title }])}
              aria-pressed={inCookSession}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border
                         focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all duration-150
                         ${inCookSession
                           ? 'text-white bg-stone-900 border-stone-900'
                           : 'text-slate-500 border-slate-200 hover:border-slate-300 hover:text-slate-700'}`}
            >
              {inCookSession ? '✓ In Kochsession' : '+ Kochsession'}
            </button>

            {/* Share button */}
            <button
              onClick={handleShare}
              disabled={shareBusy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium
                         text-slate-500 border border-slate-200 hover:border-slate-300 hover:text-slate-700
                         disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-indigo-500
                         transition-all duration-150"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M7.217 10.907a2.25 2.25 0 100 2.186m0-2.186c.18.324.283.696.283 1.093s-.103.77-.283 1.093m0-2.186l9.566-5.314m-9.566 7.5l9.566 5.314m0 0a2.25 2.25 0 103.935 2.186 2.25 2.25 0 00-3.935-2.186zm0-12.814a2.25 2.25 0 103.933-2.185 2.25 2.25 0 00-3.933 2.185z" />
              </svg>
              {shareCopied ? 'Link kopiert' : 'Teilen'}
            </button>

            {/* Edit button */}
            <Link
              href={`/recipes/${recipe.id}/edit`}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium
                         text-slate-500 border border-slate-200 hover:border-slate-300 hover:text-slate-700
                         focus:outline-none focus:ring-2 focus:ring-indigo-500
                         transition-all duration-150"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125" />
              </svg>
              Bearbeiten
            </Link>
            </div>
          </div>

          {recipe.shareToken && (
            <div className="flex items-center gap-2 mt-3 text-xs text-slate-500">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
              <span>Öffentlicher Link aktiv – jeder mit dem Link kann das Rezept sehen.</span>
              <button
                onClick={handleRevokeShare}
                disabled={shareBusy}
                className="ml-auto shrink-0 text-red-500 hover:text-red-700 disabled:opacity-60
                           focus:outline-none focus:ring-2 focus:ring-red-400 rounded"
              >
                Link widerrufen
              </button>
            </div>
          )}

          {/* Metadata row */}
          <div className="flex flex-wrap items-center gap-3 mt-3">
            {recipe.prepMinutes != null && (
              <div className="inline-flex items-center gap-1.5 text-sm text-slate-500">
                <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span>Vorbereitung: <strong className="text-slate-700">{formatTime(recipe.prepMinutes)}</strong></span>
              </div>
            )}
            {recipe.cookMinutes != null && (
              <div className="inline-flex items-center gap-1.5 text-sm text-slate-500">
                <svg className="w-4 h-4 text-orange-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M15.362 5.214A8.252 8.252 0 0112 21 8.25 8.25 0 016.038 7.047 8.287 8.287 0 009 9.601a8.983 8.983 0 013.361-6.867 8.21 8.21 0 003 2.48z" />
                </svg>
                <span>Kochen: <strong className="text-slate-700">{formatTime(recipe.cookMinutes)}</strong></span>
              </div>
            )}
            {totalMinutes > 0 && recipe.prepMinutes != null && recipe.cookMinutes != null && (
              <div className="inline-flex items-center gap-1.5 text-sm text-slate-500">
                <span className="text-slate-400">Gesamt:</span>
                <strong className="text-slate-700">{formatTime(totalMinutes)}</strong>
              </div>
            )}
            {recipe.servings != null && (
              <div className="inline-flex items-center gap-1.5 text-sm text-slate-500">
                <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
                </svg>
                <span>Portionen: <strong className="text-slate-700">{recipe.servings}</strong></span>
              </div>
            )}

            {/* Rating */}
            <EditableStarRating rating={recipe.rating} onChange={handleRatingChange} size="md" />

            {/* Creator */}
            <div className="inline-flex items-center gap-1.5 ml-auto">
              <div
                className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-[10px] font-bold"
                title={`Erstellt von ${recipe.createdBy.name}`}
                aria-label={`Erstellt von ${recipe.createdBy.name}`}
              >
                {getInitials(recipe.createdBy.name)}
              </div>
              <span className="text-xs text-slate-400">{recipe.createdBy.name}</span>
            </div>
          </div>
        </div>

        {/* Description */}
        {recipe.description && (
          <>
            <div className="hairline mx-4" />
            <div className="px-6 py-4">
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                {recipe.description}
              </p>
            </div>
          </>
        )}

        {/* Notes */}
        {recipe.notes && (
          <>
            <div className="hairline mx-4" />
            <div className="px-6 py-5">
              <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-widest mb-3">Notizen</h2>
              <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-wrap">{recipe.notes}</p>
            </div>
          </>
        )}

        {/* Ingredients */}
        {sortedIngredients.length > 0 && (
          <>
            <div className="hairline mx-4" />
            <div className="px-6 py-5">
              <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-widest mb-4">
                Zutaten
                <span className="ml-2 font-normal normal-case tracking-normal text-slate-400">
                  ({sortedIngredients.length})
                </span>
              </h2>
              <div className="space-y-5">
                {groupIngredients(sortedIngredients).map((group, gi) => (
                  <div key={gi}>
                    {group.section && (
                      <h3 className="text-sm font-semibold text-slate-700 mb-2">{group.section}</h3>
                    )}
                    <ul className="space-y-2" aria-label={group.section ?? 'Zutatenliste'}>
                      {group.items.map((ing) => (
                        <li key={ing.id} className="flex items-center gap-3">
                          <span className="w-1.5 h-1.5 rounded-full bg-indigo-300 shrink-0" aria-hidden="true" />
                          <span className="text-sm text-slate-500 w-24 shrink-0 text-right">
                            {ing.amount != null || ing.unit
                              ? formatAmount(ing.amount, ing.unit)
                              : ''}
                          </span>
                          <span className="text-sm text-slate-800 font-medium">{ing.name}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {/* Steps */}
        {sortedSteps.length > 0 && (
          <>
            <div className="hairline mx-4" />
            <div className="px-6 py-5">
              <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-widest mb-4">
                Zubereitung
                <span className="ml-2 font-normal normal-case tracking-normal text-slate-400">
                  ({sortedSteps.length} Schritt{sortedSteps.length !== 1 ? 'e' : ''})
                </span>
              </h2>
              <ol className="space-y-4" aria-label="Zubereitungsschritte">
                {sortedSteps.map((step) => (
                  <li key={step.id} className="flex items-start gap-4">
                    <div
                      className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center
                                 text-xs font-bold shrink-0 mt-0.5"
                      aria-hidden="true"
                    >
                      {step.position + 1}
                    </div>
                    <p className="text-sm text-slate-700 leading-relaxed flex-1">
                      {step.text}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          </>
        )}

        {/* Footer: delete */}
        <div className="hairline mx-4" /><div className="px-6 py-4 flex justify-end">
          {showDeleteConfirm ? (
            <div className="flex items-center gap-3">
              <span className="text-sm text-slate-600">Dieses Rezept löschen?</span>
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-800
                           border border-slate-200 rounded-lg
                           focus:outline-none focus:ring-2 focus:ring-slate-400
                           transition-all duration-150"
              >
                Abbrechen
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold
                           text-white bg-red-600 hover:bg-red-700 rounded-lg
                           disabled:opacity-60 disabled:cursor-not-allowed
                           focus:outline-none focus:ring-2 focus:ring-red-500
                           transition-all duration-150"
              >
                {deleting ? 'Wird gelöscht…' : 'Ja, löschen'}
              </button>
            </div>
          ) : (
            <button
              onClick={() => setShowDeleteConfirm(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium
                         text-red-500 hover:text-red-700 hover:bg-red-50
                         border border-transparent hover:border-red-200
                         focus:outline-none focus:ring-2 focus:ring-red-400
                         transition-all duration-150"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
              </svg>
              Rezept löschen
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
