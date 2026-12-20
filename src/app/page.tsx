import { getCurrentUser } from "@/lib/auth";
import { getDashboardDataForUser } from "@/lib/dashboard-data";
import { AppShell } from "@/components/AppShell";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();
  const initialDashboard = user ? await getDashboardDataForUser(user) : null;
  return (
    <AppShell
      initialUser={user}
      initialDashboard={initialDashboard}
      googleEnabled={true}
    />
  );
}
