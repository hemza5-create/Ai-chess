import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, ShieldCheck, X } from 'lucide-react';
import type { SupportedLanguage } from '../i18n/translations.ts';
import { getAppCheckStatus } from '../firebase/firebaseApp.ts';
import { createAttestedChallenge } from '../security/antiReverseGuard.ts';
import {
  API_ROUTES,
  buildApiUrl,
  getServerIdHeaders,
  safeParseJsonBody,
} from '../utils/networkAndServer.ts';

interface HumanVerificationGateProps {
  externalServerUrl?: string;
  externalServerId?: string;
  language: SupportedLanguage;
  onVerified: (attestation: { token: string; provider: string }) => void;
  onCancel: () => void;
}

type CaptchaProvider = 'turnstile' | 'recaptcha' | 'proof-fallback';

interface HumanConfigResponse {
  provider?: CaptchaProvider;
  siteKeyConfigured?: boolean;
  siteKey?: string;
}

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        opts: { sitekey: string; theme?: 'dark' | 'light'; callback: (token: string) => void; 'error-callback'?: () => void }
      ) => string;
      remove?: (widgetId: string) => void;
    };
    grecaptcha?: {
      ready: (cb: () => void) => void;
      render: (
        container: HTMLElement,
        opts: { sitekey: string; theme?: 'dark' | 'light'; callback: (token: string) => void }
      ) => number;
    };
  }
}

function loadExternalScriptOnce(src: string, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.getElementById(id) as HTMLScriptElement | null;
    if (existing) {
      if (existing.dataset.loaded === 'true') {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Script load error')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.id = id;
    script.src = src;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      script.dataset.loaded = 'true';
      resolve();
    };
    script.onerror = () => reject(new Error('Script load error'));
    document.head.appendChild(script);
  });
}

export const HumanVerificationGate: React.FC<HumanVerificationGateProps> = ({
  externalServerUrl,
  externalServerId,
  language,
  onVerified,
  onCancel,
}) => {
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [provider, setProvider] = useState<CaptchaProvider>('proof-fallback');
  const [siteKey, setSiteKey] = useState<string>('');
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const widgetContainerRef = useRef<HTMLDivElement | null>(null);
  const appCheckStatus = getAppCheckStatus();

  const isAr = language === 'ar';

  const submitServerHumanVerification = async (
    payload: Record<string, unknown>,
    resolvedProvider: CaptchaProvider
  ) => {
    setVerifying(true);
    setErrorMsg(null);
    const verifyUrl = buildApiUrl(API_ROUTES.humanAuthVerify, externalServerUrl);
    if (!verifyUrl) {
      onVerified({ token: 'local-interactive-proof', provider: resolvedProvider });
      setVerifying(false);
      return;
    }

    try {
      const res = await fetch(verifyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getServerIdHeaders(externalServerId),
        },
        body: JSON.stringify(payload),
      });
      const parsed = await safeParseJsonBody<{
        ok?: boolean;
        humanToken?: string;
        provider?: string;
        error?: string;
      }>(res);
      if (parsed.ok && parsed.data?.ok && parsed.data.humanToken) {
        onVerified({
          token: parsed.data.humanToken,
          provider: parsed.data.provider ?? resolvedProvider,
        });
        return;
      }
      setErrorMsg(
        parsed.error ||
          (isAr ? 'فشل التحقق الأمني. حاول مرة أخرى.' : 'Human verification failed. Please retry.')
      );
    } catch {
      setErrorMsg(
        isAr
          ? 'تعذر الاتصال بخادم التحقق حالياً.'
          : 'Could not reach verification server.'
      );
    } finally {
      setVerifying(false);
    }
  };

  useEffect(() => {
    let active = true;
    const configUrl = buildApiUrl(API_ROUTES.humanAuthConfig, externalServerUrl);

    const resolveFallbackClientSiteKey = (): { p: CaptchaProvider; key: string } => {
      const tsKey = ((import.meta.env?.VITE_TURNSTILE_SITE_KEY as string | undefined) ?? '').trim();
      if (tsKey) return { p: 'turnstile', key: tsKey };
      const rcKey = ((import.meta.env?.VITE_RECAPTCHA_SITE_KEY as string | undefined) ?? '').trim();
      if (rcKey) return { p: 'recaptcha', key: rcKey };
      return { p: 'proof-fallback', key: '' };
    };

    const load = async () => {
      try {
        if (!configUrl) {
          const fallback = resolveFallbackClientSiteKey();
          if (active) {
            setProvider(fallback.p);
            setSiteKey(fallback.key);
            setLoadingConfig(false);
          }
          return;
        }
        const res = await fetch(configUrl, {
          method: 'GET',
          cache: 'no-store',
          headers: getServerIdHeaders(externalServerId),
        });
        const parsed = await safeParseJsonBody<HumanConfigResponse>(res);
        if (!active) return;
        if (parsed.ok && parsed.data?.provider && parsed.data.siteKey) {
          setProvider(parsed.data.provider);
          setSiteKey(parsed.data.siteKey);
        } else {
          const fallback = resolveFallbackClientSiteKey();
          setProvider(fallback.p);
          setSiteKey(fallback.key);
        }
      } catch {
        if (!active) return;
        const fallback = resolveFallbackClientSiteKey();
        setProvider(fallback.p);
        setSiteKey(fallback.key);
      } finally {
        if (active) setLoadingConfig(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [externalServerId, externalServerUrl]);

  useEffect(() => {
    if (loadingConfig || !siteKey || !widgetContainerRef.current) return;
    let cancelled = false;
    let turnstileWidgetId: string | null = null;

    if (provider === 'turnstile') {
      void loadExternalScriptOnce(
        'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
        'cv-turnstile-script'
      )
        .then(() => {
          if (cancelled || !widgetContainerRef.current || !window.turnstile) return;
          widgetContainerRef.current.replaceChildren();
          turnstileWidgetId = window.turnstile.render(widgetContainerRef.current, {
            sitekey: siteKey,
            theme: 'dark',
            callback: (token: string) => {
              void submitServerHumanVerification(
                { provider: 'turnstile', captchaToken: token },
                'turnstile'
              );
            },
            'error-callback': () => {
              setErrorMsg(
                isAr ? 'تعذر تحميل تحدي Turnstile.' : 'Turnstile verification challenge error.'
              );
            },
          });
        })
        .catch(() => {
          if (!cancelled) {
            setProvider('proof-fallback');
          }
        });
    } else if (provider === 'recaptcha') {
      void loadExternalScriptOnce(
        'https://www.google.com/recaptcha/api.js?render=explicit',
        'cv-recaptcha-script'
      )
        .then(() => {
          if (cancelled || !widgetContainerRef.current || !window.grecaptcha) return;
          window.grecaptcha.ready(() => {
            if (cancelled || !widgetContainerRef.current || !window.grecaptcha) return;
            widgetContainerRef.current.replaceChildren();
            window.grecaptcha.render(widgetContainerRef.current, {
              sitekey: siteKey,
              theme: 'dark',
              callback: (token: string) => {
                void submitServerHumanVerification(
                  { provider: 'recaptcha', captchaToken: token },
                  'recaptcha'
                );
              },
            });
          });
        })
        .catch(() => {
          if (!cancelled) {
            setProvider('proof-fallback');
          }
        });
    }

    return () => {
      cancelled = true;
      if (turnstileWidgetId && window.turnstile?.remove) {
        try {
          window.turnstile.remove(turnstileWidgetId);
        } catch {
          // ignore
        }
      }
    };
  }, [loadingConfig, provider, siteKey]);

  const handleFallbackHumanProof = async () => {
    setVerifying(true);
    setErrorMsg(null);
    try {
      const challenge = await createAttestedChallenge();
      await submitServerHumanVerification(
        {
          provider: 'proof-fallback',
          nonce: challenge.nonce,
          timestamp: challenge.timestamp,
          clientPublicJwk: challenge.clientPublicJwk,
          clientProofB64Url: challenge.clientProofB64Url,
        },
        'proof-fallback'
      );
    } catch {
      setVerifying(false);
      setErrorMsg(
        isAr ? 'تعذر إنشاء إثبات التحقق الأمني.' : 'Failed to create client verification proof.'
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-2xl border border-slate-700/70 bg-[#111827] p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-cyan-500/15 border border-cyan-400/30 text-cyan-300">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-white">
                {isAr ? 'التحقق الأمني ضد الحسابات الوهمية' : 'Human & Anti-Bot Verification'}
              </h3>
              <p className="text-xs text-slate-400">
                {isAr
                  ? 'حماية تسجيل الدخول ومكافحة السبام الآلي'
                  : 'Protecting sign-in against automated account abuse'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close verification"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="text-xs rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2.5 text-slate-300 space-y-1">
          <div className="flex items-center justify-between">
            <span>{isAr ? 'بوابة التحقق:' : 'Verification Engine:'}</span>
            <span dir="ltr" className="font-mono text-cyan-300 font-semibold">
              {provider === 'turnstile'
                ? 'Cloudflare Turnstile'
                : provider === 'recaptcha'
                ? 'reCAPTCHA'
                : 'Ed25519 Anti-Bot PoP'}
            </span>
          </div>
        </div>

        {loadingConfig ? (
          <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-300">
            <Loader2 className="w-4 h-4 animate-spin text-cyan-300" />
            <span>{isAr ? 'جاري تجهيز بوابة التحقق...' : 'Loading verification challenge...'}</span>
          </div>
        ) : provider === 'turnstile' || provider === 'recaptcha' ? (
          <div className="flex flex-col items-center justify-center py-2 space-y-2">
            <div ref={widgetContainerRef} className="min-h-[68px] flex items-center justify-center" />
            {verifying && (
              <div className="flex items-center gap-1.5 text-xs text-cyan-300">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{isAr ? 'جاري التحقق مع الخادم...' : 'Verifying with server...'}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-slate-300 leading-relaxed">
              {isAr
                ? 'اضغط للتأكيد البشري وتوقيع طلب الدخول بمفتاح تشفير مؤقت لمنع المحاولات الآلية.'
                : 'Confirm you are human to issue a single-use cryptographic sign-in attestation.'}
            </p>
            <button
              type="button"
              disabled={verifying}
              onClick={() => void handleFallbackHumanProof()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 active:scale-[0.985] disabled:opacity-60 rounded-xl transition-all cursor-pointer"
            >
              {verifying ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              <span>
                {verifying
                  ? isAr
                    ? 'جاري التحقق...'
                    : 'Verifying...'
                  : isAr
                  ? 'أنا لست روبوتًا — متابعة'
                  : 'I am human — Continue'}
              </span>
            </button>
          </div>
        )}

        {errorMsg && (
          <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
            {errorMsg}
          </p>
        )}
      </div>
    </div>
  );
};
