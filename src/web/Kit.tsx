import { AlertCircle, ArrowLeft, ArrowUpRight, Check, Coffee, LoaderCircle, type LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { errorMessage, RequestError, useRuntime } from './runtime';

export function Link({ to, children, className, replace = false, current }: {
  to: string; children: ReactNode; className?: string; replace?: boolean; current?: boolean;
}) {
  const { navigate } = useRuntime();
  return <a href={to} className={className} aria-current={current ? 'page' : undefined}
    onClick={event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(to, replace);
    }}>{children}</a>;
}

export function Button({ children, tone = 'primary', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: 'primary' | 'secondary' | 'ghost' | 'danger';
}) {
  return <button type="button" {...props} className={`button ${tone} ${props.className ?? ''}`}>{children}</button>;
}

export function LinkButton({ to, children, secondary = false }: { to: string; children: ReactNode; secondary?: boolean }) {
  return <Link to={to} className={`button ${secondary ? 'secondary' : 'primary'}`}>{children}</Link>;
}

export function Brand() {
  return <Link to="/" className="brand"><span className="brand-mark"><Coffee size={19} aria-hidden /></span>Stan<span>Connect</span></Link>;
}

export function PageHeading({ eyebrow, title, description, back }: { eyebrow?: string; title: string; description?: string; back?: string }) {
  return <header className="page-heading">
    {back && <Link to={back} className="back-link"><ArrowLeft size={16} aria-hidden /> Go back</Link>}
    {eyebrow && <p className="eyebrow">{eyebrow}</p>}
    <h1>{title}</h1>{description && <p className="lede">{description}</p>}
  </header>;
}

export function Panel({ title, description, children, id, className = '' }: {
  title?: string; description?: ReactNode; children?: ReactNode; id?: string; className?: string;
}) {
  return <section id={id} className={`panel ${className}`}>
    {title && <h2>{title}</h2>}{description && <div className="muted">{description}</div>}{children}
  </section>;
}

export function Empty({ title, description, icon: Icon = Coffee, children }: {
  title: string; description?: string; icon?: LucideIcon; children?: ReactNode;
}) {
  return <div className="empty panel"><span className="feature-icon"><Icon size={23} aria-hidden /></span>
    <h2>{title}</h2>{description && <p>{description}</p>}{children}</div>;
}

export function Loading() {
  return <div className="loading" role="status" aria-label="Loading"><div /><div /><div /></div>;
}

export function ReadError({ error, retry, publicMissing = false }: { error: unknown; retry?: () => void; publicMissing?: boolean }) {
  if (publicMissing && error instanceof RequestError && [403, 404].includes(error.status ?? 0)) return <NotFound />;
  return <Empty icon={AlertCircle} title="This page couldn’t load" description={errorMessage(error)}>
    {retry && <Button onClick={retry}>Try again</Button>}
  </Empty>;
}

export function NotFound() {
  return <Empty title="We couldn’t find that page" description="The page may have moved or access may have changed." icon={AlertCircle}>
    <LinkButton to="/">Go to Stan Connect</LinkButton>
  </Empty>;
}

export function Feedback({ busy, error, success }: { busy?: boolean; error?: string; success?: string }) {
  return <>
    {busy && <p role="status" className="feedback pending"><LoaderCircle size={17} aria-hidden /> Working…</p>}
    {error && <p role="alert" className="feedback danger"><AlertCircle size={17} aria-hidden />{error}</p>}
    {success && <p role="status" className="feedback success"><Check size={17} aria-hidden />{success}</p>}
  </>;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{hint && <small>{hint}</small>}{children}</label>;
}

export function Toggle({ children, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { children: ReactNode }) {
  return <label className="toggle"><input {...props} type="checkbox" /><span>{children}</span></label>;
}

export function Chip({ children }: { children: ReactNode }) {
  return <span className="chip">{children}</span>;
}

export function Tags({ values }: { values: readonly string[] }) {
  return <div className="tags">{values.filter(Boolean).map(tag => <Chip key={tag}>{tag.replaceAll('_', ' ')}</Chip>)}</div>;
}

export function Avatar({ name, large = false }: { name: string; large?: boolean }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => word[0]?.toUpperCase()).join('');
  return <span className={`avatar${large ? ' large' : ''}`} aria-hidden>{initials || '·'}</span>;
}

export function SourceLink({ url, children, className }: { url: unknown; children?: ReactNode; className?: string }) {
  const { openExternal } = useRuntime();
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return null;
  let host: string;
  try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { return null; }
  return <a href={url} target="_blank" rel="noreferrer noopener" className={className ?? 'source-link'} onClick={openExternal ? event => {
    event.preventDefault();
    void openExternal(url).catch(() => { window.location.href = url; });
  } : undefined}>
    {children ?? host}<ArrowUpRight size={15} aria-hidden />
  </a>;
}

export function EvidenceChips({ evidence, sources = [] }: {
  evidence: readonly { evidenceId: string; quote: string }[];
  sources?: readonly { id: string; kind: string; sourceUrl: string | null }[];
}) {
  return <div className="sources">{evidence.map(({ evidenceId, quote }, index) => {
    const source = sources.find(item => item.id === evidenceId);
    const label = source?.kind === 'caption' ? 'Supplied caption' : source?.kind === 'transcript' ? 'Transcript excerpt' :
      evidenceId.startsWith('excerpt:') ? 'Supplied excerpt' : 'Profile evidence';
    return <details key={`${evidenceId}:${index}`} className="source-chip">
      <summary>{label} {evidence.length > 1 ? index + 1 : ''}</summary>
      <blockquote>{quote}</blockquote>
      <SourceLink url={source?.sourceUrl}>Creator’s source reference</SourceLink>
    </details>;
  })}</div>;
}

export function inputList(value: FormDataEntryValue | null, separator = ',') {
  return typeof value === 'string' ? [...new Set(value.split(separator).map(item => item.trim()).filter(Boolean))] : [];
}

export const stringValue = (form: FormData, key: string) => String(form.get(key) ?? '').trim();

