'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ErrorNote, useSubmit } from '@familyadmin/shared/design/Page';
import { Button, ButtonRow, Field, TextArea } from '@familyadmin/shared/foundation/Design';
import type { TaskTemplateRequest } from '@/lib/templates';
import { ChecklistEditor } from './ChecklistEditor';

export function TemplateForm({ onSubmit, initialValues, submitLabel }: {
  onSubmit: (data: TaskTemplateRequest) => Promise<unknown>; initialValues?: Partial<TaskTemplateRequest>; submitLabel: string;
}) {
  const router = useRouter();
  const [name, setName] = useState(initialValues?.name ?? '');
  const [description, setDescription] = useState(initialValues?.description ?? '');
  const [subtasks, setSubtasks] = useState<string[]>(initialValues?.subtasks?.map((s) => s.text) ?? []);
  const [nameError, setNameError] = useState(false);

  const { error, busy, submit } = useSubmit(async () => {
    setNameError(!name.trim());
    if (!name.trim()) return;
    await onSubmit({
      name: name.trim(),
      description: description.trim() || undefined,
      subtasks: subtasks.filter((t) => t.trim()).map((text, position) => ({ text: text.trim(), position })),
    });
    router.push('/tasks/templates');
  });

  return (
    <form onSubmit={submit} noValidate className="ds-stack">
      {error && <ErrorNote>{error}</ErrorNote>}
      <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="z. B. Wöchentliche Hausreinigung"
        error={nameError && !name.trim() ? 'Bitte einen Namen eingeben.' : undefined} />
      <TextArea label="Beschreibung (optional)" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
      <ChecklistEditor label="Unteraufgaben" items={subtasks} onChange={setSubtasks} />
      <ButtonRow>
        <Button onClick={() => router.push('/tasks/templates')}>Abbrechen</Button>
        <Button variant="primary" type="submit" busy={busy}>{submitLabel}</Button>
      </ButtonRow>
    </form>
  );
}
