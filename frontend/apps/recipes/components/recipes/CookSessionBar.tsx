'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { IconButton, TextAction } from '@familyadmin/shared/foundation/Design';
import { PageFooter } from '@familyadmin/shared/foundation/DesignShell';
import { getRecipe } from '@/lib/recipes';
import {
  endCookSession, recipeCache, removeFromCookSession, startJump, useCookSession,
} from '@/lib/cook-session';

/** Bar at the bottom to jump between the recipes of the cook session. */
export function CookSessionBar({ currentId }: { currentId?: string }) {
  const session = useCookSession();
  const activeRef = useRef<HTMLLIElement>(null);

  // Load the other recipes ahead of time so the first jump is instant too
  useEffect(() => {
    for (const { id } of session) {
      if (id === currentId || recipeCache.has(id)) continue;
      getRecipe(id).then((r) => recipeCache.set(id, r)).catch(() => {});
    }
  }, [session, currentId]);

  // Keep the current recipe visible when the bar scrolls sideways
  useEffect(() => {
    const item = activeRef.current;
    const list = item?.parentElement;
    if (item && list) list.scrollLeft = item.offsetLeft - (list.clientWidth - item.clientWidth) / 2;
  }, [currentId, session.length]);

  if (session.length === 0) return null;

  return (
    <PageFooter>
      <nav aria-label="Kochsession" className="fa-session">
        <div className="fa-line">
          <p className="fa-quiet">Kochsession, {session.length} {session.length === 1 ? 'Rezept' : 'Rezepte'}</p>
          <TextAction onClick={endCookSession}>Beenden</TextAction>
        </div>
        <ul>
          {session.map((entry) => {
            const active = entry.id === currentId;
            return (
              <li key={entry.id} ref={active ? activeRef : undefined} data-active={active || undefined}>
                <Link
                  href={`/recipes/${entry.id}`}
                  // Switching replaces the entry: "back" leads to the list, not through every jump
                  replace={currentId !== undefined}
                  scroll={false}
                  aria-current={active ? 'page' : undefined}
                  onClick={(e) => {
                    if (active) e.preventDefault();
                    else if (!e.metaKey && !e.ctrlKey && !e.shiftKey) startJump(entry.id, currentId);
                  }}
                >
                  {entry.title}
                </Link>
                <IconButton label={`${entry.title} aus der Kochsession entfernen`} icon="x" onClick={() => removeFromCookSession([entry.id])} />
              </li>
            );
          })}
        </ul>
      </nav>
    </PageFooter>
  );
}
