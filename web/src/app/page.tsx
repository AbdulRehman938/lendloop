import { SignInButton } from "@clerk/nextjs";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-6 text-center">
      <h1 className="text-4xl font-semibold tracking-tight">LendLoop</h1>
      <SignInButton forceRedirectUrl="/app" signUpForceRedirectUrl="/app">
        <button
          type="button"
          className="cursor-pointer rounded-full bg-foreground px-6 py-3 font-medium text-background hover:opacity-90"
        >
          Sign in to lend or borrow
        </button>
      </SignInButton>
    </main>
  );
}
