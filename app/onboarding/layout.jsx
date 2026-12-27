import ProtectedRoute from "@/app/components/shared/provider/ProtectedRoute";

export const metadata = { title: "Set up your plan" };

export default function Layout({ children }) {
  return <ProtectedRoute>{children}</ProtectedRoute>;
}
