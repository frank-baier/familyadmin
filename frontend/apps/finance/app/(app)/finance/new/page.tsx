'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ErrorNote, Page, useSubmit } from '@familyadmin/shared/design/Page';
import { Button, ButtonRow, Field } from '@familyadmin/shared/foundation/Design';
import { createPortfolio } from '@/lib/portfolio';

export default function NewPortfolioPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [missing, setMissing] = useState(false);
  const { error, busy, submit } = useSubmit(async () => {
    setMissing(!name.trim());
    if (!name.trim()) return;
    const portfolio = await createPortfolio({ name: name.trim() });
    router.push(`/finance/${portfolio.id}`);
  });
  return (
    <Page narrow title="Depot anlegen" back={{ label: 'Finanzen', href: '/finance' }}>
      <form className="ds-stack" noValidate onSubmit={submit}>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="z. B. Familiendepot"
          error={missing && !name.trim() ? 'Bitte einen Namen eingeben.' : undefined} />
        <ButtonRow>
          <Button onClick={() => router.push('/finance')}>Abbrechen</Button>
          <Button variant="primary" type="submit" busy={busy}>Depot anlegen</Button>
        </ButtonRow>
      </form>
    </Page>
  );
}
