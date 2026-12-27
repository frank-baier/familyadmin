'use client';

/** Task list: groups by due date, one row per task; done tasks fold away at the end. */

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { formatDay, relativeDay } from '@familyadmin/shared/design/format';
import { appLink } from '@familyadmin/shared/design/links';
import {
  Banner, Button, EmptyState, Group, IconChip, Initials, Row, SectionHead, Segment, Skeleton, Status,
  TextAction, nameColor, useBreakpoint,
} from '@familyadmin/shared/foundation/Design';
import { HeadButton, PageHead } from '@familyadmin/shared/foundation/DesignShell';
import { checklistProgress, getMyTasks, getTasks, isDueToday, isOverdue } from '@/lib/tasks';
import type { Task } from '@/lib/tasks';

type View = 'family' | 'mine';

function groupTasks(tasks: Task[]) {
  const overdue: Task[] = [], today: Task[] = [], upcoming: Task[] = [], undated: Task[] = [], done: Task[] = [];
  for (const t of [...tasks].sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))) {
    if (t.status === 'DONE') done.push(t);
    else if (!t.dueDate) undated.push(t);
    else if (isOverdue(t)) overdue.push(t);
    else if (isDueToday(t)) today.push(t);
    else upcoming.push(t);
  }
  return { overdue, today, upcoming, undated, done };
}

function TaskRow({ task }: { task: Task }) {
  const [checked, total] = checklistProgress(task);
  const done = task.status === 'DONE';
  const late = isOverdue(task);
  const details = [
    task.assignee?.name ?? 'Nicht zugewiesen',
    total > 0 && `${checked} von ${total} Punkten`,
    !done && task.description,
  ].filter(Boolean);
  return (
    <Row
      title={task.title}
      subtitle={details}
      done={done ? 'strike' : undefined}
      lead={task.assignee
        ? <Initials name={task.assignee.name} color={nameColor(task.assignee.name)} />
        : <IconChip icon="user" color="neutral" size="md" round />}
      value={task.dueDate ? formatDay(task.dueDate) : undefined}
      meta={task.status === 'IN_PROGRESS' ? <Status tone="accent">In Arbeit</Status>
        : task.dueDate && !done ? relativeDay(task.dueDate) : undefined}
      metaTone={late ? 'negative' : isDueToday(task) ? 'warning' : undefined}
      href={`/tasks/${task.id}`}
      link={appLink}
    />
  );
}

export default function TasksPage() {
  const router = useRouter();
  const desk = !['phone', 'tablet'].includes(useBreakpoint());
  const [view, setView] = useState<View>('family');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [showDone, setShowDone] = useState(false);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      setTasks(view === 'family' ? await getTasks() : await getMyTasks());
    } catch (e) {
      setError(true);
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [view]);

  useEffect(() => { loadTasks(); }, [loadTasks]);

  const { overdue, today, upcoming, undated, done } = groupTasks(tasks);
  const sections = [
    { title: 'Überfällig', tasks: overdue },
    { title: 'Heute', tasks: today },
    { title: 'Demnächst', tasks: upcoming },
    { title: 'Ohne Datum', tasks: undated },
  ].filter((s) => s.tasks.length > 0);
  const openCount = tasks.length - done.length;
  const create = () => router.push('/tasks/new');

  return (
    <>
      <PageHead title="Aufgaben" count={loading ? undefined : openCount}
        actions={desk
          ? <Button variant="primary" icon="plus" onClick={create}>Neue Aufgabe</Button>
          : <HeadButton label="Neue Aufgabe" icon="plus" onClick={create} />} />
      <div className="ds-content">
        <Segment<View> label="Ansicht" value={view} onChange={setView}
          options={[{ value: 'family', label: 'Familie' }, { value: 'mine', label: 'Meine' }]} />

        {error && (
          <Banner tone="negative" action={<TextAction onClick={loadTasks}>Erneut versuchen</TextAction>}>
            Aufgaben konnten nicht geladen werden.
          </Banner>
        )}

        {loading && tasks.length === 0 && (
          <Group label="Aufgaben werden geladen">
            {[62, 48, 70, 55].map((w) => (
              <Row key={w} lead={<Skeleton variant="chip" />} title={<Skeleton width={`${w}%`} />} subtitle={<Skeleton width="35%" />} />
            ))}
          </Group>
        )}

        {!loading && !error && openCount === 0 && (
          <EmptyState icon="checkCircle"
            title={view === 'mine' ? 'Keine Aufgaben für dich' : 'Alles erledigt'}
            text={view === 'mine' ? 'Dir zugewiesene Aufgaben erscheinen hier.' : 'Gerade steht nichts an.'}
            action={<Button icon="plus" onClick={create}>Neue Aufgabe</Button>} />
        )}

        {sections.map((s) => (
          <section key={s.title}>
            <SectionHead title={s.title} count={s.tasks.length} />
            <Group label={s.title}>{s.tasks.map((t) => <TaskRow key={t.id} task={t} />)}</Group>
          </section>
        ))}

        {done.length > 0 && (
          <section>
            <SectionHead title="Erledigt" count={done.length}
              fold={{ open: showDone, onToggle: () => setShowDone(!showDone), controls: 'done-tasks' }} />
            <div id="done-tasks">
              {showDone && <Group label="Erledigt">{done.map((t) => <TaskRow key={t.id} task={t} />)}</Group>}
            </div>
          </section>
        )}
      </div>
    </>
  );
}
