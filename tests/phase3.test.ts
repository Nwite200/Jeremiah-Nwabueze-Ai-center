import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadDotEnv } from '@/lib/env';
import { seedDatabase } from '@/db/seed';
import { closePool, query } from '@/db/pool';
import { buildProjectIntelligenceProfile } from '@/lib/work/profile';
import { parseSafeCommand, UnsafeCommandError } from '@/lib/work/command';
import { parseRepositoryReference, validateBranchName, validateRepositoryPath } from '@/lib/work/github';
import {
  createCodeChangeDraft,
  createProject,
  createWorkspace,
  inspectRepository,
  listCodeChanges,
  registerRepository,
  runWorkspaceCommandByKind,
  updateProjectProfileCommands,
} from '@/lib/work/service';

let ownerId = '';
let workspaceRoot = '';
let projectId = '';
let repositoryId = '';

before(async () => {
  loadDotEnv();
  const seeded = await seedDatabase();
  ownerId = seeded.ownerId;
  workspaceRoot = await mkdtemp(join(tmpdir(), 'jnn-work-'));
});

after(async () => {
  if (projectId) {
    await query('DELETE FROM projects WHERE id = $1', [projectId]);
  }
  await closePool();
  if (workspaceRoot) {
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test('Project Intelligence Profile detects Next.js stack, commands, database, and payment risk', () => {
  const profile = buildProjectIntelligenceProfile({
    repositoryFullName: 'Nwite200/elpis-property',
    defaultBranch: 'main',
    files: [
      { path: 'package.json', type: 'blob' },
      { path: 'next.config.ts', type: 'blob' },
      { path: 'tailwind.config.ts', type: 'blob' },
      { path: 'Dockerfile', type: 'blob' },
      { path: 'prisma/schema.prisma', type: 'blob' },
      { path: '.env.example', type: 'blob' },
      { path: 'src/app/page.tsx', type: 'blob' },
      { path: 'migrations/001_init.sql', type: 'blob' },
    ],
    fileContents: {
      'package.json': JSON.stringify({
        dependencies: {
          next: '15.3.2',
          react: '19.0.0',
          '@prisma/client': '6.0.0',
          paystack: '1.0.0',
        },
        devDependencies: { typescript: '5.7.3', tailwindcss: '4.0.0' },
        scripts: {
          build: 'next build',
          test: 'node --test',
          lint: 'next lint',
        },
      }),
      'prisma/schema.prisma': 'datasource db { provider = "postgresql" }',
      '.env.example': 'DATABASE_URL=\nPAYSTACK_SECRET_KEY=\n',
    },
  });

  assert.ok(profile.detectedStack.frameworks.includes('Next.js'));
  assert.ok(profile.detectedStack.frameworks.includes('Prisma'));
  assert.ok(profile.detectedStack.languages.includes('TypeScript'));
  assert.ok(profile.detectedStack.databases.includes('PostgreSQL'));
  assert.ok(profile.detectedStack.deploymentTargets.includes('Docker / VPS'));
  assert.equal(profile.commands.install, 'npm install');
  assert.equal(profile.commands.test, 'npm run test');
  assert.equal(profile.commands.build, 'npm run build');
  assert.deepEqual(profile.environmentVariables, ['DATABASE_URL', 'PAYSTACK_SECRET_KEY']);
  assert.ok(profile.riskNotes.some((note) => note.includes('Payment provider')));
  assert.ok(profile.riskNotes.some((note) => note.includes('migrations')));
});

test('Project Intelligence Profile detects Laravel/PHP stack and artisan test command', () => {
  const profile = buildProjectIntelligenceProfile({
    repositoryFullName: 'Nwite200/elpis-laravel',
    defaultBranch: 'main',
    files: [
      { path: 'composer.json' },
      { path: 'artisan' },
      { path: '.env.example' },
      { path: 'database/migrations/2026_01_01_create_users.php' },
      { path: 'app/Http/Controllers/PaymentController.php' },
    ],
    fileContents: {
      'composer.json': JSON.stringify({
        require: { 'laravel/framework': '^11.0' },
        'require-dev': { 'laravel/pint': '^1.0' },
      }),
      '.env.example': 'DB_CONNECTION=mysql\nAPP_KEY=\n',
    },
  });

  assert.ok(profile.detectedStack.frameworks.includes('Laravel'));
  assert.ok(profile.detectedStack.languages.includes('PHP'));
  assert.ok(profile.detectedStack.databases.includes('MySQL'));
  assert.equal(profile.commands.install, 'composer install --no-interaction --prefer-dist');
  assert.equal(profile.commands.test, 'php artisan test');
  assert.equal(profile.commands.lint, 'vendor/bin/pint --test');
});

test('workspace command parser blocks shell injection, paths, and traversal', () => {
  assert.deepEqual(parseSafeCommand('npm test'), { executable: 'npm', args: ['test'], display: 'npm test' });
  assert.deepEqual(parseSafeCommand('node -e "console.log(1)"'), {
    executable: 'node',
    args: ['-e', 'console.log(1)'],
    display: 'node -e "console.log(1)"',
  });

  for (const unsafe of [
    'npm test && rm -rf /',
    'npm test; curl evil.test',
    'sh -c whoami',
    '/bin/sh -c whoami',
    'node ../../etc/passwd',
    'npm test --prefix /tmp',
    'echo $HOME',
  ]) {
    assert.throws(() => parseSafeCommand(unsafe), UnsafeCommandError, `Expected rejection: ${unsafe}`);
  }
});

test('GitHub repository references, branches, and file paths are validated', () => {
  assert.deepEqual(parseRepositoryReference('Nwite200/Jeremiah-Nwabueze-Ai-center'), {
    owner: 'Nwite200',
    name: 'Jeremiah-Nwabueze-Ai-center',
  });
  assert.deepEqual(parseRepositoryReference('https://github.com/Nwite200/elpis-property.git'), {
    owner: 'Nwite200',
    name: 'elpis-property',
  });
  assert.deepEqual(parseRepositoryReference('git@github.com:Nwite200/elpis.git'), {
    owner: 'Nwite200',
    name: 'elpis',
  });

  assert.throws(() => parseRepositoryReference('https://gitlab.com/a/b'));
  assert.throws(() => parseRepositoryReference('not-a-repo'));
  assert.throws(() => validateBranchName('main..evil'));
  assert.throws(() => validateBranchName('branch with spaces'));
  assert.throws(() => validateRepositoryPath('../../etc/passwd'));
  assert.throws(() => validateRepositoryPath('/etc/passwd'));
  assert.equal(validateRepositoryPath('src/app/page.tsx'), 'src/app/page.tsx');
});

test('registered repository, workspace inspection, safe command run, and PR draft persist', async () => {
  const project = await createProject({
    ownerUserId: ownerId,
    name: 'Phase 3 Work Test',
    description: 'Integration test project for the Work Department.',
  });
  projectId = project.id;

  const linked = await registerRepository({
    ownerUserId: ownerId,
    projectId,
    repository: 'Nwite200/phase-3-work-test',
    defaultBranch: 'main',
  });
  repositoryId = linked.repositoryId;

  const workspace = await createWorkspace({
    ownerUserId: ownerId,
    projectId,
    repositoryId,
    branchName: 'ai/phase-3-test',
    initialize: 'empty',
    workspaceRoot,
  });
  assert.equal(workspace.status, 'ready');
  assert.ok(workspace.workspace_path.startsWith(workspaceRoot));

  await writeFile(
    join(workspace.workspace_path, 'package.json'),
    JSON.stringify({
      name: 'phase-3-work-test',
      scripts: { test: 'node -e "console.log(\\"PHASE3_WORKSPACE_OK\\")"' },
    }),
    'utf8',
  );

  const profile = await inspectRepository({
    repositoryId,
    ownerUserId: ownerId,
    useWorkspaceFallback: true,
  });
  assert.equal(profile.commands.test, 'npm run test');
  assert.ok(profile.riskNotes.length > 0);

  const overridden = await updateProjectProfileCommands({
    ownerUserId: ownerId,
    projectId,
    testCommand: 'node -e "console.log(\'PHASE3_OVERRIDE_OK\')"',
  });
  assert.equal(overridden, true);

  const run = await runWorkspaceCommandByKind({
    ownerUserId: ownerId,
    workspaceId: workspace.id,
    commandKind: 'test',
    workspaceRoot,
    timeoutMs: 60_000,
  });
  assert.equal(run.run.status, 'passed');
  assert.ok((run.run.stdout_excerpt ?? '').includes('PHASE3_OVERRIDE_OK'));

  const change = await createCodeChangeDraft({
    ownerUserId: ownerId,
    projectId,
    repositoryId,
    workspaceId: workspace.id,
    title: 'Phase 3 persisted code change',
    summary: 'Verify reviewable code change records are persisted.',
    branchName: 'ai/phase-3-change',
    files: [
      {
        path: 'docs/phase-3-test.md',
        content: '# Phase 3 test\n\nPersisted code change payload.\n',
      },
    ],
  });
  assert.equal(change.status, 'ready_for_review');

  const changes = await listCodeChanges(ownerId, 50);
  assert.ok(changes.some((item) => item.id === change.id));
});
