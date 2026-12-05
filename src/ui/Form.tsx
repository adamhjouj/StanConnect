import type { ReactNode } from 'react';
import type { FieldProps, FormProps, InputProps, OptionProps, SelectProps, ToggleProps } from './primitives.types';

export function Form({ onSubmit, children, ...props }: FormProps) {
  return <form {...props} onSubmit={event => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    void onSubmit(new FormData(form), submitter?.getAttribute('value') ?? null, () => form.reset());
  }}>{children}</form>;
}

export function Field({ label, hint, children }: FieldProps) {
  return <label className="field"><span>{label}</span>{hint && <small>{hint}</small>}{children}</label>;
}

export function FieldGroup({ title, className, children }: { title: string; className?: string; children: ReactNode }) {
  return <fieldset className={className}><legend>{title}</legend>{children}</fieldset>;
}

export function Input({ rows, onValueChange, selectOnFocus, ...props }: InputProps) {
  if (rows) {
    const { type, inputMode, min, max, step, pattern, ...area } = props;
    return <textarea {...area} rows={rows} onChange={onValueChange && (event => onValueChange(event.target.value))} />;
  }
  return <input {...props} onFocus={selectOnFocus ? event => event.currentTarget.select() : undefined}
    onChange={onValueChange && (event => onValueChange(event.target.value))} />;
}

export function Select(props: SelectProps) { return <select {...props} />; }
export function Option(props: OptionProps) { return <option {...props} />; }

export function Toggle({ children, onValueChange, ...props }: ToggleProps) {
  return <label className="toggle"><input type="checkbox" {...props}
    onChange={onValueChange && (event => onValueChange(event.target.checked))} /><span>{children}</span></label>;
}

export function RadioOptions({ name, options }: { name: string; options: readonly OptionProps[] }) {
  return <>{options.map(({ value, children }) => <label className="toggle" key={value}>
    <input type="radio" name={name} value={value} required /><span>{children}</span>
  </label>)}</>;
}
