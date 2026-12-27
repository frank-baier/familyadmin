'use client';

/**
 * Start page: what is due next in the family, then the apps.
 * Each block shows only if the person may open its module; a block that fails to load stays out.
 */

import { useEffect, useState } from 'react';
import { apiFetch } from '@familyadmin/shared/api';
import { useCanUse } from '@familyadmin/shared/module-access';
import { MODULES } from '@familyadmin/shared/modules';
import { useUser } from '@familyadmin/shared/user-context';
import { Change, Eur, daysUntil, formatDay, formatSpan, relativeDay } from '@familyadmin/shared/design/format';
import { appLink } from '@familyadmin/shared/design/links';
import { MODULE_LOOK } from '@familyadmin/shared/design/module-look';
import {
  EmptyState, Group, IconChip, Initials, PageLayout, Row, SectionHead, StatBand, nameColor, type StatItem,
} from '@familyadmin/shared/foundation/Design';
import { PageHead } from '@familyadmin/shared/foundation/DesignShell';

interface Task { id: string; title: string; status: string; dueDate: string | null; assignee: { name: string } | null }
interface Trip { id: string; title: string; destination: string; startDate: string; endDate: string }
interface Portfolio {
  id: string;
  totalCurrentValue: number;
  positions: { gainLossSinceYesterday: number | null }[];
}

/** undefined while loading, null when the module is off or its data did not load. */
function useModuleData<T>(module: string, path: string): T | null | undefined {
  const { user } = useUser();
  const allowed = useCanUse(module);
  const [data, setData] = useState<T | null>();
  useEffect(() => {
    if (!user || !allowed) return;
    apiFetch<T>(path).then(setData).catch((err) => { console.error(err); setData(null); });
  }, [user, allowed, path]);
  return user && !allowed ? null : data;
}

function greeting(hour: number): string {
  if (hour < 12) return 'Guten Morgen';
  return hour < 17 ? 'Guten Tag' : 'Guten Abend';
}

export function Dashboard() {
  const { user } = useUser();
  const tasks = useModuleData<Task[]>('tasks', '/api/tasks');
  const trips = useModuleData<Trip[]>('travel', '/api/trips');
  const portfolios = useModuleData<Portfolio[]>('finance', '/api/portfolios');
  if (!user) return null;

  const now = new Date();
  const open = tasks?.filter((t) => t.status !== 'DONE') ?? [];
  const overdue = open.filter((t) => t.dueDate && daysUntil(t.dueDate) < 0).length;
  const next = open.filter((t) => t.dueDate)
    .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!)).slice(0, 5);
  const trip = trips?.filter((t) => daysUntil(t.endDate) >= 0)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];

  const stats: StatItem[] = [];
  if (tasks !== null) {
    stats.push({
      label: 'Offene Aufgaben', icon: 'checkCircle', href: '/tasks', loading: !tasks, value: open.length,
      context: overdue ? `${overdue} überfällig` : 'nichts überfällig',
    });
  }
  if (trips !== null) {
    stats.push({
      label: 'Nächste Reise', icon: 'plane', href: trip ? `/travel/${trip.id}` : '/travel', loading: !trips,
      value: trip ? trip.destination : 'Keine',
      context: trip ? (daysUntil(trip.startDate) <= 0 ? 'läuft gerade' : relativeDay(trip.startDate)) : 'noch nichts geplant',
    });
  }
  if (portfolios !== null) {
    const value = portfolios?.reduce((sum, p) => sum + p.totalCurrentValue, 0) ?? 0;
    const today = portfolios?.flatMap((p) => p.positions).reduce((sum, p) => sum + (p.gainLossSinceYesterday ?? 0), 0) ?? 0;
    stats.push({
      label: 'Depots', icon: 'trending', href: '/finance', loading: !portfolios, value: <Eur value={value} decimals={0} />,
      delta: value - today > 0 ? <Change value={(today / (value - today)) * 100} label="seit gestern" /> : undefined,
      context: 'seit gestern',
    });
  }

  const apps = MODULES.filter((m) => user.role === 'ADMIN' || (user.modules ?? []).includes(m.key));
  const appList = (
    <section>
      <SectionHead title="Apps" />
      <Group label="Apps">
        {apps.map((m) => (
          <Row key={m.key} lead={<IconChip icon={MODULE_LOOK[m.key].icon} color={MODULE_LOOK[m.key].color} />}
            title={m.name} subtitle={MODULE_LOOK[m.key].hint} href={`/${m.key}`} link={appLink} />
        ))}
      </Group>
    </section>
  );

  return (
    <>
      <PageHead title={`${greeting(now.getHours())}, Familie Baier`} barTitle="Start"
        subtitle={now.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })} />
      <div className="ds-content">
        {stats.length > 0 && <StatBand items={stats} link={appLink} />}
        {!tasks ? appList : (
          <PageLayout
            main={(
              <>
                <section>
                  <SectionHead title="Als Nächstes fällig" />
                  {next.length === 0 ? (
                    <EmptyState icon="checkCircle" title="Nichts fällig" text="Keine offene Aufgabe hat ein Datum." />
                  ) : (
                    <Group label="Als Nächstes fällig">
                      {next.map((t) => (
                        <Row key={t.id} title={t.title} subtitle={t.assignee?.name ?? 'Nicht zugewiesen'}
                          lead={t.assignee
                            ? <Initials name={t.assignee.name} color={nameColor(t.assignee.name)} />
                            : <IconChip icon="user" color="neutral" size="md" round />}
                          value={formatDay(t.dueDate!)} meta={relativeDay(t.dueDate!)}
                          metaTone={daysUntil(t.dueDate!) < 0 ? 'negative' : daysUntil(t.dueDate!) === 0 ? 'warning' : undefined}
                          href={`/tasks/${t.id}`} link={appLink} />
                      ))}
                      <Row title="Alle Aufgaben" more href="/tasks" link={appLink} />
                    </Group>
                  )}
                </section>
                {trip && (
                  <section>
                    <SectionHead title="Nächste Reise" />
                    <Group label="Nächste Reise">
                      <Row lead={<IconChip icon="plane" color={MODULE_LOOK.travel.color} />} title={trip.title}
                        subtitle={[trip.destination, formatSpan(trip.startDate, trip.endDate)]}
                        href={`/travel/${trip.id}`} link={appLink} />
                    </Group>
                  </section>
                )}
              </>
            )}
            aside={appList}
          />
        )}
      </div>
    </>
  );
}
