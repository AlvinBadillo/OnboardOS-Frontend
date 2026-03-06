import { ReactNode } from 'react';
import './globals.css';

export const metadata = {
  title: 'Medido Health Onboarding Admin',
  description: 'Admin frontend for onboarding setup APIs',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
