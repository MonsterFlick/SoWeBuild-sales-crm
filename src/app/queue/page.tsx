import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { QueueClient } from "@/components/QueueClient";

export default async function QueuePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  return (
    <QueueClient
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
