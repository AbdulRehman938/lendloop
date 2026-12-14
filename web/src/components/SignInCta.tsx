"use client";

import { SignInButton } from "@clerk/nextjs";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useViewer } from "@/hooks/useViewer";

const SIZE = "h-11 px-5 text-base";

/** The main call to action: sign in, or go to the app when already signed in. */
export function SignInCta() {
  const { status } = useViewer();

  if (status === "loading") return <Skeleton className="h-11 w-56" />;
  if (status === "signedOut") {
    return (
      <SignInButton forceRedirectUrl="/app" signUpForceRedirectUrl="/app">
        <Button className={SIZE}>Sign in to lend or borrow</Button>
      </SignInButton>
    );
  }
  return (
    <Link href="/app" className={buttonVariants({ className: SIZE })}>
      Open LendLoop
    </Link>
  );
}
