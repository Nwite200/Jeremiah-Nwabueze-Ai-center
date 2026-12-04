import { DepartmentPlaceholder } from '@/components/DepartmentPlaceholder';

export const dynamic = 'force-dynamic';

export default function SocialPage() {
  return (
    <DepartmentPlaceholder
      title="Social Media"
      department="AI Personal Brand & Social Media Department"
      phaseNumber={6}
      summary="Official OAuth adapters for Facebook, Instagram, LinkedIn, YouTube, and TikTok, with X API publishing disabled under the ₦0 budget policy."
      policies={[
        'Idempotency keys prevent duplicate social posts across worker retries.',
        'Level 1 educational/evergreen content publishes automatically; Level 2 requires approval; Level 3 is blocked.',
      ]}
    />
  );
}
