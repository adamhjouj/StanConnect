import type { DateFieldProps } from './DateField';
import { font, stan } from './theme';

export function DateField({ label, value, onChange, dateOnly, min, max, minuteInterval }: DateFieldProps) {
  return <input type={dateOnly ? 'date' : 'datetime-local'} value={value} aria-label={label}
    min={min} max={max} step={minuteInterval ? minuteInterval * 60 : undefined}
    onChange={event => onChange(event.currentTarget.value)}
    style={{ boxSizing: 'border-box', width: '100%', minHeight: 44, padding: '8px 14px',
      border: `1px solid ${stan.fieldLine}`, borderRadius: 12, backgroundColor: stan.surface,
      color: stan.ink, fontFamily: font.regular, fontSize: 16 }} />;
}
