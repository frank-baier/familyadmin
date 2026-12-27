'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@familyadmin/shared/api';
import type { User } from '@familyadmin/shared/auth';
import { ErrorNote, useSubmit } from '@familyadmin/shared/design/Page';
import { Button, ButtonRow, Field, FieldRow, Select, TextArea } from '@familyadmin/shared/foundation/Design';
import { DatePicker } from '@familyadmin/shared/foundation/DesignForm';
import type { TaskRequest } from '@/lib/tasks';
import { ChecklistEditor } from './ChecklistEditor';

/** Creates or changes a task, then goes to `doneHref`. */
export function TaskForm({ onSubmit, initialValues, submitLabel, doneHref }: {
  onSubmit: (data: TaskRequest) => Promise<unknown>; initialValues?: Partial<TaskRequest>; submitLabel: string; doneHref: string;
}) {
  const router = useRouter();
  const [members, setMembers] = useState<User[]>([]);
  const [title, setTitle] = useState(initialValues?.title ?? '');
  const [description, setDescription] = useState(initialValues?.description ?? '');
  const [assigneeId, setAssigneeId] = useState(initialValues?.assigneeId ?? '');
  const [dueDate, setDueDate] = useState<string | null>(initialValues?.dueDate ?? null);
  const [checklist, setChecklist] = useState<string[]>(initialValues?.checklistItems?.map((i) => i.text) ?? []);
  const [titleError, setTitleError] = useState(false);

  useEffect(() => {
    apiFetch<User[]>('/api/admin/users').then(setMembers).catch(() => setMembers([]));
  }, []);

  const { error, busy, submit } = useSubmit(async () => {
    setTitleError(!title.trim());
    if (!title.trim()) return;
    await onSubmit({
      title: title.trim(),
      description: description.trim() || undefined,
      assigneeId: assigneeId || undefined,
      dueDate: dueDate || undefined,
      checklistItems: checklist.filter((t) => t.trim()).map((text, position) => ({ text: text.trim(), position })),
    });
    router.push(doneHref);
  });

  return (
    <form onSubmit={submit} noValidate className="ds-stack">
      {error && <ErrorNote>{error}</ErrorNote>}
      <Field label="Titel" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus placeholder="z. B. Einkaufen gehen"
        error={titleError && !title.trim() ? 'Bitte einen Titel eingeben.' : undefined} />
      <TextArea label="Beschreibung (optional)" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
      <FieldRow>
        <Select label="Wer" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
          <option value="">Nicht zugewiesen</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </Select>
        <DatePicker label="Fällig am (optional)" value={dueDate} onChange={setDueDate} locale="de-DE" quick={['today', 'tomorrow']} />
      </FieldRow>
      <ChecklistEditor label="Checkliste (optional)" items={checklist} onChange={setChecklist} />
      <ButtonRow>
        <Button onClick={() => router.push(doneHref)}>Abbrechen</Button>
        <Button variant="primary" type="submit" busy={busy}>{submitLabel}</Button>
      </ButtonRow>
    </form>
  );
}
