import DashboardGuard from './DashboardGuard';

export const metadata = { title: "Dashboard" };

export default function Layout({ children }) {
  return <DashboardGuard>{children}</DashboardGuard>;
}
