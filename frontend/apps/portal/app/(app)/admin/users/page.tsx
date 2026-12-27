'use client';

/** Family members (admins only): one row per person; adding, changing and passwords in a sheet. */

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@familyadmin/shared/api';
import { ErrorNote, HeadAction, LoadingRows, Page, useSubmit } from '@familyadmin/shared/design/Page';
import {
  Button, ButtonRow, EmptyState, Field, Group, Initials, Row, Select, Sheet, Status, confirmSheet, nameColor,
} from '@familyadmin/shared/foundation/Design';
import { CheckboxGroupField } from '@familyadmin/shared/foundation/DesignForm';
import { toast } from '@familyadmin/shared/foundation/toast';
import { MODULES } from '@familyadmin/shared/modules';
import { useUser } from '@familyadmin/shared/user-context';

type Role = 'ADMIN' | 'MEMBER';
interface UserEntry { id: string; name: string; email: string; role: Role; modules?: string[] }

const ALL_MODULES = MODULES.map((m) => m.key);
const FORM_ID = 'user-form';

export default function AdminUsersPage() {
  const { user: me } = useUser();
  const router = useRouter();
  const [users, setUsers] = useState<UserEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [target, setTarget] = useState<UserEntry | 'new' | null>(null);
  const [password, setPassword] = useState<UserEntry | null>(null);

  useEffect(() => {
    if (me && me.role !== 'ADMIN') router.replace('/dashboard');
  }, [me, router]);

  function load() {
    setFailed(false);
    apiFetch<UserEntry[]>('/api/admin/users').then(setUsers).catch(() => setFailed(true));
  }
  useEffect(load, []);

  async function remove(u: UserEntry) {
    if (!(await confirmSheet({
      title: `„${u.name}“ löschen?`, text: 'Das kann nicht rückgängig gemacht werden.', confirm: 'Löschen', danger: true,
    }))) return;
    try {
      await apiFetch(`/api/admin/users/${u.id}`, { method: 'DELETE' });
      setUsers((prev) => prev?.filter((x) => x.id !== u.id) ?? null);
      setTarget(null);
      toast('Familienmitglied gelöscht');
    } catch {
      toast('Familienmitglied konnte nicht gelöscht werden.');
    }
  }

  function saved(u: UserEntry) {
    setUsers((prev) => (prev?.some((x) => x.id === u.id) ? prev.map((x) => (x.id === u.id ? u : x)) : [...(prev ?? []), u]));
    setTarget(null);
    toast('Gespeichert');
  }

  return (
    <Page title="Familienmitglieder" back={{ label: 'Start', href: '/dashboard' }} count={users?.length}
      actions={<HeadAction primary label="Mitglied hinzufügen" icon="plus" onClick={() => setTarget('new')} />}>
      {failed && <ErrorNote onRetry={load}>Benutzer konnten nicht geladen werden.</ErrorNote>}
      {!users && !failed && <LoadingRows />}
      {users?.length === 0 && <EmptyState icon="users" text="Noch keine Familienmitglieder." />}
      {users && users.length > 0 && (
        <Group label="Familienmitglieder">
          {users.map((u) => (
            <Row key={u.id} lead={<Initials name={u.name} color={nameColor(u.name)} />} title={u.name}
              subtitle={[u.email, u.role === 'ADMIN' ? 'alle Apps'
                : MODULES.filter((m) => u.modules?.includes(m.key)).map((m) => m.name).join(', ') || 'keine Apps']}
              subtitleWrap end={u.role === 'ADMIN' ? <Status tone="accent">Admin</Status> : undefined}
              chevron onClick={() => setTarget(u)} />
          ))}
        </Group>
      )}
      <UserSheet target={target} mayDelete={target !== null && target !== 'new' && target.id !== me?.id}
        onClose={() => setTarget(null)} onSaved={saved} onDelete={remove}
        onPassword={(u) => { setTarget(null); setPassword(u); }} />
      <PasswordSheet user={password} onClose={() => setPassword(null)} />
    </Page>
  );
}

function UserSheet({ target, mayDelete, onClose, onSaved, onDelete, onPassword }: {
  target: UserEntry | 'new' | null; mayDelete: boolean; onClose: () => void;
  onSaved: (u: UserEntry) => void; onDelete: (u: UserEntry) => void; onPassword: (u: UserEntry) => void;
}) {
  const [busy, setBusy] = useState(false);
  const user = target === 'new' ? null : target;
  return (
    <Sheet open={target !== null} onClose={onClose} closeLabel="Schließen"
      title={user ? user.name : 'Familienmitglied hinzufügen'}
      foot={<Button variant="primary" type="submit" form={FORM_ID} busy={busy}>Speichern</Button>}>
      {target && (
        <div className="ds-stack">
          <UserForm key={user?.id ?? 'new'} user={user} onSaved={onSaved} onBusy={setBusy} />
          {user && (
            <ButtonRow align="start">
              <Button onClick={() => onPassword(user)}>Passwort zurücksetzen</Button>
              {mayDelete && <Button variant="danger" icon="trash" onClick={() => onDelete(user)}>Löschen</Button>}
            </ButtonRow>
          )}
        </div>
      )}
    </Sheet>
  );
}

function UserForm({ user, onSaved, onBusy }: { user: UserEntry | null; onSaved: (u: UserEntry) => void; onBusy: (busy: boolean) => void }) {
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>(user?.role ?? 'MEMBER');
  const [modules, setModules] = useState<string[]>(user ? user.modules ?? ALL_MODULES : []);

  const { error, busy, submit } = useSubmit(async () => {
    const put = (id: string, body: object) =>
      apiFetch<UserEntry>(`/api/admin/users/${id}`, { method: 'PUT', body: JSON.stringify(body) });
    if (user) return onSaved(await put(user.id, { name, email, role, modules }));
    const created = await apiFetch<UserEntry>('/api/admin/users', {
      method: 'POST', body: JSON.stringify({ name, email, password, modules }),
    });
    // New accounts start as members; the role is set in a second step
    onSaved(role === 'ADMIN' ? await put(created.id, { name, email, role }) : created);
  }, 'Speichern fehlgeschlagen.');
  useEffect(() => onBusy(busy), [busy, onBusy]);

  return (
    <form id={FORM_ID} className="ds-stack" onSubmit={submit}>
      {error && <ErrorNote>{error}</ErrorNote>}
      <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} required autoComplete="off" />
      <Field label="E-Mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="off" />
      {!user && (
        <Field label="Passwort" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
          required minLength={8} help="Mindestens 8 Zeichen" autoComplete="new-password" />
      )}
      <Select label="Rolle" value={role} onChange={(e) => setRole(e.target.value as Role)}
        help={role === 'ADMIN' ? 'Admins haben Zugriff auf alle Apps.' : undefined}>
        <option value="MEMBER">Mitglied</option>
        <option value="ADMIN">Admin</option>
      </Select>
      {role === 'MEMBER' && (
        <CheckboxGroupField label="Apps" options={MODULES.map((m) => ({ value: m.key, label: m.name }))} value={modules} onChange={setModules} />
      )}
    </form>
  );
}

function PasswordSheet({ user, onClose }: { user: UserEntry | null; onClose: () => void }) {
  const [password, setPassword] = useState('');
  const close = () => { setPassword(''); onClose(); };
  const { error, busy, submit } = useSubmit(async () => {
    await apiFetch(`/api/admin/users/${user!.id}/password`, { method: 'PUT', body: JSON.stringify({ newPassword: password }) });
    close();
    toast('Passwort geändert, bestehende Sitzungen sind beendet');
  }, 'Passwort konnte nicht zurückgesetzt werden.');
  return (
    <Sheet open={user !== null} onClose={close} closeLabel="Schließen" title="Passwort zurücksetzen" subtitle={user?.name}
      foot={<Button variant="primary" type="submit" form="password-form" busy={busy}>Zurücksetzen</Button>}>
      <form id="password-form" className="ds-stack" onSubmit={submit}>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Field label="Neues Passwort" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
          required minLength={8} help="Mindestens 8 Zeichen" autoComplete="new-password" />
      </form>
    </Sheet>
  );
}
