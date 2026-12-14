import { AppNav } from "@/components/AppNav";
import { ViewerGate } from "@/components/ViewerGate";

export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <>
      <AppNav />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">
        <ViewerGate>{children}</ViewerGate>
      </main>
    </>
  );
}
