import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { ProfileClient } from "@/components/ProfileClient";

export default async function ProfilePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  return (
    <ProfileClient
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
