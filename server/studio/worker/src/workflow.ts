import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers';
import { NonRetryableError } from 'cloudflare:workflows';
import { studioBase, studioConfigured, studioToken } from './auth';
import { exportMontage } from './export';
import { parseInstagramLink } from './instagram';
import { playableKey } from './playable';
import { clipSheet } from './prompt';
import { downloadClip } from './resolve';
import { createProject, StudioError, submitPrompt, uploadAsset } from './studio';

export type MontageParams = { jobId: string; links: string[]; prompt: string; name: string | null };

function safeError(error: unknown) {
  const message = error instanceof Error ? error.message : 'The montage failed.';
  return message.replace(/[\u0000-\u001f]/g, ' ').replace(/Bearer\s+\S+/gi, 'Bearer redacted').replace(/sessionid=\S+/gi, 'sessionid=redacted').slice(0, 400);
}

export class MontageWorkflow extends WorkflowEntrypoint<Env, MontageParams> {
  async run(event: WorkflowEvent<MontageParams>, step: WorkflowStep) {
    const params = event.payload;
    const jobs = () => this.env.JOBS.getByName(params.jobId);
    // Why the first export attempt failed; the retry's own error often only says what the first one left behind.
    // ponytail: in memory, so it is lost if the Workflow sleeps between attempts. Store it on the job if that matters.
    let firstExportError = '';
    try {
      if (!studioConfigured(this.env)) throw new StudioError('Stanley Studio is not signed in.', false);
      const clips = await step.do('download clips', { retries: { limit: 2, delay: '20 seconds', backoff: 'exponential' }, timeout: '15 minutes' }, async () => {
        await jobs().mark('resolving');
        const saved = [];
        for (const [index, link] of params.links.entries()) {
          const parsed = parseInstagramLink(link);
          if ('error' in parsed) throw new StudioError(parsed.error, false);
          try {
            saved.push(await downloadClip({
              bucket: this.env.MEDIA,
              reels: this.env.REELS,
              sessionId: this.env.INSTAGRAM_SESSIONID,
              jobId: params.jobId,
              index,
              clip: parsed.clip,
            }));
          } catch (error) {
            const message = safeError(error);
            throw new StudioError(`${parsed.clip.url} ${message}`, error instanceof StudioError ? error.retryable : true);
          }
        }
        return saved;
      });
      const brief = [params.prompt, clipSheet(clips)].filter(part => part.length > 0).join(' ');
      const project = await step.do('open studio project', { retries: { limit: 2, delay: '15 seconds' }, timeout: '2 minutes' }, async () => {
        const baseUrl = studioBase(this.env);
        const created = await createProject(fetch, baseUrl, () => studioToken(this.env), params.name || 'Montage', brief);
        await jobs().attachProject(created.projectId, created.editorUrl);
        return created;
      });
      await step.do('upload clips', { retries: { limit: 1, delay: '20 seconds' }, timeout: '10 minutes' }, async () => {
        const baseUrl = studioBase(this.env);
        for (const clip of clips) {
          try {
            await uploadAsset(fetch, baseUrl, () => studioToken(this.env), project.projectId, clip, async (offset, length) => {
              const object = await this.env.MEDIA.get(clip.key, { range: { offset, length } });
              if (!object) throw new StudioError('The clip could not be read.');
              const bytes = new Uint8Array(await object.arrayBuffer());
              if (bytes.byteLength !== length) throw new StudioError('The clip could not be read.');
              return bytes;
            });
          } catch (error) {
            if (error instanceof StudioError && !error.retryable) throw new NonRetryableError(safeError(error));
            throw error;
          }
        }
        return { uploaded: clips.length };
      });
      await step.do('ask the editor', { retries: { limit: 1, delay: '15 seconds' }, timeout: '1 minute' }, async () => {
        const baseUrl = studioBase(this.env);
        try {
          await submitPrompt(fetch, baseUrl, () => studioToken(this.env), project.projectId, brief, clips);
        } catch (error) {
          if (error instanceof StudioError && !error.retryable) throw new NonRetryableError(safeError(error));
          throw error;
        }
        return { sent: true };
      });
      const video = await step.do('export montage', { retries: { limit: 1, delay: '30 seconds' }, timeout: '18 minutes' }, async () => {
        await jobs().mark('exporting');
        const { token, again } = await jobs().beginExport();
        const sessionToken = await studioToken(this.env);
        // On a second attempt the edit may have finished while the first was watching, so this page never sees it working.
        const resume = again || await jobs().settled();
        const origin = 'https://montage.typefloat.com';
        try {
          return await exportMontage(this.env, {
            editorUrl: project.editorUrl,
            uploadUrl: `${origin}/v1/montages/${params.jobId}/export`,
            exportToken: token,
            sessionToken,
            videoKey: `jobs/${params.jobId}/montage.mp4`,
            sourceSizes: clips.map(clip => clip.sizeBytes),
            resume,
            onSettled: () => jobs().markSettled(),
          });
        } catch (error) {
          firstExportError ||= safeError(error);
          if (error instanceof StudioError && !error.retryable) throw new NonRetryableError(safeError(error));
          throw error;
        }
      });
      // The app on iPhone plays the copy the container makes. A failure here only costs iPhones the video, so the
      // montage is still marked ready.
      await step.do('make iOS copy', { retries: { limit: 2, delay: '20 seconds' }, timeout: '6 minutes' }, async () => {
        const source = await this.env.MEDIA.get(video.key);
        if (!source) throw new Error('The export is missing.');
        const response = await this.env.REELS.getByName('primary').fetch('http://reel/playable', {
          method: 'POST', headers: { 'content-type': 'video/mp4' }, body: await source.arrayBuffer(),
        });
        if (!response.ok) throw new Error(`The iOS copy failed (${response.status}).`);
        const key = playableKey(video.key);
        await this.env.MEDIA.put(key, await response.arrayBuffer(), { httpMetadata: { contentType: 'video/mp4' } });
        return { key };
      }).catch(() => undefined);
      await step.do('mark ready', async () => {
        await jobs().attachVideo(video.key);
        return { ready: true };
      });
      return { videoKey: video.key };
    } catch (error) {
      const last = safeError(error);
      const message = firstExportError && firstExportError !== last ? `${last} First attempt: ${firstExportError}`.slice(0, 600) : last;
      await step.do('record failure', { retries: { limit: 2, delay: '5 seconds' } }, async () => {
        await jobs().mark('failed', message);
        return { recorded: true };
      }).catch(() => undefined);
      if (error instanceof StudioError && !error.retryable) throw new NonRetryableError(message);
      throw error;
    }
  }
}
