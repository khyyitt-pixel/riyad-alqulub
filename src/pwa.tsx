import React, { useEffect, useState } from 'react';

type BIPEvent = Event & {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

function isStandalone() {
    if (typeof window === 'undefined') return false;
    const mm = (q: string) => (window.matchMedia ? window.matchMedia(q).matches : false);
    return mm('(display-mode: standalone)') || mm('(display-mode: minimal-ui)') || (window.navigator as any).standalone === true;
}

function isIOSSafari() {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    const iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && (navigator as any).maxTouchPoints > 1);
    const safari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA/.test(ua);
    return iOS && safari;
}

export function InstallApp() {
    const [deferred, setDeferred] = useState<BIPEvent | null>(null);
    const [installed, setInstalled] = useState(isStandalone());
    const [ios, setIos] = useState(false);
    const [steps, setSteps] = useState(false);

    useEffect(() => {
        setIos(isIOSSafari());
        const onPrompt = (e: Event) => {
            e.preventDefault();
            setDeferred(e as BIPEvent);
        };
        const onInstalled = () => {
            setInstalled(true);
            setDeferred(null);
            setSteps(false);
        };
        window.addEventListener('beforeinstallprompt', onPrompt);
        window.addEventListener('appinstalled', onInstalled);
        const mq = window.matchMedia ? window.matchMedia('(display-mode: standalone)') : null;
        const onMode = () => setInstalled(isStandalone());
        mq?.addEventListener?.('change', onMode);
        return () => {
            window.removeEventListener('beforeinstallprompt', onPrompt);
            window.removeEventListener('appinstalled', onInstalled);
            mq?.removeEventListener?.('change', onMode);
        };
    }, []);

    if (installed) return null;

    const handle = async () => {
        if (deferred) {
            await deferred.prompt();
            const choice = await deferred.userChoice;
            if (choice.outcome === 'accepted') setInstalled(true);
            setDeferred(null);
            return;
        }
        setSteps((v) => !v);
    };

    return (
        <div className="rz-install">
            <div className="rz-install-copy">
                <b>نزّل التطبيق</b>
                <span>
                    {ios
                        ? 'يتضاف على شاشة الفون ويتفتح زي أي تطبيق، من غير ما تدور على اللينك كل مرة.'
                        : 'يتثبت على اللاب أو الفون ويتفتح من على شاشة الجهاز زي أي تطبيق.'}
                </span>
            </div>
            <button type="button" className="rz-install-btn" onClick={handle}>
                {ios ? 'إضافة للشاشة الرئيسية' : 'نزّل التطبيق'}
            </button>
            {steps ? (
                <div className="rz-install-steps">
                    {ios ? (
                        <ol>
                            <li>دوس على زرار المشاركة في سفاري (المربع اللي فيه سهم لفوق).</li>
                            <li>اختار «إضافة إلى الشاشة الرئيسية».</li>
                            <li>دوس «إضافة» في أعلى الشاشة.</li>
                        </ol>
                    ) : (
                        <ol>
                            <li>دوس على الثلاث نقط (⋮) في المتصفح.</li>
                            <li>اختار «تثبيت التطبيق» أو «Install app».</li>
                            <li>أو دوس على أيقونة التثبيت اللي في شريط العنوان.</li>
                        </ol>
                    )}
                    <p>لو الزرار مش شغال عندك، التثبيت لسه مش متاح من المتصفح ده؛ جرّب كروم أو إيدج على الكمبيوتر، أو سفاري على الآيفون.</p>
                </div>
            ) : null}
        </div>
    );
}

export function registerServiceWorker() {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    });
}
