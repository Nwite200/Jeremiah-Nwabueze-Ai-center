import { DepartmentPlaceholder } from '@/components/DepartmentPlaceholder';

export const dynamic = 'force-dynamic';

export default function ClassroomPage() {
  return (
    <DepartmentPlaceholder
      title="Virtual Classroom"
      department="AI Academy & Mentorship Department"
      phaseNumber={12}
      summary="WebRTC-enabled virtual classroom supporting audio/video, screen sharing, chat, interactive code exercises, quizzes, attendance, Mode A Teaching Assistant, and Mode B Independent AI Instructor."
      policies={[
        'Students are explicitly notified when interacting with an AI instructor.',
        'Recording requires explicit authorisation and follows retention limits.',
      ]}
    />
  );
}
