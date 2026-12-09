import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './style.css';
import { registerServiceWorker } from './pwa';

class Boundary extends React.Component<{ children: React.ReactNode }, { err: string }> {
    constructor(props: any) {
        super(props);
        this.state = { err: '' };
    }
    static getDerivedStateFromError(e: any) {
        return { err: String((e && (e.stack || e.message)) || e) };
    }
    render() {
        if (this.state.err) {
            return (
                <div dir="ltr" style={{ padding: 16, fontFamily: 'monospace', fontSize: 12, whiteSpace: 'pre-wrap', color: '#900' }}>
                    {this.state.err}
                </div>
            );
        }
        return this.props.children;
    }
}

registerServiceWorker();

createRoot(document.getElementById('root')!).render(
    <Boundary>
        <App />
    </Boundary>
);
