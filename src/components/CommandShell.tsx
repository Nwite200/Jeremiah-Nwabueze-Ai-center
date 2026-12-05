'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Lock, LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import { NAV_GROUPS, PRIMARY_NAV } from '@/lib/navigation';
import { CoreGlyph } from './CoreGlyph';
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
  const [lagosDate, setLagosDate] = useState('');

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
        setLagosDate(
          new Intl.DateTimeFormat('en-NG', {
            timeZone: 'Africa/Lagos',
            weekday: 'short',
            day: '2-digit',
            month: 'short',
          })
            .format(new Date())
            .toUpperCase(),
        );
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

  const initials = user.fullName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

  const navContent = (
    <div className="md-nav">
      <div className="md-nav-brand">
        <span className="md-nav-glyph">
          <CoreGlyph size={22} />
        </span>
        <span>
          <span className="md-nav-wordmark">JNN</span>
          <span className="md-nav-tagline">Neural operations</span>
        </span>
      </div>

      <div className="md-nav-scroll">
        {NAV_GROUPS.map((group) => {
          const items = PRIMARY_NAV.filter((item) => item.group === group.key);
          return (
            <div key={group.key} className="md-nav-group">
              <div className="md-nav-label">{group.label}</div>
              <div className="md-nav-items">
                {items.map((item) => {
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.id}
                      href={item.href}
                      className="md-nav-link"
                      data-active={active ? 'true' : 'false'}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => setDrawerOpen(false)}
                    >
                      <span className="md-nav-icon">
                        <NavIcon name={item.icon} size={15} />
                      </span>
                      <span className="md-nav-text">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="md-nav-foot">
        <div className="md-nav-budget">
          <span className="md-nav-budget-label">
            Monthly spend
            <span className="mono">
              ₦{currentSpendNgn.toLocaleString('en-NG')}
            </span>
          </span>
          <div className="md-nav-budget-track">
            <span
              style={{
                width: `${
                  monthlyBudgetNgn > 0
                    ? Math.min(100, Math.round((currentSpendNgn / monthlyBudgetNgn) * 100))
                    : 4
                }%`,
              }}
            />
          </div>
          <span className="md-nav-budget-note">
            {monthlyBudgetNgn > 0
              ? `Cap ₦${monthlyBudgetNgn.toLocaleString('en-NG')} · no silent spend`
              : 'Zero-budget policy active'}
          </span>
        </div>
        <div className="md-nav-health">
          <span className="md-live-dot" />
          Cloud core healthy
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div className="md-world" aria-hidden="true" />
      <div className="md-frame">
        <header className="md-masthead">
          <div className="md-mast-left">
            <span className="md-mast-mark">
              <CoreGlyph size={16} />
            </span>
            <span className="md-mast-wordmark">JNN</span>
            <span className="md-mast-rule" aria-hidden="true" />
            <span className="md-mast-kicker">AI Command Centre</span>
          </div>

          <div className="md-mast-center" aria-hidden="true">
            <span>Six departments</span>
            <i />
            <span>One roster</span>
          </div>

          <div className="md-mast-right">
            <span className="md-mast-clock mono">
              {lagosDate}
              {lagosDate && lagosTime ? ' · ' : ''}
              {lagosTime}
            </span>
            <button
              type="button"
              className="md-mast-btn"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} atmosphere`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} atmosphere`}
            >
              {theme === 'dark' ? <Sun size={14} strokeWidth={1.4} /> : <Moon size={14} strokeWidth={1.4} />}
            </button>
            <button
              type="button"
              className="md-mast-btn"
              onClick={handleLogout}
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut size={14} strokeWidth={1.4} />
            </button>
            <span className="md-mast-avatar" title={user.email}>
              {initials || 'JN'}
            </span>
          </div>
        </header>

        <div className="md-deck">
          <aside className="md-rail" aria-label="Primary sidebar navigation">
            {navContent}
          </aside>

          {drawerOpen && (
            <div
              className="md-drawer-backdrop"
              role="dialog"
              aria-modal="true"
              aria-label="Mobile navigation drawer"
              onClick={() => setDrawerOpen(false)}
            >
              <div className="md-drawer" onClick={(e) => e.stopPropagation()}>
                <div className="md-drawer-top">
                  <span className="md-eyebrow">Navigation</span>
                  <button
                    type="button"
                    className="md-mast-btn"
                    onClick={() => setDrawerOpen(false)}
                    aria-label="Close navigation menu"
                  >
                    <X size={15} strokeWidth={1.4} />
                  </button>
                </div>
                {navContent}
              </div>
            </div>
          )}

          <div className="md-stage">
            <header className="md-deckbar">
              <div className="md-deckbar-id">
                <span className="md-deckbar-glyph">
                  <CoreGlyph size={19} />
                </span>
                <span>
                  <span className="md-deckbar-title">AI Command Centre</span>
                  <span className="md-deckbar-sub">
                    {user.fullName} · every department on one roster
                  </span>
                </span>
              </div>

              <div className="md-deckbar-actions">
                <span className="md-status-pill">
                  <span className="md-live-dot" />
                  Cloud core
                </span>
                <span className="md-chip">
                  <span className="md-chip-avatar">{initials || 'JN'}</span>
                  <span className="md-chip-copy">
                    <b>Owner</b>
                    <i>Super admin</i>
                  </span>
                </span>
                <button
                  type="button"
                  className="md-mast-btn md-menu-btn"
                  onClick={() => setDrawerOpen(true)}
                  aria-label="Open navigation menu"
                >
                  <Menu size={16} strokeWidth={1.4} />
                </button>
              </div>
            </header>

            <main className="md-content">{children}</main>

            <footer className="md-deckfoot">
              <span className="md-deckfoot-brand">
                <CoreGlyph size={13} /> JNN AI OS · v3.0
              </span>
              <span className="md-deckfoot-center">
                <span className="md-live-dot" /> All AI systems healthy
              </span>
              <span className="md-deckfoot-secure">
                Secure connection <Lock size={11} strokeWidth={1.5} />
              </span>
            </footer>
          </div>
        </div>
      </div>

      <nav className="md-mobilebar" aria-label="Mobile quick navigation">
        <Link href="/" data-active={pathname === '/'}>
          <NavIcon name="layout" size={17} />
          <span>Hub</span>
        </Link>
        <Link href="/work-agent" data-active={pathname === '/work-agent'}>
          <NavIcon name="terminal" size={17} />
          <span>Work</span>
        </Link>
        <Link href="/assistant" className="md-mobilebar-core" aria-label="AI orchestrator core">
          <span className="md-mobilebar-orb">
            <CoreGlyph size={19} />
          </span>
          <span>Core</span>
        </Link>
        <Link href="/meetings" data-active={pathname === '/meetings'}>
          <NavIcon name="video" size={17} />
          <span>Meet</span>
        </Link>
        <Link href="/settings" data-active={pathname === '/settings'}>
          <NavIcon name="shield" size={17} />
          <span>Guard</span>
        </Link>
      </nav>
    </>
  );
}
