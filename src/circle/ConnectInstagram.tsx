import type { ReactNode } from 'react';
import { Block } from '../ui/Content';
import { ArrowRight } from '../ui/icons';
import { Button, Feedback, PageHeading, Panel } from '../ui/Kit';

export type ConnectInstagramProps = {
  title: string;
  description?: string;
  error?: string;
  /** Disables Continue with Instagram while Instagram opens. */
  busy?: boolean;
  /** Shows Continue with Instagram and Skip. Without it the page only reports progress, in `children`. */
  onContinue?: () => void;
  onSkip?: () => void;
  /** Only for someone who is signed in. */
  onLogOut?: () => void;
  children?: ReactNode;
};

/** The page Instagram comes back to. On a phone it is a full screen of its own. */
export function ConnectInstagram({ title, description, error, busy, onContinue, onSkip, children }: ConnectInstagramProps) {
  return <Block className="auth-layout">
    <PageHeading eyebrow="Your account" title={title} description={description} />
    {onContinue && <Panel className="auth-panel">
      <Feedback error={error} />
      <Block className="actions">
        <Button disabled={busy} onClick={onContinue}>Continue with Instagram <ArrowRight size={17} color="#fff" aria-hidden /></Button>
        <Button tone="secondary" disabled={busy} onClick={onSkip}>Skip</Button>
      </Block>
    </Panel>}
    {children}
  </Block>;
}
