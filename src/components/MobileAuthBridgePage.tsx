import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  GoogleAuthProvider,
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import { ArrowRight, CheckCircle2, Loader2, ShieldAlert, ShieldCheck } from 'lucide-react';
import {
  ANDROID_PACKAGE_ID,
  auth,
  buildGoogleOAuthProvider,
  parseFirebaseAuthError,
} from '../firebase/firebaseApp.ts';
import { useLanguage } from '../i18n/LanguageContext.tsx';
import {
  DEFAULT_EXTERNAL_SERVER_ID,
  getStoredExternalServerId,
} from '../utils/networkAndServer.ts';

export const MobileAuthBridgePage: React.FC = () => {
  const { language } = useLanguage();
  const isAr = language === 'ar';

  const { sessionId, token } = useMemo(() => {
    const params =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
    return {
      sessionId: (params.get('mobileAuthSession') || '').trim(),
      token: (params.get('token') || '').trim(),
    };
  }, []);

  const serverId = useMemo(
    () => getStoredExternalServerId() || DEFAULT_EXTERNAL_SERVER_ID,
    []
  );

  const [busy, setBusy] = useState(false);
  const [completedCallbackUri, setCompletedCallbackUri] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const finalizeWithTokens = useCallback(
    async (idToken: string | null | undefined, accessToken: string | null | undefined) => {
      if (!sessionId || !token) {
        throw new Error(
          isAr
            ? 'رابط جلسة المصادقة غير مكتمل. يُرجى المحاولة مجدداً من داخل التطبيق.'
            : 'Incomplete mobile auth session URL. Please retry from the app.'
        );
      }
      if (!idToken && !accessToken) {
        throw new Error(
          isAr
            ? 'لم يرجع حساب Google رمز اعتماد صالحاً. يُرجى المحاولة مرة أخرى.'
            : 'Google Sign-In did not return a valid OAuth token. Please try again.'
        );
      }
      const res = await fetch('/api/v2/auth/mobile-session/complete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-ChessVision-Server-Id': serverId,
        },
        body: JSON.stringify({
          sessionId,
          token,
          idToken: idToken || '',
          accessToken: accessToken || '',
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; error?: string; callbackUri?: string }
        | null;
      if (!res.ok || !data?.ok) {
        throw new Error(
          data?.error ||
            (isAr ? 'تعذر إرسال رمز الدخول إلى التطبيق.' : 'Failed to deliver sign-in token to the app.')
        );
      }
      await signOut(auth).catch(() => undefined);
      const fallbackDeepLink = `${ANDROID_PACKAGE_ID}://auth-complete?mobileAuthSession=${encodeURIComponent(
        sessionId
      )}`;
      const callbackUri = data.callbackUri || fallbackDeepLink;
      setCompletedCallbackUri(callbackUri);
      globalThis.setTimeout(() => {
        if (typeof window !== 'undefined') {
          window.location.href = callbackUri;
        }
      }, 250);
    },
    [isAr, serverId, sessionId, token]
  );

  useEffect(() => {
    if (!sessionId || !token) return;
    let active = true;
    setBusy(true);
    void getRedirectResult(auth)
      .then(async (result) => {
        if (!active || !result) return;
        const cred = GoogleAuthProvider.credentialFromResult(result);
        await finalizeWithTokens(cred?.idToken, cred?.accessToken);
      })
      .catch((err) => {
        if (!active) return;
        const parsed = parseFirebaseAuthError(err);
        setErrorMsg(parsed.message);
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [finalizeWithTokens, sessionId, token]);

  const handleStartGoogleSignIn = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      const provider = buildGoogleOAuthProvider();
      try {
        const result = await signInWithPopup(auth, provider);
        const cred = GoogleAuthProvider.credentialFromResult(result);
        await finalizeWithTokens(cred?.idToken, cred?.accessToken);
      } catch (err) {
        const code =
          err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
            ? (err as { code: string }).code
            : '';
        if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
          await signInWithRedirect(auth, provider);
          return;
        }
        throw err;
      }
    } catch (err) {
      const parsed = parseFirebaseAuthError(err);
      setErrorMsg(parsed.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="min-h-screen bg-[#0B0E14] text-slate-100 flex items-center justify-center p-4"
    >
      <div className="max-w-md w-full rounded-2xl border border-slate-700/80 bg-[#111827]/95 p-6 shadow-2xl space-y-5 text-center">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center">
          {completedCallbackUri ? (
            <CheckCircle2 className="w-6 h-6 text-emerald-400" />
          ) : (
            <ShieldCheck className="w-6 h-6 text-cyan-300" />
          )}
        </div>

        <div className="space-y-1.5">
          <h1 className="text-lg font-bold text-white">
            {isAr ? 'المصادقة الآمنة — رَصْد الشطرنج' : 'Secure Sign-In — AI Chess'}
          </h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            {completedCallbackUri
              ? isAr
                ? 'تم تأكيد دخولك بنجاح عبر النطاق المباشر. جارٍ إعادتك إلى تطبيق الأندرويد...'
                : 'Google sign-in verified on the live domain. Returning you to the Android app...'
              : isAr
              ? 'أكمل تسجيل الدخول بحساب Google عبر النطاق المباشر المعتمد، ثم سيتم إعادتك تلقائياً إلى التطبيق.'
              : 'Complete Google sign-in on the authorized live domain, and you will return automatically to the app.'}
          </p>
        </div>

        {!sessionId || !token ? (
          <div className="p-3 rounded-xl border border-rose-400/40 bg-rose-950/60 text-rose-200 text-xs flex items-start gap-2 text-start">
            <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
            <span>
              {isAr
                ? 'معرّف جلسة المصادقة غير صالح أو منتهٍ. أغلق هذه الصفحة وأعد الضغط على زر تسجيل الدخول من التطبيق.'
                : 'Invalid or missing auth session parameters. Close this page and tap Sign In again from the app.'}
            </span>
          </div>
        ) : completedCallbackUri ? (
          <a
            href={completedCallbackUri}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-xl transition-colors"
          >
            <span>{isAr ? 'العودة إلى التطبيق الآن' : 'Return to App Now'}</span>
            <ArrowRight className="w-4 h-4" />
          </a>
        ) : (
          <div className="space-y-3">
            {errorMsg && (
              <div className="p-3 rounded-xl border border-rose-400/40 bg-rose-950/60 text-rose-200 text-xs flex items-start gap-2 text-start">
                <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleStartGoogleSignIn()}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 text-sm font-bold text-slate-950 bg-white hover:bg-slate-100 active:scale-[0.985] disabled:opacity-60 rounded-xl transition-all shadow-sm cursor-pointer"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin text-slate-700" />
              ) : (
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46c-.28 1.49-1.12 2.75-2.39 3.6v2.99h3.87c2.26-2.08 3.58-5.15 3.58-8.8z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.87-2.99c-1.07.72-2.44 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.09C3.25 21.31 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.27 14.29c-.24-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.27C.46 8.23 0 10.06 0 12s.46 3.77 1.27 5.38l4-3.09z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0 7.31 0 3.25 2.69 1.27 6.62l4 3.09C6.22 6.86 8.87 4.75 12 4.75z"
                  />
                </svg>
              )}
              <span>{isAr ? 'المتابعة بحساب Google / Gmail' : 'Continue with Google / Gmail'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
