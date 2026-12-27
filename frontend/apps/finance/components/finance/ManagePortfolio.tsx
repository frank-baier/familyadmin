'use client';

/** The owner's tools: who may see the portfolio, importing positions, deleting it. */

import { useEffect, useState } from 'react';
import { getShareableUsers } from '@familyadmin/shared/document-shares';
import type { ShareableUser } from '@familyadmin/shared/document-shares';
import { Banner, Button, Group, Initials, Row, SectionHead, nameColor } from '@familyadmin/shared/foundation/Design';
import { FileButton } from '@familyadmin/shared/foundation/DesignFile';
import { toast } from '@familyadmin/shared/foundation/toast';
import { importPortfolioFile, revokePortfolioShare, sharePortfolio } from '@/lib/portfolio';
import type { Portfolio } from '@/lib/portfolio';

export function ManagePortfolio({ portfolio, onChanged, onDelete }: {
  portfolio: Portfolio; onChanged: (portfolio: Portfolio) => void; onDelete: () => void;
}) {
  const [candidates, setCandidates] = useState<ShareableUser[]>([]);
  const [importing, setImporting] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);

  useEffect(() => {
    getShareableUsers().then(setCandidates).catch((err) => console.error(err));
  }, []);

  // People who already have access stay listed even if they are no candidates any more
  const people = [...candidates, ...portfolio.sharedWith.filter((u) => !candidates.some((c) => c.id === u.id))];

  async function share(userId: string, on: boolean) {
    try {
      onChanged(await (on ? sharePortfolio : revokePortfolioShare)(portfolio.id, userId));
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Freigabe konnte nicht geändert werden.');
    }
  }

  async function importFile([file]: File[]) {
    setImporting(true);
    setWarnings([]);
    try {
      const result = await importPortfolioFile(portfolio.id, file);
      onChanged(result.portfolio);
      setWarnings(result.warnings);
      toast(`${result.importedCount} ${result.importedCount === 1 ? 'Position' : 'Positionen'} importiert`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Import fehlgeschlagen.');
    } finally {
      setImporting(false);
    }
  }

  return (
    <>
      {people.length > 0 && (
        <section>
          <SectionHead title="Wer sieht dieses Depot?" />
          <Group label="Freigaben">
            {people.map((u) => (
              <Row key={u.id} lead={<Initials name={u.name} color={nameColor(u.name)} />} title={u.name}
                toggle={{ checked: portfolio.sharedWith.some((s) => s.id === u.id), onChange: (on) => share(u.id, on) }} />
            ))}
          </Group>
        </section>
      )}
      <section>
        <SectionHead title="Depot verwalten" />
        {warnings.length > 0 && <Banner tone="warning">{warnings.join(' ')}</Banner>}
        <Group label="Depot verwalten" flush>
          <Row title="Positionen importieren" subtitle="CSV oder Excel mit ticker, shares, purchase_price, purchase_date" subtitleWrap
            endAction={<FileButton size="small" icon="upload" accept=".csv,.xlsx,.xls" busy={importing} onFiles={importFile}>Datei</FileButton>} />
          <Row title="Depot löschen" endAction={<Button size="small" variant="danger" onClick={onDelete}>Löschen</Button>} />
        </Group>
      </section>
    </>
  );
}
