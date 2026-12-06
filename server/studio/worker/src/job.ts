import { DurableObject } from 'cloudflare:workers';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const uuid = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

export type JobStatus = 'queued' | 'resolving' | 'editing' | 'exporting' | 'ready' | 'failed';

type Job = {
  id: string;
  digest: string;
  status: JobStatus;
  links: string;
  prompt: string;
  name: string | null;
  project_id: string | null;
  editor_url: string | null;
  video_key: string | null;
  error: string | null;
  download_token: string;
  export_token: string | null;
  created_at: number;
  settled: number;
};

export type MontageRequest = { id: string; digest: string; links: string[]; prompt: string; name: string | null };

function same(left: string, right: string) {
  return timingSafeEqual(createHash('sha256').update(left).digest(), createHash('sha256').update(right).digest());
}

function json(value: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(value, { status, headers: { 'cache-control': 'no-store', ...headers } });
}

export function present(job: Job) {
  const pending = job.status !== 'ready' && job.status !== 'failed';
  const videoUrl = job.status === 'ready' ? `/v1/montages/${job.id}/video?download=${job.download_token}` : null;
  return json({
    id: job.id,
    status: job.status,
    editorUrl: job.editor_url,
    videoUrl,
    error: job.error,
  }, pending ? 202 : 200, {
    Location: `/v1/montages/${job.id}`,
    ...(pending ? { 'Retry-After': '5' } : {}),
  });
}

export class MontageJob extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS job (
        id TEXT PRIMARY KEY,
        digest TEXT NOT NULL,
        status TEXT NOT NULL,
        links TEXT NOT NULL,
        prompt TEXT NOT NULL,
        name TEXT,
        project_id TEXT,
        editor_url TEXT,
        video_key TEXT,
        error TEXT,
        download_token TEXT NOT NULL,
        export_token TEXT,
        created_at INTEGER NOT NULL,
        settled INTEGER NOT NULL DEFAULT 0
      )`);
      const columns = ctx.storage.sql.exec<{ name: string }>('PRAGMA table_info(job)').toArray();
      if (!columns.some(column => column.name === 'settled')) {
        ctx.storage.sql.exec('ALTER TABLE job ADD COLUMN settled INTEGER NOT NULL DEFAULT 0');
      }
    });
  }

  #row() {
    return this.ctx.storage.sql.exec<Job>('SELECT * FROM job LIMIT 1').toArray()[0];
  }

  async submit(input: MontageRequest, params: { jobId: string; links: string[]; prompt: string; name: string | null }) {
    const existing = this.#row();
    if (existing) return existing.digest === input.digest ? present(existing) : json({ error: 'idempotency_conflict' }, 409);
    const token = randomBytes(32).toString('hex');
    this.ctx.storage.sql.exec(
      `INSERT INTO job (id, digest, status, links, prompt, name, download_token, created_at)
       VALUES (?, ?, 'queued', ?, ?, ?, ?, ?)`,
      input.id, input.digest, JSON.stringify(input.links), input.prompt, input.name, token, Date.now(),
    );
    try {
      await this.env.MONTAGE.create({ id: input.id, params });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (!message.includes('already_exists')) {
        this.ctx.storage.sql.exec("UPDATE job SET status='failed', error=? WHERE id=?", 'The montage could not be started.', input.id);
        return present(this.#row()!);
      }
    }
    return present(this.#row()!);
  }

  read() {
    const job = this.#row();
    return job ? present(job) : json({ error: 'not_found' }, 404);
  }

  async mark(status: JobStatus, error: string | null = null) {
    this.ctx.storage.sql.exec('UPDATE job SET status=?, error=? WHERE status!=?', status, error, 'ready');
  }

  async attachProject(projectId: string, editor: string) {
    this.ctx.storage.sql.exec(
      "UPDATE job SET status='editing', project_id=?, editor_url=?, error=NULL WHERE status!='ready'",
      projectId, editor,
    );
  }

  async attachVideo(key: string) {
    this.ctx.storage.sql.exec("UPDATE job SET status='ready', video_key=?, error=NULL", key);
  }

  async markSettled() {
    this.ctx.storage.sql.exec('UPDATE job SET settled=1 WHERE settled=0');
  }

  settled() {
    return Number(this.#row()?.settled) === 1;
  }

  /** `again` is true when an earlier attempt already began this export. */
  async beginExport() {
    const job = this.#row();
    if (!job) throw new Error('not_found');
    if (job.export_token) return { token: job.export_token, again: true };
    const token = randomBytes(32).toString('hex');
    this.ctx.storage.sql.exec('UPDATE job SET export_token=?, status=? WHERE id=?', token, 'exporting', job.id);
    return { token, again: false };
  }

  exportAllowed(token: string) {
    const job = this.#row();
    if (!job?.export_token || !token) return null;
    if (!same(token, job.export_token)) return null;
    return `jobs/${job.id}/montage.mp4`;
  }

  video(downloadToken: string | null, bearerOk: boolean) {
    const job = this.#row();
    if (!job) return { state: 'missing' as const };
    const allowed = bearerOk || (downloadToken ? same(downloadToken, job.download_token) : false);
    if (!allowed) return { state: 'unauthorized' as const };
    if (job.status !== 'ready' || !job.video_key) return { state: 'not_ready' as const };
    return { state: 'ready' as const, key: job.video_key };
  }
}

export function validId(id: string) {
  return uuid.test(id);
}
