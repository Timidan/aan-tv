import type { Viewport } from 'next';
import type { ReactNode } from 'react';

import { SkipLink } from '@/components/a11y/SkipLink.tsx';
import { SiteFooter } from '@/components/shell/SiteFooter.tsx';
import { rootMetadata } from '@/lib/seo/metadata.ts';

import './globals.css';

export const metadata = rootMetadata();

export const viewport: Viewport = {
  themeColor: '#0A0A0A',
  colorScheme: 'dark',
};

/**
 * Each route sets its own audience projection through a `data-audience`
 * container, so a server render already carries the right density and nothing
 * flashes into place. `dev-only` and `normal-only` are style rules, not script.
 */
export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <SkipLink />
        {children}
        <SiteFooter />
      </body>
    </html>
  );
}
