import { ReactNode } from 'react';

export const metadata = {
  title: 'Onboarding Frontend',
  description: 'Medical onboarding application',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
