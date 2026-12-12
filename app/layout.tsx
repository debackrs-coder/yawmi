import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AppProvider } from '@/components/AppProvider';
import Nav from '@/components/Nav';
import PwaRegister from '@/components/PwaRegister';

export const metadata: Metadata = {
  title: 'يومي | YAWMI',
  description:
    'تطبيق عربي لتنظيم الجدول الأسبوعي ومتابعة المهام: المهمة الحالية، المهمة التالية، الاستراحة القادمة، والعدادات الحية.',
  applicationName: 'يومي',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'يومي',
  },
  formatDetection: { telephone: false },
  // الوسم القديم apple-mobile-web-app-capable يولّد تحذيرًا في Chrome، مع الوسم الجديد
  other: { 'mobile-web-app-capable': 'yes' },
  icons: {
    icon: '/icons/icon-192.png',
    apple: '/icons/icon-192.png',
  },
};

export const viewport: Viewport = {
  themeColor: '#070b18',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" data-theme="dark">
      <body>
        <div className="app-bg" aria-hidden="true" />
        <AppProvider>
          <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-4 pb-28 pt-4 sm:px-6 sm:pt-6 lg:pb-10">
            <Nav />
            <main className="flex-1">{children}</main>
            <footer className="mt-10 hidden text-center text-xs muted lg:block">
              يومي — بياناتك محفوظة على جهازك فقط. لا حساب ولا خادم.
            </footer>
          </div>
          <PwaRegister />
        </AppProvider>
      </body>
    </html>
  );
}
