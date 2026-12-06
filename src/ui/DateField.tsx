import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { Button } from 'heroui-native/button';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { buttonFeedback } from './nativeMotion';

export type DateFieldProps = {
  label?: string; value: string; onChange: (text: string) => void; dateOnly: boolean;
  min?: string | number; max?: string | number; minuteInterval?: 15;
};

function wallDate(date: Date) {
  return new Date(date.valueOf() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function DateField({ label, value, onChange, dateOnly, min, max, minuteInterval }: DateFieldProps) {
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
