'use client';

import { ThemeProvider as NextThemesProvider } from "next-themes";
import { SidebarLayout } from "@/app/components/shared/sidebar/sidebar-layout";
import { Toaster } from "sonner";
import PageViewCounter from "../provider/PageViewCounter";

import { usePathname } from 'next/navigation';

export default function Providers({ children }) {
  const pathname = usePathname();
  const plainPages = ['/', '/login', '/signup', '/forgot-password', '/reset-password', '/terms', '/privacy', '/contact', '/onboarding'];
  const isNoSidebarPage = plainPages.includes(pathname) || pathname.startsWith('/u/');

  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      storageKey="persona-ai-theme"
      enableColorScheme={false}
    >
      <PageViewCounter />
      {isNoSidebarPage ? (
        <main className="flex-1 w-full bg-background min-h-screen">
          {children}
        </main>
      ) : (
        <SidebarLayout>{children}</SidebarLayout>
      )}
      <Toaster position="top-right" richColors />
    </NextThemesProvider>
  );
}