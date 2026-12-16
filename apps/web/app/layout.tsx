import type { Metadata, Viewport } from 'next';
import './fonts.css';
import './almarai.css';
import './globals.css';
import { Providers } from '@/components/Providers';
import { PwaRegister } from '@/components/PwaRegister';

export const metadata: Metadata = {
  manifest: '/manifest.json',
  title: 'TROVA ERP',
  description: 'نظام محاسبي وإداري متكامل لشركات التوزيع: مبيعات، مشتريات، مخزون، خزينة، مناديب، وتقارير مالية',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0a63d1',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>
        <Providers>{children}</Providers>
        <PwaRegister />
      </body>
    </html>
  );
}
