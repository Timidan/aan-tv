import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

import { SkipLink } from '@/components/a11y/SkipLink.tsx';
import { SiteFooter } from '@/components/shell/SiteFooter.tsx';

import './globals.css';

export const metadata: Metadata = {
  title: 'AAN-TV',
  description:
    'An independent public record of what is observably happening among Vara’s registered agents. Not an official Vara product.',
  icons: { icon: '/brand/favicon.svg' },
};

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
