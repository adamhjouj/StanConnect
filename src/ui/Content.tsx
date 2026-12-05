import type { BlockProps, CopyProps, DisclosureProps, ExternalLinkProps } from './primitives.types';

export function Block({ as: Tag = 'div', ...props }: BlockProps) { return <Tag {...props} />; }
export function Copy({ as: Tag = 'p', ...props }: CopyProps) { return <Tag {...props} />; }

export function Disclosure({ title, children, ...props }: DisclosureProps) {
  return <details {...props}><summary>{title}</summary>{children}</details>;
}

export function ExternalLink(props: ExternalLinkProps) { return <a {...props} />; }
