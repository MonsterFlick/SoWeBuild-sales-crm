import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { TasksClient } from "@/components/TasksClient";

export default async function TasksPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "founder") redirect("/dashboard");

  return (
    <TasksClient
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
