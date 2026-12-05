import { CommandShell } from '@/components/CommandShell';
import { SocialStudioClient } from '@/components/SocialStudioClient';
import { requireShellContext } from '@/lib/shell-data';
import {
  getLinkedInAccount,
  isLinkedInConfigured,
  linkedinConfig,
  listPublishLog,
} from '@/lib/social/linkedin';

export const dynamic = 'force-dynamic';

export default async function SocialPage() {
  const ctx = await requireShellContext();
  const [account, log] = await Promise.all([
    getLinkedInAccount(ctx.user.id),
    listPublishLog(ctx.user.id),
  ]);
  const config = linkedinConfig();

  return (
    <CommandShell
      user={ctx.user}
      monthlyBudgetNgn={ctx.budget.monthlyLimitNgn}
      currentSpendNgn={ctx.budget.currentMonthSpendNgn}
      initialTheme={ctx.theme}
    >
      <header className="li-hero">
        <div>
          <p className="md-eyebrow">
            <span className="md-live-dot" />
            Personal brand
            <span className="md-eyebrow-sep">/</span>
            Social media
          </p>
          <h1 className="vs-title">
            Publish with a clear identity<span>one account at a time.</span>
          </h1>
        </div>
        <div className="vs-hero-meta">
          <span className="agent-hero-chip">LinkedIn</span>
          <span className="agent-hero-chip">Approval first</span>
          <span className="agent-hero-chip">Encrypted tokens</span>
        </div>
      </header>

      <SocialStudioClient
        account={account}
        initialLog={log}
        configured={isLinkedInConfigured()}
        mock={config.mock || !config.clientId}
        redirectUri={config.redirectUri}
      />
    </CommandShell>
  );
}
