'use client';

/** Makes a task from a template: pick the subtasks, then assign and date it on the edit page. */

import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ErrorNote, LoadingRows, Page, useSubmit } from '@familyadmin/shared/design/Page';
import { Button, ButtonRow, Group, Row, SectionHead, TextAction } from '@familyadmin/shared/foundation/Design';
import { getTemplate, useTemplate as createFromTemplate } from '@/lib/templates';
import type { TaskTemplate } from '@/lib/templates';

export default function UseTemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [template, setTemplate] = useState<TaskTemplate | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  useEffect(() => {
    getTemplate(id).then((t) => { setTemplate(t); setSelected(t.subtasks.map((s) => s.id)); }).catch(() => setFailed(true));
  }, [id]);

  const { error, busy, submit } = useSubmit(async () => {
    const task = await createFromTemplate(id, selected);
    router.push(`/tasks/${task.id}/edit`);
  }, 'Aufgabe konnte nicht erstellt werden. Bitte erneut versuchen.');

  const subtasks = [...(template?.subtasks ?? [])].sort((a, b) => a.position - b.position);
  const all = selected.length === subtasks.length;

  return (
    <Page narrow title={template?.name ?? 'Vorlage'} back={{ label: 'Vorlagen', href: '/tasks/templates' }} subtitle={template?.description}>
      {failed && <ErrorNote>Vorlage nicht gefunden.</ErrorNote>}
      {!template && !failed && <LoadingRows />}
      {template && (
        <form className="ds-stack" onSubmit={submit}>
          {error && <ErrorNote>{error}</ErrorNote>}
          {subtasks.length === 0 ? (
            <p className="ds-muted">Diese Vorlage hat keine Unteraufgaben. Die Aufgabe bekommt nur den Titel.</p>
          ) : (
            <section>
              <SectionHead title="Was gehört dazu?" count={`${selected.length} von ${subtasks.length}`}
                action={<TextAction onClick={() => setSelected(all ? [] : subtasks.map((s) => s.id))}>{all ? 'Keine' : 'Alle'}</TextAction>} />
              <Group label="Unteraufgaben" foot="Wer und bis wann legst du im nächsten Schritt fest.">
                {subtasks.map((s) => (
                  <Row key={s.id} title={s.text} wrap select={{
                    selected: selected.includes(s.id),
                    onChange: (on) => setSelected(on ? [...selected, s.id] : selected.filter((x) => x !== s.id)),
                  }} />
                ))}
              </Group>
            </section>
          )}
          <ButtonRow>
            <Button onClick={() => router.push('/tasks/templates')}>Abbrechen</Button>
            <Button variant="primary" type="submit" busy={busy}>Aufgabe erstellen</Button>
          </ButtonRow>
        </form>
      )}
    </Page>
  );
}
