import { redirect } from 'next/navigation';
import { query } from '@/db/pool';
import { getCurrentSessionUser, type AuthenticatedUser } from '@/lib/security/auth';
import { getBudgetPolicy, type BudgetPolicyState } from '@/lib/budget/controller';

export interface ShellContext {
  user: AuthenticatedUser;
  theme: 'dark' | 'light' | 'system';
  timezone: string;
  budget: BudgetPolicyState;
}

export async function requireShellContext(): Promise<ShellContext> {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect('/login');
  }

  const [settingsRes, budget] = await Promise.all([
    query<{ theme: 'dark' | 'light' | 'system'; timezone: string }>(
      'SELECT theme, timezone FROM user_settings WHERE user_id = $1',
      [user.id],
    ),
    getBudgetPolicy(user.id),
  ]);

  return {
    user,
    theme: settingsRes.rows[0]?.theme ?? 'dark',
    timezone: settingsRes.rows[0]?.timezone ?? 'Africa/Lagos',
    budget,
  };
}
