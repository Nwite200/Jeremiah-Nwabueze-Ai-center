'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Lock, Shield } from 'lucide-react';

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
    <main
      style={{
        minHeight: '100dvh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        background: 'var(--bg-canvas)',
      }}
    >
      <div className="cc-card" style={{ width: '100%', maxWidth: 420, padding: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: 'var(--accent-soft)',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <Shield size={18} color="var(--accent)" />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                AI Command Centre
              </h1>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Jeremiah Nwabueze Nwite
              </div>
            </div>
          </div>
          <span className="cc-pill cc-pill-ok mono" style={{ fontSize: 11 }}>
            ₦0 GUARD
          </span>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
            Owner Email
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

          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
            Password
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

          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
            Device Label
            <input
              type="text"
              className="cc-input"
              value={deviceLabel}
              onChange={(e) => setDeviceLabel(e.target.value)}
            />
          </label>

          {error && (
            <div
              role="alert"
              style={{
                padding: '9px 12px',
                borderRadius: 8,
                background: 'var(--danger-soft)',
                color: 'var(--danger)',
                fontSize: 13,
              }}
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            className="cc-btn cc-btn-primary"
            disabled={loading}
            style={{ marginTop: 4, width: '100%' }}
          >
            <Lock size={15} />
            <span>{loading ? 'Verifying...' : 'Sign in to Command Centre'}</span>
          </button>
        </form>
      </div>
    </main>
  );
}
