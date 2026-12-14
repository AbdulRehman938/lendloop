import type { AuthConfig } from "convex/server";

// Convex only accepts JWTs issued by this Clerk instance with audience "convex".
// Set it on the deployment: npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<your-app>.clerk.accounts.dev
export default {
  providers: [
    {
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN!,
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;
