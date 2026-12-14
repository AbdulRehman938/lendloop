import { UserButton } from "@clerk/nextjs";
import { EnsureUser } from "@/components/EnsureUser";
import { ViewerSummary } from "@/components/ViewerSummary";

// Placeholder. UserButton sits outside EnsureUser so people can still sign out if setup fails.
export default function AppPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl items-center justify-between gap-4 p-6">
      <EnsureUser>
        <ViewerSummary />
      </EnsureUser>
      <UserButton />
    </main>
  );
}
