"use client";

import { UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { TrustedBadge } from "@/components/TrustedBadge";
import { useViewer } from "@/hooks/useViewer";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/app", label: "Browse" },
  { href: "/app/activity", label: "My activity" },
];
const ADMIN_LINK = { href: "/app/admin", label: "Admin" };

export function AppNav() {
  const pathname = usePathname();
  const { viewer } = useViewer();
  // Hiding the link is a convenience only; adminQuery/adminMutation reject everyone else.
  const links = viewer?.role === "admin" ? [...LINKS, ADMIN_LINK] : LINKS;

  return (
    <header className="border-b">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <Link href="/" className="rounded-md font-semibold focus-visible:outline-2 focus-visible:outline-ring">
          LendLoop
        </Link>

        {/* Own row on phones, inline from `sm` up */}
        <nav aria-label="Main" className="order-last -ml-3 flex w-full gap-1 sm:order-none sm:ml-0 sm:w-auto">
          {links.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              aria-current={pathname === href ? "page" : undefined}
              className={cn(
                "rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground",
                "focus-visible:outline-2 focus-visible:outline-ring",
                pathname === href && "bg-muted font-medium text-foreground",
              )}
            >
              {label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex min-h-7 min-w-0 items-center gap-2">
          {viewer && <span className="max-w-18 truncate text-sm sm:max-w-48">{viewer.displayName}</span>}
          {viewer?.trustedLender && <TrustedBadge />}
          <UserButton />
        </div>
      </div>
    </header>
  );
}
