'use client';

/** The family's meals for one week: a table on a desktop, a list per day on a phone. */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { appLink } from '@familyadmin/shared/design/links';
import { ErrorNote, HeadAction, LoadingRows, Page, useDesk } from '@familyadmin/shared/design/Page';
import { Button, Group, IconButton, Row, SectionHead, Status, Table, confirmSheet } from '@familyadmin/shared/foundation/Design';
import { toast } from '@familyadmin/shared/foundation/toast';
import { RecipePicker } from '@/components/recipes/RecipePicker';
import { getRecipes } from '@/lib/recipes';
import {
  MEAL_SLOTS, MEAL_SLOT_LABELS, addDays, formatDayLabel, formatWeekRange, getMealPlan, getMondayOf, removeMealPlan, setMealPlan, toISODate,
} from '@/lib/recipes-mealplan';
import type { MealPlan, MealSlot, RecipeSummary } from '@/lib/recipes-mealplan';

interface Target { date: Date; slot: MealSlot }

export default function MealPlanPage() {
  const desk = useDesk();
  const [monday, setMonday] = useState(() => getMondayOf(new Date()));
  const [plans, setPlans] = useState<MealPlan[] | null>(null);
  const [error, setError] = useState(false);
  const [recipes, setRecipes] = useState<RecipeSummary[] | null>(null);
  const [target, setTarget] = useState<Target | null>(null);

  const load = useCallback(async () => {
    setError(false);
    try {
      setPlans(await getMealPlan(toISODate(monday), toISODate(addDays(monday, 6))));
    } catch {
      setError(true);
    }
  }, [monday]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    getRecipes(0, 1000)
      .then((data) => setRecipes(data.content.map((r) => ({ id: r.id, name: r.title, imageUrl: r.photoUrl }))))
      .catch(() => setRecipes([]));
  }, []);

  const goTo = (next: Date) => { setPlans(null); setMonday(next); };
  const thisWeek = getMondayOf(new Date());
  const today = toISODate(new Date());
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const mealAt = (date: Date, slot: MealSlot) => plans?.find((p) => p.date === toISODate(date) && p.slot === slot);

  async function choose(recipe: RecipeSummary) {
    if (!target) return;
    const { date, slot } = target;
    setTarget(null);
    try {
      const saved = await setMealPlan(toISODate(date), slot, recipe.id);
      setPlans((prev) => [...(prev ?? []).filter((p) => !(p.date === saved.date && p.slot === slot)), saved]);
    } catch {
      toast('Mahlzeit konnte nicht gespeichert werden.');
    }
  }

  async function remove(meal: MealPlan) {
    if (!(await confirmSheet({ title: `„${meal.recipe.name}“ aus dem Plan nehmen?`, confirm: 'Entfernen' }))) return;
    try {
      await removeMealPlan(meal.date, meal.slot);
      setPlans((prev) => (prev ?? []).filter((p) => p !== meal));
    } catch {
      toast('Mahlzeit konnte nicht entfernt werden.');
    }
  }

  const dayName = (date: Date) => (toISODate(date) === today ? <Status tone="accent">{formatDayLabel(date)}</Status> : formatDayLabel(date));
  const removeButton = (meal: MealPlan) => (
    <IconButton label={`${meal.recipe.name} entfernen`} icon="x" onClick={() => remove(meal)} />
  );

  return (
    <Page title="Wochenplan" subtitle={formatWeekRange(monday)}
      actions={(
        <>
          <HeadAction label="Vorige Woche" icon="chevL" onClick={() => goTo(addDays(monday, -7))} />
          <HeadAction label="Nächste Woche" icon="chevR" onClick={() => goTo(addDays(monday, 7))} />
        </>
      )}>
      {toISODate(monday) !== toISODate(thisWeek) && <div><Button size="compact" onClick={() => goTo(thisWeek)}>Diese Woche</Button></div>}
      {error ? <ErrorNote onRetry={load}>Der Wochenplan konnte nicht geladen werden.</ErrorNote> : !plans ? <LoadingRows /> : desk ? (
        <Table<Date> label="Wochenplan" rows={days} rowKey={toISODate} columns={[
          { id: 'day', head: 'Tag', cell: dayName },
          ...MEAL_SLOTS.map((slot) => ({
            id: slot, head: MEAL_SLOT_LABELS[slot], wrap: true,
            cell: (date: Date) => {
              const meal = mealAt(date, slot);
              return meal ? (
                <span className="fa-meal"><Link className="fa-name" href={`/recipes/${meal.recipe.id}`}>{meal.recipe.name}</Link>{removeButton(meal)}</span>
              ) : (
                <IconButton label={`${MEAL_SLOT_LABELS[slot]} am ${formatDayLabel(date)} planen`} icon="plus" onClick={() => setTarget({ date, slot })} />
              );
            },
          })),
        ]} />
      ) : days.map((date) => (
        <section key={toISODate(date)}>
          <SectionHead title={formatDayLabel(date)} hint={toISODate(date) === today ? 'Heute' : undefined} />
          <Group label={formatDayLabel(date)}>
            {MEAL_SLOTS.map((slot) => {
              const meal = mealAt(date, slot);
              return meal
                ? <Row key={slot} title={meal.recipe.name} subtitle={MEAL_SLOT_LABELS[slot]} href={`/recipes/${meal.recipe.id}`} link={appLink} endAction={removeButton(meal)} />
                : <Row key={slot} more title={`${MEAL_SLOT_LABELS[slot]} planen`} onClick={() => setTarget({ date, slot })} />;
            })}
          </Group>
        </section>
      ))}
      <RecipePicker open={target !== null} recipes={recipes ?? []} loading={!recipes} onSelect={choose} onClose={() => setTarget(null)}
        title={target ? `${MEAL_SLOT_LABELS[target.slot]}, ${formatDayLabel(target.date)}` : 'Rezept wählen'} />
    </Page>
  );
}
