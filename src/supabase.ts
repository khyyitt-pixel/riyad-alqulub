const URL = 'https://lrelzreyihacmltlemkm.supabase.co';
const KEY = 'sb_publishable_Xbnd8dUv-rCgIlHQUEc_ZA_nkfSzzRQ';

export type Session = { access_token: string; refresh_token: string; expires_at: number; email: string; user_id: string };

async function authPost(path: string, body: unknown) {
    const res = await fetch(`${URL}/auth/v1/${path}`, {
        method: 'POST',
        headers: { apikey: KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        const msg = data.msg || data.error_description || data.message || '';
        throw new Error(msg || 'auth failed');
    }
    return data;
}

function toSession(data: any, email: string): Session {
    return {
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expires_at: Date.now() + (Number(data.expires_in) || 3600) * 1000,
        email: data.user?.email || email,
        user_id: data.user?.id || '',
    };
}

export async function signUp(email: string, password: string): Promise<Session> {
    const data = await authPost('signup', { email, password });
    if (!data.access_token) throw new Error('الحساب اتعمل، بس محتاج تأكيد الإيميل.');
    return toSession(data, email);
}

export async function signIn(email: string, password: string): Promise<Session> {
    const data = await authPost('token?grant_type=password', { email, password });
    return toSession(data, email);
}

export async function ensureFresh(s: Session): Promise<Session> {
    if (s.expires_at - 60000 > Date.now()) return s;
    const data = await authPost('token?grant_type=refresh_token', { refresh_token: s.refresh_token });
    return toSession(data, s.email);
}

function headers(token: string) {
    return { apikey: KEY, Authorization: `Bearer ${token}` };
}

export async function loadDone(s: Session): Promise<{ items: string[]; session: Session }> {
    const fresh = await ensureFresh(s);
    const res = await fetch(`${URL}/rest/v1/progress?select=item_id`, { headers: headers(fresh.access_token) });
    if (!res.ok) throw new Error('load failed');
    const rows = (await res.json()) as { item_id: string }[];
    return { items: rows.map((r) => r.item_id), session: fresh };
}

export async function saveDone(s: Session, id: string, done: boolean): Promise<Session> {
    const fresh = await ensureFresh(s);
    if (done) {
        const res = await fetch(`${URL}/rest/v1/progress`, {
            method: 'POST',
            headers: { ...headers(fresh.access_token), 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
            body: JSON.stringify([{ item_id: id }]),
        });
        if (!res.ok) throw new Error('save failed');
    } else {
        const res = await fetch(`${URL}/rest/v1/progress?item_id=eq.${encodeURIComponent(id)}`, {
            method: 'DELETE',
            headers: headers(fresh.access_token),
        });
        if (!res.ok) throw new Error('save failed');
    }
    return fresh;
}

export async function rpc(name: string, body: unknown): Promise<any> {
    const res = await fetch(`${URL}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: { apikey: KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(text || 'rpc failed');
    try {
        return JSON.parse(text);
    } catch {
        return text;
    }
}

export function newSid(): string {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    return Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
}

export async function saveSid(sid: string, s: Session): Promise<void> {
    await rpc('sid_put', { p_sid: sid, p_refresh: s.refresh_token, p_user: s.user_id });
}

export async function loadSid(sid: string): Promise<Session> {
    const rt = await rpc('sid_get', { p_sid: sid });
    if (!rt || typeof rt !== 'string') throw new Error('invalid session');
    const data = await authPost('token?grant_type=refresh_token', { refresh_token: rt });
    return toSession(data, data.user?.email || '');
}

export async function dropSid(sid: string): Promise<void> {
    try {
        await rpc('sid_drop', { p_sid: sid });
    } catch {
        /* ignore */
    }
}
