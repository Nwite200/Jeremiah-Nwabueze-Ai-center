import { DepartmentPlaceholder } from '@/components/DepartmentPlaceholder';

export const dynamic = 'force-dynamic';

export default function EmailPage() {
  return (
    <DepartmentPlaceholder
      title="Email"
      department="AI Personal Assistant Department"
      phaseNumber={7}
      summary="OAuth-connected email triage, action-item extraction, follow-up tracking, and draft preparation."
      policies={[
        'External email content is treated as untrusted input against prompt injection.',
        'Sending consequential or sensitive communications requires owner approval.',
      ]}
    />
  );
}
