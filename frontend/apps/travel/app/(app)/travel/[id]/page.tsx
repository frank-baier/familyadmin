'use client';

/**
 * One trip: what matters now (dates, key information) on top, the rest in tabs.
 */

import { use, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { formatSpan } from '@familyadmin/shared/design/format';
import { ErrorNote, HeadAction, LoadingRows, Page } from '@familyadmin/shared/design/Page';
import {
  EmptyState, Group, IconChip, Row, SectionHead, Segment, Skeleton, Tabs, confirmSheet,
} from '@familyadmin/shared/foundation/Design';
import { toast } from '@familyadmin/shared/foundation/toast';
import { useUser } from '@familyadmin/shared/user-context';
import { DocumentsList } from '@/components/travel/DocumentsList';
import { HighlightsList } from '@/components/travel/HighlightsList';
import { PackingList } from '@/components/travel/PackingList';
import { TransportList } from '@/components/travel/TransportList';
import { TripCover } from '@/components/travel/TripCover';
import type { TripMapProps } from '@/components/travel/TripMap';
import { deleteTrip, getTrip } from '@/lib/travel';
import type { Trip, TripKeyInfo } from '@/lib/travel';
import { getLegs } from '@/lib/travel-transport';
import type { TransportLeg } from '@/lib/travel-transport';

const TripMap = dynamic<TripMapProps>(
  () => import('@/components/travel/TripMap').then((m) => ({ default: m.TripMap })),
  { ssr: false, loading: () => <Skeleton variant="block" /> },
);

const BACK = { label: 'Reisen', href: '/travel' };

// ─── Accommodation table (Reiseplan tab) ─────────────────────────────────────

// Meta-lines to strip when extracting address (check-in/out, booking refs, transit notes)
const META_RE = /^(check-in|check-out|buchung|ref:|nacht:|arriving|departing|staying|powered site|price|additional|your group)/i;
// First-line patterns that indicate a hotel/camp name rather than an address
const HOTEL_NAME_RE = /resort|hotel|parks|lodge|big4|tasman|airways|garden|coral|holiday|camping|beach house/i;
const STREET_LINE_RE = /\b(drive|dr|road|rd|street|st\b|avenue|ave|esplanade|way|lane|parade|circuit|crescent|boulevard|blvd|harbour)\b/i;

function mapsUrl(query: string) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function isAddressLine(line: string, index: number): boolean {
  if (META_RE.test(line)) return false;
  if (index === 0 && HOTEL_NAME_RE.test(line) && !/^\d/.test(line)) return false;
  if (STREET_LINE_RE.test(line) || /^\d+\s/.test(line)) return true;
  if (index > 0 && line.includes(',') && !/Buchung|Ref:|Check/i.test(line)) return true;
  return false;
}

function KeyInfoValue({ info }: { info: TripKeyInfo }) {
  const lines = info.value.split('\n').map(l => l.trim()).filter(Boolean);
  const query = `${info.label} ${extractAddress(info.value)}`.trim();
  return (
    <>
      {lines.map((line, i) => (
        <span key={i}>
          {i > 0 && '\n'}
          {isAddressLine(line, i) ? (
            <a href={mapsUrl(query)} target="_blank" rel="noopener noreferrer" className="fa-link">
              {line}
            </a>
          ) : line}
        </span>
      ))}
    </>
  );
}

function parseCheckDate(value: string, type: 'in' | 'out'): string | null {
  const keyword = type === 'in' ? 'check-in' : 'check-out';
  for (const line of value.split('\n')) {
    if (line.toLowerCase().includes(keyword)) {
      const german = line.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
      if (german) return `${german[1].padStart(2, '0')}.${german[2].padStart(2, '0')}.${german[3]}`;
      const iso = line.match(/(\d{4})-(\d{2})-(\d{2})/);
      if (iso) return `${iso[3]}.${iso[2]}.${iso[1]}`;
      const eng = line.match(/(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{4})/i);
      if (eng) {
        const months: Record<string, string> = { Jan:'01',Feb:'02',Mar:'03',Apr:'04',May:'05',Jun:'06',Jul:'07',Aug:'08',Sep:'09',Oct:'10',Nov:'11',Dec:'12' };
        return `${eng[1].padStart(2,'0')}.${months[eng[2]] ?? '01'}.${eng[3]}`;
      }
    }
  }
  return null;
}

function extractAddress(value: string): string {
  const lines = value.split('\n').map(l => l.trim()).filter(Boolean);
  return lines
    .filter((line, i) => {
      if (META_RE.test(line)) return false;
      if (i === 0 && HOTEL_NAME_RE.test(line) && !line.match(/^\d/)) return false;
      return true;
    })
    .join(', ');
}

// Extracts the most recognisable city/suburb from a comma-joined address string.
const STATE_COUNTRY_RE = /^(QLD|NSW|VIC|SA|WA|TAS|NT|ACT|Queensland|New South Wales|Victoria|South Australia|Western Australia|Tasmania|Australien|Australia|Katar|Qatar)\b/i;
const STREET_KEYWORD_RE = /\b(drive|dr|road|rd|street|st\b|avenue|ave|esplanade|way|lane|place|court|ct|boulevard|blvd|highway|hwy)\b/i;

function extractCity(address: string): string {
  if (!address) return '';
  for (const seg of address.split(',').map(s => s.trim()).filter(Boolean)) {
    if (STATE_COUNTRY_RE.test(seg)) continue;
    // Strip leading 4-digit postcode (e.g. "4879 Trinity Beach")
    const s = seg.replace(/^\d{4,5}\s+/, '').trim();
    if (/^(\d|cnr\b|corner\b)/i.test(s)) continue; // street number or "Cnr"
    if (STREET_KEYWORD_RE.test(s)) continue;        // street name
    if (s.length >= 3) return s;
  }
  return '';
}

function dateStrToKey(s: string | null): number {
  if (!s) return 99999999;
  const m = s.match(/(\d{2})\.(\d{2})\.(\d{4})/);
  if (m) return parseInt(m[3]) * 10000 + parseInt(m[2]) * 100 + parseInt(m[1]);
  return 99999999;
}

function keyToDateStr(key: number): string {
  const year  = Math.floor(key / 10000);
  const month = Math.floor((key % 10000) / 100);
  const day   = key % 100;
  return `${String(day).padStart(2, '0')}.${String(month).padStart(2, '0')}.${year}`;
}

function parseSortKey(value: string): number {
  const ci = parseCheckDate(value, 'in');
  if (ci) return dateStrToKey(ci);
  // Transit "Nacht: 10./11.08.2026" — take first date found
  const m = value.match(/(\d{1,2})\.\/?(?:\d{1,2}\.)?(\d{2})\.(\d{4})/);
  if (m) return parseInt(m[3]) * 10000 + parseInt(m[2]) * 100 + parseInt(m[1]);
  return 99999999;
}

function formatPeriod(inKey: number, outKey: number): string {
  const inStr  = keyToDateStr(inKey);
  const outStr = keyToDateStr(outKey);
  return `${inStr.slice(0, 5)} – ${outStr.slice(0, 5)}.${outStr.slice(6)}`;
}

// ─── Key-info type detection & sorting ───────────────────────────────────────

type KiType = 'transit' | 'car_rental' | 'accommodation' | 'other';

function detectKiType(ki: { label: string; value: string }): KiType {
  const lbl = ki.label.toLowerCase();
  const val = ki.value.toLowerCase();
  if (/mietwagen|camper|wohnmobil|car hire|rental car/i.test(lbl)) return 'car_rental';
  if (/transit|stpc|stopover/i.test(lbl)) return 'transit';
  if (/check-in|check-out/i.test(val)) return 'accommodation';
  if (/hotel|lodge|resort|park|hostel|camp|pension|b&b|big4|tasman|coral|garden/i.test(lbl)) return 'accommodation';
  return 'other';
}

const KI_TYPE_ORDER: Record<KiType, number> = { transit: 0, car_rental: 1, accommodation: 2, other: 9 };

const KI_TYPE_STYLE: Record<KiType, { icon: string; label: string }> = {
  transit: { icon: 'pause', label: 'Transit' },
  car_rental: { icon: 'fuel', label: 'Mietwagen' },
  accommodation: { icon: 'house', label: 'Unterkunft' },
  other: { icon: 'info', label: 'Info' },
};

function sortKeyInfos(keyInfos: { label: string; value: string; id: string; position: number }[]) {
  return [...keyInfos].sort((a, b) => {
    const aDate = parseSortKey(a.value);
    const bDate = parseSortKey(b.value);
    if (aDate !== bDate) return aDate - bDate;
    return KI_TYPE_ORDER[detectKiType(a)] - KI_TYPE_ORDER[detectKiType(b)];
  });
}

type TableRow =
  | { kind: 'accom'; period: string; name: string; city: string; address: string }
  | { kind: 'gap';   period: string };

function AccommodationTable({ keyInfos }: { keyInfos: TripKeyInfo[] }) {
  const accomRows = keyInfos
    .filter(ki => !ki.label.toLowerCase().includes('mietwagen'))
    .map(ki => {
      const checkIn  = parseCheckDate(ki.value, 'in');
      const checkOut = parseCheckDate(ki.value, 'out');
      const inKey    = checkIn ? dateStrToKey(checkIn) : parseSortKey(ki.value);
      const outKey   = checkOut ? dateStrToKey(checkOut) : 99999999;
      const period   = checkIn && checkOut
        ? formatPeriod(inKey, outKey)
        : checkIn ?? checkOut ?? '–';
      const address  = extractAddress(ki.value);
      const city     = extractCity(address);
      return { inKey, outKey, name: ki.label, city, address, period };
    })
    .sort((a, b) => a.inKey - b.inKey);

  if (accomRows.length === 0) {
    return <EmptyState icon="house" text="Keine Unterkünfte erfasst." />;
  }

  // Interleave gap rows wherever consecutive entries don't connect
  const rows: TableRow[] = [];
  for (let i = 0; i < accomRows.length; i++) {
    const cur = accomRows[i];
    rows.push({ kind: 'accom', period: cur.period, name: cur.name, city: cur.city, address: cur.address });
    const next = accomRows[i + 1];
    if (next && cur.outKey < 99999999 && next.inKey > cur.outKey) {
      rows.push({ kind: 'gap', period: formatPeriod(cur.outKey, next.inKey) });
    }
  }

  return (
    <Group label="Unterkünfte">
      {rows.map((row, i) => (row.kind === 'gap' ? (
        <Row key={i} title={<span className="fa-gap">Unterkunft fehlt noch</span>} value={row.period} />
      ) : (
        <Row key={i} title={row.name} subtitle={[row.city, row.address].filter((v, k, all) => v && all.indexOf(v) === k)} subtitleWrap
          value={row.period} external={Boolean(row.address)}
          href={row.address ? mapsUrl(`${row.name} ${row.address}`) : undefined} />
      )))}
    </Group>
  );
}

const TABS = [
  { id: 'packing', label: 'Packliste' },
  { id: 'itinerary', label: 'Reiseplan' },
  { id: 'transport', label: 'Transport' },
  { id: 'map', label: 'Karte' },
  { id: 'highlights', label: 'Highlights' },
  { id: 'documents', label: 'Dokumente' },
];

export default function TripDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { user } = useUser();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [legs, setLegs] = useState<TransportLeg[]>([]);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState('packing');
  const [packing, setPacking] = useState<'shared' | 'personal'>('shared');

  useEffect(() => {
    Promise.all([getTrip(id), getLegs(id)])
      .then(([t, l]) => { setTrip(t); setLegs(l); })
      .catch(() => setFailed(true));
  }, [id]);

  if (!trip) {
    return (
      <Page title="Reise" back={BACK}>
        {failed ? <ErrorNote>Reise nicht gefunden oder kein Zugriff.</ErrorNote> : <LoadingRows />}
      </Page>
    );
  }

  const keyInfos = sortKeyInfos(trip.keyInfos) as TripKeyInfo[];
  const canDelete = user?.role === 'ADMIN' || trip.createdBy.id === user?.id;

  async function remove() {
    if (!trip || !(await confirmSheet({
      title: `„${trip.title || trip.destination}“ löschen?`, text: 'Packlisten, Transport und Reisedaten werden mit gelöscht.',
      confirm: 'Löschen', danger: true,
    }))) return;
    try {
      await deleteTrip(trip.id);
      router.push('/travel');
    } catch {
      toast('Reise konnte nicht gelöscht werden.');
    }
  }

  return (
    <Page title={trip.title || trip.destination} barTitle="Reise" back={BACK}
      subtitle={[trip.title && trip.title !== trip.destination && trip.destination, formatSpan(trip.startDate, trip.endDate)].filter(Boolean).join(' · ')}
      actions={canDelete && <HeadAction label="Löschen" icon="trash" onClick={remove} />}>
      {trip.coverPhotoUrl && <div className="fa-banner"><TripCover trip={trip} /></div>}
      {trip.description && <p className="fa-pre">{trip.description}</p>}

      {keyInfos.length > 0 && (
        <section>
          <SectionHead title="Wichtige Infos" />
          <Group label="Wichtige Infos">
            {keyInfos.map((info) => {
              const look = KI_TYPE_STYLE[detectKiType(info)];
              return (
                <Row key={info.id} lead={<IconChip icon={look.icon} label={look.label} color="neutral" size="md" />} leadAlign="start"
                  title={info.label} wrap subtitle={<span className="fa-pre"><KeyInfoValue info={info} /></span>} subtitleWrap />
              );
            })}
          </Group>
        </section>
      )}

      <Tabs label="Reisebereiche" items={TABS} value={tab} onChange={setTab} idBase="trip" />
      <div role="tabpanel" id={`trip-panel-${tab}`} aria-labelledby={`trip-${tab}`} className="ds-stack">
        {tab === 'packing' && (
          <>
            <Segment label="Packliste" value={packing} onChange={setPacking}
              options={[{ value: 'shared', label: 'Gemeinsam' }, { value: 'personal', label: 'Meine' }]} />
            <PackingList key={packing} tripId={id} personal={packing === 'personal'} currentUserId={user?.id} />
          </>
        )}
        {tab === 'itinerary' && <AccommodationTable keyInfos={keyInfos} />}
        {tab === 'transport' && <TransportList tripId={id} />}
        {tab === 'map' && <TripMap tripId={id} legs={legs} keyInfos={keyInfos} destination={trip.destination} />}
        {tab === 'highlights' && <HighlightsList tripId={id} />}
        {tab === 'documents' && <DocumentsList tripId={id} emailToken={trip.emailToken} />}
      </div>
    </Page>
  );
}
