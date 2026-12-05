'use client';

import { useState } from 'react';
import { ArrowUpRight, Check, Link2, Send, ShieldCheck } from 'lucide-react';

interface Account {
  id: string;
  handle: string;
  status: string;
  publishingEnabled: boolean;
  tokenExpiresAt: string | null;
}

interface LogRow {
  id: string;
  body: string;
  status: string;
  mock: boolean;
  external_url: string | null;
  error: string | null;
  created_at: string;
}

const DRAFT =
  'AI will not replace engineers who can direct it, verify it and own the outcome. That is the standard we are building toward at the Command Centre — practical automation, human judgement, and work that still belongs to the person who signed it.';

export function SocialStudioClient({
  account,
  initialLog,
  configured,
  mock,
  redirectUri,
}: {
  account: Account | null;
  initialLog: LogRow[];
  configured: boolean;
  mock: boolean;
  redirectUri: string;
}) {
  const [text, setText] = useState(DRAFT);
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [log, setLog] = useState<LogRow[]>(initialLog);
  const [connected, setConnected] = useState(Boolean(account && account.status === 'connected'));

  async function publish() {
    if (!approved || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/social/linkedin/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Publish failed.');
      setLog((current) => [
        {
          id: data.result.logId,
          body: text,
          status: 'published',
          mock: data.result.mock,
          external_url: data.result.externalUrl,
          error: null,
          created_at: new Date().toISOString(),
        },
        ...current,
      ]);
      setApproved(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publish failed.');
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    try {
      await fetch('/api/social/linkedin/disconnect', { method: 'POST' });
      setConnected(false);
    } finally {
      setBusy(false);
    }
  }

  const canPublish = connected || mock;

  return (
    <div className="li-grid">
      <section className="li-card">
        <div className="li-card-head">
          <div>
            <p className="md-eyebrow">
              <span className="md-eyebrow-index">01</span> Connection
            </p>
            <h2 className="md-h2">LinkedIn</h2>
          </div>
          <span className="li-status" data-on={connected}>
            <span className="md-live-dot" />
            {connected ? 'Connected' : mock ? 'Preview mode' : 'Not connected'}
          </span>
        </div>

        <div className="li-account">
          <span className="li-account-icon">in</span>
          <div>
            <b>{account?.handle ?? (mock ? 'Preview identity' : 'No account connected')}</b>
            <i>
              {connected
                ? 'Member posting · token encrypted in SecretsVault'
                : mock
                  ? 'Publishes to the audit log until credentials are added'
                  : 'Connect to publish as yourself'}
            </i>
          </div>
        </div>

        {!configured && (
          <div className="li-setup">
            <b>Credentials required for a real connection</b>
            <p>
              Create a LinkedIn developer app, add <span className="mono">{redirectUri}</span> as an
              authorised redirect URL, then set <span className="mono">LINKEDIN_CLIENT_ID</span> and{' '}
              <span className="mono">LINKEDIN_CLIENT_SECRET</span> in <span className="mono">.env</span>.
              Scopes: <span className="mono">openid profile w_member_social</span>.
            </p>
          </div>
        )}

        <div className="li-actions">
          {connected ? (
            <button type="button" className="md-btn" onClick={disconnect} disabled={busy}>
              Disconnect
            </button>
          ) : (
            <a
              className="md-btn md-btn-solid"
              href="/api/social/linkedin/connect"
              aria-disabled={!configured}
              onClick={(event) => {
                if (!configured) {
                  event.preventDefault();
                  setError('Add LinkedIn client credentials first. Preview publishing is still available.');
                }
              }}
            >
              <Link2 size={14} strokeWidth={1.6} /> {mock ? 'Connect LinkedIn' : 'Connect'}
            </a>
          )}
          <span className="li-policy">
            <ShieldCheck size={12} strokeWidth={1.6} /> Owner approval required before publish
          </span>
        </div>
      </section>

      <section className="li-card">
        <div className="li-card-head">
          <div>
            <p className="md-eyebrow">
              <span className="md-eyebrow-index">02</span> Composer
            </p>
            <h2 className="md-h2">One post. One identity.</h2>
          </div>
          <span className="li-count">{text.length} / 3000</span>
        </div>

        <textarea
          className="cc-input li-textarea"
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={7}
          maxLength={3000}
          placeholder="Write the post you want the world to see…"
        />

        <div className="li-preview">
          <span className="li-account-icon">in</span>
          <div>
            <b>{account?.handle ?? 'Jeremiah Nwabueze Nwite'}</b>
            <i>AI Command Centre · just now</i>
            <p>{text.slice(0, 420)}{text.length > 420 ? '…' : ''}</p>
          </div>
        </div>

        <label className="li-approve">
          <input
            type="checkbox"
            checked={approved}
            onChange={(event) => setApproved(event.target.checked)}
          />
          <span>
            <b>I approve this text</b>
            <i>It will publish exactly as written, under my name.</i>
          </span>
        </label>

        <button
          type="button"
          className="md-btn md-btn-solid li-publish"
          onClick={publish}
          disabled={!approved || busy || !canPublish}
        >
          <Send size={14} strokeWidth={1.6} />
          {busy ? 'Publishing…' : mock ? 'Preview publish' : 'Publish to LinkedIn'}
        </button>

        {!canPublish && (
          <p className="li-hint">Connect LinkedIn or enable preview mode to publish.</p>
        )}
        {error && (
          <div role="alert" className="md-inline-alert">
            {error}
          </div>
        )}
      </section>

      <section className="li-card li-log">
        <div className="li-card-head">
          <div>
            <p className="md-eyebrow">
              <span className="md-eyebrow-index">03</span> Audit log
            </p>
            <h2 className="md-h2">Publishing history</h2>
          </div>
          <span className="li-count">{log.length} entries</span>
        </div>

        {log.length === 0 ? (
          <p className="md-empty">Nothing published yet. Your first approved post will appear here.</p>
        ) : (
          <ul className="li-log-list">
            {log.map((row) => (
              <li key={row.id}>
                <span className="li-log-state" data-status={row.status}>
                  {row.status === 'published' ? <Check size={11} strokeWidth={2} /> : null}
                </span>
                <div>
                  <p>{row.body}</p>
                  <i>
                    {row.mock ? 'Preview · ' : ''}
                    {new Date(row.created_at).toLocaleString('en-NG', { timeZone: 'Africa/Lagos' })}
                  </i>
                </div>
                {row.external_url && (
                  <a href={row.external_url} target="_blank" rel="noreferrer">
                    View <ArrowUpRight size={11} strokeWidth={1.6} />
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
