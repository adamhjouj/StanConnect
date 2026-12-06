import { Host, Picker } from '@expo/ui';
import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { Button } from 'heroui-native/button';
import { ControlField } from 'heroui-native/control-field';
import { Input as HeroInput } from 'heroui-native/input';
import { TextArea } from 'heroui-native/text-area';
import { Typography } from 'heroui-native/text';
import { Children, createContext, isValidElement, useContext, useId, useLayoutEffect, useState, type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { textChildren } from './Content.native';
import { buttonFeedback } from './nativeMotion';
import { showError } from './toast.native';
import type { FieldProps, FormProps, InputProps, OptionProps, SelectProps, ToggleProps } from './primitives.types';

type FormField = { name: string; value: string | null; error?: string };
type FormController = { fields: Map<string, FormField>; submit: (value: string | null) => void };
const FormContext = createContext<FormController | null>(null);
const FieldContext = createContext<{ label: string; hint?: string } | undefined>(undefined);

export function useSubmit() { return useContext(FormContext)?.submit; }

export function Form({ onSubmit, children, className }: FormProps) {
  const [fields] = useState(() => new Map<string, FormField>());
  const [revision, setRevision] = useState(0);
  function submit(submitter: string | null) {
    const entries = [...fields.values()];
    const invalid = entries.find(field => field.error);
    if (invalid) { showError(invalid.error ?? 'Check the form.'); return; }
    const values = new Map<string, string[]>();
    for (const { name, value } of entries) {
      if (value === null) continue;
      const list = values.get(name) ?? [];
      list.push(value);
      values.set(name, list);
    }
    void onSubmit({
      get: key => values.get(key)?.[0] ?? null,
      getAll: key => values.get(key) ?? [],
      has: key => values.has(key),
    }, submitter, () => setRevision(value => value + 1));
  }

  return <FormContext value={{ fields, submit }}>
    <View className={className === 'composer' ? 'gap-2' : 'gap-4'} key={revision}>
      {children}
    </View>
  </FormContext>;
}

function useFieldValue(name: string | undefined, value: string | null, error?: string) {
  const fields = useContext(FormContext)?.fields;
  const id = useId();
  useLayoutEffect(() => {
    if (!fields || name === undefined) return;
    fields.set(id, { name, value, error });
    return () => { fields.delete(id); };
  }, [fields, id, name, value, error]);
}

export function Field({ label, hint, children }: FieldProps) {
  return <FieldContext value={{ label, hint }}>
    <View className="gap-1.5"><Typography weight="medium">{label}</Typography>
      {hint && <Typography type="body-sm" color="muted">{hint}</Typography>}{children}</View>
  </FieldContext>;
}

export function FieldGroup({ title, children }: { title: string; className?: string; children: ReactNode }) {
  return <FieldContext value={{ label: title }}>
    <View className="gap-2"><Typography weight="semibold">{title}</Typography>{children}</View>
  </FieldContext>;
}

function inputError(value: string, label: string, { type, required, pattern, min, max }: InputProps) {
  if (!value) return required ? `${label} is required.` : undefined;
  if (pattern && !new RegExp(`^(?:${pattern})$`).test(value)) return `Check the format for ${label.toLowerCase()}.`;
  if (type === 'email' && !/^[^\s@]+@[^\s@]+$/.test(value)) return 'Enter a valid email address.';
  if (type === 'url') {
    try { new URL(value); } catch { return 'Enter a complete URL.'; }
  }
  if (type === 'date' && max !== undefined && value > String(max)) return `Choose an earlier date for ${label.toLowerCase()}.`;
  if (type === 'number') {
    const number = Number(value);
    if (!Number.isSafeInteger(number) || (min !== undefined && number < Number(min)) || (max !== undefined && number > Number(max))) {
      return `Enter a valid whole number for ${label.toLowerCase()}.`;
    }
  }
}

export function Input(props: InputProps) {
  const { name, type, rows, defaultValue, value, onValueChange, placeholder, autoComplete,
    inputMode, readOnly, selectOnFocus, maxLength, step, min, max } = props;
  const { label, hint } = useContext(FieldContext) ?? {};
  const [text, setText] = useState(String(defaultValue ?? ''));
  const current = value ?? text;
  useFieldValue(name, current, inputError(current, label ?? 'This field', props));
  function update(next: string) { setText(next); onValueChange?.(next); }

  if (type === 'date' || type === 'datetime-local') return <DateField label={label} value={current} onChange={update}
    dateOnly={type === 'date'} min={min} max={max} minuteInterval={step === 900 ? 15 : undefined} />;

  const keyboard = inputMode === 'numeric' || type === 'number' ? 'number-pad' : type === 'email' ? 'email-address' : type === 'url' ? 'url' : 'default';
  const literal = props.autoCapitalize === 'none' || keyboard !== 'default' || type === 'password';
  const nativeProps = { value: current, onChangeText: update, placeholder, autoComplete, maxLength, editable: !readOnly,
    selectTextOnFocus: selectOnFocus, accessibilityLabel: label, accessibilityHint: hint, keyboardType: keyboard,
    autoCapitalize: literal ? 'none' as const : 'sentences' as const, autoCorrect: !literal, secureTextEntry: type === 'password' } as const;
  return rows ? <TextArea {...nativeProps} variant="primary" className="focus:border-accent ios:focus:outline-transparent" numberOfLines={rows} />
    : <HeroInput {...nativeProps} variant="primary" className="focus:border-accent ios:focus:outline-transparent" />;
}

function wallDate(date: Date) {
  return new Date(date.valueOf() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function DateField({ label, value, onChange, dateOnly, min, max, minuteInterval }: {
  label?: string; value: string; onChange: (text: string) => void; dateOnly: boolean;
  min?: string | number; max?: string | number; minuteInterval?: 15;
}) {
  const [mode, setMode] = useState<'date' | 'time' | 'datetime' | null>(null);
  const [draft, setDraft] = useState<Date>();
  const ios = Platform.OS === 'ios';
  const date = draft ?? (value ? new Date(dateOnly ? `${value}T12:00` : value) : new Date());
  function complete(selected: Date) {
    if (minuteInterval) selected.setMinutes(Math.floor(selected.getMinutes() / minuteInterval) * minuteInterval, 0, 0);
    onChange(wallDate(selected).slice(0, dateOnly ? 10 : 16));
    setMode(null);
    setDraft(undefined);
  }
  function close() { setMode(null); setDraft(undefined); }
  const shown = value ? date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: dateOnly ? undefined : 'short' }) :
    dateOnly ? 'Choose date' : 'Choose date and time';
  return <View className="gap-2">
    <Button variant="secondary" animation={buttonFeedback} accessibilityLabel={`${label ?? 'Date'}, ${shown}`}
      onPress={() => mode ? close() : setMode(ios && !dateOnly ? 'datetime' : 'date')}><Button.Label>{shown}</Button.Label></Button>
    {mode && <DateTimePicker key={mode} mode={mode} value={date} display={ios ? 'compact' : 'default'}
      minimumDate={min === undefined ? undefined : new Date(`${min}T00:00`)}
      maximumDate={max === undefined ? undefined : new Date(`${max}T23:59`)}
      onDismiss={close} onValueChange={(_, selected) => {
        if (ios) setDraft(selected);
        else if (mode === 'date' && !dateOnly) { setDraft(selected); setMode('time'); }
        else complete(selected);
      }} />}
    {ios && mode && <Button animation={buttonFeedback} onPress={() => complete(date)}><Button.Label>Done</Button.Label></Button>}
  </View>;
}

export function Option(_props: OptionProps) { return null; }

export function Select({ name, defaultValue, required, children }: SelectProps) {
  const label = useContext(FieldContext)?.label;
  const options = Children.toArray(children).filter(isValidElement<OptionProps>).map(({ props }) => ({
    label: props.children, value: String(props.value ?? props.children),
  }));
  const [value, setValue] = useState(defaultValue === undefined ? undefined : String(defaultValue));
  const selected = options.find(item => item.value === value)?.value ?? options[0]?.value ?? '';
  useFieldValue(name, selected, required && !selected ? `${label ?? 'This field'} is required.` : undefined);
  return <Host matchContents={{ vertical: true }} ignoreSafeArea="all">
    <Picker accessibilityLabel={label} selectedValue={selected} onValueChange={setValue}>
      {options.map(option => <Picker.Item key={option.value} {...option} />)}
    </Picker>
  </Host>;
}

export function Toggle({ name, checked, defaultChecked = false, disabled, required, value = 'on', onValueChange, children }: ToggleProps) {
  const [internal, setInternal] = useState(defaultChecked);
  const selected = checked ?? internal;
  useFieldValue(disabled ? undefined : name, selected ? value : null, required && !selected
    ? typeof children === 'string' ? `Confirm “${children}” to continue.` : 'Confirm the required choice to continue.' : undefined);
  // A ControlField lays the box and its label out in a row. A bare Checkbox is only the 24pt box and would clip the label.
  return <ControlField isSelected={selected} isDisabled={disabled} className="min-h-11 py-2" accessibilityRole="checkbox"
    accessibilityState={{ checked: selected, disabled }} onSelectedChange={next => { setInternal(next); onValueChange?.(next); }}>
    <ControlField.Indicator variant="checkbox" />
    <View className="flex-1">{textChildren(children)}</View>
  </ControlField>;
}

export function RadioOptions({ name, options }: { name: string; options: readonly OptionProps[] }) {
  const label = useContext(FieldContext)?.label;
  const [value, setValue] = useState('');
  useFieldValue(name, value || null, value ? undefined : `${label ?? 'Choose an option'} is required.`);
  return <Host matchContents={{ vertical: true }} ignoreSafeArea="all">
    <Picker accessibilityLabel={label} selectedValue={value} onValueChange={setValue}>
      <Picker.Item label="Choose an answer" value="" />
      {options.map(option => <Picker.Item key={option.value} label={option.children} value={String(option.value)} />)}
    </Picker>
  </Host>;
}
