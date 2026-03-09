import { ReactNode } from 'react';
import './globals.css';

export const metadata = {
  title: 'Medido Health Onboarding Workspace',
  description: 'Workspace for onboarding operations and template management',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
