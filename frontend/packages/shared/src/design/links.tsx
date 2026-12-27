'use client';

import type { ReactNode } from 'react';
import { ModuleLink } from '../nav/ModuleLink';

/** The design system's `link` slot: our router, also across module hosts. */
export const appLink = (props: { href: string; className: string; children: ReactNode; onClick?: () => void }) => (
  <ModuleLink {...props} />
);
