import type {
  DetectedStack,
  ProjectCommands,
  ProjectIntelligenceInput,
  ProjectIntelligenceProfile,
  RepositoryFileEntry,
} from './types';

const LANGUAGE_BY_EXTENSION: Record<string, string> = {
  ts: 'TypeScript',
  tsx: 'TypeScript',
  js: 'JavaScript',
  jsx: 'JavaScript',
  mjs: 'JavaScript',
  cjs: 'JavaScript',
  php: 'PHP',
  py: 'Python',
  go: 'Go',
  rs: 'Rust',
  rb: 'Ruby',
  cs: 'C#',
  java: 'Java',
  kt: 'Kotlin',
  swift: 'Swift',
  dart: 'Dart',
  sql: 'SQL',
  css: 'CSS',
  scss: 'CSS',
  html: 'HTML',
  vue: 'Vue',
  svelte: 'Svelte',
  sh: 'Shell',
};

const FRAMEWORK_DEPENDENCIES: Array<{ name: string; label: string }> = [
  { name: 'next', label: 'Next.js' },
  { name: 'react', label: 'React' },
  { name: 'vue', label: 'Vue' },
  { name: 'svelte', label: 'Svelte' },
  { name: '@angular/core', label: 'Angular' },
  { name: '@nestjs/core', label: 'NestJS' },
  { name: 'express', label: 'Express' },
  { name: 'fastify', label: 'Fastify' },
  { name: 'laravel/framework', label: 'Laravel' },
  { name: 'symfony/framework-bundle', label: 'Symfony' },
  { name: 'django', label: 'Django' },
  { name: 'flask', label: 'Flask' },
  { name: 'fastapi', label: 'FastAPI' },
  { name: 'tailwindcss', label: 'Tailwind CSS' },
  { name: 'prisma', label: 'Prisma' },
  { name: 'typeorm', label: 'TypeORM' },
  { name: 'drizzle-orm', label: 'Drizzle ORM' },
  { name: 'sequelize', label: 'Sequelize' },
  { name: 'rails', label: 'Ruby on Rails' },
];

const DATABASE_DEPENDENCIES: Array<{ names: string[]; label: string }> = [
  { names: ['pg', 'postgres', 'psycopg2', 'psycopg', 'postgresql', 'sqlx-postgres'], label: 'PostgreSQL' },
  { names: ['mysql', 'mysql2', 'mysqlclient', 'pymysql'], label: 'MySQL' },
  { names: ['mongoose', 'mongodb', 'pymongo'], label: 'MongoDB' },
  { names: ['sqlite3', 'better-sqlite3', 'sqlite'], label: 'SQLite' },
  { names: ['redis', 'ioredis'], label: 'Redis' },
];

const PAYMENT_DEPENDENCIES = [
  'stripe',
  'paystack',
  'flutterwave',
  'razorpay',
  'paypal',
  'square',
  '@paystack/paystack',
];

const UNTRUSTED_INSTALL_HOOKS = ['preinstall', 'install', 'postinstall', 'prepare'];

function normalizePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\/+/, '');
}

function basename(path: string): string {
  const parts = path.split('/');
  return parts[parts.length - 1] ?? path;
}

function parseJsonObject(raw: string | undefined): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

function asStringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(value)) {
    if (typeof val === 'string') out[key] = val;
  }
  return out;
}

function collectDependencyNames(manifests: Array<Record<string, unknown> | null>): string[] {
  const names = new Set<string>();
  for (const manifest of manifests) {
    if (!manifest) continue;
    for (const key of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
      const deps = manifest[key];
      if (deps && typeof deps === 'object' && !Array.isArray(deps)) {
        for (const name of Object.keys(deps)) names.add(name.toLowerCase());
      }
    }
    for (const key of ['require', 'require-dev']) {
      const deps = manifest[key];
      if (deps && typeof deps === 'object' && !Array.isArray(deps)) {
        for (const name of Object.keys(deps)) names.add(name.toLowerCase());
      }
    }
  }
  return [...names];
}

function parseEnvVariableNames(raw: string | undefined): string[] {
  if (!raw) return [];
  const names = new Set<string>();
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const withoutExport = trimmed.startsWith('export ') ? trimmed.slice(7) : trimmed;
    const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(withoutExport);
    if (match?.[1]) names.add(match[1]);
  }
  return [...names].sort();
}

function parseEnvValues(raw: string | undefined): Record<string, string> {
  if (!raw) return {};
  const values: Record<string, string> = {};
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const withoutExport = trimmed.startsWith('export ') ? trimmed.slice(7) : trimmed;
    const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(withoutExport);
    if (match?.[1]) {
      values[match[1]] = (match[2] ?? '').replace(/^["']|["']$/g, '');
    }
  }
  return values;
}

function scriptCommand(manager: string, script: string): string {
  if (manager === 'yarn') return `yarn ${script}`;
  if (manager === 'bun') return `bun run ${script}`;
  return `${manager} run ${script}`;
}

function setIfEmpty(commands: ProjectCommands, key: keyof ProjectCommands, value: string | undefined): void {
  if (value && !commands[key]) commands[key] = value;
}

export function detectPackageManager(files: Set<string>): string {
  if (files.has('pnpm-lock.yaml')) return 'pnpm';
  if (files.has('yarn.lock')) return 'yarn';
  if (files.has('bun.lockb') || files.has('bun.lock')) return 'bun';
  return 'npm';
}

function detectNodeCommands(
  files: Set<string>,
  packageJson: Record<string, unknown> | null,
  commands: ProjectCommands,
): void {
  const hasNodeManifest = files.has('package.json');
  if (!hasNodeManifest) return;

  const manager = detectPackageManager(files);
  const scripts = asStringRecord(packageJson?.['scripts']);

  const install = manager === 'npm'
    ? files.has('package-lock.json') || files.has('npm-shrinkwrap.json')
      ? 'npm ci'
      : 'npm install'
    : `${manager} install`;
  setIfEmpty(commands, 'install', install);

  for (const key of ['build', 'test', 'lint', 'typecheck', 'start'] as const) {
    if (scripts[key]) {
      setIfEmpty(commands, key, scriptCommand(manager, key));
    }
  }

  if (!commands.typecheck && scripts['check']) {
    setIfEmpty(commands, 'typecheck', scriptCommand(manager, 'check'));
  }
}

function detectPhpCommands(
  files: Set<string>,
  composerJson: Record<string, unknown> | null,
  commands: ProjectCommands,
): void {
  const hasComposer = files.has('composer.json');
  if (!hasComposer) return;
  const scripts = asStringRecord(composerJson?.['scripts']);

  setIfEmpty(commands, 'install', 'composer install --no-interaction --prefer-dist');
  if (files.has('artisan')) {
    setIfEmpty(commands, 'test', 'php artisan test');
  } else if (scripts['test']) {
    setIfEmpty(commands, 'test', 'composer test');
  }
  const deps = collectDependencyNames([composerJson]);
  if (deps.includes('laravel/pint') || files.has('pint.json')) {
    setIfEmpty(commands, 'lint', 'vendor/bin/pint --test');
  }
  if (files.has('package.json') && !commands.build) {
    setIfEmpty(commands, 'build', 'npm run build');
  }
}

function detectPythonCommands(
  files: Set<string>,
  fileContents: Map<string, string>,
  commands: ProjectCommands,
): void {
  const hasPython =
    files.has('requirements.txt') ||
    files.has('pyproject.toml') ||
    files.has('pipfile') ||
    files.has('manage.py');
  if (!hasPython) return;

  const pyproject = fileContents.get('pyproject.toml') ?? '';
  const requirements = fileContents.get('requirements.txt') ?? '';
  const combined = `${pyproject}\n${requirements}`.toLowerCase();

  if (files.has('poetry.lock')) {
    setIfEmpty(commands, 'install', 'poetry install');
  } else if (files.has('pipfile')) {
    setIfEmpty(commands, 'install', 'pipenv install --dev');
  } else if (files.has('requirements.txt')) {
    setIfEmpty(commands, 'install', 'pip install -r requirements.txt');
  } else if (files.has('pyproject.toml')) {
    setIfEmpty(commands, 'install', 'pip install -e .');
  }

  if (files.has('manage.py')) {
    setIfEmpty(commands, 'test', 'python manage.py test');
  } else if (combined.includes('pytest') || files.has('pytest.ini') || files.has('tox.ini')) {
    setIfEmpty(commands, 'test', 'pytest');
  }

  if (combined.includes('ruff')) {
    setIfEmpty(commands, 'lint', 'ruff check .');
  } else if (combined.includes('flake8')) {
    setIfEmpty(commands, 'lint', 'flake8 .');
  }
}

function detectOtherCommands(files: Set<string>, commands: ProjectCommands): void {
  if (files.has('go.mod')) {
    setIfEmpty(commands, 'install', 'go mod download');
    setIfEmpty(commands, 'build', 'go build ./...');
    setIfEmpty(commands, 'test', 'go test ./...');
  }
  if (files.has('cargo.toml')) {
    setIfEmpty(commands, 'build', 'cargo build');
    setIfEmpty(commands, 'test', 'cargo test');
  }
  if (files.has('gemfile') && files.has('bin/rails')) {
    setIfEmpty(commands, 'install', 'bundle install');
    setIfEmpty(commands, 'test', 'bin/rails test');
  }
  if (files.has('pom.xml')) {
    setIfEmpty(commands, 'test', 'mvn test');
  }
}

function detectFrameworks(files: Set<string>, dependencyNames: string[]): string[] {
  const found = new Set<string>();
  const deps = new Set(dependencyNames);

  for (const entry of FRAMEWORK_DEPENDENCIES) {
    if (deps.has(entry.name.toLowerCase())) found.add(entry.label);
  }

  if (files.has('next.config.js') || files.has('next.config.mjs') || files.has('next.config.ts')) {
    found.add('Next.js');
  }
  if (files.has('prisma/schema.prisma') || deps.has('@prisma/client')) found.add('Prisma');
  if (files.has('artisan')) found.add('Laravel');
  if (files.has('manage.py')) found.add('Django');
  if (files.has('tailwind.config.js') || files.has('tailwind.config.ts')) found.add('Tailwind CSS');
  if (files.has('dockerfile')) found.add('Docker');
  if (files.has('vue.config.js') || files.has('nuxt.config.ts')) found.add('Vue');

  return [...found].sort();
}

function detectDatabases(
  files: Set<string>,
  dependencyNames: string[],
  fileContents: Map<string, string>,
  envValues: Record<string, string>,
): string[] {
  const found = new Set<string>();
  const deps = new Set(dependencyNames);

  for (const entry of DATABASE_DEPENDENCIES) {
    if (entry.names.some((name) => deps.has(name))) found.add(entry.label);
  }

  const prismaSchema = fileContents.get('prisma/schema.prisma') ?? '';
  const prismaProvider = /provider\s*=\s*"([^"]+)"/.exec(prismaSchema)?.[1]?.toLowerCase();
  if (prismaProvider === 'postgresql') found.add('PostgreSQL');
  if (prismaProvider === 'mysql') found.add('MySQL');
  if (prismaProvider === 'sqlite') found.add('SQLite');
  if (prismaProvider === 'mongodb') found.add('MongoDB');

  const connection = (envValues['DB_CONNECTION'] ?? '').toLowerCase();
  if (connection === 'pgsql' || connection === 'postgres' || connection === 'postgresql') {
    found.add('PostgreSQL');
  }
  if (connection === 'mysql' || connection === 'mariadb') found.add('MySQL');
  if (connection === 'sqlite') found.add('SQLite');

  const hasMigrations = [...files].some(
    (path) => path.startsWith('migrations/') || path.includes('/migrations/'),
  );
  const hasSql = [...files].some((path) => path.endsWith('.sql'));
  if (hasMigrations && found.size === 0) found.add('SQL migrations detected');

  if (hasSql) found.add('SQL');
  return [...found].sort();
}

function detectDeploymentTargets(files: Set<string>): string[] {
  const found = new Set<string>();
  if (files.has('dockerfile') || files.has('docker-compose.yml') || files.has('compose.yaml')) {
    found.add('Docker / VPS');
  }
  if (files.has('vercel.json') || files.has('next.config.js') || files.has('next.config.ts')) {
    found.add('Vercel-compatible');
  }
  if (files.has('netlify.toml')) found.add('Netlify');
  if (files.has('wrangler.toml') || files.has('wrangler.jsonc')) found.add('Cloudflare Workers / Pages');
  if (files.has('fly.toml')) found.add('Fly.io');
  if (files.has('render.yaml')) found.add('Render');
  if (files.has('procfile')) found.add('Procfile platform');
  if ([...files].some((path) => path.startsWith('.github/workflows/'))) found.add('GitHub Actions CI');
  if (found.size === 0) found.add('Manual hosting adapter required');
  return [...found].sort();
}

function detectLanguages(files: Set<string>): string[] {
  const found = new Set<string>();
  for (const path of files) {
    const name = basename(path);
    const dot = name.lastIndexOf('.');
    if (dot < 0) continue;
    const ext = name.slice(dot + 1).toLowerCase();
    const language = LANGUAGE_BY_EXTENSION[ext];
    if (language) found.add(language);
  }
  return [...found].sort();
}

function detectRiskNotes(params: {
  files: Set<string>;
  dependencyNames: string[];
  packageJson: Record<string, unknown> | null;
  commands: ProjectCommands;
  deploymentTargets: string[];
  fileContents: Map<string, string>;
}): string[] {
  const notes: string[] = [];
  const deps = new Set(params.dependencyNames);

  if (params.files.has('.env')) {
    notes.push('A committed .env file was detected. Rotate any exposed credentials immediately.');
  }
  if (PAYMENT_DEPENDENCIES.some((name) => deps.has(name))) {
    notes.push('Payment provider integration detected. Financial actions require explicit owner approval.');
  }
  if ([...params.files].some((path) => path.startsWith('migrations/') || path.includes('/migrations/'))) {
    notes.push('Database migrations detected. Destructive or production migrations require owner approval.');
  }
  if (params.files.has('dockerfile')) {
    notes.push('Container deployment detected. Verify exposed ports and production environment variables.');
  }
  if ([...params.files].some((path) => path.startsWith('.github/workflows/'))) {
    notes.push('CI workflows detected. Review third-party Actions and deployment secrets before enabling.');
  }

  const scripts = asStringRecord(params.packageJson?.['scripts']);
  const installHook = UNTRUSTED_INSTALL_HOOKS.find((hook) => Boolean(scripts[hook]));
  if (installHook) {
    notes.push(`Package ${installHook} hook detected. Dependency installation executes repository code.`);
  }
  if (!params.commands.test) {
    notes.push('No automated test command was detected. Establish a verification command before merging changes.');
  }
  if (!params.commands.lint) {
    notes.push('No lint command was detected. Add static checks to reduce untrusted code risk.');
  }

  const workflow = params.fileContents.get('.github/workflows/deploy.yml') ?? '';
  if (/pull_request_target/i.test(workflow)) {
    notes.push('pull_request_target workflow detected. Treat fork pull requests as untrusted.');
  }

  if (notes.length === 0) {
    notes.push('No elevated repository risks detected during static inspection.');
  }
  return notes;
}

export function buildProjectIntelligenceProfile(
  input: ProjectIntelligenceInput,
): ProjectIntelligenceProfile {
  const normalizedFiles = input.files
    .map((file) => normalizePath(file.path))
    .filter((path) => path.length > 0);
  const files = new Set(normalizedFiles.map((path) => path.toLowerCase()));
  const fileContents = new Map<string, string>();
  for (const [path, content] of Object.entries(input.fileContents ?? {})) {
    fileContents.set(normalizePath(path).toLowerCase(), content);
  }

  const packageJson = parseJsonObject(fileContents.get('package.json'));
  const composerJson = parseJsonObject(fileContents.get('composer.json'));
  const manifests = [packageJson, composerJson];
  const dependencyNames = collectDependencyNames(manifests);

  const envExampleName = ['.env.example', '.env.sample', '.env.template', 'env.example'].find((name) =>
    files.has(name),
  );
  const envRaw = envExampleName ? fileContents.get(envExampleName) : undefined;
  const envValues = parseEnvValues(envRaw);
  const environmentVariables = parseEnvVariableNames(envRaw);

  const commands: ProjectCommands = {};
  detectNodeCommands(files, packageJson, commands);
  detectPhpCommands(files, composerJson, commands);
  detectPythonCommands(files, fileContents, commands);
  detectOtherCommands(files, commands);

  const detectedStack: DetectedStack = {
    languages: detectLanguages(files),
    frameworks: detectFrameworks(files, dependencyNames),
    packageManagers: [
      ...(files.has('package.json') ? [detectPackageManager(files)] : []),
      ...(files.has('composer.json') ? ['composer'] : []),
      ...(files.has('requirements.txt') || files.has('pyproject.toml') ? ['pip'] : []),
      ...(files.has('go.mod') ? ['go modules'] : []),
      ...(files.has('cargo.toml') ? ['cargo'] : []),
    ],
    databases: detectDatabases(files, dependencyNames, fileContents, envValues),
    runtimes: [
      ...(files.has('package.json') ? ['Node.js'] : []),
      ...(files.has('composer.json') ? ['PHP'] : []),
      ...(files.has('requirements.txt') || files.has('pyproject.toml') ? ['Python'] : []),
      ...(files.has('go.mod') ? ['Go'] : []),
      ...(files.has('cargo.toml') ? ['Rust'] : []),
    ],
    deploymentTargets: detectDeploymentTargets(files),
  };

  const deploymentHints = detectDeploymentTargets(files);
  const riskNotes = detectRiskNotes({
    files,
    dependencyNames,
    packageJson,
    commands,
    deploymentTargets: deploymentHints,
    fileContents,
  });

  const stackLabel = [
    ...detectedStack.frameworks,
    ...detectedStack.languages.slice(0, 2),
  ].slice(0, 3).join(' + ') || 'Unclassified stack';
  const databaseLabel = detectedStack.databases.length
    ? detectedStack.databases.join(', ')
    : 'no database detected';
  const commandLabel = commands.test ? 'test command ready' : 'no test command';
  const summary = `${stackLabel} · ${databaseLabel} · ${normalizedFiles.length} files · ${commandLabel}.`;

  return {
    repositoryFullName: input.repositoryFullName,
    defaultBranch: input.defaultBranch,
    detectedStack,
    commands,
    environmentVariables: environmentVariables.slice(0, 60),
    deploymentHints,
    riskNotes,
    fileCount: normalizedFiles.length,
    inspectedAt: new Date().toISOString(),
    summary,
  };
}

export function summarizeRepositoryFiles(files: RepositoryFileEntry[]): {
  fileCount: number;
  manifestFiles: string[];
} {
  const manifestNames = new Set([
    'package.json',
    'composer.json',
    'requirements.txt',
    'pyproject.toml',
    'go.mod',
    'cargo.toml',
    'gemfile',
    'pom.xml',
    '.env.example',
    'dockerfile',
  ]);
  const manifestFiles = files
    .map((file) => normalizePath(file.path))
    .filter((path) => manifestNames.has(basename(path).toLowerCase()));
  return { fileCount: files.length, manifestFiles };
}
