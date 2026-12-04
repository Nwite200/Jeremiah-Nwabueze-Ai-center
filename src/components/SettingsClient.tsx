'use client';

import { useState } from 'react';
import { ShieldCheck, Wallet } from 'lucide-react';

interface SettingsState {
  timezone: string;
  theme: 'dark' | 'light' | 'system';
  voiceEnabled: boolean;
  pushNotificationsEnabled: boolean;
  emailDigestEnabled: boolean;
  dailyReportHour: number;
  autoPublishLevel1: boolean;
  requireProdDeployApproval: boolean;
}

interface SessionItem {
  id: string;
  device_label: string | null;
  ip_address: string | null;
  last_seen_at: string;
  isCurrent: boolean;
}

interface BudgetPolicy {
  monthlyLimitNgn: number;
  currentMonthSpendNgn: number;
  blockPaidAiFallbacks: boolean;
  blockPaidVideoGeneration: boolean;
  blockPaidHostingUpgrades: boolean;
  blockXApiPublishing: boolean;
  warnAtQuotaPercent: number;
}

export function SettingsClient({
  initialSettings,
  initialSessions,
  budget,
}: {
  initialSettings: SettingsState;
  initialSessions: SessionItem[];
  budget: BudgetPolicy;
}) {
  const [settings, setSettings] = useState(initialSettings);
  const [sessions, setSessions] = useState(initialSessions);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [budgetTestResult, setBudgetTestResult] = useState<string | null>(null);

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      if (res.ok) {
        if (settings.theme === 'dark' || settings.theme === 'light') {
          document.documentElement.setAttribute('data-theme', settings.theme);
        }
        setStatusMessage('Settings saved to PostgreSQL.');
      } else {
        setStatusMessage('Failed to save settings.');
      }
    } finally {
      setSaving(false);
    }
  }

  async function revokeSession(id: string) {
    const res = await fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revokeSessionId: id }),
    });
    if (res.ok) {
      setSessions((prev) => prev.filter((s) => s.id !== id));
    }
  }

  async function runBudgetGuardCheck(kind: 'paid_ai' | 'x_api') {
    const payload =
      kind === 'paid_ai'
        ? {
            operationKind: 'ai_inference',
            department: 'work',
            serviceName: 'openai-paid-fallback',
            isPaidOperation: true,
            estimatedCostNgn: 1500,
          }
        : {
            operationKind: 'social_publish',
            department: 'brand',
            serviceName: 'x-api-v2',
            platform: 'x',
            isPaidOperation: false,
            estimatedCostNgn: 0,
          };

    const res = await fetch('/api/budget', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    setBudgetTestResult(`${data.reasonCode}: ${data.message}`);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <section className="cc-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <Wallet size={18} color="var(--ok)" />
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
            Zero-Budget Controller (Initial Cap: ₦{budget.monthlyLimitNgn})
          </h2>
        </div>

        <div className="cc-grid-kpi" style={{ marginBottom: 14 }}>
          <div className="cc-card-elevated">
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Paid AI Fallbacks</div>
            <div className="mono" style={{ fontWeight: 700, marginTop: 4 }}>
              {budget.blockPaidAiFallbacks ? 'BLOCKED' : 'ALLOWED'}
            </div>
          </div>
          <div className="cc-card-elevated">
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Paid Video Gen</div>
            <div className="mono" style={{ fontWeight: 700, marginTop: 4 }}>
              {budget.blockPaidVideoGeneration ? 'BLOCKED' : 'ALLOWED'}
            </div>
          </div>
          <div className="cc-card-elevated">
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Paid Hosting Upgrades</div>
            <div className="mono" style={{ fontWeight: 700, marginTop: 4 }}>
              {budget.blockPaidHostingUpgrades ? 'BLOCKED' : 'ALLOWED'}
            </div>
          </div>
          <div className="cc-card-elevated">
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>X API Publishing</div>
            <div className="mono" style={{ fontWeight: 700, marginTop: 4 }}>
              {budget.blockXApiPublishing ? 'DISABLED' : 'ENABLED'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button type="button" className="cc-btn" onClick={() => runBudgetGuardCheck('paid_ai')}>
            Verify Paid AI Block
          </button>
          <button type="button" className="cc-btn" onClick={() => runBudgetGuardCheck('x_api')}>
            Verify X API Block
          </button>
        </div>
        {budgetTestResult && (
          <div className="cc-card-elevated mono" style={{ marginTop: 10, fontSize: 12.5, color: 'var(--warn)' }}>
            {budgetTestResult}
          </div>
        )}
      </section>

      <section className="cc-card">
        <h2 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 700 }}>
          Owner Operating Preferences
        </h2>
        <form onSubmit={saveSettings} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="cc-grid-2">
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
              Time Zone
              <select
                className="cc-select"
                value={settings.timezone}
                onChange={(e) => setSettings({ ...settings, timezone: e.target.value })}
              >
                <option value="Africa/Lagos">Africa/Lagos (WAT)</option>
                <option value="UTC">UTC</option>
                <option value="Europe/London">Europe/London</option>
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
              Interface Theme
              <select
                className="cc-select"
                value={settings.theme}
                onChange={(e) =>
                  setSettings({ ...settings, theme: e.target.value as SettingsState['theme'] })
                }
              >
                <option value="dark">Dark Executive</option>
                <option value="light">Light Daylight</option>
                <option value="system">System</option>
              </select>
            </label>
          </div>

          <div className="cc-grid-2">
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5 }}>
              <input
                type="checkbox"
                checked={settings.requireProdDeployApproval}
                onChange={(e) =>
                  setSettings({ ...settings, requireProdDeployApproval: e.target.checked })
                }
              />
              Require explicit approval before production deployments
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5 }}>
              <input
                type="checkbox"
                checked={settings.autoPublishLevel1}
                onChange={(e) =>
                  setSettings({ ...settings, autoPublishLevel1: e.target.checked })
                }
              />
              Allow Level 1 automatic publishing (educational/evergreen)
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5 }}>
              <input
                type="checkbox"
                checked={settings.voiceEnabled}
                onChange={(e) => setSettings({ ...settings, voiceEnabled: e.target.checked })}
              />
              Enable voice command dictation
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5 }}>
              <input
                type="checkbox"
                checked={settings.pushNotificationsEnabled}
                onChange={(e) =>
                  setSettings({ ...settings, pushNotificationsEnabled: e.target.checked })
                }
              />
              Enable Web Push alerts
            </label>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button type="submit" className="cc-btn cc-btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
            {statusMessage && (
              <span style={{ fontSize: 13, color: 'var(--ok)' }}>{statusMessage}</span>
            )}
          </div>
        </form>
      </section>

      <section className="cc-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <ShieldCheck size={18} color="var(--accent)" />
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Active Authenticated Sessions</h2>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {sessions.map((sess) => (
            <div
              key={sess.id}
              className="cc-card-elevated"
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}
            >
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                  {sess.device_label ?? 'Browser Session'}{' '}
                  {sess.isCurrent && <span className="cc-pill cc-pill-ok">Current</span>}
                </div>
                <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  IP: {sess.ip_address ?? 'unknown'} · Last seen: {new Date(sess.last_seen_at).toLocaleString()}
                </div>
              </div>
              {!sess.isCurrent && (
                <button type="button" className="cc-btn" onClick={() => revokeSession(sess.id)}>
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
