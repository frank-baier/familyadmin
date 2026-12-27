'use client';

import { Page } from '@familyadmin/shared/design/Page';
import { TaskForm } from '@/components/tasks/TaskForm';
import { createTask } from '@/lib/tasks';

export default function NewTaskPage() {
  return (
    <Page narrow title="Neue Aufgabe" back={{ label: 'Aufgaben', href: '/tasks' }}>
      <TaskForm onSubmit={createTask} submitLabel="Aufgabe erstellen" doneHref="/tasks" />
    </Page>
  );
}
