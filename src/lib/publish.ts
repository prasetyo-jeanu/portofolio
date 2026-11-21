import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db';
import { publishingJobs } from '../db/schema';
import { env } from './env';
import { materializeContentFromDb } from '../../scripts/materialize-content';

export type PublishStage = 'idle' | 'materialize' | 'build' | 'pagefind' | 'deploy' | 'complete';

export interface ActivePublishState {
  jobId: number | null;
  status: 'idle' | 'running' | 'success' | 'failed' | 'rolled_back';
  currentStage: PublishStage;
  startedAt: string | null;
  finishedAt: string | null;
  logs: string[];
  summary?: string;
  errorMessage?: string;
}

export const publishEmitter = new EventEmitter();
publishEmitter.setMaxListeners(50);

let activeState: ActivePublishState = {
  jobId: null,
  status: 'idle',
  currentStage: 'idle',
  startedAt: null,
  finishedAt: null,
  logs: [],
};

export function getActivePublishState(): ActivePublishState {
  return { ...activeState, logs: [...activeState.logs] };
}

let inMemoryLock = false;

const STAGING_DIR = path.resolve(process.cwd(), '.build-staging');
const STAGING_OUT_DIR = path.join(STAGING_DIR, 'dist');
const PREV_DIST_DIR = `${env.PUBLIC_DIST_DIR}.prev`;

function safeCopyDir(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  fs.cpSync(src, dest, { recursive: true });
}

function safeMoveDir(src: string, dest: string): void {
  try {
    fs.renameSync(src, dest);
  } catch (err: any) {
    if (err && (err.code === 'EXDEV' || err.code === 'EPERM' || err.code === 'EBUSY')) {
      if (fs.existsSync(dest)) {
        fs.rmSync(dest, { recursive: true, force: true });
      }
      fs.mkdirSync(dest, { recursive: true });
      fs.cpSync(src, dest, { recursive: true });
      fs.rmSync(src, { recursive: true, force: true });
    } else {
      throw err;
    }
  }
}

async function runCommandCapture(
  cmd: string[],
  extraEnv: Record<string, string> = {},
  onLine?: (line: string) => void,
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const proc = Bun.spawn(cmd, {
    cwd: process.cwd(),
    env: { ...process.env, ...extraEnv },
    stdout: 'pipe',
    stderr: 'pipe',
  });

  const readStream = async (stream: any) => {
    if (!stream) return '';
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let accumulated = '';
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = decoder.decode(value, { stream: true });
        accumulated += text;
        buffer += text;

        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          const trimmed = line.trimEnd();
          if (trimmed && onLine) {
            onLine(trimmed);
          }
        }
      }

      if (buffer.trim() && onLine) {
        onLine(buffer.trimEnd());
      }
    } finally {
      reader.releaseLock();
    }

    return accumulated;
  };

  const [stdout, stderr, exitCode] = await Promise.all([
    readStream(proc.stdout),
    readStream(proc.stderr),
    proc.exited,
  ]);

  return { exitCode, stdout, stderr };
}

export async function isPublishRunning(): Promise<boolean> {
  if (inMemoryLock) return true;

  const running = await db
    .select()
    .from(publishingJobs)
    .where(eq(publishingJobs.status, 'running'))
    .orderBy(desc(publishingJobs.startedAt))
    .limit(1);

  if (running.length === 0) return false;

  const ageMs = Date.now() - running[0].startedAt.getTime();
  if (ageMs > env.PUBLISH_LOCK_TIMEOUT_MS) {
    await db
      .update(publishingJobs)
      .set({
        status: 'failed',
        errorMessage: 'Publishing job timed out and lock was automatically released.',
        finishedAt: new Date(),
      })
      .where(eq(publishingJobs.id, running[0].id));
    return false;
  }

  return true;
}

export async function runPublishPipeline(
  userId: number | null,
  triggerSource = 'admin',
): Promise<{
  jobId: number;
  status: 'success' | 'failed';
  summary: string;
  errorMessage?: string;
}> {
  if (inMemoryLock) {
    throw new Error('A publishing job is already running. Please wait for it to finish.');
  }

  if (await isPublishRunning()) {
    throw new Error('A publishing job is already running. Please wait for it to finish.');
  }

  inMemoryLock = true;
  const startedAt = new Date();
  const logLines: string[] = [];

  const log = (msg: string) => {
    const ts = new Date().toISOString();
    const line = `[${ts}] ${msg}`;
    logLines.push(line);
    activeState.logs.push(line);
    if (activeState.logs.length > 800) {
      activeState.logs.shift();
    }
    publishEmitter.emit('log', { line, timestamp: ts });
  };

  const setStage = (stage: PublishStage, message: string) => {
    activeState.currentStage = stage;
    publishEmitter.emit('stage', { stage, message });
    log(message);
  };

  let jobId: number | null = null;

  try {
    const [result] = await db
      .insert(publishingJobs)
      .values({
        status: 'running',
        triggerSource,
        triggeredByUserId: userId,
        startedAt,
        logs: '',
      });

    jobId = result.insertId;

    activeState = {
      jobId,
      status: 'running',
      currentStage: 'materialize',
      startedAt: startedAt.toISOString(),
      finishedAt: null,
      logs: [],
    };
    publishEmitter.emit('state', getActivePublishState());

    setStage('materialize', 'Materializing published database content to MDX...');
    const { postsCount, projectsCount } = await materializeContentFromDb();
    log(`Materialized ${postsCount} published post(s) and ${projectsCount} published project(s).`);

    if (fs.existsSync(STAGING_DIR)) {
      try {
        fs.rmSync(STAGING_DIR, { recursive: true, force: true });
      } catch {}
    }
    fs.mkdirSync(STAGING_DIR, { recursive: true });

    setStage('build', 'Running Astro SSG static site build into staging directory...');
    const buildRes = await runCommandCapture(
      ['bun', '--bun', 'astro', 'build'],
      { ASTRO_OUT_DIR: STAGING_OUT_DIR },
      (line) => log(`[astro] ${line}`),
    );

    if (buildRes.exitCode !== 0) {
      const errDetails = [buildRes.stderr, buildRes.stdout].filter(Boolean).join('\n').trim();
      throw new Error(`Astro build failed (exit code ${buildRes.exitCode}): ${errDetails.slice(-600)}`);
    }

    const builtClientDir = path.join(STAGING_OUT_DIR, 'client');
    if (!fs.existsSync(builtClientDir)) {
      throw new Error('Client output directory was not created by Astro build.');
    }

    setStage('pagefind', 'Generating Pagefind search index...');
    const pagefindRes = await runCommandCapture(
      ['bunx', 'pagefind', '--site', builtClientDir],
      {},
      (line) => log(`[pagefind] ${line}`),
    );

    if (pagefindRes.exitCode !== 0) {
      const errDetails = [pagefindRes.stderr, pagefindRes.stdout].filter(Boolean).join('\n').trim();
      throw new Error(`Pagefind indexing failed (exit code ${pagefindRes.exitCode}): ${errDetails.slice(-600)}`);
    }

    // Verify essential public artifacts before touching live directory
    const requiredArtifacts = [
      path.join(builtClientDir, 'index.html'),
      path.join(builtClientDir, 'id', 'index.html'),
      path.join(builtClientDir, 'en', 'index.html'),
      path.join(builtClientDir, 'robots.txt'),
      path.join(builtClientDir, 'pagefind', 'pagefind.js'),
    ];
    for (const artifact of requiredArtifacts) {
      if (!fs.existsSync(artifact)) {
        throw new Error(`Missing required build artifact: ${path.relative(builtClientDir, artifact)}`);
      }
    }

    setStage('deploy', 'Deploying client build to live public directory atomically...');
    log('Backing up previous public directory snapshot...');
    if (fs.existsSync(PREV_DIST_DIR)) {
      fs.rmSync(PREV_DIST_DIR, { recursive: true, force: true });
    }
    if (fs.existsSync(env.PUBLIC_DIST_DIR)) {
      safeCopyDir(env.PUBLIC_DIST_DIR, PREV_DIST_DIR);
      fs.rmSync(env.PUBLIC_DIST_DIR, { recursive: true, force: true });
    }

    log('Copying new client build to live public directory...');
    safeCopyDir(builtClientDir, env.PUBLIC_DIST_DIR);

    if (fs.existsSync(STAGING_DIR)) {
      try {
        fs.rmSync(STAGING_DIR, { recursive: true, force: true });
      } catch {}
    }

    const summary = `Published ${postsCount} post(s) and ${projectsCount} project(s) with updated sitemap & Pagefind index.`;
    setStage('complete', summary);

    const finishedAt = new Date();
    await db
      .update(publishingJobs)
      .set({
        status: 'success',
        summary,
        logs: logLines.join('\n'),
        finishedAt,
      })
      .where(eq(publishingJobs.id, jobId));

    activeState.status = 'success';
    activeState.finishedAt = finishedAt.toISOString();
    activeState.summary = summary;

    publishEmitter.emit('complete', {
      jobId,
      status: 'success',
      stage: 'complete',
      summary,
      logs: logLines.join('\n'),
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
    });

    return { jobId, status: 'success', summary };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    log(`ERROR: ${errorMessage}`);

    if (fs.existsSync(STAGING_DIR)) {
      try {
        fs.rmSync(STAGING_DIR, { recursive: true, force: true });
      } catch {}
    }

    const finishedAt = new Date();
    if (jobId) {
      await db
        .update(publishingJobs)
        .set({
          status: 'failed',
          errorMessage,
          logs: logLines.join('\n'),
          finishedAt,
        })
        .where(eq(publishingJobs.id, jobId));
    }

    activeState.status = 'failed';
    activeState.finishedAt = finishedAt.toISOString();
    activeState.errorMessage = errorMessage;

    publishEmitter.emit('complete', {
      jobId: jobId || 0,
      status: 'failed',
      stage: activeState.currentStage,
      summary: 'Publishing failed; previous live site remains active.',
      errorMessage,
      logs: logLines.join('\n'),
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
    });

    return {
      jobId: jobId || 0,
      status: 'failed',
      summary: 'Publishing failed; previous live site remains active.',
      errorMessage,
    };
  } finally {
    inMemoryLock = false;
  }
}

export async function rollbackLastPublish(userId: number | null): Promise<{
  success: boolean;
  message: string;
}> {
  if (inMemoryLock || (await isPublishRunning())) {
    return { success: false, message: 'Cannot rollback while a publishing or rollback job is running.' };
  }
  if (!fs.existsSync(PREV_DIST_DIR)) {
    return { success: false, message: 'No previous build snapshot available to roll back to.' };
  }

  inMemoryLock = true;
  try {
    const tempDir = `${env.PUBLIC_DIST_DIR}.swap`;
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }

    if (fs.existsSync(env.PUBLIC_DIST_DIR)) {
      safeMoveDir(env.PUBLIC_DIST_DIR, tempDir);
    }
    safeMoveDir(PREV_DIST_DIR, env.PUBLIC_DIST_DIR);
    if (fs.existsSync(tempDir)) {
      safeMoveDir(tempDir, PREV_DIST_DIR);
    }

    const now = new Date();
    const summary = 'Rolled back live public static files to previous snapshot.';
    const logs = `[${now.toISOString()}] Rolled back ${env.PUBLIC_DIST_DIR} from ${PREV_DIST_DIR}.`;

    const [insertRes] = await db.insert(publishingJobs).values({
      status: 'rolled_back',
      triggerSource: 'admin-rollback',
      triggeredByUserId: userId,
      summary,
      logs,
      startedAt: now,
      finishedAt: now,
    });

    activeState = {
      jobId: insertRes.insertId,
      status: 'rolled_back',
      currentStage: 'complete',
      startedAt: now.toISOString(),
      finishedAt: now.toISOString(),
      logs: [logs],
      summary,
    };

    publishEmitter.emit('state', getActivePublishState());
    publishEmitter.emit('complete', {
      jobId: insertRes.insertId,
      status: 'rolled_back',
      stage: 'complete',
      summary,
      logs,
      startedAt: now.toISOString(),
      finishedAt: now.toISOString(),
    });

    return { success: true, message: 'Successfully rolled back to previous published snapshot.' };
  } finally {
    inMemoryLock = false;
  }
}

export function canRollback(): boolean {
  return fs.existsSync(PREV_DIST_DIR);
}
