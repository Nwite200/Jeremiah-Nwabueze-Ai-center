import { query } from '@/db/pool';
import { CommandShell } from '@/components/CommandShell';
import { requireShellContext } from '@/lib/shell-data';

export const dynamic = 'force-dynamic';

export default async function ConnectedServicesPage() {
  const ctx = await requireShellContext();

  const [aiProviders, socialAccounts, hostingConnections, meetingAccounts] = await Promise.all([
    query<{ slug: string; display_name: string; is_free_tier_eligible: boolean; is_enabled: boolean }>(
      'SELECT slug, display_name, is_free_tier_eligible, is_enabled FROM ai_providers WHERE owner_user_id = $1 ORDER BY slug',
      [ctx.user.id],
    ),
    query<{ platform: string; account_handle: string; connection_status: string }>(
      'SELECT platform, account_handle, connection_status FROM social_accounts WHERE owner_user_id = $1',
      [ctx.user.id],
    ),
    query<{ provider: string; display_name: string; status: string }>(
      'SELECT provider, display_name, status FROM hosting_connections WHERE owner_user_id = $1',
      [ctx.user.id],
    ),
    query<{ platform: string; account_email: string; status: string }>(
      'SELECT platform, account_email, status FROM meeting_accounts WHERE owner_user_id = $1',
      [ctx.user.id],
    ),
  ]);

  return (
    <CommandShell
      user={ctx.user}
      monthlyBudgetNgn={ctx.budget.monthlyLimitNgn}
      currentSpendNgn={ctx.budget.currentMonthSpendNgn}
      initialTheme={ctx.theme}
    >
      <div>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>Connected Services</h1>
        <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--text-secondary)' }}>
          All credentials are encrypted via AES-256-GCM SecretsVault. Paid services remain disabled under the ₦0 budget policy.
        </p>
      </div>

      <section className="cc-card">
        <h2 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 700 }}>AI Provider Adapters</h2>
        <div className="cc-grid-2">
          {aiProviders.rows.map((p) => (
            <div key={p.slug} className="cc-card-elevated" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>{p.display_name}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {p.is_free_tier_eligible ? 'Eligible free tier slot' : 'Requires paid API credits (blocked at ₦0)'}
                </div>
              </div>
              <span className={`cc-pill ${p.is_enabled ? 'cc-pill-ok' : ''}`}>
                {p.is_enabled ? 'Enabled' : 'Not Connected'}
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className="cc-card">
        <h2 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 700 }}>Department Integrations</h2>
        <div className="cc-grid-2">
          <div className="cc-card-elevated">
            <strong style={{ fontSize: 13.5 }}>Hosting Adapters (Phase 4)</strong>
            <p style={{ margin: '6px 0 0', fontSize: 12.5, color: 'var(--text-secondary)' }}>
              {hostingConnections.rows.length} configured (Cloudflare, cPanel, DirectAdmin, VPS).
            </p>
          </div>
          <div className="cc-card-elevated">
            <strong style={{ fontSize: 13.5 }}>Social Platforms (Phase 6)</strong>
            <p style={{ margin: '6px 0 0', fontSize: 12.5, color: 'var(--text-secondary)' }}>
              {socialAccounts.rows.length} connected (Facebook, Instagram, LinkedIn, YouTube, TikTok; X disabled at ₦0).
            </p>
          </div>
          <div className="cc-card-elevated">
            <strong style={{ fontSize: 13.5 }}>Meeting Platforms (Phase 8–9)</strong>
            <p style={{ margin: '6px 0 0', fontSize: 12.5, color: 'var(--text-secondary)' }}>
              {meetingAccounts.rows.length} connected (Zoom, Google Meet).
            </p>
          </div>
        </div>
      </section>
    </CommandShell>
  );
}
