import { DepartmentPlaceholder } from '@/components/DepartmentPlaceholder';

export const dynamic = 'force-dynamic';

export default function StudentsPage() {
  return (
    <DepartmentPlaceholder
      title="Mentorship Students"
      department="AI Academy & Mentorship Department"
      phaseNumber={10}
      summary="Tracks student enrolments, attendance, coding submissions, quiz results, struggling-student alerts, and learning progress reports."
      policies={[
        'Student records obey configurable privacy access and retention policies.',
      ]}
    />
  );
}
