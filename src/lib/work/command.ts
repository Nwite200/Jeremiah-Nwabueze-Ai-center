import { spawn } from 'node:child_process';
import { resolve, relative, isAbsolute } from 'node:path';

const ALLOWED_EXECUTABLES = new Set([
  'npm',
  'pnpm',
  'yarn',
  'bun',
  'node',
  'php',
  'composer',
  'python',
  'python3',
  'pip',
  'pip3',
  'pytest',
  'poetry',
  'pipenv',
  'go',
  'cargo',
  'bundle',
  'ruby',
  'mvn',
  'dotnet',
  'make',
]);

const SHELL_METACHARACTERS = /[;&|`$><\n\r\u0000]/;
const DANGEROUS_PATH_ARGUMENT = /(^|[/\\])\.\.([/\\]|$)/;
const DANGEROUS_ARG_PREFIXES = [/^--prefix(=|$)/, /^--cwd(=|$)/, /^--dir(=|$)/];

export interface ParsedCommand {
  executable: string;
  args: string[];
  display: string;
}

export interface CommandRunResult {
  status: 'passed' | 'failed' | 'timed_out' | 'blocked';
  executable: string;
  args: string[];
  display: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export class UnsafeCommandError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsafeCommandError';
  }
}

function tokenize(command: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaped = false;

  for (const char of command) {
    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }
    if (char === '\\' && quote !== "'") {
      escaped = true;
      continue;
    }
    if (quote) {
      if (char === quote) {
        quote = null;
      } else {
        current += char;
      }
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (/\s/.test(char)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
      continue;
    }
    current += char;
  }

  if (escaped) current += '\\';
  if (quote) {
    throw new UnsafeCommandError('Command contains an unterminated quote.');
  }
  if (current.length > 0) tokens.push(current);
  return tokens;
}

export function parseSafeCommand(command: string): ParsedCommand {
  const trimmed = command.trim();
  if (!trimmed) throw new UnsafeCommandError('Command is empty.');
  if (trimmed.length > 1000) throw new UnsafeCommandError('Command exceeds the 1000 character limit.');
  if (SHELL_METACHARACTERS.test(trimmed)) {
    throw new UnsafeCommandError('Shell metacharacters are not permitted in workspace commands.');
  }

  const tokens = tokenize(trimmed);
  const executable = tokens[0];
  if (!executable) throw new UnsafeCommandError('Command is empty.');
  if (executable.includes('/') || executable.includes('\\')) {
    throw new UnsafeCommandError('Executable must be an allowlisted binary name, not a path.');
  }
  if (!ALLOWED_EXECUTABLES.has(executable)) {
    throw new UnsafeCommandError(`Executable "${executable}" is not allowlisted for workspace execution.`);
  }
  if (tokens.length > 64) {
    throw new UnsafeCommandError('Command exceeds the maximum argument count.');
  }

  const args = tokens.slice(1);
  for (const arg of args) {
    if (arg.length > 500) {
      throw new UnsafeCommandError('Individual command arguments must not exceed 500 characters.');
    }
    if (DANGEROUS_PATH_ARGUMENT.test(arg)) {
      throw new UnsafeCommandError('Parent-directory traversal is not permitted in workspace commands.');
    }
    if (DANGEROUS_ARG_PREFIXES.some((pattern) => pattern.test(arg))) {
      throw new UnsafeCommandError('Arguments that change the workspace root are not permitted.');
    }
  }

  return { executable, args, display: trimmed };
}

export function assertWorkspacePath(workspaceRoot: string, targetPath: string): string {
  const root = resolve(workspaceRoot);
  const target = resolve(targetPath);
  const rel = relative(root, target);
  if (rel.startsWith('..') || isAbsolute(rel)) {
    throw new UnsafeCommandError('Workspace path escapes the configured workspace root.');
  }
  return target;
}

export function buildSafeEnvironment(overrides: Record<string, string> = {}): NodeJS.ProcessEnv {
  const allowed = [
    'PATH',
    'HOME',
    'USER',
    'LOGNAME',
    'LANG',
    'LC_ALL',
    'TMPDIR',
    'TEMP',
    'TMP',
    'SystemRoot',
    'ComSpec',
    'PATHEXT',
  ];
  const env: NodeJS.ProcessEnv = {
    CI: '1',
    NODE_ENV: 'test',
  };
  for (const key of allowed) {
    const value = process.env[key];
    if (value !== undefined) env[key] = value;
  }
  for (const [key, value] of Object.entries(overrides)) {
    env[key] = value;
  }
  return env;
}

const MAX_OUTPUT = 20_000;

function capOutput(value: string): string {
  if (value.length <= MAX_OUTPUT) return value;
  return `${value.slice(0, MAX_OUTPUT)}\n...[output truncated at ${MAX_OUTPUT} characters]`;
}

export async function runWorkspaceCommand(params: {
  workspaceRoot: string;
  workingDirectory: string;
  command: string;
  timeoutMs?: number;
}): Promise<CommandRunResult> {
  const parsed = parseSafeCommand(params.command);
  const cwd = assertWorkspacePath(params.workspaceRoot, params.workingDirectory);
  const timeoutMs = Math.min(Math.max(params.timeoutMs ?? 120_000, 1_000), 300_000);
  const startedAt = Date.now();

  return new Promise<CommandRunResult>((resolvePromise) => {
    let stdout = '';
    let stderr = '';
    let settled = false;

    const child = spawn(parsed.executable, parsed.args, {
      cwd,
      shell: false,
      env: buildSafeEnvironment(),
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      resolvePromise({
        status: 'timed_out',
        ...parsed,
        exitCode: null,
        stdout: capOutput(stdout),
        stderr: capOutput(`${stderr}\nCommand exceeded ${timeoutMs}ms timeout.`.trim()),
        durationMs: Date.now() - startedAt,
      });
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      if (stdout.length < MAX_OUTPUT) stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_OUTPUT) stderr += chunk.toString('utf8');
    });

    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise({
        status: 'failed',
        ...parsed,
        exitCode: null,
        stdout: capOutput(stdout),
        stderr: capOutput(`${stderr}\n${error.message}`.trim()),
        durationMs: Date.now() - startedAt,
      });
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise({
        status: code === 0 ? 'passed' : 'failed',
        ...parsed,
        exitCode: code,
        stdout: capOutput(stdout),
        stderr: capOutput(stderr),
        durationMs: Date.now() - startedAt,
      });
    });
  });
}

export function allowedExecutablesForDisplay(): string[] {
  return [...ALLOWED_EXECUTABLES].sort();
}
