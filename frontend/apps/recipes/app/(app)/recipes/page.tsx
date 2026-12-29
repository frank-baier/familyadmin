'use client';

import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { appLink } from '@familyadmin/shared/design/links';
import { ErrorNote, HeadAction, LoadingRows, Page, useDesk } from '@familyadmin/shared/design/Page';
import { pageScroller } from '@familyadmin/shared/design/scroll';
import {
  ActionBar, Button, Chip, ChipRow, EmptyState, Group, MediaTile, Row, Search, SectionHead, Segment, Select, Table, TextAction, TileGrid, confirmSheet,
} from '@familyadmin/shared/foundation/Design';
import { PageFooter } from '@familyadmin/shared/foundation/DesignShell';
import { toast } from '@familyadmin/shared/foundation/toast';
import { useViewMode } from '@familyadmin/shared/use-view-mode';
import { useUser } from '@familyadmin/shared/user-context';
import { CookSessionBar } from '@/components/recipes/CookSessionBar';
import { ImportSheet } from '@/components/recipes/ImportSheet';
import { RatingButton } from '@/components/recipes/RatingButton';
import { RecipePhoto } from '@/components/recipes/RecipePhoto';
import { addToCookSession, removeFromCookSession, useCookSession } from '@/lib/cook-session';
import type { CookSessionEntry } from '@/lib/cook-session';
import { formatMinutes } from '@/lib/ingredient-groups';
import { RATING_FILTERS, formatRating, matchesRating } from '@/lib/rating';
import { deleteRecipe, getCompanions, getRecipes, searchRecipes, updateRecipeRating } from '@/lib/recipes';
import type { Recipe } from '@/lib/recipes';

// ─── Saved view (search survives detail → back, cleared when the app closes) ──

const VIEW_STORAGE_KEY = 'recipes:view';

interface SavedView {
  query: string;
  /** Missing in views saved by older versions. */
  rating?: string;
  selectedCategory: string;
  showAll: boolean;
  scrollY: number;
  /** Pages loaded so far; missing in views saved by older versions. */
  pages?: number;
}

function readSavedView(): SavedView | null {
  try {
    const raw = sessionStorage.getItem(VIEW_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SavedView) : null;
  } catch {
    return null;
  }
}

function writeSavedView(view: SavedView) {
  try {
    sessionStorage.setItem(VIEW_STORAGE_KEY, JSON.stringify(view));
  } catch {
    // storage unavailable (private mode) — search just isn't remembered
  }
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function RecipesPage() {
  const desk = useDesk();
  const { sessionReady } = useUser();
  const router = useRouter();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [nextPage, setNextPage] = useState(0);
  const [isSearchMode, setIsSearchMode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [showImport, setShowImport] = useState(false);
  // View & filter state
  const [viewMode, setViewMode] = useViewMode('recipes', 'table');
  const [rating, setRating] = useState(''); // a value of RATING_FILTERS, '' = all
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [showAll, setShowAll] = useState(false);

  // Multiselect state
  const [selectMode, setSelectMode] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  // Titles of selected recipes — a new search drops them from `recipes` while they stay selected
  const selectedTitlesRef = useRef(new Map<string, string>());
  // Recipes cooked together with the selected ones last time. Kept apart from selectedIds:
  // they are only preselected for cooking and must never be part of a bulk delete.
  const [companions, setCompanions] = useState<Map<string, CookSessionEntry[]>>(new Map());
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const companionLookups = useRef(new Map<string, Promise<CookSessionEntry[]>>());
  const cookSession = useCookSession();
  const suggestions = suggestedFor(selectedIds, companions);

  const hasFilters = rating !== '' || selectedCategory !== '';
  const idle = !query.trim() && !hasFilters && !showAll;

  // Load a page of recipes and optionally replace the current list
  const loadPage = useCallback(async (pageNum: number, replace: boolean, pages = 1) => {
    if (replace) { setLoading(true); setError(null); }
    else setLoadingMore(true);
    try {
      // Coming back to a long list fetches all its pages at once, or the scroll position is out of reach
      const loaded = await Promise.all(Array.from({ length: pages }, (_, i) => getRecipes(pageNum + i)));
      const data = loaded[loaded.length - 1];
      const content = loaded.flatMap((d) => d.content);
      setRecipes(prev => replace ? content : [...prev, ...content]);
      setNextPage(data.page + 1);
      setHasMore(data.hasNext);
      setIsSearchMode(false);
    } catch (err) {
      setError('Rezepte konnten nicht geladen werden. Bitte erneut versuchen.');
      console.error(err);
    } finally {
      if (replace) setLoading(false);
      else { loadsMoreRef.current = false; setLoadingMore(false); }
    }
  }, []);

  const runSearch = useCallback(async (trimmed: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await searchRecipes(trimmed);
      setRecipes(data);
      setHasMore(false);
      setIsSearchMode(true);
    } catch (err) {
      setError('Suche fehlgeschlagen. Bitte erneut versuchen.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load — restore the previous search/filters if we come back from a recipe
  const pendingScrollRef = useRef<number | null>(null);
  const restoredRef = useRef(false);
  const scrollYRef = useRef(0);
  useEffect(() => {
    if (!sessionReady) return;
    const saved = readSavedView();
    if (saved) {
      setQuery(saved.query);
      setRating(saved.rating ?? '');
      setSelectedCategory(saved.selectedCategory);
      setShowAll(saved.showAll);
      pendingScrollRef.current = saved.scrollY;
      scrollYRef.current = saved.scrollY;
    }
    restoredRef.current = true;
    const trimmed = saved?.query.trim();
    if (trimmed) runSearch(trimmed);
    else loadPage(0, true, Math.max(1, saved?.pages ?? 1));
  }, [sessionReady, loadPage, runSearch]);

  // Jump back to the previous scroll position once the restored list is rendered
  useEffect(() => {
    if (loading || pendingScrollRef.current == null) return;
    const y = pendingScrollRef.current;
    pendingScrollRef.current = null;
    requestAnimationFrame(() => { pageScroller().scrollTop = y; });
  }, [loading]);

  // Persist search, filters and scroll position for the back navigation
  const viewRef = useRef({ query, rating, selectedCategory, showAll, pages: nextPage });
  viewRef.current = { query, rating, selectedCategory, showAll, pages: nextPage };
  useEffect(() => {
    if (restoredRef.current) writeSavedView({ ...viewRef.current, scrollY: scrollYRef.current });
  }, [query, rating, selectedCategory, showAll]);
  useEffect(() => {
    const scroller = pageScroller();
    const onScroll = () => {
      // Ignore scroll events until the restored position has been applied
      if (pendingScrollRef.current == null) scrollYRef.current = scroller.scrollTop;
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      if (restoredRef.current) writeSavedView({ ...viewRef.current, scrollY: scrollYRef.current });
    };
  }, []);

  // Infinite scroll: stable observer that reads latest state via ref
  const loadMoreRef = useRef<(() => void) | null>(null);
  const loadsMoreRef = useRef(false); // set at once, unlike the state: two callers must not load the same page
  loadMoreRef.current = () => {
    if (hasMore && !loadingMore && !loading && !loadsMoreRef.current && !isSearchMode && !error) {
      loadsMoreRef.current = true;
      loadPage(nextPage, false);
    }
  };

  // Filters and "select all" are about all recipes, not just the pages loaded so far
  const needsAll = hasFilters || selectMode;
  useEffect(() => {
    if (needsAll && !loading && !loadingMore) loadMoreRef.current?.();
  }, [needsAll, loading, loadingMore, nextPage]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting && !idle) loadMoreRef.current?.(); },
      { root: document.getElementById('main-content'), rootMargin: '200px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loading, loadingMore, idle]); // a new observer reports at once, so an end still in view loads on

  // Debounced search
  function handleSearchChange(value: string) {
    setQuery(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      const trimmed = value.trim();
      if (trimmed) {
        runSearch(trimmed);
      } else {
        loadPage(0, true);
      }
    }, 300);
  }

  async function handleRatingChange(id: string, next: number | null) {
    const previous = recipes.find(r => r.id === id)?.rating ?? null;
    const show = (value: number | null) => setRecipes(prev => prev.map(r => r.id === id ? { ...r, rating: value } : r));
    show(next);
    try {
      await updateRecipeRating(id, next);
    } catch (err) {
      show(previous);
      toast('Bewertung konnte nicht gespeichert werden.');
      console.error(err);
    }
  }

  function suggestedFor(selected: Set<string>, known: Map<string, CookSessionEntry[]>): CookSessionEntry[] {
    const skip = new Set([...selected, ...dismissedIds, ...cookSession.map(e => e.id)]);
    const result = new Map<string, CookSessionEntry>();
    for (const id of selected) {
      for (const c of known.get(id) ?? []) if (!skip.has(c.id)) result.set(c.id, c);
    }
    return Array.from(result.values());
  }

  function toggleSelectMode() {
    setSelectMode(v => !v);
    setSelectedIds(new Set());
    setCompanions(new Map());
    setDismissedIds(new Set());
    companionLookups.current.clear();
  }

  function toggleSelectRecipe(id: string) {
    const title = recipes.find(r => r.id === id)?.title;
    if (title) selectedTitlesRef.current.set(id, title);
    if (!companionLookups.current.has(id)) {
      const lookup = getCompanions(id).catch(() => []);
      companionLookups.current.set(id, lookup);
      lookup.then(found => setCompanions(prev => new Map(prev).set(id, found)));
    }
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleStartCooking() {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    // The last tap's lookup may still be running
    const found = new Map<string, CookSessionEntry[]>();
    for (const id of ids) found.set(id, await (companionLookups.current.get(id) ?? []));
    addToCookSession([
      ...ids.map(id => ({ id, title: selectedTitlesRef.current.get(id) ?? 'Rezept' })),
      ...suggestedFor(selectedIds, found),
    ], dismissedIds.size > 0);
    router.push(`/recipes/${ids[0]}`);
  }

  async function handleBulkDelete() {
    const ids = Array.from(selectedIds);
    if (ids.length === 0 || !(await confirmSheet({
      title: ids.length === 1 ? `„${selectedTitlesRef.current.get(ids[0]) ?? 'Rezept'}“ löschen?` : `${ids.length} Rezepte löschen?`,
      text: `${ids.length === 1 ? '' : `${titleList(ids.map(id => selectedTitlesRef.current.get(id) ?? 'Rezept'))}. `}Das lässt sich nicht rückgängig machen.`,
      confirm: 'Löschen', danger: true,
    }))) return;
    setDeleting(true);
    const results: PromiseSettledResult<void>[] = [];
    for (let i = 0; i < ids.length; i += 5) results.push(...await Promise.allSettled(ids.slice(i, i + 5).map(deleteRecipe)));
    setDeleting(false);
    const failedIds = ids.filter((_, i) => results[i].status === 'rejected');
    setRecipes(prev => prev.filter(r => !ids.includes(r.id) || failedIds.includes(r.id)));
    removeFromCookSession(ids.filter(id => !failedIds.includes(id)));
    if (failedIds.length > 0) {
      toast(`${failedIds.length} von ${ids.length} Rezepten konnten nicht gelöscht werden.`);
      setSelectedIds(new Set(failedIds));
    } else {
      toggleSelectMode();
    }
  }

  // Derive unique categories from loaded recipes
  const allCategories = useMemo(() => {
    const cats = new Set<string>();
    for (const r of recipes) {
      if (r.categories) {
        r.categories.split(',').forEach(c => {
          const trimmed = c.trim();
          if (trimmed) cats.add(trimmed);
        });
      }
    }
    return Array.from(cats).sort();
  }, [recipes]);

  // Apply filters client-side to whatever is loaded
  const filteredRecipes = useMemo(() => {
    return recipes.filter(r => {
      if (!matchesRating(r.rating, rating)) return false;
      if (selectedCategory) {
        const cats = r.categories ? r.categories.split(',').map(c => c.trim()) : [];
        if (!cats.includes(selectedCategory)) return false;
      }
      return true;
    });
  }, [recipes, rating, selectedCategory]);

  const allSelected = filteredRecipes.length > 0 && filteredRecipes.every(r => selectedIds.has(r.id));
  function toggleSelectAll() {
    filteredRecipes.forEach(r => selectedTitlesRef.current.set(r.id, r.title));
    setSelectedIds(prev => {
      const next = new Set(prev);
      filteredRecipes.forEach(r => { if (allSelected) next.delete(r.id); else next.add(r.id); });
      return next;
    });
  }

  const isEmpty = !loading && filteredRecipes.length === 0;
  // Start screen: empty search, no list until the user searches, filters or asks for all

  const categoryLine = (r: Recipe) => r.categories?.split(',').map((c) => c.trim()).filter(Boolean).join(', ');
  const resetFilters = () => { setRating(''); setSelectedCategory(''); };

  return (
    <Page title="Rezepte" actions={selectMode ? (
      <HeadAction label="Auswahl beenden" icon="x" onClick={toggleSelectMode} />
    ) : (
      <>
        <HeadAction label="Auswählen" icon="checkCircle" onClick={toggleSelectMode} />
        <HeadAction label="Importieren" icon="upload" onClick={() => setShowImport(true)} />
        <HeadAction primary label="Neues Rezept" icon="plus" onClick={() => router.push('/recipes/new')} />
      </>
    )}>
      <Search value={query} onChange={handleSearchChange} placeholder="Rezept oder Zutat suchen" clearLabel="Suche leeren" />
      <div className="fa-filter">
        <Select label="Kategorie" value={selectedCategory} onChange={(e) => setSelectedCategory(e.target.value)}>
          <option value="">Alle</option>
          {[...new Set([...allCategories, ...(selectedCategory ? [selectedCategory] : [])])].map((cat) => <option key={cat}>{cat}</option>)}
        </Select>
        <Select label="Bewertung" value={rating} onChange={(e) => setRating(e.target.value)}>
          <option value="">Alle</option>
          {RATING_FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </Select>
      </div>
      {error && <ErrorNote onRetry={() => (query.trim() ? runSearch(query.trim()) : loadPage(0, true))}>{error}</ErrorNote>}

      {idle ? (
        <EmptyState icon="chefHat" title="Was kochen wir?" text="Suche nach einem Gericht oder einer Zutat, oder filtere nach Kategorie und Bewertung."
          action={<Button onClick={() => setShowAll(true)}>Alle Rezepte anzeigen</Button>} />
      ) : loading ? <LoadingRows /> : isEmpty ? !error && (
        <EmptyState icon="search"
          title={query.trim() ? `Nichts gefunden für „${query.trim()}“` : hasFilters ? 'Kein Rezept passt zum Filter' : 'Noch keine Rezepte'}
          text={query.trim() || hasFilters ? 'Suche oder Filter anpassen.' : 'Lege das erste an oder importiere deine Sammlung.'}
          action={hasFilters ? <Button onClick={resetFilters}>Filter zurücksetzen</Button>
            : !query.trim() && <Button onClick={() => router.push('/recipes/new')}>Erstes Rezept anlegen</Button>} />
      ) : (
        <section>
          <SectionHead title={query.trim() ? 'Treffer' : 'Rezepte'}
            count={hasMore ? `${filteredRecipes.length} geladen` : filteredRecipes.length}
            action={!selectMode && (
              <Segment small inline label="Ansicht" value={viewMode} onChange={setViewMode}
                options={[{ value: 'table', label: 'Liste' }, { value: 'grid', label: 'Bilder' }]} />
            )} />
          {viewMode === 'grid' && !selectMode ? (
            <TileGrid label="Rezepte">
              {filteredRecipes.map((r) => (
                <MediaTile key={r.id} href={`/recipes/${r.id}`} link={appLink} ratio={4 / 3} art={<RecipePhoto url={r.photoUrl} />}
                  title={r.title} subtitle={[matchedIngredient(r, query), r.rating != null && `${formatRating(r.rating)} von 5`, totalTime(r)].filter(Boolean).join(' · ')} />
              ))}
            </TileGrid>
          ) : desk && !selectMode ? (
            <Table<Recipe> label="Rezepte" rows={filteredRecipes} rowKey={(r) => r.id} columns={[
              { id: 'title', head: 'Name', wrap: true, cell: (r) => {
                const hit = matchedIngredient(r, query);
                return <><Link className="fa-name" href={`/recipes/${r.id}`}>{r.title}</Link>{hit && <span className="ds-muted"> · {hit}</span>}</>;
              } },
              { id: 'rating', head: 'Bewertung', cell: (r) => <RatingButton title={r.title} rating={r.rating} onChange={(next) => handleRatingChange(r.id, next)} /> },
              { id: 'cooked', head: 'Zuletzt gekocht', drop: 2, cell: (r) => r.lastCookedOn ? <span className="ds-num">{cookedDate(r.lastCookedOn)}</span> : '' },
              { id: 'time', head: 'Zeit', drop: 1, cell: (r) => totalTime(r) ?? '' },
              { id: 'categories', head: 'Kategorien', wrap: true, cell: (r) => categoryLine(r) ?? '' },
            ]} />
          ) : (
            <Group label="Rezepte" long>
              {filteredRecipes.map((r) => (
                <Row key={r.id} title={r.title} wrap subtitle={[matchedIngredient(r, query), r.lastCookedOn && `Gekocht ${cookedDate(r.lastCookedOn)}`, totalTime(r), categoryLine(r)].filter(Boolean)} size="media"
                  lead={<span className="fa-thumb fa-thumb--photo"><RecipePhoto url={r.photoUrl} sizes="64px" /></span>}
                  {...(selectMode
                    ? { select: { selected: selectedIds.has(r.id), onChange: () => toggleSelectRecipe(r.id) } }
                    : { href: `/recipes/${r.id}`, link: appLink, meta: r.rating != null ? formatRating(r.rating) : undefined })} />
              ))}
            </Group>
          )}
        </section>
      )}

      <div ref={sentinelRef} className="fa-sentinel" />
      {loadingMore && <LoadingRows label="Weitere Rezepte werden geladen" rows={1} />}

      {!selectMode && <CookSessionBar />}
      {selectMode && (
        <PageFooter>
          <ActionBar above={(
            <div className="fa-lines">
              {cookSession.length > 0 && <p className="fa-quiet">Schon in der Kochsession: {cookSession.map((e) => e.title).join(', ')}</p>}
              {suggestions.length > 0 && (
                <>
                  <p className="fa-quiet">Zuletzt mitgekocht, kommt mit in die Kochsession:</p>
                  <ChipRow label="Zuletzt mitgekocht">
                    {suggestions.map((e) => (
                      <Chip key={e.id} removeLabel={`${e.title} nicht mitkochen`} onRemove={() => setDismissedIds((prev) => new Set(prev).add(e.id))}>{e.title}</Chip>
                    ))}
                  </ChipRow>
                </>
              )}
              <div className="fa-line">
                <p>{selectedIds.size} {selectedIds.size === 1 ? 'Rezept' : 'Rezepte'} ausgewählt</p>
                {(!hasMore || isSearchMode) && filteredRecipes.length > 0 && (
                  <TextAction onClick={toggleSelectAll}>{allSelected ? 'Auswahl aufheben' : `Alle ${filteredRecipes.length} auswählen`}</TextAction>
                )}
              </div>
            </div>
          )}>
            <Button variant="danger" icon="trash" busy={deleting} disabled={selectedIds.size === 0} onClick={handleBulkDelete}>Löschen</Button>
            <Button variant="primary" icon="chefHat" disabled={selectedIds.size === 0} onClick={handleStartCooking}>Kochen</Button>
          </ActionBar>
        </PageFooter>
      )}

      <ImportSheet open={showImport} onClose={() => setShowImport(false)} onImported={() => loadPage(0, true)} />
    </Page>
  );
}

const titleList = (titles: string[]) => (titles.length > 8 ? `${titles.slice(0, 8).join(', ')} und ${titles.length - 8} weitere` : titles.join(', '));
/** Found through an ingredient, not the title: which one ("mit Hackfleisch"). */
const matchedIngredient = (r: Recipe, query: string) => {
  const q = query.trim().toLowerCase();
  if (!q || r.title.toLowerCase().includes(q)) return null;
  const hit = r.ingredients.find((i) => i.name.toLowerCase().includes(q));
  return hit ? `mit ${hit.name}` : null;
};
const cookedDate = (iso: string) => new Date(`${iso}T12:00:00`)
  .toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
const totalTime = (r: Recipe) => formatMinutes(r.totalMinutes ?? (r.prepMinutes ?? 0) + (r.cookMinutes ?? 0));
