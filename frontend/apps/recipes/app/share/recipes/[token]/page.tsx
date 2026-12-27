/**
 * Public recipe page — /share/recipes/[token]
 * Reachable without login (see PUBLIC_PATHS in proxy.ts). Server-rendered so that
 * WhatsApp & co. can build a link preview from the Open Graph tags.
 */

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getSharedRecipe } from '@/lib/recipes-public';
import { RecipeBody } from '@/components/recipes/RecipeBody';
import { recipeFacts } from '@/lib/ingredient-groups';

interface PageProps {
  params: Promise<{ token: string }>;
}

const SITE_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080';

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { token } = await params;
  const recipe = await getSharedRecipe(token);
  const base: Metadata = {
    robots: { index: false, follow: false },
    // Don't leak the token to external sites linked from the recipe (e.g. sourceUrl)
    referrer: 'no-referrer',
  };
  if (!recipe) return { ...base, title: 'Rezept nicht gefunden' };

  const description = recipe.description?.slice(0, 200) ?? 'Ein Rezept aus der Familienküche';
  return {
    ...base,
    metadataBase: new URL(SITE_URL),
    title: recipe.title,
    description,
    openGraph: {
      title: recipe.title,
      description,
      type: 'article',
      ...(recipe.photoUrl ? { images: [{ url: recipe.photoUrl }] } : {}),
    },
  };
}

export default async function SharedRecipePage({ params }: PageProps) {
  const { token } = await params;
  const recipe = await getSharedRecipe(token);
  if (!recipe) notFound();

  const facts = recipeFacts(recipe);

  return (
    <main className="fa-public">
      {recipe.photoUrl && (
        <div className="fa-photo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="fa-cover" src={recipe.photoUrl} alt="" />
        </div>
      )}
      <header className="fa-lines">
        <h1>{recipe.title}</h1>
        {facts && <p className="ds-muted">{facts}</p>}
      </header>
      {recipe.description && <p className="fa-pre">{recipe.description}</p>}
      <RecipeBody ingredients={recipe.ingredients} steps={recipe.steps} />
      {(recipe.source || recipe.sourceUrl) && (
        <footer className="fa-quiet">
          Quelle:{' '}
          {recipe.sourceUrl
            ? <a className="fa-link" href={recipe.sourceUrl} target="_blank" rel="noopener noreferrer">{recipe.source || recipe.sourceUrl}</a>
            : recipe.source}
        </footer>
      )}
    </main>
  );
}
