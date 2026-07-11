import type { Metadata } from 'next';
import './globals.css';
import { SmoothScrollProvider } from '@/components/providers/smooth-scroll';

export const metadata: Metadata = {
  title: 'Xai – Intelligence Workspace',
  description:
    'A unified intelligence layer for ingesting, analyzing, and automating enterprise-grade data workflows at scale.',
};

/**
 * Root layout — minimal shell; fonts and design-system tokens are loaded via
 * `globals.css` (`@theme` + Google Fonts `@import`), keeping font config
 * colocated with the rest of the design system rather than split between JS
 * and CSS.
 */
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <SmoothScrollProvider>{children}</SmoothScrollProvider>
      </body>
    </html>
  );
}
