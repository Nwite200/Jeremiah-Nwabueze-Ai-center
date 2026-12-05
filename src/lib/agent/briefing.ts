import { query } from '@/db/pool';

export interface BriefingAgendaItem {
  id: string;
  kind: 'meeting' | 'class' | 'reminder' | 'event';
  title: string;
  sub: string;
  startsAt: string;
  dayKey: string;
  dayLabel: string;
  time: string;
}

export interface BriefingPlanItem {
  id: string;
  title: string;
  status: string;
}

export interface DailyBriefing {
  fullName: string;
  firstName: string;
  greeting: string;
  dateLabel: string;
  agendaToday: BriefingAgendaItem[];
  comingUp: BriefingAgendaItem[];
  plans: BriefingPlanItem[];
  approvals: Array<{ id: string; title: string; riskLevel: string }>;
  counts: {
    completed: number;
    active: number;
    awaiting: number;
    failed: number;
    running: number;
  };
  workerOnline: boolean;
  text: string;
}

function lagosParts(date = new Date()) {
  const dayKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
  const dateLabel = new Intl.DateTimeFormat('en-NG', {
    timeZone: 'Africa/Lagos',
    weekday: 'long',
    day: '2-digit',
    month: 'long',
  }).format(date);
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Lagos',
      hour: '2-digit',
      hour12: false,
    }).format(date),
  );
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  return { dayKey, dateLabel, greeting };
}

function dayKeyOf(value: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value));
}

function timeOf(value: string): string {
  return new Intl.DateTimeFormat('en-NG', {
    timeZone: 'Africa/Lagos',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(value));
}

function dayLabelOf(dayKey: string, todayKey: string): string {
  if (dayKey === todayKey) return 'Today';
  const tomorrow = new Date(`${todayKey}T12:00:00+01:00`);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(tomorrow);
  if (dayKey === tomorrowKey) return 'Tomorrow';
  return new Intl.DateTimeFormat('en-NG', {
    timeZone: 'Africa/Lagos',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  }).format(new Date(`${dayKey}T12:00:00+01:00`));
}

function listPhrase(values: string[]): string {
  if (values.length <= 1) return values[0] ?? '';
  if (values.length === 2) return `${values[0]} and ${values[1]}`;
  return `${values.slice(0, -1).join(', ')}, and ${values[values.length - 1]}`;
}

export async function buildDailyBriefing(ownerUserId: string): Promise<DailyBriefing> {
  const { dayKey: todayKey, dateLabel, greeting } = lagosParts();

  const [ownerRes, meetingsRes, classesRes, remindersRes, eventsRes, taskStatsRes, plansRes, approvalsRes, workerRes] =
    await Promise.all([
      query<{ full_name: string }>('SELECT full_name FROM users WHERE id = $1 LIMIT 1', [ownerUserId]),
      query<{ id: string; title: string; platform: string; starts_at: string }>(
        `SELECT id, title, platform, starts_at
         FROM meetings
         WHERE owner_user_id = $1
           AND status = 'scheduled'
           AND starts_at >= NOW() - INTERVAL '12 hours'
           AND starts_at < NOW() + INTERVAL '7 days'
         ORDER BY starts_at ASC LIMIT 20`,
        [ownerUserId],
      ),
      query<{ id: string; course_title: string; mode: string; scheduled_at: string }>(
        `SELECT s.id, c.title AS course_title, s.mode, s.scheduled_at
         FROM instructor_sessions s
         JOIN courses c ON c.id = s.course_id
         JOIN mentorship_programmes p ON p.id = c.programme_id
         WHERE p.owner_user_id = $1
           AND s.status = 'scheduled'
           AND s.scheduled_at >= NOW() - INTERVAL '12 hours'
           AND s.scheduled_at < NOW() + INTERVAL '7 days'
         ORDER BY s.scheduled_at ASC LIMIT 20`,
        [ownerUserId],
      ),
      query<{ id: string; title: string; due_at: string }>(
        `SELECT id, title, due_at
         FROM reminders
         WHERE owner_user_id = $1
           AND status = 'pending'
           AND due_at >= NOW() - INTERVAL '12 hours'
           AND due_at < NOW() + INTERVAL '7 days'
         ORDER BY due_at ASC LIMIT 20`,
        [ownerUserId],
      ),
      query<{ id: string; title: string; starts_at: string }>(
        `SELECT id, title, starts_at
         FROM calendar_events
         WHERE owner_user_id = $1
           AND starts_at >= NOW() - INTERVAL '12 hours'
           AND starts_at < NOW() + INTERVAL '7 days'
         ORDER BY starts_at ASC LIMIT 20`,
        [ownerUserId],
      ),
      query<{
        completed: number;
        active: number;
        awaiting: number;
        failed: number;
        running: number;
      }>(
        `SELECT
           COUNT(*) FILTER (WHERE status = 'completed')::int AS completed,
           COUNT(*) FILTER (WHERE status IN ('queued', 'planning', 'running', 'retrying', 'paused'))::int AS active,
           COUNT(*) FILTER (WHERE status = 'awaiting_approval')::int AS awaiting,
           COUNT(*) FILTER (WHERE status = 'failed')::int AS failed,
           COUNT(*) FILTER (WHERE status = 'running')::int AS running
         FROM tasks WHERE owner_user_id = $1`,
        [ownerUserId],
      ),
      query<{ id: string; title: string; status: string }>(
        `SELECT id, title, status FROM tasks
         WHERE owner_user_id = $1
           AND status IN ('queued', 'planning', 'running', 'retrying', 'paused')
         ORDER BY created_at DESC LIMIT 5`,
        [ownerUserId],
      ),
      query<{ id: string; title: string; risk_level: string }>(
        `SELECT id, title, risk_level FROM approvals
         WHERE owner_user_id = $1 AND status = 'pending'
         ORDER BY created_at DESC LIMIT 5`,
        [ownerUserId],
      ),
      query<{ online: boolean }>(
        `SELECT EXISTS (
           SELECT 1 FROM infrastructure_events
           WHERE event_type = 'worker_heartbeat' AND created_at > NOW() - INTERVAL '2 minutes'
         ) AS online`,
      ),
    ]);

  const fullName = ownerRes.rows[0]?.full_name ?? 'Jeremiah Nwabueze Nwite';
  const firstName = fullName.split(' ')[0] ?? 'Jeremiah';

  const rawAgenda: BriefingAgendaItem[] = [
    ...meetingsRes.rows.map((row) => ({
      id: `meeting-${row.id}`,
      kind: 'meeting' as const,
      title: row.title,
      sub: row.platform.replace(/_/g, ' '),
      startsAt: row.starts_at,
    })),
    ...classesRes.rows.map((row) => ({
      id: `class-${row.id}`,
      kind: 'class' as const,
      title: row.course_title,
      sub: `Academy · ${row.mode.replace(/_/g, ' ')}`,
      startsAt: row.scheduled_at,
    })),
    ...remindersRes.rows.map((row) => ({
      id: `reminder-${row.id}`,
      kind: 'reminder' as const,
      title: row.title,
      sub: 'Reminder',
      startsAt: row.due_at,
    })),
    ...eventsRes.rows.map((row) => ({
      id: `event-${row.id}`,
      kind: 'event' as const,
      title: row.title,
      sub: 'Calendar',
      startsAt: row.starts_at,
    })),
  ]
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .map((item) => {
      const dayKey = dayKeyOf(item.startsAt);
      return {
        ...item,
        dayKey,
        dayLabel: dayLabelOf(dayKey, todayKey),
        time: timeOf(item.startsAt),
      };
    });

  const agendaToday = rawAgenda.filter((item) => item.dayKey === todayKey);
  const comingUp = rawAgenda.filter((item) => item.dayKey > todayKey).slice(0, 4);

  const counts = taskStatsRes.rows[0] ?? {
    completed: 0,
    active: 0,
    awaiting: 0,
    failed: 0,
    running: 0,
  };
  const plans = plansRes.rows.map((row) => ({ id: row.id, title: row.title, status: row.status }));
  const approvals = approvalsRes.rows.map((row) => ({
    id: row.id,
    title: row.title,
    riskLevel: row.risk_level,
  }));
  const workerOnline = workerRes.rows[0]?.online ?? false;

  const agendaSentence =
    agendaToday.length === 0
      ? 'Your schedule is clear today.'
      : `Today you have ${agendaToday.length === 1 ? 'one item' : `${agendaToday.length} items`}: ${listPhrase(
          agendaToday.map((item) => `${item.title} at ${item.time}`),
        )}.`;

  const planSentence = `We have ${counts.completed} completed operations, ${counts.active} active ${
    counts.active === 1 ? 'plan' : 'plans'
  }${counts.running > 0 ? ` (${counts.running} running in parallel)` : ''}, and ${
    approvals.length
  } approval ${approvals.length === 1 ? 'decision' : 'decisions'} waiting.`;

  const focus = approvals[0]
    ? `The first decision is "${approvals[0].title}".`
    : plans[0]
      ? `The active plan is "${plans[0].title}".`
      : 'No work is queued yet — give me the first task.';

  const comingSentence =
    comingUp.length > 0
      ? `Coming up, ${listPhrase(
          comingUp.slice(0, 3).map((item) => `${item.title} ${item.dayLabel.toLowerCase()} at ${item.time}`),
        )}.`
      : '';

  const workerSentence = workerOnline
    ? 'The durable worker is online.'
    : 'The worker is in standby, so queued work will start when the core reconnects.';

  const text = [
    `${greeting}, ${fullName}.`,
    'I am ARIA, your executive agent.',
    'I can think through a problem with you, plan it across your six departments, execute it through the durable worker, guard anything risky at your approval gate, and speak with you by voice.',
    `Today is ${dateLabel}.`,
    agendaSentence,
    planSentence,
    focus,
    comingSentence,
    workerSentence,
    'Say status at any time, or tell me what to move.',
  ]
    .filter(Boolean)
    .join(' ');

  return {
    fullName,
    firstName,
    greeting,
    dateLabel,
    agendaToday,
    comingUp,
    plans,
    approvals,
    counts,
    workerOnline,
    text,
  };
}
