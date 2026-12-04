import { DepartmentPlaceholder } from '@/components/DepartmentPlaceholder';

export const dynamic = 'force-dynamic';

export default function MeetingsPage() {
  return (
    <DepartmentPlaceholder
      title="Meetings"
      department="AI Meeting & Virtual Representation Department"
      phaseNumber={8}
      summary="Supports BOTH Mode A (Meeting Observer) and Mode B (Authorised Meeting Representative) across Zoom and Google Meet, including pre-meeting briefings, transparent AI introduction, minutes, and action items."
      policies={[
        'Never pretends to be Jeremiah personally attending.',
        'Organiser permission and recording consent checks are enforced before joining.',
        'Escalates financial, contractual, legal, and sensitive negotiation decisions to Jeremiah.',
      ]}
    />
  );
}
