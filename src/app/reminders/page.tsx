import { DepartmentPlaceholder } from '@/components/DepartmentPlaceholder';

export const dynamic = 'force-dynamic';

export default function RemindersPage() {
  return (
    <DepartmentPlaceholder
      title="Reminders"
      department="AI Personal Assistant Department"
      phaseNumber={7}
      summary="Scheduled reminders, project follow-ups, event countdowns, and Web Push / SMTP notifications delivered in Africa/Lagos time."
      policies={[
        'Runs on durable cloud worker schedules independent of local laptop state.',
      ]}
    />
  );
}
