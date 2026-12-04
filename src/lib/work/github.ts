import type { RepositoryFileEntry } from './types';

const DEFAULT_API_BASE = 'https://api.github.com';

export interface GitHubRepository {
  id: string;
  owner: string;
  name: string;
  fullName: string;
  url: string;
  cloneUrl: string;
  defaultBranch: string;
  isPrivate: boolean;
  visibility: string;
  description: string | null;
  language: string | null;
  updatedAt: string | null;
}

export interface GitHubTree {
  entries: RepositoryFileEntry[];
  truncated: boolean;
}

export interface GitHubFile {
  path: string;
  content: string;
  sha: string;
  size: number;
}

export interface GitHubCommitFile {
  path: string;
  content: string;
}

export interface GitHubPullRequest {
  number: number;
  url: string;
  title: string;
  state: string;
}

export class GitHubApiError extends Error {
  status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = 'GitHubApiError';
    this.status = status;
  }
}

export class GitHubAuthError extends Error {
  constructor(message = 'A GitHub connection token is required for this operation.') {
    super(message);
    this.name = 'GitHubAuthError';
  }
}

function apiBase(): string {
  return (process.env.GITHUB_API_BASE_URL ?? DEFAULT_API_BASE).replace(/\/+$/, '');
}

async function githubRequest<T>(
  token: string,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  if (!token.trim()) throw new GitHubAuthError();

  const response = await fetch(`${apiBase()}${path}`, {
    method: init.method ?? 'GET',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'JNN-AI-Command-Centre',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });

  if (!response.ok) {
    let message = `GitHub API request failed (${response.status}).`;
    try {
      const payload = (await response.json()) as { message?: string };
      if (payload.message) message = payload.message;
    } catch {
      // Keep the status-based message when the body is not JSON.
    }
    throw new GitHubApiError(message, response.status);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function validateBranchName(branch: string): string {
  const trimmed = branch.trim();
  if (
    !trimmed ||
    trimmed.length > 200 ||
    !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(trimmed) ||
    trimmed.includes('..') ||
    trimmed.includes('//') ||
    trimmed.endsWith('/') ||
    trimmed.endsWith('.lock')
  ) {
    throw new Error('Invalid git branch name.');
  }
  return trimmed;
}

export function validateRepositoryPath(path: string): string {
  const trimmed = path.trim().replace(/\\/g, '/');
  if (
    !trimmed ||
    trimmed.length > 400 ||
    trimmed.startsWith('/') ||
    trimmed.includes('\u0000') ||
    trimmed.split('/').some((segment) => segment === '..' || segment === '' || segment === '.')
  ) {
    throw new Error('Invalid repository file path.');
  }
  return trimmed;
}

export function parseRepositoryReference(input: string): { owner: string; name: string } {
  const trimmed = input.trim();
  const sshMatch = /^git@github\.com:([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?$/.exec(trimmed);
  if (sshMatch?.[1] && sshMatch[2]) {
    return { owner: sshMatch[1], name: sshMatch[2].replace(/\.git$/, '') };
  }

  let candidate = trimmed;
  if (/^https?:\/\//i.test(candidate)) {
    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      throw new Error('Invalid GitHub repository URL.');
    }
    if (!/(^|\.)github\.com$/i.test(parsed.hostname)) {
      throw new Error('Only github.com repository URLs are supported.');
    }
    candidate = parsed.pathname.replace(/^\/+/, '');
  }

  const parts = candidate.split('/').filter(Boolean);
  if (parts.length !== 2) {
    throw new Error('Repository reference must be in owner/name format.');
  }
  const owner = parts[0] ?? '';
  const name = (parts[1] ?? '').replace(/\.git$/, '');
  if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(name)) {
    throw new Error('Invalid GitHub owner or repository name.');
  }
  return { owner, name };
}

function normalizeRepository(raw: {
  id?: number | string;
  name?: string;
  full_name?: string;
  owner?: { login?: string };
  html_url?: string;
  clone_url?: string;
  default_branch?: string;
  private?: boolean;
  visibility?: string;
  description?: string | null;
  language?: string | null;
  updated_at?: string | null;
}): GitHubRepository {
  const fullName = raw.full_name ?? '';
  const [fallbackOwner, fallbackName] = fullName.split('/');
  const owner = raw.owner?.login ?? fallbackOwner ?? '';
  const name = raw.name ?? fallbackName ?? '';
  return {
    id: String(raw.id ?? fullName),
    owner,
    name,
    fullName: fullName || `${owner}/${name}`,
    url: raw.html_url ?? `https://github.com/${owner}/${name}`,
    cloneUrl: raw.clone_url ?? `https://github.com/${owner}/${name}.git`,
    defaultBranch: raw.default_branch ?? 'main',
    isPrivate: raw.private ?? true,
    visibility: raw.visibility ?? (raw.private ? 'private' : 'public'),
    description: raw.description ?? null,
    language: raw.language ?? null,
    updatedAt: raw.updated_at ?? null,
  };
}

export async function verifyGitHubConnection(token: string): Promise<{
  login: string;
  name: string | null;
  scopes: string[];
}> {
  const user = await githubRequest<{ login: string; name: string | null }>(token, '/user');
  return { login: user.login, name: user.name, scopes: [] };
}

export async function listGitHubRepositories(token: string): Promise<GitHubRepository[]> {
  const repositories = await githubRequest<
    Array<Parameters<typeof normalizeRepository>[0]>
  >(
    token,
    '/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member',
  );
  return repositories.map(normalizeRepository);
}

export async function getGitHubRepository(
  token: string,
  owner: string,
  name: string,
): Promise<GitHubRepository> {
  const repo = await githubRequest<Parameters<typeof normalizeRepository>[0]>(
    token,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`,
  );
  return normalizeRepository(repo);
}

export async function getGitHubTree(
  token: string,
  owner: string,
  name: string,
  branch: string,
): Promise<GitHubTree> {
  const safeBranch = validateBranchName(branch);
  const payload = await githubRequest<{
    tree?: Array<{ path?: string; type?: string; size?: number }>;
    truncated?: boolean;
  }>(
    token,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/git/trees/${encodeURIComponent(safeBranch)}?recursive=1`,
  );

  const entries: RepositoryFileEntry[] = (payload.tree ?? [])
    .filter((entry) => typeof entry.path === 'string')
    .map((entry) => ({
      path: entry.path as string,
      type: entry.type === 'tree' ? 'tree' : 'blob',
      size: entry.size,
    }));

  return { entries, truncated: payload.truncated ?? false };
}

export async function getGitHubFile(
  token: string,
  owner: string,
  name: string,
  path: string,
  branch: string,
): Promise<GitHubFile> {
  const safePath = validateRepositoryPath(path);
  const safeBranch = validateBranchName(branch);
  const payload = await githubRequest<{
    content?: string;
    encoding?: string;
    sha?: string;
    size?: number;
  }>(
    token,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/contents/${safePath
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/')}?ref=${encodeURIComponent(safeBranch)}`,
  );

  if (!payload.content || payload.encoding !== 'base64') {
    throw new GitHubApiError(`GitHub returned an unsupported encoding for ${safePath}.`);
  }

  return {
    path: safePath,
    content: Buffer.from(payload.content.replace(/\n/g, ''), 'base64').toString('utf8'),
    sha: payload.sha ?? '',
    size: payload.size ?? 0,
  };
}

export async function getRepositorySnapshot(
  token: string,
  owner: string,
  name: string,
  branch: string,
): Promise<{
  tree: GitHubTree;
  fileContents: Record<string, string>;
  fetchedFiles: string[];
}> {
  const tree = await getGitHubTree(token, owner, name, branch);
  const paths = new Set(tree.entries.map((entry) => entry.path));
  const candidates = [
    'package.json',
    'composer.json',
    'requirements.txt',
    'pyproject.toml',
    'go.mod',
    'Cargo.toml',
    '.env.example',
    'Dockerfile',
    'prisma/schema.prisma',
  ].filter((path) => paths.has(path));

  const fileContents: Record<string, string> = {};
  const fetchedFiles: string[] = [];

  for (const path of candidates) {
    try {
      const file = await getGitHubFile(token, owner, name, path, branch);
      if (file.size <= 200_000) {
        fileContents[path] = file.content;
        fetchedFiles.push(path);
      }
    } catch {
      // Manifest inspection is best-effort; a single missing file must not fail the profile.
    }
  }

  return { tree, fileContents, fetchedFiles };
}

function encodedRefPath(branch: string): string {
  return branch
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

async function getRefSha(token: string, owner: string, name: string, branch: string): Promise<string> {
  const safeBranch = validateBranchName(branch);
  const payload = await githubRequest<{ object?: { sha?: string } }>(
    token,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/git/ref/heads/${encodedRefPath(safeBranch)}`,
  );
  const sha = payload.object?.sha;
  if (!sha) throw new GitHubApiError(`Could not resolve branch ${safeBranch}.`, 404);
  return sha;
}

export async function createGitHubBranch(
  token: string,
  owner: string,
  name: string,
  branch: string,
  baseBranch: string,
): Promise<{ branch: string; sha: string; created: boolean }> {
  const safeBranch = validateBranchName(branch);
  const safeBase = validateBranchName(baseBranch);

  try {
    const existing = await getRefSha(token, owner, name, safeBranch);
    return { branch: safeBranch, sha: existing, created: false };
  } catch (error) {
    if (!(error instanceof GitHubApiError) || error.status !== 404) throw error;
  }

  const baseSha = await getRefSha(token, owner, name, safeBase);
  await githubRequest<{ ref?: string }>(
    token,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/git/refs`,
    {
      method: 'POST',
      body: { ref: `refs/heads/${safeBranch}`, sha: baseSha },
    },
  );
  return { branch: safeBranch, sha: baseSha, created: true };
}

export async function commitFilesToGitHub(params: {
  token: string;
  owner: string;
  name: string;
  branch: string;
  baseBranch: string;
  message: string;
  files: GitHubCommitFile[];
  maxFiles?: number;
}): Promise<{ commitSha: string; branch: string; files: string[] }> {
  const files = params.files.slice(0, params.maxFiles ?? 25);
  if (files.length === 0) throw new Error('At least one file is required to create a commit.');

  const totalBytes = files.reduce((sum, file) => sum + Buffer.byteLength(file.content, 'utf8'), 0);
  if (totalBytes > 750_000) {
    throw new Error('Code change payload exceeds the 750KB remote commit limit.');
  }

  const branch = validateBranchName(params.branch);
  const baseBranch = validateBranchName(params.baseBranch);
  await createGitHubBranch(params.token, params.owner, params.name, branch, baseBranch);

  const ownerPath = `/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.name)}`;
  const headSha = await getRefSha(params.token, params.owner, params.name, branch);
  const commitPayload = await githubRequest<{ tree?: { sha?: string } }>(
    params.token,
    `${ownerPath}/git/commits/${headSha}`,
  );
  const baseTree = commitPayload.tree?.sha;
  if (!baseTree) throw new GitHubApiError('Could not resolve the branch tree.');

  const treeEntries: Array<{
    path: string;
    mode: string;
    type: string;
    sha: string;
  }> = [];

  for (const file of files) {
    const safePath = validateRepositoryPath(file.path);
    const blob = await githubRequest<{ sha?: string }>(
      params.token,
      `${ownerPath}/git/blobs`,
      {
        method: 'POST',
        body: { content: file.content, encoding: 'utf-8' },
      },
    );
    if (!blob.sha) throw new GitHubApiError(`Could not create blob for ${safePath}.`);
    treeEntries.push({ path: safePath, mode: '100644', type: 'blob', sha: blob.sha });
  }

  const tree = await githubRequest<{ sha?: string }>(params.token, `${ownerPath}/git/trees`, {
    method: 'POST',
    body: { base_tree: baseTree, tree: treeEntries },
  });
  if (!tree.sha) throw new GitHubApiError('Could not create the new tree.');

  const commit = await githubRequest<{ sha?: string }>(params.token, `${ownerPath}/git/commits`, {
    method: 'POST',
    body: {
      message: params.message.slice(0, 500),
      tree: tree.sha,
      parents: [headSha],
    },
  });
  if (!commit.sha) throw new GitHubApiError('Could not create the commit.');

  await githubRequest(params.token, `${ownerPath}/git/refs/heads/${encodedRefPath(branch)}`, {
    method: 'PATCH',
    body: { sha: commit.sha, force: false },
  });

  return {
    commitSha: commit.sha,
    branch,
    files: files.map((file) => validateRepositoryPath(file.path)),
  };
}

export async function openGitHubPullRequest(params: {
  token: string;
  owner: string;
  name: string;
  title: string;
  body: string;
  headBranch: string;
  baseBranch: string;
  draft?: boolean;
}): Promise<GitHubPullRequest> {
  const safeHead = validateBranchName(params.headBranch);
  const safeBase = validateBranchName(params.baseBranch);
  const pull = await githubRequest<{
    number?: number;
    html_url?: string;
    title?: string;
    state?: string;
  }>(params.token, `/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.name)}/pulls`, {
    method: 'POST',
    body: {
      title: params.title.slice(0, 240),
      body: params.body.slice(0, 10_000),
      head: safeHead,
      base: safeBase,
      draft: params.draft ?? false,
    },
  });

  if (!pull.number || !pull.html_url) {
    throw new GitHubApiError('GitHub did not return a pull request reference.');
  }

  return {
    number: pull.number,
    url: pull.html_url,
    title: pull.title ?? params.title,
    state: pull.state ?? 'open',
  };
}

export function githubRepoParts(fullName: string): { owner: string; name: string } {
  return parseRepositoryReference(fullName);
}
