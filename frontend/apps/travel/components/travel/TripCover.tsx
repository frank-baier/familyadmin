import Image from 'next/image';
import { Icon } from '@familyadmin/shared/foundation/Design';
import type { Trip } from '@/lib/travel';

/** The trip's photo, or a quiet field with a plane while it has none. */
export function TripCover({ trip }: { trip: Trip }) {
  if (!trip.coverPhotoUrl) return <span className="fa-cover fa-cover--empty"><Icon name="plane" size="xl" /></span>;
  return <Image src={trip.coverPhotoUrl} alt="" fill className="fa-cover" sizes="(max-width: 743px) 100vw, 33vw" />;
}
