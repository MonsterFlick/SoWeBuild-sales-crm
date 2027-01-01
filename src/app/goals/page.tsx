import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { GoalsClient } from "@/components/GoalsClient";

export default async function GoalsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "founder") redirect("/dashboard");

  return (
    <GoalsClient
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
