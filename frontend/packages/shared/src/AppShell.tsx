/** App shell for signed-in pages: session, then navigation (sidebar or tab bar) around the page. */

import { headers } from 'next/headers';
import { DesignAppShell } from './design/DesignAppShell';
import { parseHost } from './modules';
import { SessionRestorer } from './SessionRestorer';
import { UserProvider } from './user-context';

export async function AppShell({ children }: { children: React.ReactNode }) {
  // Module host (recipes.<portal> …): the module's own pages come first in the navigation
  const { module } = parseHost((await headers()).get('host') ?? '');
  return (
    <UserProvider>
      <SessionRestorer />
      <DesignAppShell moduleKey={module?.key ?? null}>{children}</DesignAppShell>
    </UserProvider>
  );
}
