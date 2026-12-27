'use client';

/** The frame every page shares: large title, back, actions, and the states a page can be in. */

import { startTransition, useActionState, type FormEvent, type ReactNode } from 'react';
import { Banner, Button, Group, Row, Skeleton, TextAction, useBreakpoint, type IconLike } from '../foundation/Design';
import { HeadButton, PageHead } from '../foundation/DesignShell';

export interface Back { label: string; href: string }

export function Page({ title, barTitle, back, subtitle, count, actions, narrow, children }: {
  title: ReactNode; barTitle?: string; back?: Back; subtitle?: ReactNode; count?: ReactNode; actions?: ReactNode;
  /** Forms and single things read better in a slim column. */
  narrow?: boolean;
  children: ReactNode;
}) {
  return (
    <>
      <PageHead title={title} barTitle={barTitle} back={back} subtitle={subtitle} count={count} actions={actions} />
      <div className="ds-content">{narrow ? <div className="fa-narrow ds-stack">{children}</div> : children}</div>
    </>
  );
}

/** True from 900 px, where the sidebar shows. */
export function useDesk(): boolean {
  return !['phone', 'tablet'].includes(useBreakpoint());
}

/** An action in the page head: words on a desktop, an icon on a phone. */
export function HeadAction({ label, icon, primary, busy, onClick }: {
  label: string; icon: IconLike; primary?: boolean; busy?: boolean; onClick: () => void;
}) {
  return useDesk()
    ? <Button variant={primary ? 'primary' : 'secondary'} icon={icon} busy={busy} onClick={onClick}>{label}</Button>
    : <HeadButton label={label} icon={busy ? 'loader' : icon} onClick={() => { if (!busy) onClick(); }} />;
}

export function ErrorNote({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div role="alert">
      <Banner tone="negative" action={onRetry && <TextAction onClick={onRetry}>Erneut versuchen</TextAction>}>{children}</Banner>
    </div>
  );
}

export function LoadingRows({ label = 'Wird geladen', rows = 4 }: { label?: string; rows?: number }) {
  return (
    <Group label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <Row key={i} title={<Skeleton width={`${[62, 48, 70, 55][i % 4]}%`} />} subtitle={<Skeleton width="35%" />} />
      ))}
    </Group>
  );
}

/** Submits a form of controlled fields: busy while it runs, the message if it fails. */
export function useSubmit(action: () => Promise<void>, fallback = 'Etwas ist schiefgelaufen. Bitte erneut versuchen.') {
  const [error, run, busy] = useActionState(async (): Promise<string | null> => {
    try {
      await action();
      return null;
    } catch (err) {
      return err instanceof Error && err.message ? err.message : fallback;
    }
  }, null);
  // Not <form action>: React would reset the fields afterwards, also after an error
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!busy) startTransition(run);
  };
  return { error, busy, submit };
}
