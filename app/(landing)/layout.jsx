import Link from 'next/link';
import Header from '@/app/components/landing/header';
export default function SiteLayout({ children }) {
    return (
        <div className="dark:bg-[#101828] flex flex-col flex-1">
            <Header />
            <div className="isolate flex-1 flex flex-col">{children}</div>
            <footer className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">
                &copy; {new Date().getFullYear()} Persona AI. All rights reserved.
                <nav className="mt-3 flex justify-center gap-4">
                    <Link href="/terms" className="hover:underline">Terms</Link>
                    <Link href="/privacy" className="hover:underline">Privacy</Link>
                    <Link href="/contact" className="hover:underline">Contact</Link>
                </nav>
            </footer>
        </div>
    );
}