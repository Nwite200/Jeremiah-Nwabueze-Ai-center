import { DepartmentPlaceholder } from '@/components/DepartmentPlaceholder';

export const dynamic = 'force-dynamic';

export default function AcademyPage() {
  return (
    <DepartmentPlaceholder
      title="AI Academy"
      department="AI Academy & Mentorship Department"
      phaseNumber={10}
      summary="Manages mentorship programmes, courses, modules, lessons, approved curriculum library (RAG), assignments, quizzes, and rubrics across both Teaching Assistant (Mode A) and Independent AI Instructor (Mode B)."
      policies={[
        'Distinguishes approved curriculum answers from supplementary general knowledge.',
        'Never awards official certificates or makes tuition/disciplinary decisions without Jeremiah.',
      ]}
    />
  );
}
