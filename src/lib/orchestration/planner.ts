import { recallRelevantMemories } from './memory';

export type AgentCode =
  | 'work-agent'
  | 'brand-agent'
  | 'meeting-agent'
  | 'academy-agent'
  | 'assistant-agent'
  | 'intelligence-agent';

export interface PlannedStep {
  title: string;
  tool: string;
  requiresApproval: boolean;
}

export interface CommandPlan {
  agentCode: AgentCode;
  department: string;
  category: string;
  requiresApproval: boolean;
  approvalReason: string | null;
  recalledMemoryCount: number;
  steps: PlannedStep[];
}

const PLAN_TEMPLATES: Record<
  AgentCode,
  { department: string; category: string; steps: PlannedStep[] }
> = {
  'work-agent': {
    department: 'work',
    category: 'software_engineering',
    steps: [
      { title: 'Resolve project intelligence profile and repository scope', tool: 'project_profile_lookup', requiresApproval: false },
      { title: 'Recall relevant engineering memory and security boundaries', tool: 'memory_recall', requiresApproval: false },
      { title: 'Synthesise safe engineering execution plan and verification checklist', tool: 'ai_reasoning', requiresApproval: false },
    ],
  },
  'brand-agent': {
    department: 'brand',
    category: 'personal_brand',
    steps: [
      { title: 'Query verified Personal Brand Knowledge Library', tool: 'memory_recall', requiresApproval: false },
      { title: 'Classify content authority policy (Level 1/2/3)', tool: 'policy_classify', requiresApproval: false },
      { title: 'Generate grounded post concepts and schedule calendar preview', tool: 'ai_reasoning', requiresApproval: false },
    ],
  },
  'meeting-agent': {
    department: 'meetings',
    category: 'meeting_intelligence',
    steps: [
      { title: 'Verify meeting mode (Observer vs Representative) and consent rules', tool: 'policy_classify', requiresApproval: false },
      { title: 'Recall project & engagement context from persistent memory', tool: 'memory_recall', requiresApproval: false },
      { title: 'Prepare transparent AI briefing notes and escalation boundaries', tool: 'ai_reasoning', requiresApproval: false },
    ],
  },
  'academy-agent': {
    department: 'academy',
    category: 'academy_mentorship',
    steps: [
      { title: 'Resolve mentorship mode (Teaching Assistant vs Independent Instructor)', tool: 'policy_classify', requiresApproval: false },
      { title: 'Recall approved curriculum and rubric memory', tool: 'memory_recall', requiresApproval: false },
      { title: 'Prepare structured lesson outline, examples, and assessment checks', tool: 'ai_reasoning', requiresApproval: false },
    ],
  },
  'assistant-agent': {
    department: 'assistant',
    category: 'personal_assistant',
    steps: [
      { title: 'Recall owner schedule, reminders, and verified engagements', tool: 'memory_recall', requiresApproval: false },
      { title: 'Check external communication approval rules', tool: 'policy_classify', requiresApproval: false },
      { title: 'Compile action items and draft owner summary', tool: 'ai_reasoning', requiresApproval: false },
    ],
  },
  'intelligence-agent': {
    department: 'intelligence',
    category: 'intelligence_reporting',
    steps: [
      { title: 'Aggregate live PostgreSQL task, budget, and department telemetry', tool: 'telemetry_aggregate', requiresApproval: false },
      { title: 'Verify zero-budget and free-tier quota compliance', tool: 'budget_audit', requiresApproval: false },
      { title: 'Compile executive intelligence summary report', tool: 'ai_reasoning', requiresApproval: false },
    ],
  },
};

export function selectAgentCode(text: string, explicitAgent?: AgentCode): AgentCode {
  if (explicitAgent && PLAN_TEMPLATES[explicitAgent]) {
    return explicitAgent;
  }
  const lower = text.toLowerCase();
  if (/(fix|bug|deploy|repo|pull request|payment|project|code|test|staging|production)/.test(lower)) {
    return 'work-agent';
  }
  if (/(linkedin|instagram|facebook|youtube|tiktok|post|content|brand|caption)/.test(lower)) {
    return 'brand-agent';
  }
  if (/(meeting|zoom|google meet|represent|attend|minutes)/.test(lower)) {
    return 'meeting-agent';
  }
  if (/(class|mentor|student|teach|lesson|assignment|quiz|academy)/.test(lower)) {
    return 'academy-agent';
  }
  if (/(report|completed today|audit|quota|budget|summary)/.test(lower)) {
    return 'intelligence-agent';
  }
  return 'assistant-agent';
}

export function detectApprovalRequirement(text: string, agentCode: AgentCode): {
  requiresApproval: boolean;
  reason: string | null;
} {
  const lower = text.toLowerCase();
  const mentionsProduction = /(production|prod\b|live\s+site|live\s+environment|main\s+branch)/.test(lower);
  const isDeploymentAction = /(deploy|release|ship|push\s+live|promote|rollback|go\s+live)/.test(lower);
  const isDestructive = /(drop\s+table|truncate|wipe|reset\s+(the\s+)?database|destructive\s+migration|delete\s+(all\s+)?(data|records|accounts|users))/.test(lower);
  const isDnsChange = /(change|update|edit|point|move).{0,24}(dns|nameserver|domain|a\s+record|cname)/.test(lower);
  const isCredentialChange = /(rotate|revoke|reset|delete|change).{0,24}(credential|secret|api\s*key|password|access\s+token)/.test(lower);

  if (mentionsProduction && isDeploymentAction) {
    return {
      requiresApproval: true,
      reason: 'Production deployments require explicit owner approval before the worker can execute.',
    };
  }

  if (isDestructive) {
    return {
      requiresApproval: true,
      reason: 'Destructive database changes require explicit owner approval.',
    };
  }

  if (isDnsChange) {
    return {
      requiresApproval: true,
      reason: 'DNS and domain changes require explicit owner approval.',
    };
  }

  if (isCredentialChange) {
    return {
      requiresApproval: true,
      reason: 'Credential, secret and password changes require explicit owner approval.',
    };
  }
  if (/(sign\s+contract|make\s+payment|financial\s+commitment|refund|tuition\s+dispute|issue\s+certificate)/.test(lower)) {
    return {
      requiresApproval: true,
      reason: 'Financial, legal, contractual, or formal certification actions require human escalation.',
    };
  }
  if (agentCode === 'brand-agent' && /(client\s+announcement|partnership|political|publish\s+to\s+x)/.test(lower)) {
    return {
      requiresApproval: true,
      reason: 'Level 2 announcements or restricted platform publishing require explicit approval.',
    };
  }
  return { requiresApproval: false, reason: null };
}

export async function interpretAndPlanCommand(params: {
  ownerUserId: string;
  commandText: string;
  targetAgentCode?: AgentCode;
}): Promise<CommandPlan> {
  const agentCode = selectAgentCode(params.commandText, params.targetAgentCode);
  const template = PLAN_TEMPLATES[agentCode];
  const approval = detectApprovalRequirement(params.commandText, agentCode);
  const memories = await recallRelevantMemories({
    ownerUserId: params.ownerUserId,
    searchText: params.commandText,
    limit: 5,
  });

  const steps = template.steps.map((s, idx) => ({
    ...s,
    requiresApproval: approval.requiresApproval && idx === template.steps.length - 1,
  }));

  if (approval.requiresApproval) {
    steps.push({
      title: 'Pause at Approval Gate for explicit owner sign-off',
      tool: 'approval_gate',
      requiresApproval: true,
    });
  }

  return {
    agentCode,
    department: template.department,
    category: template.category,
    requiresApproval: approval.requiresApproval,
    approvalReason: approval.reason,
    recalledMemoryCount: memories.length,
    steps,
  };
}
