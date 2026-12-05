import { CommandShell } from '@/components/CommandShell';
import { VideoStudioClient } from '@/components/VideoStudioClient';
import { requireShellContext } from '@/lib/shell-data';

export const dynamic = 'force-dynamic';

export default async function VideoStudioPage() {
  const ctx = await requireShellContext();

  return (
    <CommandShell
      user={ctx.user}
      monthlyBudgetNgn={ctx.budget.monthlyLimitNgn}
      currentSpendNgn={ctx.budget.currentMonthSpendNgn}
      initialTheme={ctx.theme}
    >
      <header className="vs-hero">
        <div>
          <p className="md-eyebrow">
            <span className="md-live-dot" />
            Personal brand
            <span className="md-eyebrow-sep">/</span>
            Video studio
          </p>
          <h1 className="vs-title">
            Turn an idea into a short<span>in one local render.</span>
          </h1>
        </div>
        <div className="vs-hero-meta">
          <span className="agent-hero-chip">FFmpeg</span>
          <span className="agent-hero-chip">1080 × 1920</span>
          <span className="agent-hero-chip">₦0 API cost</span>
        </div>
      </header>

      <VideoStudioClient />
    </CommandShell>
  );
}
