/**
 * @author Hemza Harigui
 * @fingerprint HH-CVSU-2026
 */
import fs from 'node:fs';
import path from 'node:path';

export interface StartupBootstrapStatus {
  initialized: boolean;
  firstRun: boolean;
  directoriesReady: number;
  totalDirectories: number;
  requiredFilesReady: number;
  totalRequiredFiles: number;
  createdItems: string[];
  verifiedItems: string[];
  missingCriticalAssets: string[];
  lastCheckedAt: string;
}

const RUNTIME_DIRECTORIES = ['.stockfish-runtime', '.runtime-data', 'public'] as const;

const CRITICAL_PROJECT_FILES = [
  'package.json',
  'firebase-applet-config.json',
  'firestore.rules',
  'index.html',
  '.env.example',
] as const;

let cachedBootstrapStatus: StartupBootstrapStatus | null = null;

function assertConfinedWorkspacePath(workspaceRoot: string, relativePath: string): string {
  const resolvedRoot = path.resolve(workspaceRoot);
  const resolvedTarget = path.resolve(resolvedRoot, relativePath);
  if (
    resolvedTarget !== resolvedRoot &&
    !resolvedTarget.startsWith(resolvedRoot + path.sep)
  ) {
    throw new Error(`Blocked unsafe path outside workspace root: ${relativePath}`);
  }
  return resolvedTarget;
}

function isNonSymlinkExisting(targetPath: string): fs.Stats | null {
  try {
    const stat = fs.lstatSync(targetPath);
    if (stat.isSymbolicLink()) {
      throw new Error(`Refusing symlinked runtime target: ${path.basename(targetPath)}`);
    }
    return stat;
  } catch (err) {
    const code = (err as { code?: unknown })?.code;
    if (code === 'ENOENT') return null;
    throw err;
  }
}

function ensureRuntimeDirectory(
  workspaceRoot: string,
  relativeDir: string,
  createdItems: string[],
  verifiedItems: string[]
): boolean {
  const targetDir = assertConfinedWorkspacePath(workspaceRoot, relativeDir);
  const existing = isNonSymlinkExisting(targetDir);
  if (!existing) {
    fs.mkdirSync(targetDir, { recursive: true, mode: 0o755 });
    createdItems.push(relativeDir);
    return true;
  }
  if (!existing.isDirectory()) {
    throw new Error(`Expected directory at ${relativeDir}, found non-directory.`);
  }
  verifiedItems.push(relativeDir);
  return true;
}

function ensureInitialJsonFile(
  workspaceRoot: string,
  relativeFile: string,
  defaultPayload: Record<string, unknown>,
  createdItems: string[],
  verifiedItems: string[]
): boolean {
  const targetFile = assertConfinedWorkspacePath(workspaceRoot, relativeFile);
  const serialized = `${JSON.stringify(defaultPayload, null, 2)}\n`;
  const existing = isNonSymlinkExisting(targetFile);

  if (!existing) {
    try {
      fs.writeFileSync(targetFile, serialized, {
        encoding: 'utf8',
        mode: 0o600,
        flag: 'wx',
      });
      createdItems.push(relativeFile);
      return true;
    } catch (err) {
      const code = (err as { code?: unknown })?.code;
      if (code !== 'EEXIST') throw err;
    }
  } else {
    if (!existing.isFile()) {
      throw new Error(`Expected file at ${relativeFile}, found non-file.`);
    }
    if (existing.size === 0) {
      fs.writeFileSync(targetFile, serialized, {
        encoding: 'utf8',
        mode: 0o600,
      });
      createdItems.push(relativeFile);
      return true;
    }
  }

  verifiedItems.push(relativeFile);
  return true;
}

export function ensureStartupFilesystem(
  appVersion = '1.1.0',
  workspaceRoot = process.cwd()
): StartupBootstrapStatus {
  const resolvedRoot = path.resolve(workspaceRoot);
  const createdItems: string[] = [];
  const verifiedItems: string[] = [];
  const missingCriticalAssets: string[] = [];

  let directoriesReady = 0;
  for (const dirName of RUNTIME_DIRECTORIES) {
    if (ensureRuntimeDirectory(resolvedRoot, dirName, createdItems, verifiedItems)) {
      directoriesReady += 1;
    }
  }

  let runtimeFilesReady = 0;
  if (
    ensureInitialJsonFile(
      resolvedRoot,
      '.online-chess-rankings.json',
      {
        version: 1,
        totalCompletedGames: 0,
        profiles: {},
      },
      createdItems,
      verifiedItems
    )
  ) {
    runtimeFilesReady += 1;
  }

  const stateFilePath = '.runtime-data/bootstrap-state.json';
  const bootstrapExistedBefore = Boolean(
    isNonSymlinkExisting(assertConfinedWorkspacePath(resolvedRoot, stateFilePath))
  );

  if (
    ensureInitialJsonFile(
      resolvedRoot,
      stateFilePath,
      {
        version: 1,
        appVersion,
        initializedAt: new Date().toISOString(),
        runtimeDirectories: [...RUNTIME_DIRECTORIES],
        runtimeReady: true,
      },
      createdItems,
      verifiedItems
    )
  ) {
    runtimeFilesReady += 1;
  }

  let projectFilesReady = 0;
  for (const relFile of CRITICAL_PROJECT_FILES) {
    const absFile = assertConfinedWorkspacePath(resolvedRoot, relFile);
    const stat = isNonSymlinkExisting(absFile);
    if (stat && stat.isFile()) {
      projectFilesReady += 1;
      verifiedItems.push(relFile);
    } else {
      missingCriticalAssets.push(relFile);
    }
  }

  const stockfishCandidates = [
    'node_modules/stockfish/bin',
    'dist/stockfish',
    '.stockfish-runtime',
  ] as const;
  let stockfishDirVerified: string | null = null;
  for (const relCandidate of stockfishCandidates) {
    const candidatePath = assertConfinedWorkspacePath(resolvedRoot, relCandidate);
    const stat = isNonSymlinkExisting(candidatePath);
    if (stat && stat.isDirectory() && fs.readdirSync(candidatePath).length > 0) {
      stockfishDirVerified = relCandidate;
      break;
    }
  }
  if (stockfishDirVerified) {
    verifiedItems.push(stockfishDirVerified);
  } else {
    missingCriticalAssets.push('dist/stockfish');
  }

  const totalRequiredFiles = 2 + CRITICAL_PROJECT_FILES.length;
  const requiredFilesReady = runtimeFilesReady + projectFilesReady;
  const firstRun = !bootstrapExistedBefore || createdItems.length > 0;

  const status: StartupBootstrapStatus = {
    initialized: missingCriticalAssets.length === 0 && directoriesReady === RUNTIME_DIRECTORIES.length,
    firstRun,
    directoriesReady,
    totalDirectories: RUNTIME_DIRECTORIES.length,
    requiredFilesReady,
    totalRequiredFiles,
    createdItems,
    verifiedItems,
    missingCriticalAssets,
    lastCheckedAt: new Date().toISOString(),
  };

  cachedBootstrapStatus = status;
  return status;
}

export function getStartupBootstrapStatus(): StartupBootstrapStatus {
  if (!cachedBootstrapStatus) {
    return ensureStartupFilesystem();
  }
  return cachedBootstrapStatus;
}
