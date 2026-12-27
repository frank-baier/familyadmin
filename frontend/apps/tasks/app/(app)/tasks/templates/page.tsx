'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { appLink } from '@familyadmin/shared/design/links';
import { ErrorNote, HeadAction, LoadingRows, Page } from '@familyadmin/shared/design/Page';
import { Button, EmptyState, Group, IconButton, Row, confirmSheet } from '@familyadmin/shared/foundation/Design';
import { toast } from '@familyadmin/shared/foundation/toast';
import { useUser } from '@familyadmin/shared/user-context';
import { deleteTemplate, getTemplates } from '@/lib/templates';
import type { TaskTemplate } from '@/lib/templates';

export default function TemplatesPage() {
  const router = useRouter();
  const { user } = useUser();
  const isAdmin = user?.role === 'ADMIN';
  const [templates, setTemplates] = useState<TaskTemplate[] | null>(null);
  const [failed, setFailed] = useState(false);

  function load() {
    setFailed(false);
    getTemplates().then(setTemplates).catch(() => setFailed(true));
  }
  useEffect(load, []);

  async function remove(t: TaskTemplate) {
    if (!(await confirmSheet({ title: `„${t.name}“ löschen?`, confirm: 'Löschen', danger: true }))) return;
    try {
      await deleteTemplate(t.id);
      load();
      toast('Vorlage gelöscht');
    } catch {
      toast('Vorlage konnte nicht gelöscht werden.');
    }
  }

  const create = () => router.push('/tasks/templates/new');

  return (
    <Page title="Vorlagen" back={{ label: 'Aufgaben', href: '/tasks' }} count={templates?.length}
      actions={isAdmin && <HeadAction primary label="Neue Vorlage" icon="plus" onClick={create} />}>
      {failed && <ErrorNote onRetry={load}>Vorlagen konnten nicht geladen werden.</ErrorNote>}
      {!templates && !failed && <LoadingRows />}
      {templates?.length === 0 && (
        <EmptyState icon="copy" title="Noch keine Vorlagen" text="Für Aufgaben, die immer wieder anfallen."
          action={isAdmin && <Button icon="plus" onClick={create}>Neue Vorlage</Button>} />
      )}
      {templates && templates.length > 0 && (
        <Group label="Vorlagen" foot="Antippen, um eine Aufgabe daraus zu machen.">
          {templates.map((t) => (
            <Row key={t.id} title={t.name} href={`/tasks/templates/${t.id}/use`} link={appLink}
              subtitle={[t.subtasks.length === 1 ? '1 Unteraufgabe' : `${t.subtasks.length} Unteraufgaben`,
                t.description ?? t.subtasks.slice(0, 4).map((s) => s.text).join(', ')].filter(Boolean)}
              endAction={isAdmin && (
                <>
                  <IconButton label={`„${t.name}“ bearbeiten`} icon="pencil" onClick={() => router.push(`/tasks/templates/${t.id}/edit`)} />
                  <IconButton label={`„${t.name}“ löschen`} icon="trash" onClick={() => remove(t)} />
                </>
              )} />
          ))}
        </Group>
      )}
    </Page>
  );
}
