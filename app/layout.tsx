import { ReactNode } from 'react';
import { Calistoga, Inter, JetBrains_Mono } from 'next/font/google';

import './globals.css';
import { ThemeProvider } from '../components/providers/theme-provider';

const uiFont = Inter({
  subsets: ['latin'],
  variable: '--font-ui',
  display: 'swap',
});

const displayFont = Calistoga({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-display',
  display: 'swap',
});

const monoFont = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata = {
  title: 'Medido Health Onboarding Workspace',
  description: 'Workspace for onboarding operations and template management',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${uiFont.variable} ${displayFont.variable} ${monoFont.variable}`}>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
