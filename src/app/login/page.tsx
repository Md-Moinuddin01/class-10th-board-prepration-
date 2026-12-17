import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await getCurrentUser();
  if (user) {
    redirect("/");
  }
  const params = await searchParams;
  return (
    <AppShell
      initialUser={null}
      googleEnabled={true}
      initialError={params.error ? `Sign-in failed (${params.error}).` : null}
    />
  );
}
