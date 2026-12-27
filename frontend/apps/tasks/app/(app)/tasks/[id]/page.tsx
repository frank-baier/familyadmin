'use client';

/** One task: state and due date first, then the checklist to tick off. Only admins edit. */

import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { formatDay, relativeDay } from '@familyadmin/shared/design/format';
import { ErrorNote, HeadAction, LoadingRows, Page } from '@familyadmin/shared/design/Page';
import {
  Button, ButtonRow, Group, KeyValue, Progress, Row, SectionHead, Status, confirmSheet,
} from '@familyadmin/shared/foundation/Design';
import { toast } from '@familyadmin/shared/foundation/toast';
import { useUser } from '@familyadmin/shared/user-context';
import { completeTask, deleteTask, getTask, isDueToday, isOverdue, toggleChecklistItem } from '@/lib/tasks';
import type { ChecklistItem, Task } from '@/lib/tasks';

const BACK = { label: 'Aufgaben', href: '/tasks' };
const stamp = (iso: string) => new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Zurich' });

export default function TaskDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { user } = useUser();
  const [task, setTask] = useState<Task | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => { getTask(id).then(setTask).catch(() => setFailed(true)); }, [id]);

  if (!task) {
    return (
      <Page narrow title="Aufgabe" back={BACK}>
        {failed ? <ErrorNote>Aufgabe nicht gefunden oder kein Zugriff.</ErrorNote> : <LoadingRows />}
      </Page>
    );
  }

  const setItem = (item: ChecklistItem) => setTask((prev) => prev && {
    ...prev, checklistItems: prev.checklistItems.map((i) => (i.id === item.id ? item : i)),
  });

  async function toggle(item: ChecklistItem) {
    setItem({ ...item, done: !item.done });
    try {
      setItem(await toggleChecklistItem(id, item.id));
    } catch {
      setItem(item);
      toast('Änderung konnte nicht gespeichert werden.');
    }
  }

  async function complete() {
    setBusy(true);
    try {
      setTask(await completeTask(id));
      toast('Aufgabe erledigt');
    } catch {
      toast('Aufgabe konnte nicht abgeschlossen werden.');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!task || !(await confirmSheet({ title: `„${task.title}“ löschen?`, confirm: 'Löschen', danger: true }))) return;
    try {
      await deleteTask(id);
      router.push('/tasks');
    } catch {
      toast('Aufgabe konnte nicht gelöscht werden.');
    }
  }

  const done = task.status === 'DONE';
  const items = [...task.checklistItems].sort((a, b) => a.position - b.position);
  const checked = items.filter((i) => i.done).length;
  const due = task.dueDate && `${formatDay(task.dueDate, true)}${done ? '' : `, ${relativeDay(task.dueDate)}`}`;

  return (
    <Page narrow title={task.title} barTitle="Aufgabe" back={BACK}
      actions={user?.role === 'ADMIN' && <HeadAction label="Bearbeiten" icon="pencil" onClick={() => router.push(`/tasks/${id}/edit`)} />}>
      {task.description && <p className="fa-pre">{task.description}</p>}
      <KeyValue label="Aufgabe" items={[
        { label: 'Status', value: done ? <Status tone="positive" icon="check">Erledigt</Status>
          : task.status === 'IN_PROGRESS' ? <Status tone="accent">In Arbeit</Status> : 'Offen' },
        { label: 'Fällig', value: !due ? 'Ohne Datum'
          : !done && isOverdue(task) ? <Status tone="negative">{due}</Status>
          : !done && isDueToday(task) ? <Status tone="warning">{due}</Status> : due },
        { label: 'Wer', value: task.assignee?.name ?? 'Nicht zugewiesen' },
        { label: 'Erstellt', value: `${task.createdBy.name}, ${stamp(task.createdAt)}` },
        ...(done && task.completedAt ? [{ label: 'Erledigt am', value: stamp(task.completedAt) }] : []),
      ]} />
      {items.length > 0 && (
        <section>
          <SectionHead title="Checkliste" count={`${checked} von ${items.length}`} />
          <div className="ds-stack">
            <Progress label="Checkliste" value={checked} max={items.length} thin />
            <Group label="Checkliste">
              {items.map((i) => (
                <Row key={i.id} title={i.text} wrap done={i.done ? 'strike' : undefined}
                  check={{ checked: i.done, onChange: () => toggle(i) }} />
              ))}
            </Group>
          </div>
        </section>
      )}
      <ButtonRow>
        <Button variant="danger" icon="trash" onClick={remove}>Löschen</Button>
        {!done && <Button variant="primary" icon="check" busy={busy} onClick={complete}>Erledigt</Button>}
      </ButtonRow>
    </Page>
  );
}
