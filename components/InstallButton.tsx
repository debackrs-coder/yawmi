'use client';

import { useEffect, useState } from 'react';
import Icon from './Icon';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export default function InstallButton() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const standalone =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(display-mode: standalone)').matches;
    if (standalone) setInstalled(true);

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferred) {
      setMessage('افتح قائمة المتصفح واختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».');
      return;
    }
    await deferred.prompt();
    const choice = await deferred.userChoice;
    if (choice.outcome === 'accepted') {
      setInstalled(true);
      setDeferred(null);
    }
    setMessage(null);
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">
            {installed ? 'التطبيق مثبّت' : 'تثبيت يومي على جهازك'}
          </p>
          <p className="mt-0.5 text-xs muted">
            يعمل كتطبيق مستقل على Android وWindows ويعمل دون إنترنت.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => void install()}
          disabled={installed}
        >
          <Icon name="download" size={16} />
          {installed ? 'مثبّت' : 'تثبيت'}
        </button>
      </div>
      {message ? <p className="mt-2 text-[11px] text-amber-200">{message}</p> : null}
    </div>
  );
}
