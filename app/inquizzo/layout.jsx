import ProtectedRoute from '@/app/components/shared/provider/ProtectedRoute';

export const metadata = { title: { default: "InQuizzo", template: "%s | PersonaAI" } };

export default function InquizzoLayout({ children }) {
    return (
        <ProtectedRoute>
            {children}
        </ProtectedRoute>
    );
}
