import { ReactNode } from 'react';
import './globals.css';
import { ThemeProvider } from '../components/providers/theme-provider';

export const metadata = {
  title: 'Medido Health Onboarding Workspace',
  description: 'Workspace for onboarding operations and template management',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
