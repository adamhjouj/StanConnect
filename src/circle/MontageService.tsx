import { Typography } from 'heroui-native/text';
import { StyleSheet, View } from 'react-native';
import type { Meet } from '../../web/lib/contracts/meet';
import { Copy } from '../ui/Content';
import { Field, Form, Input } from '../ui/Form';
import { Bone, Button, Feedback, Pending } from '../ui/Kit';
import { stringValue, useAction, useRead } from './runtime';

/** Advanced: cut your Montage Pitches on your own montage Worker (server/studio/worker on your Cloudflare account) instead of the shared one. */
export function MontageService() {
  const read = useRead<Meet>('/meet');
  const action = useAction();
  if (!read.data) return read.error ? <Copy className="muted">Couldn’t load your montage settings. Try again.</Copy> : <Pending style={styles.pending}>
    {/* The title, the line about who cuts your pitches, the two fields and the button. */}
    <Bone width={130} height={13} line={24} />
    <View><Bone width="94%" height={12} line={24} /><Bone width="70%" height={12} line={24} /></View>
    {[84, 60].map(width => <View key={width} style={styles.field}><Bone width={width} height={12} line={24} /><Bone height={48} radius={12} /></View>)}
    <Bone width={120} height={48} radius={24} />
  </Pending>;
  const host = read.data.montageHost;

  return <View className="gap-3">
    <Typography weight="semibold">Montage service</Typography>
    <Copy className="muted">{host ? `Your Montage Pitches are cut by your own Cloudflare Worker at ${host}.`
      : 'Your Montage Pitches are cut by Connectly’s Cloudflare Worker. Connect your own to change how they’re made.'}</Copy>
    <Form onSubmit={async values => {
      await action.mutate<Meet>('/meet/settings', 'PUT', { montage: { url: stringValue(values, 'url'), key: stringValue(values, 'key') } },
        'Connected. Your next pitch is cut there.');
    }}>
      <Field label="Worker URL" hint="The https address your montage Worker is deployed at.">
        <Input name="url" type="url" placeholder="https://montage.example.com" required maxLength={190} />
      </Field>
      <Field label="API key" hint="The MONTAGE_API_KEY secret on that Worker. It is stored on our server and never sent back to the app.">
        <Input name="key" type="password" required maxLength={200} />
      </Field>
      <Button type="submit" disabled={action.busy}>{host ? 'Replace' : 'Connect'}</Button>
    </Form>
    {host && <Button tone="ghost" disabled={action.busy}
      onClick={() => void action.mutate<Meet>('/meet/settings', 'PUT', { montage: null }, 'Back on Connectly’s Worker.')}>
      Use Connectly’s Worker
    </Button>}
    <Feedback {...action} />
  </View>;
}

const styles = StyleSheet.create({
  pending: { gap: 12 },
  field: { gap: 6 },
});
