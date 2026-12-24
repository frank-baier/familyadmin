'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { getRecipe } from '@/lib/recipes';
import {
  endCookSession, recipeCache, removeFromCookSession, startJump, useCookSession,
} from '@/lib/cook-session';

/** Fixed bar at the bottom to jump between the recipes of the cook session. */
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
    <>
      {/* Keeps the end of the page reachable above the fixed bar */}
      <div className="h-32" aria-hidden="true" />
      <nav
        aria-label="Kochsession"
        className="fixed bottom-0 inset-x-0 z-40 px-3 pb-safe pointer-events-none"
      >
        <div className="glass rounded-2xl shadow-lg max-w-3xl mx-auto px-3 py-2 pointer-events-auto">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold text-stone-500">
              Kochsession ({session.length})
            </span>
            <button
              type="button"
              onClick={endCookSession}
              className="text-xs text-stone-500 hover:text-stone-900 px-2 py-1 rounded-lg
                         focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
            >
              Beenden
            </button>
          </div>
          <ul className="relative flex gap-2 overflow-x-auto">
            {session.map((entry) => {
              const active = entry.id === currentId;
              return (
                <li
                  key={entry.id}
                  ref={active ? activeRef : undefined}
                  className={`flex items-center shrink-0 rounded-xl border ${
                    active
                      ? 'bg-stone-900 border-stone-900 text-white'
                      : 'bg-white border-stone-200 text-stone-700'
                  }`}
                >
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
                    className="block max-w-[11rem] truncate pl-3 py-2.5 text-sm font-medium rounded-l-xl
                               focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                  >
                    {entry.title}
                  </Link>
                  <button
                    type="button"
                    onClick={() => removeFromCookSession([entry.id])}
                    aria-label={`${entry.title} aus der Kochsession entfernen`}
                    className="px-2.5 py-2.5 text-sm opacity-60 hover:opacity-100 rounded-r-xl
                               focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                  >
                    ✕
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </nav>
    </>
  );
}
