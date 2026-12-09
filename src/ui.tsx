import React, { useEffect, useState } from 'react';

/* ---- tiny hash router ---- */
const listeners = new Set<() => void>();
function currentPath() {
    const h = typeof window === 'undefined' ? '' : window.location.hash.replace(/^#/, '');
    return h && h.startsWith('/') ? h : '/';
}
function notify() {
    listeners.forEach((l) => l());
}
if (typeof window !== 'undefined') {
    window.addEventListener('hashchange', notify);
}
function usePath() {
    const [path, setPath] = useState(currentPath);
    useEffect(() => {
        const l = () => setPath(currentPath());
        listeners.add(l);
        return () => {
            listeners.delete(l);
        };
    }, []);
    return path;
}

/* ---- persistence ---- */
export function useLocalState<T>(key: string, initial: T): [T, (v: T) => void, { ready: boolean; message?: string }] {
    const [value, setValue] = useState<T>(initial);
    const [ready, setReady] = useState(false);
    useEffect(() => {
        try {
            const raw = window.localStorage.getItem(key);
            if (raw) setValue(JSON.parse(raw) as T);
        } catch {
            /* ignore */
        }
        setReady(true);
    }, [key]);
    const set = (v: T) => {
        setValue(v);
        try {
            window.localStorage.setItem(key, JSON.stringify(v));
        } catch {
            /* ignore */
        }
    };
    return [value, set, { ready }];
}

/* ---- layout pieces ---- */
export function FileCard({ children }: { children: React.ReactNode; lang?: string; dir?: string }) {
    return <div className="rz-shell">{children}</div>;
}

export function Header({ title, fact, intro }: { title: string; fact?: string; intro?: string }) {
    return (
        <header className="file-header">
            <h1 className="file-title">{title}</h1>
            {fact ? <p className="file-fact">{fact}</p> : null}
            {intro ? <p className="file-intro">{intro}</p> : null}
        </header>
    );
}

export function Group({ label, heading, children }: { label?: string; heading: string; children?: React.ReactNode }) {
    return (
        <section className="file-group">
            {label ? <span className="file-group-label">{label}</span> : null}
            <h2 className="file-group-heading">{heading}</h2>
            {children}
        </section>
    );
}

export function Paragraph({ children }: { children: React.ReactNode }) {
    return <p className="file-p">{children}</p>;
}

export function Caption({ children }: { children: React.ReactNode }) {
    return <p className="file-caption">{children}</p>;
}

export function Callout({ title, tone, children }: { title?: string; tone?: string; children?: React.ReactNode }) {
    return (
        <div className="file-callout" data-tone={tone || 'note'}>
            {title ? <b className="file-callout-title">{title}</b> : null}
            <div>{children}</div>
        </div>
    );
}

export function Closing({ children }: { children: React.ReactNode }) {
    return <p className="file-closing">{children}</p>;
}

export function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
    return (
        <a className="file-text-link" href={href} target="_blank" rel="noreferrer">
            {children}
        </a>
    );
}

export function NavLink({ to, end, children }: { to: string; end?: boolean; children: React.ReactNode }) {
    const path = usePath();
    const active = end ? path === to : path === to || path.startsWith(to + '/');
    return (
        <a href={`#${to}`} aria-current={active ? 'page' : undefined} onClick={() => setTimeout(notify, 0)}>
            {children}
        </a>
    );
}

export function Routes({ children }: { children: React.ReactNode }) {
    const path = usePath();
    const items = React.Children.toArray(children) as React.ReactElement<any>[];
    const match = items.find((c) => c.props && c.props.path === path) || items.find((c) => c.props && c.props.path === '/');
    return <>{match ? match.props.element : null}</>;
}

export function Route({ element }: { path: string; element: React.ReactNode }) {
    return <>{element}</>;
}
