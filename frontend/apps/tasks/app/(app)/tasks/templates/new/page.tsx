'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Page } from '@familyadmin/shared/design/Page';
import { useUser } from '@familyadmin/shared/user-context';
import { TemplateForm } from '@/components/tasks/TemplateForm';
import { createTemplate } from '@/lib/templates';

export default function NewTemplatePage() {
  const router = useRouter();
  const { user } = useUser();
  useEffect(() => {
    if (user && user.role !== 'ADMIN') router.replace('/tasks/templates');
  }, [user, router]);
  return (
    <Page narrow title="Neue Vorlage" back={{ label: 'Vorlagen', href: '/tasks/templates' }}>
      <TemplateForm onSubmit={createTemplate} submitLabel="Vorlage erstellen" />
    </Page>
  );
}
