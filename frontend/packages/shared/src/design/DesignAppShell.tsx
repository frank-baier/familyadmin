'use client';

/**
 * App shell in the design system: sidebar from 900 px, tab bar and "Apps" sheet on a phone.
 * On the portal it lists the modules; on a module host the module's own pages come first.
 */

import { useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { AppShell } from '../foundation/AppShell';
import { Avatar, Button, Group, Icon, Row, Toasts, EmptyState } from '../foundation/Design';
import {
  Logo, MoreSheet, PageProvider, PageTopBar, Sidebar, SidebarProfile, SkipLink, TabBar,
  type SidebarItem, type SidebarSection, type TabItem,
} from '../foundation/DesignShell';
import { logout } from '../auth';
import { MODULES } from '../modules';
import { useUser } from '../user-context';
import { appLink } from './links';
import { MODULE_LOOK } from './module-look';

interface Page { id: string; label: string; icon: string; href: string; adminOnly?: boolean }

const HOME: Page = { id: 'dashboard', label: 'Start', icon: 'house', href: '/dashboard' };

/** A module's own pages; modules with a single page need no entry. */
const MODULE_PAGES: Record<string, Page[]> = {
  tasks: [
    { id: 'tasks', label: 'Aufgaben', icon: 'checkCircle', href: '/tasks' },
    { id: 'templates', label: 'Vorlagen', icon: 'copy', href: '/tasks/templates', adminOnly: true },
  ],
  recipes: [
    { id: 'recipes', label: 'Rezepte', icon: 'chefHat', href: '/recipes' },
    { id: 'meal-plan', label: 'Wochenplan', icon: 'calendar', href: '/recipes/meal-plan' },
  ],
  documents: [
    { id: 'documents', label: 'Dokumente', icon: 'folder', href: '/documents' },
    { id: 'scan', label: 'Eingang', icon: 'inbox', href: '/documents/scan' },
    { id: 'ask', label: 'KI fragen', icon: 'help', href: '/documents/ask' },
    { id: 'tax', label: 'Steuern', icon: 'landmark', href: '/documents/steuer' },
  ],
  sport: [
    { id: 'sport', label: 'Übersicht', icon: 'bike', href: '/sport' },
    { id: 'routes', label: 'Strecken', icon: 'mapPin', href: '/sport/routes' },
  ],
};

const ADMIN_PAGES: Page[] = [
  { id: 'users', label: 'Familienmitglieder', icon: 'users', href: '/admin/users' },
  { id: 'recipe-photos', label: 'Rezept-Fotos', icon: 'scan', href: '/admin/recipe-photos' },
];

export function DesignAppShell({ moduleKey, children }: { moduleKey: string | null; children: ReactNode }) {
  const pathname = usePathname();
  const { user, sessionReady } = useUser();
  const [more, setMore] = useState(false);

  const isAdmin = user?.role === 'ADMIN';
  const mayUse = (key: string) => isAdmin || (user?.modules ?? []).includes(key);
  const apps: Page[] = MODULES.filter((m) => mayUse(m.key))
    .map((m) => ({ id: m.key, label: m.name, icon: MODULE_LOOK[m.key].icon, href: `/${m.key}` }));

  const active = MODULES.find((m) => m.key === moduleKey);
  const own = (moduleKey && MODULE_PAGES[moduleKey]?.filter((p) => !p.adminOnly || isAdmin))
    || apps.filter((a) => a.id === moduleKey);
  const pages = active ? own : [HOME, ...apps];

  // The longest matching address wins: /tasks/templates is "Vorlagen", not "Aufgaben"
  const current = [...pages, ...ADMIN_PAGES]
    .filter((p) => pathname === p.href || pathname.startsWith(`${p.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.id ?? null;

  const entry = ({ id, label, icon, href }: Page): SidebarItem => ({ id, label, icon, href, current: id === current });
  const sections: SidebarSection[] = active
    ? [
        { id: 'module', items: own.map(entry) },
        { id: 'apps', title: 'Alle Apps', collapsible: true, items: [HOME, ...apps.filter((a) => a.id !== moduleKey)].map(entry) },
      ]
    : [
        { id: 'home', items: [entry(HOME)] },
        { id: 'apps', title: 'Apps', items: apps.map(entry) },
        ...(isAdmin ? [{ id: 'admin', title: 'Verwaltung', items: ADMIN_PAGES.map(entry) }] : []),
      ];

  const tabs: TabItem[] = (active ? [...own.slice(0, 3), HOME] : pages.slice(0, 4))
    .map(({ id, label, icon, href }) => ({ id, label, icon, href }));

  const logo = <Logo small><Icon name={active ? MODULE_LOOK[active.key].icon : 'house'} /></Logo>;
  const openProfile = () => setMore(true);

  async function handleLogout() {
    try { await logout(); } finally { window.location.href = '/login'; }
  }

  return (
    <>
      <SkipLink>Zum Inhalt springen</SkipLink>
      <PageProvider>
        {({ footer }) => (
          <AppShell
            topBar={<PageTopBar link={appLink} titleFollows />}
            footer={footer}
            mainProps={{ id: 'main-content', tabIndex: -1 }}
            nav={(
              <TabBar label="Navigation" items={tabs} current={current} link={appLink}
                more={{ label: 'Apps', icon: 'grid', onClick: () => setMore(true), active: more }} />
            )}
            sidebar={(
              <Sidebar label="Seiten" brand={{ logo, name: active?.name ?? 'FamilyAdmin' }} sections={sections} link={appLink}
                foot={user && <SidebarProfile name={user.name} detail="Profil und Abmelden" onClick={openProfile} />} />
            )}
          >
            {!sessionReady || !user ? null : active && !mayUse(active.key) ? (
              <div className="ds-content">
                <EmptyState icon="shield" title={`Kein Zugriff auf ${active.name}`}
                  text="Diese App ist für dein Konto nicht freigeschaltet. Frag einen Admin, wenn du sie brauchst." />
              </div>
            ) : children}
          </AppShell>
        )}
      </PageProvider>
      <MoreSheet open={more} onClose={() => setMore(false)} title="Apps" closeLabel="Schließen" link={appLink}
        top={user && (
          <Group label="Konto">
            <Row lead={<Avatar name={user.name} />} title={user.name} subtitle="Profil und Einstellungen"
              href="/profile" link={(p) => <>{appLink(p)}</>} />
          </Group>
        )}
        tiles={[HOME, ...apps, ...(isAdmin ? ADMIN_PAGES : [])].map((p) => ({
          id: p.id, label: p.id === 'users' ? 'Familie' : p.label, icon: p.icon, href: p.href, current: p.id === (moduleKey ?? current),
        }))}
        extra={<Button icon="logout" onClick={handleLogout}>Abmelden</Button>}
      />
      <Toasts label="Mitteilungen" />
    </>
  );
}
