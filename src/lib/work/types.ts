export interface RepositoryFileEntry {
  path: string;
  type?: 'blob' | 'tree' | 'file' | 'dir';
  size?: number;
}

export interface DetectedStack {
  languages: string[];
  frameworks: string[];
  packageManagers: string[];
  databases: string[];
  runtimes: string[];
  deploymentTargets: string[];
}

export interface ProjectCommands {
  install?: string;
  build?: string;
  test?: string;
  lint?: string;
  typecheck?: string;
  start?: string;
}

export interface ProjectIntelligenceProfile {
  repositoryFullName: string;
  defaultBranch: string;
  detectedStack: DetectedStack;
  commands: ProjectCommands;
  environmentVariables: string[];
  deploymentHints: string[];
  riskNotes: string[];
  fileCount: number;
  inspectedAt: string;
  summary: string;
}

export interface ProjectIntelligenceInput {
  repositoryFullName: string;
  defaultBranch: string;
  files: RepositoryFileEntry[];
  fileContents?: Record<string, string>;
}

export const CODE_CHANGE_STATUSES = [
  'draft',
  'ready_for_review',
  'committed',
  'pull_request_opened',
  'merged',
  'abandoned',
] as const;

export type CodeChangeStatus = (typeof CODE_CHANGE_STATUSES)[number];

export const COMMAND_KINDS = [
  'install',
  'build',
  'test',
  'lint',
  'typecheck',
  'custom',
] as const;

export type CommandKind = (typeof COMMAND_KINDS)[number];
