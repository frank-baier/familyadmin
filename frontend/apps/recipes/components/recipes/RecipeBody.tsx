'use client';

import { SectionHead } from '@familyadmin/shared/foundation/Design';
import { formatAmount, groupIngredients } from '@/lib/ingredient-groups';

interface Ingredient { name: string; amount: number | null; unit: string; position: number; section: string | null }

/** Ingredients beside the steps, in the app and on the public share page. */
export function RecipeBody({ ingredients, steps }: { ingredients: Ingredient[]; steps: { text: string; position: number }[] }) {
  const byPosition = (a: { position: number }, b: { position: number }) => a.position - b.position;
  const both = ingredients.length > 0 && steps.length > 0;
  return (
    <div className="fa-recipe" data-both={both || undefined}>
      {ingredients.length > 0 && (
        <section>
          <SectionHead title="Zutaten" count={ingredients.length} />
          <div className="fa-card fa-ingredients">
            {groupIngredients([...ingredients].sort(byPosition)).map((group, i) => (
              <div key={i}>
                {group.section && <h3>{group.section}</h3>}
                <ul aria-label={group.section ?? 'Zutaten'}>
                  {group.items.map((ing, k) => (
                    <li key={k}><span>{formatAmount(ing.amount, ing.unit)}</span><span>{ing.name}</span></li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}
      {steps.length > 0 && (
        <section>
          <SectionHead title="Zubereitung" />
          <ol className="fa-card fa-method">
            {[...steps].sort(byPosition).map((s, i) => <li key={i}><p className="fa-pre">{s.text}</p></li>)}
          </ol>
        </section>
      )}
    </div>
  );
}
