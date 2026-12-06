// On the web the browser's own HTTP cache keeps faces, so nothing is saved here.
export function savedAvatar(_key: string): string | null {
  return null;
}

export function saveAvatar(_key: string, _url: string) {}

export function dropAvatar(_key: string) {}
