'use client';

import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ErrorNote, LoadingRows, Page } from '@familyadmin/shared/design/Page';
import { useUser } from '@familyadmin/shared/user-context';
import { TaskForm } from '@/components/tasks/TaskForm';
import { getTask, updateTask } from '@/lib/tasks';
import type { Task } from '@/lib/tasks';

export default function EditTaskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { user } = useUser();
  const [task, setTask] = useState<Task | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (user && user.role !== 'ADMIN') router.replace(`/tasks/${id}`);
  }, [user, id, router]);
  useEffect(() => { getTask(id).then(setTask).catch(() => setFailed(true)); }, [id]);

  return (
    <Page narrow title="Aufgabe bearbeiten" back={{ label: 'Aufgabe', href: `/tasks/${id}` }} subtitle={task?.title}>
      {failed ? <ErrorNote>Aufgabe nicht gefunden oder kein Zugriff.</ErrorNote> : !task ? <LoadingRows /> : (
        <TaskForm onSubmit={(data) => updateTask(id, data)} submitLabel="Speichern" doneHref={`/tasks/${id}`}
          initialValues={{
            title: task.title,
            description: task.description ?? undefined,
            assigneeId: task.assignee?.id,
            dueDate: task.dueDate ?? undefined,
            checklistItems: [...task.checklistItems].sort((a, b) => a.position - b.position).map(({ text, position }) => ({ text, position })),
          }} />
      )}
    </Page>
  );
}
