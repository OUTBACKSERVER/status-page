import { StatusBoard } from "@/components/status-board";
import { ThemeToggle } from "@/components/theme-toggle";

export default function StatusPage() {
  return (
    <div className="min-h-screen">
      <header className="border-b border-border">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-2 px-4">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent/15 text-accent text-xs font-bold">OB</div>
          <span className="font-semibold">OutbackServers</span>
          <span className="ml-1 text-sm text-muted">Status</span>
          <div className="ml-auto"><ThemeToggle /></div>
        </div>
      </header>
      <StatusBoard />
    </div>
  );
}
