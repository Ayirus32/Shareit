import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Share.io',
  description: 'LinkedIn OAuth video captioning and post generation workflow.'
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}