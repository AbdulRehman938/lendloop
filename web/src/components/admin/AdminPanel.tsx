"use client";

import Link from "next/link";
import { AdminListings } from "@/components/admin/AdminListings";
import { AdminLoans } from "@/components/admin/AdminLoans";
import { AdminUsers } from "@/components/admin/AdminUsers";
import { NotificationsCard } from "@/components/admin/NotificationsCard";
import { EmptyState } from "@/components/EmptyState";
import { ListSkeleton } from "@/components/ListSkeleton";
import { buttonVariants } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useTabParam } from "@/hooks/useTabParam";
import { useViewer } from "@/hooks/useViewer";

const TABS = ["listings", "loans", "users"] as const;

/**
 * Friendly message for non-admins, not the protection itself: adminQuery/adminMutation reject them.
 * The tabs mount only for admins, so nobody else even sends an admin query.
 */
export function AdminPanel() {
  const { status, viewer } = useViewer();
  const [tab, setTab] = useTabParam(TABS);

  if (status !== "ready") return <ListSkeleton />;
  if (viewer.role !== "admin") {
    return (
      <EmptyState
        title="You don’t have access"
        hint="This page is for admins."
        action={
          <Link href="/app" className={buttonVariants({ size: "lg" })}>
            Browse tools
          </Link>
        }
      />
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <NotificationsCard />
      <Tabs value={tab} onValueChange={setTab} className="gap-4">
        <TabsList className="group-data-horizontal/tabs:h-10">
          <TabsTrigger value="listings" className="px-3">
            Listings
          </TabsTrigger>
          <TabsTrigger value="loans" className="px-3">
            Loans
          </TabsTrigger>
          <TabsTrigger value="users" className="px-3">
            Users
          </TabsTrigger>
        </TabsList>
        <TabsContent value="listings">
          <AdminListings />
        </TabsContent>
        <TabsContent value="loans">
          <AdminLoans />
        </TabsContent>
        <TabsContent value="users">
          <AdminUsers />
        </TabsContent>
      </Tabs>
    </div>
  );
}
