'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Lock } from 'lucide-react';
import { CoreGlyph } from '@/components/CoreGlyph';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [deviceLabel, setDeviceLabel] = useState('Mobile / Desktop Browser');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, deviceLabel }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Authentication failed.');
      } else {
        router.push('/');
        router.refresh();
      }
    } catch {
      setError('Unable to reach authentication service.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="md-login">
      <div className="md-world" aria-hidden="true" />

      <header className="md-login-top">
        <span className="md-login-brand">
          <CoreGlyph size={15} />
          <b>JNN</b>
        </span>
        <span className="md-login-kicker">AI Command Centre</span>
        <span className="md-login-kicker md-login-kicker-right">Owner access</span>
      </header>

      <div className="md-login-stage">
        <section className="md-login-card" aria-labelledby="login-title">
          <div className="md-login-head">
            <span className="md-login-glyph">
              <CoreGlyph size={24} />
            </span>
            <div className="md-login-id">
              <h1 id="login-title">AI Command Centre</h1>
              <p>Jeremiah Nwabueze Nwite</p>
            </div>
            <span className="md-status-pill">
              <span className="md-live-dot" />
              Guard
            </span>
          </div>

          <p className="md-login-lede">
            Six departments, one verified memory. Sign in to open the command deck.
          </p>

          <form onSubmit={handleSubmit} className="md-login-form">
            <label className="md-field">
              <span>Owner email</span>
              <input
                type="email"
                required
                autoComplete="email"
                className="cc-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="jeremiah@commandcentre.local"
              />
            </label>

            <label className="md-field">
              <span>Password</span>
              <input
                type="password"
                required
                autoComplete="current-password"
                className="cc-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter owner passphrase"
              />
            </label>

            <label className="md-field">
              <span>Device label</span>
              <input
                type="text"
                className="cc-input"
                value={deviceLabel}
                onChange={(e) => setDeviceLabel(e.target.value)}
              />
            </label>

            {error && (
              <div role="alert" className="md-inline-alert">
                {error}
              </div>
            )}

            <button type="submit" className="md-btn md-btn-solid md-login-submit" disabled={loading}>
              <Lock size={14} strokeWidth={1.6} />
              <span>{loading ? 'Verifying…' : 'Sign in to Command Centre'}</span>
            </button>
          </form>

          <div className="md-login-foot">
            <span>
              <span className="md-live-dot" /> Secure session · HttpOnly
            </span>
            <span className="mono">Lagos · WAT</span>
          </div>
        </section>
      </div>

      <footer className="md-login-corner">
        <span>JNN AI OS · v3.0</span>
        <span>Zero-budget guard active</span>
      </footer>
    </main>
  );
}
