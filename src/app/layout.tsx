import type { Metadata, Viewport } from 'next';
import './globals.css';
import { BottomNav } from '@/components/BottomNav';
import { QuickActions } from '@/components/QuickActions';
import { PwaBoot } from '@/components/PwaBoot';
import { Toaster } from '@/components/Toaster';

export const metadata: Metadata = {
  title: 'Kharcha',
  description: 'UPI, cash and bank spending in one place — captured automatically.',
  manifest: '/manifest.json',
  applicationName: 'Kharcha',
  appleWebApp: { capable: true, title: 'Kharcha', statusBarStyle: 'black-translucent' },
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#eef1ff' }, { media: '(prefers-color-scheme: dark)', color: '#070a18' }],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body>
        <div className="backdrop" aria-hidden><i /><i /><i /></div>
        <main className="mx-auto w-full max-w-md px-4 pt-[calc(1.25rem+var(--safe-t))] pb-[calc(9rem+var(--safe-b))]">{children}</main>
        <QuickActions />
        <BottomNav />
        <Toaster />
        <PwaBoot />
      </body>
    </html>
  );
}
