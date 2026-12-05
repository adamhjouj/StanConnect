import type { AriaRole, ReactNode } from 'react';

export type Content = {
  children?: ReactNode;
  className?: string;
  id?: string;
  role?: AriaRole;
  'aria-label'?: string;
  'aria-labelledby'?: string;
};

export type BlockProps = Content & { as?: 'div' | 'section' | 'ul' | 'li' | 'dl' | 'dd' };
export type CopyProps = Content & {
  as?: 'p' | 'h2' | 'h3' | 'small' | 'strong' | 'span' | 'dt' | 'code' | 'blockquote' | 'time';
  dateTime?: string;
};
export type DisclosureProps = Content & { title: ReactNode };
export type ExternalLinkProps = { href: string; className?: string; rel?: string; children: ReactNode };
export type FormValues = Pick<FormData, 'get' | 'getAll' | 'has'>;
export type SubmitForm = (values: FormValues, submitter: string | null, reset: () => void) => void | Promise<void>;
export type FormProps = { className?: string; children: ReactNode; onSubmit: SubmitForm };
export type FieldProps = { label: string; hint?: string; children: ReactNode };
export type InputProps = {
  name?: string;
  type?: 'text' | 'email' | 'number' | 'url' | 'password' | 'date' | 'datetime-local';
  rows?: number;
  value?: string;
  defaultValue?: string | number;
  placeholder?: string;
  autoComplete?: 'email' | 'name' | 'one-time-code';
  /** For handles and other text the keyboard must leave exactly as typed. */
  autoCapitalize?: 'none';
  inputMode?: 'numeric';
  readOnly?: boolean;
  selectOnFocus?: boolean;
  onValueChange?: (value: string) => void;
  min?: string | number;
  max?: string | number;
  step?: string | number;
  maxLength?: number;
  pattern?: string;
  required?: boolean;
};
export type SelectProps = { name: string; defaultValue?: string | number; required?: boolean; children: ReactNode };
export type OptionProps = { value?: string | number; children: string };
export type ToggleProps = {
  name?: string;
  value?: string;
  checked?: boolean;
  defaultChecked?: boolean;
  required?: boolean;
  disabled?: boolean;
  onValueChange?: (checked: boolean) => void;
  children: ReactNode;
};
