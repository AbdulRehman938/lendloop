"use client";

import { useQuery } from "convex/react";
import { IncomingList } from "@/components/activity/IncomingList";
import { MyListings } from "@/components/activity/MyListings";
import { MyRequests } from "@/components/activity/MyRequests";
import { ListSkeleton } from "@/components/ListSkeleton";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useTabParam } from "@/hooks/useTabParam";
import { useViewer } from "@/hooks/useViewer";
import { api } from "../../../convex/_generated/api";
import { LIST_LIMIT } from "../../../convex/lib/limits";

const TABS = ["listings", "requests", "incoming"] as const;

export function ActivityTabs() {
  const [tab, setTab] = useTabParam(TABS);
  // All three load up front because every tab shows its count.
  const args = useViewer().status === "ready" ? {} : "skip";
  const listings = useQuery(api.tools.mine, args);
  const requests = useQuery(api.loans.myRequests, args);
  const incoming = useQuery(api.loans.incoming, args);

  return (
    <Tabs value={tab} onValueChange={setTab} className="gap-4">
      {/* Scrolls sideways on very narrow phones instead of widening the page */}
      <div className="-mx-1 overflow-x-auto p-1">
        <TabsList className="group-data-horizontal/tabs:h-10">
          <TabsTrigger value="listings" className="max-sm:gap-1 sm:px-2.5">
            My listings <Count rows={listings} />
          </TabsTrigger>
          <TabsTrigger value="requests" className="max-sm:gap-1 sm:px-2.5">
            My requests <Count rows={requests} />
          </TabsTrigger>
          <TabsTrigger value="incoming" className="max-sm:gap-1 sm:px-2.5">
            {/* Shortened on phones so all three tabs fit; screen readers still get the full name */}
            <span>
              Incoming<span className="max-sm:sr-only"> requests</span>
            </span>{" "}
            <Count rows={incoming} />
          </TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="listings">{listings ? <MyListings tools={listings} /> : <ListSkeleton />}</TabsContent>
      <TabsContent value="requests">{requests ? <MyRequests loans={requests} /> : <ListSkeleton />}</TabsContent>
      <TabsContent value="incoming">{incoming ? <IncomingList loans={incoming} /> : <ListSkeleton />}</TabsContent>
    </Tabs>
  );
}

/** Number of rows in the tab. Lists are capped by the server, so a full one shows "200+". */
function Count({ rows }: { rows: unknown[] | undefined }) {
  if (!rows) return null;
  return <Badge variant="outline" className="px-1.5">{rows.length >= LIST_LIMIT ? `${LIST_LIMIT}+` : rows.length}</Badge>;
}
