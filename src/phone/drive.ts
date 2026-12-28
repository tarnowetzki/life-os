import { Trouble, type DriveFile, type Remote } from './round';

/** The "Life OS" folder in Google Drive, the same as `src-tauri/src/google.rs`. */
const TEST = import.meta.env.VITE_GOOGLE as string | undefined;
const TOKEN = TEST ? `${TEST}/token` : 'https://oauth2.googleapis.com/token';
const DRIVE = TEST ? `${TEST}/drive` : 'https://www.googleapis.com/drive/v3';
const UPLOAD = TEST ? `${TEST}/upload` : 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER = 'application/vnd.google-apps.folder';
const NAME = 'Life OS';

type Key = Record<string, string>;
interface Listed {
  id: string;
  name: string;
  md5Checksum?: string;
  mimeType?: string;
  parents?: string[];
}

/** Reads the code from the laptop. Null means it is some other code. */
export function readKey(text: string): Key | null {
  try {
    const { client_id, client_secret, refresh_token } = JSON.parse(text) as Key;
    if (![client_id, client_secret, refresh_token].every((v) => typeof v === 'string' && v)) return null;
    return { client_id, client_secret, refresh_token, grant_type: 'refresh_token' };
  } catch {
    return null;
  }
}

async function ask(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new Trouble('offline');
  }
}

export class Drive implements Remote {
  private access: { token: string; until: number } | null = null;
  /** How far this phone's clock is ahead of Google's, in milliseconds. */
  ahead = 0;

  constructor(private key: Key) {}

  private async token(): Promise<string> {
    if (this.access && this.access.until > Date.now()) return this.access.token;
    const answer = await ask(TOKEN, { method: 'POST', body: new URLSearchParams(this.key) });
    const date = Date.parse(answer.headers.get('date') ?? '');
    if (date) this.ahead = Date.now() - date;
    const body = await answer.json().catch(() => ({})) as { access_token?: string; expires_in?: number; error?: string };
    if (!answer.ok) throw body.error === 'invalid_grant' ? new Trouble('signin') : new Trouble('other', `Google answered: ${body.error ?? answer.status}`);
    if (!body.access_token) throw new Trouble('other', "Google's answer had no key in it.");
    this.access = { token: body.access_token, until: Date.now() + ((body.expires_in ?? 3600) - 120) * 1000 };
    return body.access_token;
  }

  private async send(url: string, init: RequestInit = {}): Promise<string> {
    const answer = await ask(url, { ...init, headers: { ...init.headers, authorization: `Bearer ${await this.token()}` } });
    const text = await answer.text().catch(() => { throw new Trouble('offline'); });
    if (answer.ok) return text;
    // The next try asks for a new key, and finds out whether the sign-in still counts.
    if (answer.status === 401) this.access = null;
    if (text.includes('storageQuotaExceeded')) throw new Trouble('full');
    let reason = `error ${answer.status}`;
    try { reason = (JSON.parse(text) as { error: { message: string } }).error.message; } catch { /* Not everything it says is JSON. */ }
    throw new Trouble('other', `Google Drive answered: ${reason}`);
  }
  private json = async <T>(url: string, init?: RequestInit) => JSON.parse(await this.send(url, init)) as T;

  async address(): Promise<string> {
    const about = await this.json<{ user?: { emailAddress?: string } }>(`${DRIVE}/about?fields=user(emailAddress)`);
    return about.user?.emailAddress ?? 'Your Google account';
  }

  /** Everything the app has made that is not in the bin, oldest first. */
  private async everything(): Promise<Listed[]> {
    const out: Listed[] = [];
    let page: string | undefined;
    do {
      const query = new URLSearchParams({ q: 'trashed = false', pageSize: '1000', orderBy: 'createdTime', fields: 'nextPageToken,files(id,name,md5Checksum,mimeType,parents)', ...(page ? { pageToken: page } : {}) });
      const body = await this.json<{ files?: Listed[]; nextPageToken?: string }>(`${DRIVE}/files?${query}`);
      out.push(...(body.files ?? []));
      page = body.nextPageToken;
    } while (page);
    return out;
  }
  /** The oldest folder counts, in case two devices made one at the same moment. */
  private folder = (files: Listed[]) => files.find((f) => f.mimeType === FOLDER && f.name === NAME)?.id;

  async list(): Promise<DriveFile[]> {
    const all = await this.everything();
    const folder = this.folder(all);
    return all.flatMap((f) => (folder && f.md5Checksum && f.parents?.includes(folder) ? [{ id: f.id, name: f.name, md5: f.md5Checksum }] : []));
  }

  get = (id: string) => this.send(`${DRIVE}/files/${id}?alt=media`);

  async put(id: string | null, name: string, body: string): Promise<DriveFile> {
    const fields = 'fields=id,name,md5Checksum';
    const type = { 'content-type': 'application/json' };
    let made: Listed;
    if (id) made = await this.json(`${UPLOAD}/${id}?uploadType=media&${fields}`, { method: 'PATCH', headers: type, body });
    else {
      const folder = this.folder(await this.everything())
        ?? (await this.json<Listed>(`${DRIVE}/files?fields=id`, { method: 'POST', headers: type, body: JSON.stringify({ name: NAME, mimeType: FOLDER }) })).id;
      const edge = crypto.randomUUID();
      const parts = `--${edge}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [folder] })}\r\n--${edge}\r\ncontent-type: application/json\r\n\r\n${body}\r\n--${edge}--`;
      made = await this.json(`${UPLOAD}?uploadType=multipart&${fields}`, { method: 'POST', headers: { 'content-type': `multipart/related; boundary=${edge}` }, body: parts });
    }
    if (!made.md5Checksum) throw new Trouble('other', "Google Drive's answer was not complete.");
    return { id: made.id, name: made.name, md5: made.md5Checksum };
  }
}
