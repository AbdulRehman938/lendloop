import { PublicToolList } from "@/components/PublicToolList";
import { SignInCta } from "@/components/SignInCta";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-12 px-4 py-12 sm:py-20">
      <section className="flex flex-col items-center gap-5 text-center">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">LendLoop</h1>
        <p className="max-w-md text-lg text-balance text-muted-foreground">
          Borrow the tool you need from a neighbor, and lend the ones you don’t.
        </p>
        <SignInCta />
      </section>
      <section aria-labelledby="tools-heading" className="flex flex-col gap-4">
        <h2 id="tools-heading" className="text-xl font-semibold">
          Tools in the neighborhood
        </h2>
        <PublicToolList />
      </section>
    </main>
  );
}
