import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import type { Dirent } from 'node:fs';
import { join, resolve } from 'node:path';
import { assertWorkspacePath, buildSafeEnvironment } from './command';
import { validateBranchName, validateRepositoryPath } from './github';
import type { RepositoryFileEntry } from './types';

const SKIP_DIRECTORIES = new Set([
  'node_modules',
  '.git',
  'vendor',
  'dist',
  'build',
  '.next',
  'storage',
  'coverage',
  '.turbo',
  '.cache',
  'target',
  '__pycache__',
]);

const MAX_SCANNED_FILES = 5_000;
const MAX_SCAN_DEPTH = 12;

export function getWorkspaceRoot(): string {
  return resolve(process.env.WORKSPACE_ROOT ?? join(process.cwd(), 'storage', 'workspaces'));
}

function safeSegment(value: string): string {
  return value
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .slice(0, 80) || 'workspace';
}

export async function ensureWorkspaceDirectory(params: {
  ownerUserId: string;
  projectId: string;
  branchName: string;
  workspaceRoot?: string;
}): Promise<string> {
  const root = resolve(params.workspaceRoot ?? getWorkspaceRoot());
  const branch = validateBranchName(params.branchName);
  const target = join(
    root,
    safeSegment(params.ownerUserId),
    safeSegment(params.projectId),
    safeSegment(branch),
  );
  await fs.mkdir(target, { recursive: true });
  assertWorkspacePath(root, target);
  return target;
}

export function validateCloneUrl(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Repository clone URL must be a valid HTTPS URL.');
  }
  if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'github.com') {
    throw new Error('Only HTTPS github.com clone URLs are supported by the local workspace adapter.');
  }
  const parts = parsed.pathname.replace(/^\/+/, '').split('/').filter(Boolean);
  if (parts.length !== 2) {
    throw new Error('Clone URL must point to a GitHub owner/repository.');
  }
  return `https://github.com/${parts[0]}/${parts[1]?.replace(/\.git$/, '')}.git`;
}

export async function cloneRepositoryIntoWorkspace(params: {
  cloneUrl: string;
  branchName: string;
  workingDirectory: string;
  token?: string | null;
  timeoutMs?: number;
}): Promise<{
  status: 'cloned' | 'failed' | 'timed_out';
  branch: string;
  output: string;
}> {
  const cloneUrl = validateCloneUrl(params.cloneUrl);
  const branch = validateBranchName(params.branchName);
  const cwd = params.workingDirectory;

  const env = buildSafeEnvironment();
  if (params.token?.trim()) {
    const basic = Buffer.from(`x-access-token:${params.token.trim()}`, 'utf8').toString('base64');
    env.GIT_CONFIG_COUNT = '1';
    env.GIT_CONFIG_KEY_0 = 'http.https://github.com/.extraheader';
    env.GIT_CONFIG_VALUE_0 = `AUTHORIZATION: basic ${basic}`;
  }

  return new Promise((resolvePromise) => {
    let output = '';
    let settled = false;
    const child = spawn(
      'git',
      ['clone', '--depth', '1', '--branch', branch, '--single-branch', '--no-tags', cloneUrl, '.'],
      { cwd, shell: false, env, stdio: ['ignore', 'pipe', 'pipe'] },
    );

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      resolvePromise({ status: 'timed_out', branch, output: `${output}\nClone timed out.`.trim() });
    }, Math.min(params.timeoutMs ?? 180_000, 300_000));

    child.stdout.on('data', (chunk: Buffer) => {
      if (output.length < 20_000) output += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (output.length < 20_000) output += chunk.toString('utf8');
    });
    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise({ status: 'failed', branch, output: `${output}\n${error.message}`.trim() });
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise({
        status: code === 0 ? 'cloned' : 'failed',
        branch,
        output: output.trim(),
      });
    });
  });
}

export interface WorkspaceScan {
  files: RepositoryFileEntry[];
  fileContents: Record<string, string>;
  truncated: boolean;
}

export async function scanWorkspace(workspacePath: string): Promise<WorkspaceScan> {
  const files: RepositoryFileEntry[] = [];
  const fileContents: Record<string, string> = {};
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
    'prisma/schema.prisma',
  ]);
  let truncated = false;

  async function walk(directory: string, depth: number): Promise<void> {
    if (depth > MAX_SCAN_DEPTH || files.length >= MAX_SCANNED_FILES) {
      truncated = true;
      return;
    }
    let entries: Dirent[];
    try {
      entries = await fs.readdir(directory, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (files.length >= MAX_SCANNED_FILES) {
        truncated = true;
        return;
      }
      const absolutePath = join(directory, entry.name);
      const relativePath = absolutePath
        .slice(workspacePath.length + 1)
        .replace(/\\/g, '/');

      if (entry.isDirectory()) {
        if (SKIP_DIRECTORIES.has(entry.name)) continue;
        if (entry.name.startsWith('.') && entry.name !== '.github' && entry.name !== '.well-known') {
          continue;
        }
        await walk(absolutePath, depth + 1);
        continue;
      }
      if (!entry.isFile()) continue;

      let size = 0;
      try {
        const stat = await fs.stat(absolutePath);
        size = stat.size;
      } catch {
        continue;
      }
      files.push({ path: relativePath, type: 'blob', size });

      const lowerPath = relativePath.toLowerCase();
      const lowerName = lowerPath.split('/').pop() ?? '';
      if (manifestNames.has(lowerName) || manifestNames.has(lowerPath)) {
        if (size <= 200_000) {
          try {
            fileContents[relativePath] = await fs.readFile(absolutePath, 'utf8');
          } catch {
            // Ignore unreadable manifests.
          }
        }
      }
    }
  }

  const root = resolve(workspacePath);
  await walk(root, 0);
  return { files, fileContents, truncated };
}

export function workspaceRelativePath(workspaceRoot: string, workspacePath: string): string {
  assertWorkspacePath(workspaceRoot, workspacePath);
  return workspacePath;
}

export function sanitizeRepoFilePath(path: string): string {
  return validateRepositoryPath(path);
}
