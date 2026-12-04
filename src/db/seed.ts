import { loadDotEnv } from '@/lib/env';
import { hashPassword } from '@/lib/security/password';
import { closePool, withTransaction } from './pool';
import { runMigrations } from './migrate';

const SYSTEM_PERMISSIONS = [
  { code: 'system.settings.manage', department: 'system', description: 'Manage owner settings and security preferences', requiresApproval: false },
  { code: 'system.budget.manage', department: 'system', description: 'View and manage monthly spend limits and quota policies', requiresApproval: true },
  { code: 'system.approvals.decide', department: 'system', description: 'Approve or reject high-risk actions', requiresApproval: false },
  { code: 'work.repo.read', department: 'work', description: 'Inspect authorised GitHub repositories and profiles', requiresApproval: false },
  { code: 'work.code.modify', department: 'work', description: 'Create branches, edit code, run tests, open PRs', requiresApproval: false },
  { code: 'work.deploy.production', department: 'work', description: 'Execute production deployment or destructive DB migration', requiresApproval: true },
  { code: 'brand.content.publish_level1', department: 'brand', description: 'Automatically publish Level 1 educational/evergreen posts', requiresApproval: false },
  { code: 'brand.content.publish_level2', department: 'brand', description: 'Publish Level 2 sensitive/client/announcement posts', requiresApproval: true },
  { code: 'meetings.observe', department: 'meetings', description: 'Join permitted meetings in Observer mode', requiresApproval: false },
  { code: 'meetings.represent', department: 'meetings', description: 'Represent owner transparently in authorised meetings', requiresApproval: true },
  { code: 'academy.assist', department: 'academy', description: 'Operate as AI Teaching Assistant during classes', requiresApproval: false },
  { code: 'academy.instruct', department: 'academy', description: 'Independently facilitate authorised classes', requiresApproval: false },
  { code: 'assistant.productivity', department: 'assistant', description: 'Manage calendar, reminders, engagements, and drafts', requiresApproval: false },
  { code: 'reports.view', department: 'intelligence', description: 'View daily, weekly, monthly reports and audit trails', requiresApproval: false },
];

const DEPARTMENT_AGENTS = [
  {
    code: 'work-agent',
    name: 'AI Work & Software Engineering Agent',
    department: 'work',
    description: 'Inspects repositories, executes tests in isolated workspaces, creates pull requests, and coordinates hosting-independent deployments.',
    authority_policy: { productionDeployRequiresApproval: true, dbDropRequiresApproval: true },
  },
  {
    code: 'brand-agent',
    name: 'AI Personal Brand & Social Media Agent',
    department: 'brand',
    description: 'Researches approved technology topics, drafts platform-specific content from verified brand memory, and manages scheduled publishing.',
    authority_policy: { autoPublishLevel: 1, blockFabricatedClaims: true, xApiDisabledUnderZeroBudget: true },
  },
  {
    code: 'meeting-agent',
    name: 'AI Meeting & Virtual Representation Agent',
    department: 'meetings',
    description: 'Prepares briefings, observes authorised meetings, transparently represents Jeremiah when authorised, and generates minutes & action items.',
    authority_policy: { transparentDisclosureMandatory: true, forbidContractualOrFinancialCommitments: true },
  },
  {
    code: 'academy-agent',
    name: 'AI Academy & Mentorship Agent',
    department: 'academy',
    description: 'Supports classes as Teaching Assistant (Mode A) or facilitates approved lessons as Independent AI Instructor (Mode B).',
    authority_policy: { forbidOfficialCertification: true, forbidTuitionOrDisciplinaryDecisions: true },
  },
  {
    code: 'assistant-agent',
    name: 'AI Personal Assistant Agent',
    department: 'assistant',
    description: 'Coordinates emails, calendar events, verified engagements, reminders, and follow-ups.',
    authority_policy: { externalSendRequiresApproval: true },
  },
  {
    code: 'intelligence-agent',
    name: 'AI Intelligence, Monitoring & Reporting Agent',
    department: 'intelligence',
    description: 'Monitors job queues, provider quotas, security events, and generates daily, weekly, and monthly executive briefings.',
    authority_policy: { enforceZeroBudgetPolicy: true },
  },
];

export async function seedDatabase(): Promise<{ ownerId: string; ownerEmail: string }> {
  loadDotEnv();
  await runMigrations();

  const ownerEmail = (process.env.OWNER_EMAIL ?? 'jeremiah@commandcentre.local').toLowerCase();
  const ownerName = process.env.OWNER_NAME ?? 'Jeremiah Nwabueze Nwite';
  const ownerPassword = process.env.OWNER_PASSWORD ?? 'ChangeMe-CommandCentre-2026!';
  const defaultTimezone = process.env.DEFAULT_TIMEZONE ?? 'Africa/Lagos';
  const monthlyBudgetNgn = Number(process.env.MONTHLY_BUDGET_NGN ?? '0');

  return withTransaction(async (client) => {
    const ownerRoleRes = await client.query<{ id: string }>(
      `INSERT INTO roles (name, description, is_system)
       VALUES ('owner', 'System Owner — Full Executive Authority', TRUE)
       ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description
       RETURNING id`,
    );
    const ownerRoleId = ownerRoleRes.rows[0]!.id;

    for (const perm of SYSTEM_PERMISSIONS) {
      const permRes = await client.query<{ id: string }>(
        `INSERT INTO permissions (code, department, description, requires_approval_by_default)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (code) DO UPDATE SET
           department = EXCLUDED.department,
           description = EXCLUDED.description
         RETURNING id`,
        [perm.code, perm.department, perm.description, perm.requiresApproval],
      );
      await client.query(
        `INSERT INTO role_permissions (role_id, permission_id)
         VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [ownerRoleId, permRes.rows[0]!.id],
      );
    }

    const existingOwner = await client.query<{ id: string; email: string }>(
      'SELECT id, email FROM users WHERE is_owner = TRUE LIMIT 1',
    );

    let ownerId: string;
    if (existingOwner.rows.length > 0) {
      ownerId = existingOwner.rows[0]!.id;
    } else {
      const passwordHash = await hashPassword(ownerPassword);
      const userRes = await client.query<{ id: string }>(
        `INSERT INTO users (email, full_name, password_hash, is_owner, is_active)
         VALUES ($1, $2, $3, TRUE, TRUE)
         RETURNING id`,
        [ownerEmail, ownerName, passwordHash],
      );
      ownerId = userRes.rows[0]!.id;
    }

    await client.query(
      `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [ownerId, ownerRoleId],
    );

    await client.query(
      `INSERT INTO user_settings (user_id, timezone, theme)
       VALUES ($1, $2, 'dark')
       ON CONFLICT (user_id) DO NOTHING`,
      [ownerId, defaultTimezone],
    );

    await client.query(
      `INSERT INTO budget_policies (
         owner_user_id, monthly_limit_ngn, current_month_spend_ngn,
         block_paid_ai_fallbacks, block_paid_video_generation,
         block_paid_hosting_upgrades, block_x_api_publishing
       ) VALUES ($1, $2, 0, TRUE, TRUE, TRUE, TRUE)
       ON CONFLICT (owner_user_id) DO NOTHING`,
      [ownerId, monthlyBudgetNgn],
    );

    for (const agent of DEPARTMENT_AGENTS) {
      await client.query(
        `INSERT INTO agent_profiles (owner_user_id, code, name, department, description, authority_policy)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)
         ON CONFLICT (owner_user_id, code) DO UPDATE SET
           name = EXCLUDED.name,
           description = EXCLUDED.description,
           authority_policy = EXCLUDED.authority_policy`,
        [ownerId, agent.code, agent.name, agent.department, agent.description, JSON.stringify(agent.authority_policy)],
      );
    }

    const providers = [
      { slug: 'gemini', displayName: 'Google Gemini (Free Tier Slot)', freeEligible: true },
      { slug: 'openai', displayName: 'OpenAI (API Credits Required)', freeEligible: false },
      { slug: 'anthropic', displayName: 'Anthropic Claude (API Credits Required)', freeEligible: false },
    ];
    for (const provider of providers) {
      await client.query(
        `INSERT INTO ai_providers (owner_user_id, slug, display_name, is_free_tier_eligible, is_enabled, paid_fallback_blocked)
         VALUES ($1, $2, $3, $4, FALSE, TRUE)
         ON CONFLICT (owner_user_id, slug) DO NOTHING`,
        [ownerId, provider.slug, provider.displayName, provider.freeEligible],
      );
    }

    return { ownerId, ownerEmail };
  });
}

if (require.main === module) {
  seedDatabase()
    .then(async (res) => {
      console.log(`Seed completed. Owner: ${res.ownerEmail} (${res.ownerId})`);
      await closePool();
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await closePool();
      process.exit(1);
    });
}
