import { redirect } from "next/navigation";
import { isAdminOrFounder, getSessionUser } from "@/lib/auth/session";
import { AdminClient } from "@/components/AdminClient";

export default async function AdminPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!isAdminOrFounder(user.role)) redirect("/dashboard");

  return (
    <AdminClient
      user={{
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        role: user.role,
        profile_locked: user.profile_locked,
      }}
    />
  );
}
