import { clerkMiddleware } from "@clerk/nextjs/server";

// Sends signed-out visitors to sign-in. This is a UX gate, not the security boundary:
// access control is enforced inside every Convex function (convex/lib/access.ts).
// A plain path check is used because Clerk has deprecated createRouteMatcher.
export default clerkMiddleware(async (auth, req) => {
  const { pathname } = req.nextUrl;
  if (pathname === "/app" || pathname.startsWith("/app/")) await auth.protect();
});

export const config = {
  matcher: [
    // Everything except Next.js internals and static files
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
