import { DepartmentPlaceholder } from '@/components/DepartmentPlaceholder';

export const dynamic = 'force-dynamic';

export default function PublishingCalendarPage() {
  return (
    <DepartmentPlaceholder
      title="Publishing Calendar"
      department="AI Personal Brand & Social Media Department"
      phaseNumber={5}
      summary="Africa/Lagos scheduled content calendar across the six approved themes: AI & technology, software engineering, speaking engagements, thought leadership, community/mentorship, and entrepreneurship."
      policies={[
        'All scheduled jobs persist in PostgreSQL and survive laptop shutdowns.',
      ]}
    />
  );
}
