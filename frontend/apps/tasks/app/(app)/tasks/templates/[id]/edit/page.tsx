'use client';

import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ErrorNote, LoadingRows, Page } from '@familyadmin/shared/design/Page';
import { useUser } from '@familyadmin/shared/user-context';
import { TemplateForm } from '@/components/tasks/TemplateForm';
import { getTemplate, updateTemplate } from '@/lib/templates';
import type { TaskTemplate } from '@/lib/templates';

export default function EditTemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { user } = useUser();
  const [template, setTemplate] = useState<TaskTemplate | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (user && user.role !== 'ADMIN') router.replace('/tasks/templates');
  }, [user, router]);
  useEffect(() => { getTemplate(id).then(setTemplate).catch(() => setFailed(true)); }, [id]);

  return (
    <Page narrow title="Vorlage bearbeiten" back={{ label: 'Vorlagen', href: '/tasks/templates' }} subtitle={template?.name}>
      {failed ? <ErrorNote>Vorlage nicht gefunden.</ErrorNote> : !template ? <LoadingRows /> : (
        <TemplateForm onSubmit={(data) => updateTemplate(id, data)} submitLabel="Speichern"
          initialValues={{
            name: template.name,
            description: template.description ?? undefined,
            subtasks: [...template.subtasks].sort((a, b) => a.position - b.position).map(({ text, position }) => ({ text, position })),
          }} />
      )}
    </Page>
  );
}
