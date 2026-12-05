import { readFileSync } from 'node:fs';

export type Target = { chatId: string; peerId: string };
type Message = {
  id: string;
  chatID: string;
  senderID: string;
  text?: string;
  type?: string;
  isSender?: boolean;
  isDeleted?: boolean;
  isHidden?: boolean;
  linkedMessageID?: string;
  sendStatus?: { status?: string };
};
type Page = { items: Message[]; newestCursor: string | null; hasMore: boolean };
type Chat = {
  id: string;
  type: string;
  accountID: string;
  merge?: unknown;
  participants: { items: { id: string; isSelf?: boolean }[] };
};

export class BeeperError extends Error {
  readonly status: number;
  constructor(status: number) {
    super('Beeper could not complete the request.');
    this.status = status;
  }
}

export function tokenReader(env: Record<string, string | undefined>) {
  const token = env.BEEPER_ACCESS_TOKEN;
  const file = env.BEEPER_ACCESS_TOKEN_FILE;
  if (token) return () => token;
  if (!file) throw new Error('Set BEEPER_ACCESS_TOKEN or BEEPER_ACCESS_TOKEN_FILE.');
  return () => {
    const saved = JSON.parse(readFileSync(file, 'utf8')) as { access_token?: string };
    if (!saved.access_token) throw new Error('The Beeper token file needs an access_token.');
    return saved.access_token;
  };
}

export function beeperClient(target: Target, token: () => string, transport: typeof fetch = fetch) {
  const chatPath = '/v1/chats/' + encodeURIComponent(target.chatId);
  async function request<T>(path: string, body?: unknown): Promise<T> {
    const response = await transport('http://127.0.0.1:23373' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000), redirect: 'error',
    });
    if (!response.ok) throw new BeeperError(response.status);
    return response.json() as Promise<T>;
  }
  function messages(cursor?: string) {
    const query = cursor ? '?' + new URLSearchParams({ direction: 'after', cursor }) : '';
    return request<Page>(chatPath + '/messages' + query);
  }
  return {
    async check() {
      const chat = await request<Chat>(chatPath);
      if (chat.id !== target.chatId || chat.type !== 'single' || chat.merge ||
        !chat.participants.items.some(person => person.id === target.peerId && !person.isSelf)) {
        throw new Error('The configured chat and Stanley participant must match one direct conversation.');
      }
      const account = await request<{ bridge: { type: string }; status: string }>(
        '/v1/accounts/' + encodeURIComponent(chat.accountID),
      );
      if (account.bridge.type !== 'whatsapp' || account.status !== 'connected') {
        throw new Error('The WhatsApp bridge for the configured conversation must be connected.');
      }
    },
    messages,
    async send(text: string) {
      const result = await request<{ chatID: string; pendingMessageID: string }>(chatPath + '/messages', { text });
      if (result.chatID !== target.chatId || !result.pendingMessageID) throw new Error('Unconfirmed Beeper send.');
      return result.pendingMessageID;
    },
    sentMessage(pendingId: string) {
      return request<Message>(chatPath + '/messages/' + encodeURIComponent(pendingId));
    },
  };
}

export type Beeper = ReturnType<typeof beeperClient>;

export function readReply(message: Message, target: Target, marker: string, sentId: string | null) {
  if (message.chatID !== target.chatId || message.senderID !== target.peerId || message.isSender ||
    message.isDeleted || message.isHidden || message.type !== 'TEXT' || !message.text?.trim()) return;
  const text = message.text.replace(/<br\s*\/?\s*>/gi, '\n').trim();
  const lastLine = text.split('\n').at(-1)?.trim();
  if (lastLine?.toUpperCase() === marker) {
    return text.slice(0, -lastLine.length).trim() || undefined;
  }
  if (sentId && message.linkedMessageID === sentId) return text;
}
