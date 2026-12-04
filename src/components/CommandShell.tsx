'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, Menu, Moon, Shield, Sun, X } from 'lucide-react';
import { NAV_GROUPS, PRIMARY_NAV } from '@/lib/navigation';
import { NavIcon } from './NavIcon';

interface CommandShellProps {
  user: {
    fullName: string;
    email: string;
  };
  monthlyBudgetNgn: number;
  currentSpendNgn: number;
  initialTheme?: 'dark' | 'light' | 'system';
  children: React.ReactNode;
}

export function CommandShell({
  user,
  monthlyBudgetNgn,
  currentSpendNgn,
  initialTheme = 'dark',
  children,
}: CommandShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>(
    initialTheme === 'light' ? 'light' : 'dark',
  );
  const [lagosTime, setLagosTime] = useState('');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    const updateClock = () => {
      try {
        const formatted = new Intl.DateTimeFormat('en-NG', {
          timeZone: 'Africa/Lagos',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(new Date());
        setLagosTime(`${formatted} WAT`);
      } catch {
        setLagosTime('Africa/Lagos');
      }
    };
    updateClock();
    const id = setInterval(updateClock, 30_000);
    return () => clearInterval(id);
  }, []);

  async function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    await fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ theme: next }),
    }).catch(() => {});
  }

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  const navContent = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div
        style={{
          padding: '8px 10px',
          borderRadius: 16,
          background: 'linear-gradient(135deg, rgba(200,169,108,0.14), rgba(143,169,154,0.09))',
          border: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div>
          <div style={{ fontSize: 12.5, fontWeight: 700, letterSpacing: '0.06em' }}>
            JNN COMMAND
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            Neural Operations OS
          </div>
        </div>
        <span className="cc-pill cc-pill-ok" style={{ fontSize: 10 }}>
          CLOUD
        </span>
      </div>

      {NAV_GROUPS.map((group) => {
        const items = PRIMARY_NAV.filter((item) => item.group === group.key);
        return (
          <div key={group.key}>
            <div
              style={{
                fontSize: 10,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.1em',
                color: 'var(--text-muted)',
                padding: '0 10px 6px',
              }}
            >
              {group.label}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {items.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    className="cc-nav-link"
                    data-active={active ? 'true' : 'false'}
                    onClick={() => setDrawerOpen(false)}
                  >
                    <NavIcon name={item.icon} />
                    <span style={{ flex: 1 }}>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <>
      <div className="cc-cosmos-bg" aria-hidden="true" />
      <div className="cc-shell">
        <aside className="cc-sidebar" aria-label="Primary Sidebar Navigation">
          {navContent}
        </aside>

        {drawerOpen && (
          <div
            className="cc-drawer-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile Navigation Drawer"
            onClick={() => setDrawerOpen(false)}
          >
            <div className="cc-drawer-panel" onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
                <button
                  type="button"
                  className="cc-btn"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close navigation menu"
                >
                  <X size={16} strokeWidth={1.4} />
                </button>
              </div>
              {navContent}
            </div>
          </div>
        )}

        <div className="cc-main">
          <header className="cc-topbar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button
                type="button"
                className="cc-btn"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open navigation menu"
                style={{ padding: '0 11px', minHeight: 36 }}
              >
                <Menu size={17} strokeWidth={1.4} />
              </button>
              <div className="cc-topbar-identity">
                <div style={{ fontSize: 13.5, fontWeight: 700, letterSpacing: '-0.01em' }}>
                  {user.fullName}
                </div>
                <div className="mono cc-topbar-sub" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {lagosTime || 'Africa/Lagos'} · Autonomous Cloud Core
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                className="cc-pill cc-pill-ok mono cc-topbar-budget"
                title="Zero-Budget Controller Active"
              >
                <Shield size={12} strokeWidth={1.5} />
                ₦{currentSpendNgn} / ₦{monthlyBudgetNgn}
              </span>
              <button
                type="button"
                className="cc-btn"
                onClick={toggleTheme}
                aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
                style={{ padding: '0 10px', minHeight: 36 }}
              >
                {theme === 'dark' ? (
                  <Sun size={15} strokeWidth={1.4} />
                ) : (
                  <Moon size={15} strokeWidth={1.4} />
                )}
              </button>
              <button
                type="button"
                className="cc-btn"
                onClick={handleLogout}
                aria-label="Sign out"
                style={{ padding: '0 10px', minHeight: 36 }}
              >
                <LogOut size={15} strokeWidth={1.4} />
              </button>
            </div>
          </header>

          <main className="cc-content">{children}</main>
        </div>

        <nav className="cc-mobile-bar" aria-label="Mobile Quick Navigation">
          <Link
            href="/"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 3,
              fontSize: 10.5,
              color: pathname === '/' ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            <NavIcon name="layout" size={18} />
            <span>Hub</span>
          </Link>
          <Link
            href="/work-agent"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 3,
              fontSize: 10.5,
              color: pathname === '/work-agent' ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            <NavIcon name="terminal" size={18} />
            <span>Work</span>
          </Link>
          <Link
            href="/assistant"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 3,
              fontSize: 10.5,
              color: 'var(--text-primary)',
            }}
            aria-label="AI Orchestrator Core"
          >
            <span className="cc-mobile-ai-orb">AI</span>
            <span>Core</span>
          </Link>
          <Link
            href="/meetings"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 3,
              fontSize: 10.5,
              color: pathname === '/meetings' ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            <NavIcon name="video" size={18} />
            <span>Meet</span>
          </Link>
          <Link
            href="/settings"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 3,
              fontSize: 10.5,
              color: pathname === '/settings' ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            <NavIcon name="shield" size={18} />
            <span>Guard</span>
          </Link>
        </nav>
      </div>
    </>
  );
}
