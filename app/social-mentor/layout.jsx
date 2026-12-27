import ProtectedRoute from '@/app/components/shared/provider/ProtectedRoute';

export const metadata = { title: "Social Mentor" };

export default function Layout({ children }) {
    return <ProtectedRoute>{children}</ProtectedRoute>;
}
