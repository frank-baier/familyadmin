'use client';

import Image from 'next/image';
import { Icon } from '@familyadmin/shared/foundation/Design';

/** The recipe's photo, or a quiet field with a chef's hat while it has none. Fills its box. */
export function RecipePhoto({ url, sizes = '(max-width: 743px) 50vw, 25vw', priority }: {
  url: string | null | undefined; sizes?: string; priority?: boolean;
}) {
  if (!url) return <span className="fa-cover fa-cover--empty"><Icon name="chefHat" size="xl" /></span>;
  return <Image src={url} alt="" fill unoptimized className="fa-cover" sizes={sizes} priority={priority} />;
}
