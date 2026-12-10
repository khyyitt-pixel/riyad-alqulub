import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Callout, Caption, Closing, FileCard, Group, NavLink, Paragraph, Route, Routes, TextLink, useLocalState } from './ui';
import { months, type Day, type Month, type Training } from './content';
import * as sb from './supabase';
import { InstallApp } from './pwa';

const DAY_MS = 86400000;

function parseLocal(iso: string) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
}

function startOfToday(now = new Date()) {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function daysBetween(a: Date, b: Date) {
    return Math.round((b.getTime() - a.getTime()) / DAY_MS);
}

function activeMonth(now = new Date()): Month {
    const today = startOfToday(now).getTime();
    const live = months.find((m) => today >= parseLocal(m.start).getTime() && today <= parseLocal(m.end).getTime());
    if (live) return live;
    const upcoming = months.find((m) => parseLocal(m.start).getTime() > today);
    return upcoming || months[months.length - 1];
}

function dayNumber(month: Month, now = new Date()) {
    const total = month.days.length || 30;
    const diff = daysBetween(parseLocal(month.start), startOfToday(now));
    return Math.min(total, Math.max(1, diff + 1));
}

function hasStarted(month: Month, now = new Date()) {
    return startOfToday(now).getTime() >= parseLocal(month.start).getTime();
}

function monthLabel(month: Month, now = new Date()) {
    const t = startOfToday(now).getTime();
    if (t < parseLocal(month.start).getTime()) return fmtDate(month.start);
    if (t > parseLocal(month.end).getTime()) return 'خلص';
    return 'جاري';
}

function isUnlocked(month: Month, n: number, now = new Date()) {
    if (!hasStarted(month, now)) return n === 1;
    return n <= dayNumber(month, now);
}

function fmtDate(iso: string) {
    const d = parseLocal(iso);
    const names = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    return `${d.getDate()} ${names[d.getMonth()]} ${d.getFullYear()}`;
}

function fmtDateObj(d: Date) {
    const names = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    return `${d.getDate()} ${names[d.getMonth()]}`;
}

function trainingIds(days: Day[]) {
    const all: string[] = [];
    days.forEach((d) => d.trainings.forEach((t) => all.push(t.id)));
    return all;
}

function useStore() {
    const isSid = (x: any) => typeof x === 'string' && /^[0-9a-f]{16}$/.test(x);
    const [guestRaw, setGuestRaw, guestState] = useLocalState<string[]>('riyad.guest.v1', []);
    const guest = (guestRaw || []).filter((x) => typeof x === 'string' && !isSid(x));
    const storedSid = ((guestRaw || []).find((x) => isSid(x)) || '') as string;

    const [session, setSessionState] = useState<sb.Session | null>(null);
    const [done, setDone] = useState<string[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string>('');
    const [booted, setBooted] = useState(false);

    const ready = Boolean(guestState && guestState.ready);

    const writeMarker = useCallback(
        (newSid: string, ids: string[]) => {
            setGuestRaw([newSid, ...ids]);
        },
        [setGuestRaw]
    );

    const clearMarker = useCallback(
        (ids: string[]) => {
            setGuestRaw([...ids]);
        },
        [setGuestRaw]
    );

    // boot: restore the session from the stored key
    useEffect(() => {
        if (!ready || booted) return;
        let alive = true;
        (async () => {
            if (storedSid) {
                try {
                    const s = await sb.loadSid(storedSid);
                    if (!alive) return;
                    setSessionState(s);
                    try {
                        await sb.saveSid(storedSid, s);
                    } catch {
                        /* keep going */
                    }
                } catch {
                    if (alive) clearMarker(guest);
                }
            }
            if (alive) setBooted(true);
        })();
        return () => {
            alive = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ready]);

    // load progress for the current session (or the guest list)
    useEffect(() => {
        if (!booted) return;
        let alive = true;
        (async () => {
            if (!session) {
                setDone(guest);
                setLoading(false);
                return;
            }
            setLoading(true);
            try {
                const res = await sb.loadDone(session);
                if (!alive) return;
                const server = res.items;
                const toPush = guest.filter((id) => !server.includes(id));
                let s = res.session;
                for (const id of toPush) {
                    try {
                        s = await sb.saveDone(s, id, true);
                    } catch {
                        /* keep going */
                    }
                }
                if (toPush.length) clearMarker(guest.filter((id) => !toPush.includes(id)));
                if (s.access_token !== res.session.access_token) setSessionState(s);
                setDone(Array.from(new Set([...server, ...toPush])));
                setError('');
            } catch (e) {
                if (!alive) return;
                setError('مش عارفين نجيب تقدمك دلوقتي، جرّب تعمل ريفريش.');
                setDone(guest);
            } finally {
                if (alive) setLoading(false);
            }
        })();
        return () => {
            alive = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [booted, session ? session.access_token : null]);

    const toggle = useCallback(
        async (id: string) => {
            const isDone = done.includes(id);
            const next = isDone ? done.filter((x) => x !== id) : [...done, id];
            setDone(next);
            if (!session) {
                if (storedSid) writeMarker(storedSid, next);
                else clearMarker(next);
                return;
            }
            try {
                const s = await sb.saveDone(session, id, !isDone);
                if (s.access_token !== session.access_token) setSessionState(s);
            } catch {
                setDone(done);
                setError('الحفظ فشل، جرّب تاني.');
            }
        },
        [done, session, guest, storedSid, writeMarker, clearMarker]
    );

    const beginSession = useCallback((): string => {
        const fresh = sb.newSid();
        writeMarker(fresh, guest);
        return fresh;
    }, [guest, writeMarker]);

    const applySession = useCallback(async (s: sb.Session, sid?: string) => {
        setSessionState(s);
        const key = sid || sb.newSid();
        try {
            await sb.saveSid(key, s);
        } catch {
            setError('الحساب اتفتح، بس مش عارفين نحفظ جلستك.');
        }
    }, []);

    const signOut = useCallback(async () => {
        if (storedSid) await sb.dropSid(storedSid);
        setSessionState(null);
        clearMarker(guest);
    }, [storedSid, guest, clearMarker]);

    return {
        session,
        done,
        loading,
        error,
        toggle,
        signOut,
        setError,
        applySession,
        beginSession,
        ready,
    };
}

function Bar({ value, max }: { value: number; max: number }) {
    const pct = max > 0 ? Math.round((value / max) * 100) : 0;
    return (
        <div className="rz-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${pct}%` }} />
        </div>
    );
}

function Ring({ value, max, size = 84, label }: { value: number; max: number; size?: number; label: string }) {
    const pct = max > 0 ? Math.min(1, value / max) : 0;
    const stroke = 7;
    const r = (size - stroke) / 2;
    const c = 2 * Math.PI * r;
    const [on, setOn] = useState(false);
    useEffect(() => {
        const t = window.setTimeout(() => setOn(true), 120);
        return () => window.clearTimeout(t);
    }, []);
    return (
        <div
            className="rz-ring"
            style={{ width: size, height: size }}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={max}
            aria-valuenow={value}
            aria-valuetext={label}
        >
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
                <circle className="rz-ring-track" cx={size / 2} cy={size / 2} r={r} />
                <circle
                    className="rz-ring-bar"
                    cx={size / 2}
                    cy={size / 2}
                    r={r}
                    style={{ strokeDasharray: c, strokeDashoffset: on ? c * (1 - pct) : c }}
                />
            </svg>
            <span className="rz-ring-txt">{label}</span>
        </div>
    );
}

function TrainingCard({
    t,
    index,
    total,
    done,
    onToggle,
}: {
    t: Training;
    index: number;
    total: number;
    done: boolean;
    onToggle: () => void;
}) {
    return (
        <article className="rz-card" data-done={done ? 'true' : 'false'}>
            <div className="rz-card-head">
                <span className="rz-kind">{t.kind}</span>
                <span className="rz-count">{`تدريب ${index + 1} من ${total}`}</span>
            </div>
            <h3 className="rz-card-title">{t.title}</h3>
            {t.quote ? (
                <blockquote className="rz-quote">
                    {`«${t.quote}»`}
                    <cite>{t.ref ? `${t.who} — ${t.ref}` : t.who}</cite>
                </blockquote>
            ) : null}
            {t.why ? (
                <p className="rz-why">
                    <b>ليه؟ </b>
                    {t.why}
                    {t.whyRef ? <span className="rz-src">{` (${t.whyRef})`}</span> : null}
                </p>
            ) : null}
            <div className="rz-steps">
                <span className="rz-steps-label">المطلوب منك</span>
                <ol>
                    {t.action.map((a, i) => (
                        <li key={i}>{a}</li>
                    ))}
                </ol>
            </div>
            <p className="rz-marker">
                <b>علامة الإنجاز: </b>
                {t.marker}
            </p>
            <button type="button" className="rz-done" data-done={done ? 'true' : 'false'} onClick={onToggle}>
                {done ? 'تم التدريب ✓' : 'خلصت التدريب ده'}
            </button>
        </article>
    );
}

function DayBlock({ day, done, onToggle }: { day: Day; done: string[]; onToggle: (id: string) => void }) {
    const finished = day.trainings.filter((t) => done.includes(t.id)).length;
    return (
        <section className="rz-day">
            <div className="rz-day-head">
                <Ring value={finished} max={day.trainings.length} size={62} label={`${finished}/${day.trainings.length}`} />
                <div className="rz-day-meta">
                    <span className="rz-day-num">{`اليوم ${day.n}`}</span>
                    <h2 className="rz-day-theme">{day.theme}</h2>
                </div>
            </div>
            {day.trainings.map((t, i) => (
                <TrainingCard key={t.id} t={t} index={i} total={day.trainings.length} done={done.includes(t.id)} onToggle={() => onToggle(t.id)} />
            ))}
        </section>
    );
}

function AuthForm({
    onDone,
    onBegin,
    compact,
}: {
    onDone: (s: any, sid?: string) => void;
    onBegin: () => string;
    compact?: boolean;
}) {
    const [mode, setMode] = useState<'in' | 'up'>('up');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState('');

    const submit = async () => {
        setBusy(true);
        setErr('');
        const sid = onBegin();
        try {
            const s = mode === 'up' ? await sb.signUp(email.trim(), password) : await sb.signIn(email.trim(), password);
            onDone(s, sid);
        } catch (e: any) {
            const m = String(e?.message || '');
            if (m.toLowerCase().includes('already') || m.includes('registered')) setErr('الإيميل ده متسجل قبل كده، جرب تدخل.');
            else if (m.toLowerCase().includes('invalid') || m.includes('credentials')) setErr('الإيميل أو الباسورد غلط.');
            else if (m.toLowerCase().includes('password')) setErr('الباسورد لازم ٦ حروف على الأقل.');
            else setErr(m || 'حصلت مشكلة، جرب تاني.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className={compact ? 'rz-auth rz-auth-compact' : 'rz-auth'}>
            <div className="rz-tabs">
                <button type="button" data-active={mode === 'up' ? 'true' : 'false'} onClick={() => setMode('up')}>
                    حساب جديد
                </button>
                <button type="button" data-active={mode === 'in' ? 'true' : 'false'} onClick={() => setMode('in')}>
                    عندي حساب
                </button>
            </div>
            <label className="rz-field">
                <span>الإيميل</span>
                <input
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') submit();
                    }}
                    dir="ltr"
                />
            </label>
            <label className="rz-field">
                <span>الباسورد</span>
                <input
                    type="password"
                    autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') submit();
                    }}
                    dir="ltr"
                />
            </label>
            {err ? <p className="rz-error">{err}</p> : null}
            <button type="button" className="rz-primary" disabled={busy} onClick={submit}>
                {busy ? 'لحظة…' : mode === 'up' ? 'اعمل الحساب' : 'دخول'}
            </button>
            <p className="rz-fine">مجاني بالكامل. مفيش إيميل تأكيد، الحساب بيفتح على طول.</p>
        </div>
    );
}

function MonthStrip({ month, onPick }: { month: Month; onPick: (key: string) => void }) {
    const now = new Date();
    return (
        <div className="rz-months">
            {months.map((m) => (
                <button key={m.key} type="button" data-active={m.key === month.key ? 'true' : 'false'} onClick={() => onPick(m.key)}>
                    <span className="rz-month-name">{m.name}</span>
                    <span className="rz-month-sub">{monthLabel(m, now)}</span>
                </button>
            ))}
        </div>
    );
}

function TodayScreen({
    store,
    monthKey,
    setMonthKey,
}: {
    store: ReturnType<typeof useStore>;
    monthKey: string;
    setMonthKey: (key: string) => void;
}) {
    const now = new Date();
    const month = months.find((m) => m.key === monthKey) || activeMonth(now);
    const started = hasStarted(month, now);
    const n = dayNumber(month, now);
    const day = month.days[n - 1];
    const monthDone = month.days.filter((d) => d.trainings.length > 0 && d.trainings.every((t) => store.done.includes(t.id))).length;
    const todayFinished = day ? day.trainings.filter((t) => store.done.includes(t.id)).length : 0;

    return (
        <>
            <InstallApp />
            <MonthStrip month={month} onPick={setMonthKey} />

            {!store.session ? (
                <div className="rz-guest">
                    <p>تقدّمك محفوظ على الجهاز ده بس. اعمل حساب مجاني يتحفظ على كل أجهزتك ومش يضيع.</p>
                    <NavLink to="/account">اعمل حساب</NavLink>
                </div>
            ) : null}

            {store.error ? <Callout title="ملاحظة" tone="note">{store.error}</Callout> : null}

            {!started ? (
                <Callout title="لسه بدري" tone="note">
                    {`${month.name} يبدأ ${fmtDate(month.start)}. التدريب الأول مفتوح للتجربة، وباقي الأيام بتتفتح يوم بيوم.`}
                </Callout>
            ) : null}

            {!day ? (
                <Group label={month.name} heading="التدريبات لسه بتتكتب">
                    <Paragraph>
                        {`أيام ${month.name} هتتفتح يوم بيوم من ${fmtDate(month.start)}. تدريبات رجب جاهزة من أول يوم.`}
                    </Paragraph>
                </Group>
            ) : (
                <>
                    <div className="rz-overview">
                        <div className="rz-ov-ring">
                            <Ring value={todayFinished} max={day.trainings.length} size={92} label={`${todayFinished}/${day.trainings.length}`} />
                            <span className="rz-ov-ring-cap">تدريب النهاردة</span>
                        </div>
                        <div className="rz-ov-side">
                            <div className="rz-ov-row">
                                <span>{`أيام كاملة في ${month.name}`}</span>
                                <b>{`${monthDone} من ${month.days.length || 30}`}</b>
                            </div>
                            <Bar value={monthDone} max={month.days.length || 30} />
                        </div>
                    </div>
                    <DayBlock day={day} done={store.done} onToggle={store.toggle} />
                    <Group label={month.name} heading="المسار كامل">
                        <Paragraph>
                            <NavLink to="/path">{`شوف التلاتين يوم بتوع ${month.name}`}</NavLink>
                        </Paragraph>
                    </Group>
                </>
            )}
        </>
    );
}

function PathScreen({
    store,
    monthKey,
    setMonthKey,
}: {
    store: ReturnType<typeof useStore>;
    monthKey: string;
    setMonthKey: (key: string) => void;
}) {
    const now = new Date();
    const month = months.find((m) => m.key === monthKey) || activeMonth(now);
    const started = hasStarted(month, now);
    const [open, setOpen] = useState<number | null>(() => dayNumber(month, now));

    return (
        <>
            <MonthStrip month={month} onPick={setMonthKey} />
            <Group label={month.name} heading={`مسار ${month.name}`}>
                <Paragraph>
                    {`${fmtDate(month.start)} — ${fmtDate(month.end)}. كل يوم بيتفتح في يومه، والتدريبات بتزيد عمقًا كل ما تتقدم.`}
                </Paragraph>
            </Group>
            {!started ? (
                <Callout title="لسه بدري" tone="note">
                    {`${month.name} يبدأ ${fmtDate(month.start)}. التدريب الأول مفتوح للتجربة، وباقي الأيام بتتفتح يوم بيوم.`}
                </Callout>
            ) : null}
            <ul className="rz-path">
                {month.days.map((d) => {
                    const unlocked = isUnlocked(month, d.n, now);
                    const finished = d.trainings.filter((t) => store.done.includes(t.id)).length;
                    const all = d.trainings.length;
                    return (
                        <li key={d.n}>
                            <button
                                type="button"
                                className="rz-path-row"
                                data-locked={unlocked ? 'false' : 'true'}
                                onClick={() => unlocked && setOpen(open === d.n ? null : d.n)}
                            >
                                <span className="rz-path-num">{d.n}</span>
                                <span className="rz-path-meta">
                                    <span className="rz-path-theme">{d.theme}</span>
                                    <span className="rz-path-sub">
                                        {unlocked
                                            ? `${finished} من ${all} تدريب`
                                            : fmtDateObj(new Date(parseLocal(month.start).getTime() + (d.n - 1) * DAY_MS))}
                                    </span>
                                </span>
                                <span className="rz-path-state">{unlocked && finished === all ? '✓' : ''}</span>
                            </button>
                            {open === d.n && unlocked ? <DayBlock day={d} done={store.done} onToggle={store.toggle} /> : null}
                        </li>
                    );
                })}
            </ul>
            {month.days.length < 30 ? (
                <Caption>{`فاضل ${30 - month.days.length} يوم في ${month.name}، بيتكتبوا قبل معادهم.`}</Caption>
            ) : null}
        </>
    );
}

function AccountScreen({ store }: { store: ReturnType<typeof useStore> }) {
    const now = new Date();
    const month = activeMonth(now);
    const allIds = useMemo(() => months.flatMap((m) => trainingIds(m.days)), []);
    const doneCount = allIds.filter((id) => store.done.includes(id)).length;
    const completeDays = month.days.filter((d) => d.trainings.length > 0 && d.trainings.every((t) => store.done.includes(t.id))).length;

    let streak = 0;
    for (let i = dayNumber(month, now); i >= 1; i--) {
        const d = month.days[i - 1];
        if (!d) break;
        const complete = d.trainings.length > 0 && d.trainings.every((t) => store.done.includes(t.id));
        if (complete) streak += 1;
        else if (i !== dayNumber(month, now)) break;
    }

    if (!store.session) {
        return (
            <>
                <Group label="الحساب" heading="تقدّمك يتحفظ فين؟">
                    <Paragraph>
                        من غير حساب، التقدم بيتحفظ على الجهاز ده بس، ولو مسحت بيانات المتصفح بيروح. الحساب مجاني، وبيخلي تقدمك معاك على أي جهاز.
                    </Paragraph>
                </Group>
                <AuthForm onDone={store.applySession} onBegin={store.beginSession} />
            </>
        );
    }

    return (
        <>
            <Group label="الحساب" heading={store.session.email}>
                <Paragraph>{`التدريبات اللي خلصتها: ${doneCount}. أيام كاملة في ${month.name}: ${completeDays}. أطول سلسلة متصلة: ${streak} يوم.`}</Paragraph>
                <button type="button" className="rz-secondary" onClick={store.signOut}>
                    خروج
                </button>
            </Group>
        </>
    );
}

export function App() {
    const store = useStore();
    const [monthKey, setMonthKey] = useState<string>(() => activeMonth().key);

    return (
        <FileCard lang="ar" dir="rtl">
            <div className="rz-top">
                <div className="rz-brand">
                    <span className="rz-logo">رياض القلوب</span>
                    <span className="rz-tag">تدريب يومي في الأشهر الحرم</span>
                </div>
                <span className="rz-account">
                    <NavLink to="/account">{store.session ? 'حسابي' : 'دخول'}</NavLink>
                </span>
            </div>
            <nav className="rz-nav" aria-label="أقسام المنصة">
                <NavLink to="/" end>
                    النهاردة
                </NavLink>
                <NavLink to="/path">المسار</NavLink>
                <NavLink to="/account">الحساب</NavLink>
            </nav>
            <div className="rz-body">
                <Routes>
                    <Route path="/" element={<TodayScreen store={store} monthKey={monthKey} setMonthKey={setMonthKey} />} />
                    <Route path="/path" element={<PathScreen store={store} monthKey={monthKey} setMonthKey={setMonthKey} />} />
                    <Route path="/account" element={<AccountScreen store={store} />} />
                </Routes>
            </div>
            <Closing>
                التدريبات اللي من كلام السلف مكتوب تحت كل قول مصدره (الكتاب اللي اتنقل عنه). والتدريبات العلمية مكتوب جنبها المرجع اللي اتبنت عليه. راجعنا المحتوى في ٩ ديسمبر ٢٠٢٦.
            </Closing>
        </FileCard>
    );
}
