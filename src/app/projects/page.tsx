import { DepartmentPlaceholder } from '@/components/DepartmentPlaceholder';

export const dynamic = 'force-dynamic';

export default function ProjectsPage() {
  return (
    <DepartmentPlaceholder
      title="My Projects"
      department="AI Work & Software Development Department"
      phaseNumber={3}
      summary="Central registry of connected GitHub repositories, Project Intelligence Profiles, and hosting-independent deployment adapters (Cloudflare, cPanel, DirectAdmin, VPS)."
      policies={[
        'Every project stores explicit build, test, lint, database, and backup strategies.',
        'Common DeploymentAdapter interface enforces capability checks and pre-deploy backups.',
      ]}
    />
  );
}
