import { useEffect, useState } from 'react';
import type { Me } from '../../web/lib/contracts/member';
import type { PlacementStatus } from '../../web/lib/contracts/placement';
import { Block, Copy } from '../ui/Content';
import { Field, Form, Input } from '../ui/Form';
import { Button, Feedback, Link, Loading, PageHeading, Panel, ReadError } from '../ui/Kit';
import { pageVisible } from '../ui/environment';
import { errorMessage, inputList, useAction, useRead, useRuntime } from './runtime';

export function PlacementPage({ me }: { me: Me }) {
  const { request, refresh, navigate, accountPath, invitation } = useRuntime();
  const invite = invitation();
  const eligible = me.destination === '/placement' && !invite;
  const read = useRead<PlacementStatus>(eligible ? '/me/placement' : null);
  const [progress, setProgress] = useState<PlacementStatus>();
  const [pollError, setPollError] = useState('');
  const action = useAction();
  const state = progress ?? read.data;
  const pending = eligible && state?.status === 'pending';
  const joined = state?.status === 'joined';

  useEffect(() => {
    if (joined) {
      refresh();
      navigate(accountPath('/circle'), true);
    } else if (!eligible) {
      navigate(invite ?? accountPath(me.destination), true);
    }
  }, [accountPath, eligible, invite, joined, me.destination, navigate, refresh]);

  useEffect(() => {
    if (!pending) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => { timer = setTimeout(poll, 5000); };
    async function poll() {
      if (pageVisible()) {
        try {
          const next = await request<PlacementStatus>('/me/placement', 'POST', {});
          if (!active) return;
          setProgress(next);
          setPollError('');
          if (next.status !== 'pending') return;
        } catch (error) {
          if (!active) return;
          setPollError(errorMessage(error));
        }
      }
      schedule();
    }
    schedule();
    return () => { active = false; clearTimeout(timer); };
  }, [pending, request]);

  if (!eligible || joined) return <Loading />;
  if (!state && read.error) return <ReadError error={read.error} retry={read.refresh} />;
  if (!state) return <Loading />;
  const answer = 'inspirations' in state ? state.inspirations.map(handle => '@' + handle).join(', ') : '';
  return <Block className="narrow">
    <PageHeading eyebrow="Creator group" title="Who inspires your videos?"
      description="Find Toronto creators who learn from the same people you do." />
    <Panel className="auth-panel">
      {pending ? <>
        <Copy role="status">Stanley is finding your group. You can come back to this screen while Stanley works.</Copy>
        <Feedback busy={!pollError} error={pollError} />
      </> : state.status === 'ready' || state.status === 'failed' ? <>
        {state.status === 'failed' && <Feedback error="Stanley couldn’t place you in a group. You can try again or apply to the circle." />}
        <Form key={answer} className="form" onSubmit={data => void action.run(async () => {
          const inspirations = inputList(String(data.get('inspirations') ?? '').replaceAll('\n', ','));
          if (inspirations.length < 1 || inspirations.length > 3) throw new Error('Enter one to three Instagram handles or profile links.');
          const next = await request<PlacementStatus>('/me/placement', 'POST', { inspirations });
          setProgress(next);
        })}>
          <Field label="Creator inspirations" hint="Up to three Instagram handles or profile links, separated by commas.">
            <Input name="inspirations" defaultValue={answer} placeholder="@creator" maxLength={310} rows={2} required />
          </Field>
          <Copy as="small">Stanley uses these handles and your profile’s niche and format tags to choose a group. Other members in your group can see the selected handle.</Copy>
          <Button type="submit" disabled={action.busy}>Find my group</Button>
          <Feedback {...action} />
        </Form>
      </> : <Copy>Group placement is unavailable right now.</Copy>}
      <Link to="/apply">Apply to the circle instead</Link>
    </Panel>
  </Block>;
}
