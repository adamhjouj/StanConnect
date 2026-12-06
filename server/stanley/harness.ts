import { stanleyRequest, stanleyRequestId, type StanleyConnection } from './ask';

/** How many prompts one job gets before the harness gives up. */
export const MAX_ATTEMPTS = 3;

/** The fault recorded when Stanley never answered. */
export const NO_REPLY = 'The last request got no reply.';
/** What a check makes of one answer. A `value` that still has problems is usable, and kept if Stanley never does better. */
export type Checked<T> = { value?: T; problems: string[] };
/** Saved between attempts: how many prompts have been used, and what was wrong with the last answer. */
export type Progress = { attempts: number; note: string | null };
/** What an onlooker hears: a prompt went to Stanley, or his answer came back and was checked. `attempt` counts from zero. */
export type HarnessEvent =
  | { type: 'asked'; attempt: number; prompt: string }
  | { type: 'answered'; attempt: number; answer: string | null; problems: string[] };

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** Sends one prompt, or picks up the one already sent under this ID, and waits for the answer. Null when Stanley never gave one. */
export async function settle(connection: StanleyConnection, id: string, prompt: string, pause = 5_000): Promise<string | null> {
  // Stanley takes one prompt at a time and up to five minutes on each, so waiting behind other prompts is normal.
  const deadline = Date.now() + 30 * 60_000;
  while (Date.now() < deadline) {
    let result: Awaited<ReturnType<typeof stanleyRequest>> | undefined;
    try {
      result = await stanleyRequest(connection, id, undefined, 15_000);
      if (result.httpStatus === 404 && result.job.error === 'not_found') result = await stanleyRequest(connection, id, prompt, 15_000);
    } catch {
      // A dropped connection. The same ID never sends the prompt twice.
    }
    if (result) {
      const { ok, httpStatus, job } = result;
      // A setup fault, not an answer. Stanley was never asked, so it must not use up an attempt.
      if (httpStatus === 401 || httpStatus === 403) throw new Error('The Stanley API rejected the key.');
      if (ok && job.id === id) {
        if (job.status === 'completed') return typeof job.answer === 'string' ? job.answer : null;
        // Stanley's API marks a request failed or timed out once and never changes it.
        if (job.status !== 'pending') return null;
      } else if (httpStatus < 500 && httpStatus !== 429 && job.error !== 'stanley_busy') {
        // A rejected request stays rejected under the same ID.
        return null;
      }
    }
    await sleep(pause);
  }
  return null;
}

/**
 * The harness around Stanley. He answers in free text over a chat app, so he can miss the question, skip the format
 * or not answer at all, and no single answer is trusted. Each answer is checked. What failed the check goes back to
 * him in the next prompt, until an answer passes, the attempts run out, or he gives two answers in a row with the same fault.
 *
 * `save` runs before every retry and request IDs come from the scope and the attempt number, so after a restart the
 * job resumes on the same attempt and Stanley is not sent the same prompt twice.
 */
export async function pursue<T>(job: {
  connection: StanleyConnection;
  /** Names this job among all of Stanley's requests. */
  scope: string;
  progress: Progress;
  /** Builds the prompt. `feedback` is what was wrong with the last answer, or null on the first attempt. */
  prompt: (feedback: string | null) => string;
  check: (answer: string) => Checked<T> | Promise<Checked<T>>;
  save: (progress: Progress) => Promise<void>;
  /** Hears each event as it happens, to show progress. It cannot change what the harness does. */
  observe?: (event: HarnessEvent) => void;
  ask?: typeof settle;
}): Promise<{ value: T } | { value?: undefined; reason: string }> {
  let { attempts, note } = job.progress;
  // ponytail: kept in memory, so a restart forgets a usable answer from an earlier attempt. Save it with the progress if that costs contacts.
  let kept: T | undefined;
  for (;;) {
    const id = stanleyRequestId(job.connection.apiKey, `${job.scope}:${attempts}`);
    const prompt = job.prompt(note);
    job.observe?.({ type: 'asked', attempt: attempts, prompt });
    const answer = await (job.ask ?? settle)(job.connection, id, prompt);
    const checked: Checked<T> = answer === null ? { problems: [NO_REPLY] } : await job.check(answer);
    job.observe?.({ type: 'answered', attempt: attempts, answer, problems: checked.problems });
    if (checked.value !== undefined && !checked.problems.length) return { value: checked.value };
    kept = checked.value ?? kept;
    attempts += 1;
    const before = note;
    note = (checked.problems.join(' ') || 'The last reply could not be used.').slice(0, 300);
    // He answered twice and the same thing was wrong both times, so asking again gets the same answer.
    const stuck = answer !== null && note === before;
    if (attempts >= MAX_ATTEMPTS || stuck) return kept !== undefined ? { value: kept } : { reason: note };
    await job.save({ attempts, note });
  }
}
