import { query } from '@/db/pool';
import { CommandShell } from '@/components/CommandShell';
import { SettingsClient } from '@/components/SettingsClient';
import { listActiveSessions } from '@/lib/security/auth';
import { requireShellContext } from '@/lib/shell-data';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const ctx = await requireShellContext();
  const [settingsRes, sessions] = await Promise.all([
    query<{
      timezone: string;
      theme: 'dark' | 'light' | 'system';
      voice_enabled: boolean;
      push_notifications_enabled: boolean;
      email_digest_enabled: boolean;
      daily_report_hour: number;
      auto_publish_level1: boolean;
      require_prod_deploy_approval: boolean;
    }>('SELECT * FROM user_settings WHERE user_id = $1', [ctx.user.id]),
    listActiveSessions(ctx.user.id),
  ]);

  const s = settingsRes.rows[0];
  return (
    <CommandShell
      user={ctx.user}
      monthlyBudgetNgn={ctx.budget.monthlyLimitNgn}
      currentSpendNgn={ctx.budget.currentMonthSpendNgn}
      initialTheme={ctx.theme}
    >
      <div>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>Security and Settings</h1>
        <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--text-secondary)' }}>
          Zero-Budget Controller, RBAC policies, active device sessions, and regional defaults.
        </p>
      </div>

      <SettingsClient
        initialSettings={{
          timezone: s?.timezone ?? 'Africa/Lagos',
          theme: s?.theme ?? 'dark',
          voiceEnabled: s?.voice_enabled ?? true,
          pushNotificationsEnabled: s?.push_notifications_enabled ?? true,
          emailDigestEnabled: s?.email_digest_enabled ?? true,
          dailyReportHour: s?.daily_report_hour ?? 20,
          autoPublishLevel1: s?.auto_publish_level1 ?? true,
          requireProdDeployApproval: s?.require_prod_deploy_approval ?? true,
        }}
        initialSessions={sessions.map((sess) => ({
          id: sess.id,
          device_label: sess.device_label,
          ip_address: sess.ip_address,
          last_seen_at: sess.last_seen_at,
          isCurrent: sess.id === ctx.user.sessionId,
        }))}
        budget={ctx.budget}
      />
    </CommandShell>
  );
}
