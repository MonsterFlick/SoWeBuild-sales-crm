import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { DealsClient } from "@/components/DealsClient";

export default async function DealsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  return (
    <DealsClient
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
