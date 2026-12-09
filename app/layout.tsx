import type { Metadata } from 'next';
import { Bricolage_Grotesque, DM_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

// Fonts are downloaded at build time and served from the app itself, so they work offline.
const display = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-display', display: 'swap' });
const body = DM_Sans({ subsets: ['latin'], variable: '--font-body', display: 'swap' });

export const metadata: Metadata = {
  title: 'TP Edge',
  description: 'TP Edge: a discipline-first trading journal. Your data stays on your device.',
  appleWebApp: { capable: true, title: 'TP Edge' },
};

// Empty at the site root, e.g. '/trading-journal' when hosted under a repo name.
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

// Runs before the page paints so there is no flash: saved choice, otherwise white (light).
const themeScript = `try{var t=localStorage.getItem('tpedge-theme');if(t==='dark'){document.documentElement.dataset.theme='dark';var m=document.querySelector('meta[name=theme-color]');if(m)m.setAttribute('content','#130c11');}}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="light" className={`${display.variable} ${body.variable}`} suppressHydrationWarning>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#ffffff" />
        <link rel="manifest" href={`${base}/manifest.webmanifest`} />
        <link rel="icon" href={`${base}/icons/icon-192.png`} />
        <link rel="apple-touch-icon" href={`${base}/icons/icon-192.png`} />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
