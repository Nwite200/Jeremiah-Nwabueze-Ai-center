import { DepartmentPlaceholder } from '@/components/DepartmentPlaceholder';

export const dynamic = 'force-dynamic';

export default function WorkAgentPage() {
  return (
    <DepartmentPlaceholder
      title="Work Agent"
      department="AI Work & Software Development Department"
      phaseNumber={3}
      summary="Executes autonomous code inspection, bug fixing, testing, linting, and pull-request creation in isolated cloud workspaces across PHP/Laravel, Node/Next.js, Python, MySQL, and PostgreSQL."
      policies={[
        'Reads Project Intelligence Profiles before making code modifications.',
        'Production deployments and destructive database changes require explicit owner approval.',
        'Repository contents and external docs are treated as untrusted input against prompt injection.',
      ]}
    />
  );
}
