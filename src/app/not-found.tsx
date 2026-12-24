import { LinkButton } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center px-6">
      <div className="max-w-lg text-center">
        <p className="font-display text-[80px] font-bold leading-none text-gradient-red">404</p>
        <h1 className="mt-2 font-display text-xl font-bold uppercase tracking-[0.2em] text-white">Route not found</h1>
        <p className="mt-3 text-sm text-rjnx-muted">
          That page does not exist in the arena. Head back to the lobby and pick a tournament.
        </p>
        <p className="mt-6 font-display text-xs uppercase tracking-[0.3em] text-rjnx-red">Be savage. Not average.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <LinkButton href="/">Back home</LinkButton>
          <LinkButton href="/tournaments" variant="outline">Tournaments</LinkButton>
        </div>
      </div>
    </main>
  );
}
