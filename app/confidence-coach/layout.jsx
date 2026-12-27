import ProtectedRoute from '@/app/components/shared/provider/ProtectedRoute';

export const metadata = { title: "Confidence Coach" };

export default function Layout({ children }) {
    return <ProtectedRoute>{children}</ProtectedRoute>;
}
