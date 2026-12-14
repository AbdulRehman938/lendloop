"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { EmptyState } from "@/components/EmptyState";
import { ListSkeleton } from "@/components/ListSkeleton";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usePendingAction } from "@/hooks/usePendingAction";
import { api } from "../../../convex/_generated/api";

type User = FunctionReturnType<typeof api.users.listForAdmin>[number];

/** Rendered by AdminPanel for admins only. Shows no emails: the server doesn't send them. */
export function AdminUsers() {
  const users = useQuery(api.users.listForAdmin, {});

  if (!users) return <ListSkeleton />;
  if (users.length === 0) {
    return <EmptyState title="No users yet" hint="People appear here after they sign in for the first time." />;
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Name</TableHead>
          <TableHead>Role</TableHead>
          <TableHead>Active listings</TableHead>
          <TableHead>Trusted lender</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {users.map((user) => (
          <TableRow key={user._id}>
            <TableCell className="font-medium">{user.displayName}</TableCell>
            <TableCell>
              {user.role === "admin" ? <Badge>Admin</Badge> : <Badge variant="secondary">User</Badge>}
            </TableCell>
            <TableCell>{user.listingCount}</TableCell>
            <TableCell>
              <TrustedToggle user={user} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function TrustedToggle({ user }: { user: User }) {
  const setTrusted = useMutation(api.users.setTrusted);
  const { pending, run } = usePendingAction();

  return (
    <span className="flex items-center gap-2">
      {/* Shows the saved value, so it only flips once the server has accepted the change */}
      <Switch
        aria-label={`Trusted lender: ${user.displayName}`}
        checked={user.trustedLender}
        disabled={pending}
        onCheckedChange={(trusted) =>
          run(
            () => setTrusted({ userId: user._id, trusted }),
            trusted ? `${user.displayName} is now a trusted lender` : `${user.displayName} is no longer a trusted lender`,
          )
        }
      />
      <span className="text-muted-foreground">{pending ? "Saving…" : user.trustedLender ? "Yes" : "No"}</span>
    </span>
  );
}
