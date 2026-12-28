import type { Metadata, Viewport } from 'next';
import './globals.css';
import { SwRegister } from '@/components/SwRegister';

export const metadata: Metadata = {
  title: 'Logistiq — 3-in-1 Last-Mile Delivery',
  description:
    'Ultra-lightweight Philippine last-mile delivery web app powered by a single shareable link: seller dispatch, buyer gate pin & compressed photo, and sunlight-readable rider view with offline profit co-pilot.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: '/icon.svg',
    apple: '/icon.svg',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: '#0F7B4F',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="font-sans">
        <SwRegister />
        {children}
      </body>
    </html>
  );
}
