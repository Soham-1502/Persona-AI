import ProtectedRoute from '@/app/components/shared/provider/ProtectedRoute';

export default function Layout({ children }) {
    return <ProtectedRoute>{children}</ProtectedRoute>;
}
