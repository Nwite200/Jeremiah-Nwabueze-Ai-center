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
      <div style={{ padding: '4px 6px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: '0.02em' }}>
            JNN COMMAND CENTRE
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            Personal AI Operations OS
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
                fontSize: 10.5,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.07em',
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

  const mobileBarItems = [
    PRIMARY_NAV[0]!, // Overview
    PRIMARY_NAV[1]!, // AI Assistant
    PRIMARY_NAV[2]!, // Work Agent
    PRIMARY_NAV[7]!, // Meetings
    PRIMARY_NAV[16]!, // Settings
  ];

  return (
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
                <X size={16} />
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
              style={{ padding: '0 10px' }}
            >
              <Menu size={18} />
            </button>
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>{user.fullName}</div>
              <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {lagosTime || 'Africa/Lagos'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              className="cc-pill cc-pill-ok mono"
              title="Zero-Budget Controller Active"
            >
              <Shield size={12} />
              ₦{currentSpendNgn} / ₦{monthlyBudgetNgn}
            </span>
            <button
              type="button"
              className="cc-btn"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              style={{ padding: '0 10px' }}
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <button
              type="button"
              className="cc-btn"
              onClick={handleLogout}
              aria-label="Sign out"
              style={{ padding: '0 10px' }}
            >
              <LogOut size={16} />
            </button>
          </div>
        </header>

        <main className="cc-content">{children}</main>
      </div>

      <nav className="cc-mobile-bar" aria-label="Mobile Quick Navigation">
        {mobileBarItems.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.id}
              href={item.href}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 3,
                padding: '6px 2px',
                fontSize: 10.5,
                fontWeight: active ? 700 : 500,
                color: active ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              <NavIcon name={item.icon} size={18} />
              <span>{item.label.split(' ')[0]}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
