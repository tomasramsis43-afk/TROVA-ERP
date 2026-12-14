import type { Metadata, Viewport } from 'next';
import './fonts.css';
import './globals.css';
import { Providers } from '@/components/Providers';
import { PwaRegister } from '@/components/PwaRegister';

export const metadata: Metadata = {
  manifest: '/manifest.json',
  title: 'نظام الإدارة | ERP',
  description: 'نظام محاسبي وإداري متكامل لشركات التوزيع: مبيعات، مشتريات، مخزون، خزينة، مناديب، وتقارير مالية',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#2f6bff',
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
