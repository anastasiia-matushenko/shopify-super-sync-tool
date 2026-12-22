import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Navigation } from '@/components/navigation';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Sync Console', template: '%s | Sync Console' },
  description: 'Manage catalog, stock, exports, and order forwarding.',
};
export const dynamic = 'force-dynamic';

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="app-shell">
          <Navigation />
          <main className="workspace" id="main">
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
