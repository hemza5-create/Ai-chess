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

interface HvCopy {
  verifyFailed: string;
  serverUnreachable: string;
  turnstileError: string;
  proofFailed: string;
  title: string;
  subtitle: string;
  engineLabel: string;
  loadingChallenge: string;
  verifyingServer: string;
  fallbackDesc: string;
  verifyingBtn: string;
  continueBtn: string;
}

const HV_COPY: Record<SupportedLanguage, HvCopy> = {
  ar: {
    verifyFailed: 'فشل التحقق الأمني. حاول مرة أخرى.',
    serverUnreachable: 'تعذر الاتصال بخادم التحقق حالياً.',
    turnstileError: 'تعذر تحميل تحدي Turnstile.',
    proofFailed: 'تعذر إنشاء إثبات التحقق الأمني.',
    title: 'التحقق الأمني ضد الحسابات الوهمية',
    subtitle: 'حماية تسجيل الدخول ومكافحة السبام الآلي',
    engineLabel: 'بوابة التحقق:',
    loadingChallenge: 'جاري تجهيز بوابة التحقق...',
    verifyingServer: 'جاري التحقق مع الخادم...',
    fallbackDesc: 'اضغط للتأكيد البشري وتوقيع طلب الدخول بمفتاح تشفير مؤقت لمنع المحاولات الآلية.',
    verifyingBtn: 'جاري التحقق...',
    continueBtn: 'أنا لست روبوتًا — متابعة',
  },
  en: {
    verifyFailed: 'Human verification failed. Please retry.',
    serverUnreachable: 'Could not reach verification server.',
    turnstileError: 'Turnstile verification challenge error.',
    proofFailed: 'Failed to create client verification proof.',
    title: 'Human & Anti-Bot Verification',
    subtitle: 'Protecting sign-in against automated account abuse',
    engineLabel: 'Verification Engine:',
    loadingChallenge: 'Loading verification challenge...',
    verifyingServer: 'Verifying with server...',
    fallbackDesc: 'Confirm you are human to issue a single-use cryptographic sign-in attestation.',
    verifyingBtn: 'Verifying...',
    continueBtn: 'I am human — Continue',
  },
  fr: {
    verifyFailed: 'La vérification humaine a échoué. Réessayez.',
    serverUnreachable: 'Serveur de vérification inaccessible.',
    turnstileError: 'Erreur de chargement du défi Turnstile.',
    proofFailed: 'Échec de création de la preuve cryptographique.',
    title: 'Vérification humaine anti-robots',
    subtitle: 'Protection de la connexion contre les abus automatisés',
    engineLabel: 'Moteur de vérification :',
    loadingChallenge: 'Chargement du défi...',
    verifyingServer: 'Vérification auprès du serveur...',
    fallbackDesc: 'Confirmez que vous êtes humain pour émettre une attestation cryptographique unique.',
    verifyingBtn: 'Vérification...',
    continueBtn: 'Je suis humain — Continuer',
  },
  ru: {
    verifyFailed: 'Ошибка проверки. Повторите попытку.',
    serverUnreachable: 'Сервер проверки недоступен.',
    turnstileError: 'Ошибка загрузки проверки Turnstile.',
    proofFailed: 'Не удалось создать подтверждение.',
    title: 'Защита от ботов',
    subtitle: 'Защита входа от автоматических злоупотреблений',
    engineLabel: 'Система проверки:',
    loadingChallenge: 'Загрузка проверки...',
    verifyingServer: 'Проверка на сервере...',
    fallbackDesc: 'Подтвердите, что вы человек, чтобы выдать одноразовую подпись входа.',
    verifyingBtn: 'Проверка...',
    continueBtn: 'Я не робот — Продолжить',
  },
  zh: {
    verifyFailed: '人机验证失败，请重试。',
    serverUnreachable: '无法连接到验证服务器。',
    turnstileError: 'Turnstile 验证加载失败。',
    proofFailed: '无法生成客户端验证凭据。',
    title: '人机安全验证',
    subtitle: '保护登录免受自动化恶意请求攻击',
    engineLabel: '验证引擎:',
    loadingChallenge: '正在加载验证...',
    verifyingServer: '正在与服务器验证...',
    fallbackDesc: '确认您是真人以签发一次性加密登录证明。',
    verifyingBtn: '验证中...',
    continueBtn: '我不是机器人 — 继续',
  },
  pt: {
    verifyFailed: 'A verificação humana falhou. Tente novamente.',
    serverUnreachable: 'Não foi possível conectar ao servidor de verificação.',
    turnstileError: 'Erro no desafio de verificação Turnstile.',
    proofFailed: 'Falha ao criar prova criptográfica local.',
    title: 'Verificação Humana Anti-Bot',
    subtitle: 'Protegendo o login contra abusos automatizados',
    engineLabel: 'Motor de Verificação:',
    loadingChallenge: 'Carregando desafio de verificação...',
    verifyingServer: 'Verificando com o servidor...',
    fallbackDesc: 'Confirme que você é humano para emitir um atestado criptográfico de uso único.',
    verifyingBtn: 'Verificando...',
    continueBtn: 'Sou humano — Continuar',
  },
  hi: {
    verifyFailed: 'मानव सत्यापन विफल रहा। कृपया पुनः प्रयास करें।',
    serverUnreachable: 'सत्यापन सर्वर तक पहुँचा नहीं जा सका।',
    turnstileError: 'Turnstile सत्यापन चुनौती त्रुटि।',
    proofFailed: 'क्लाइंट सत्यापन प्रमाण बनाने में विफल।',
    title: 'मानव और एंटी-बॉट सत्यापन',
    subtitle: 'स्वचालित खाता दुरुपयोग से साइन-इन की सुरक्षा',
    engineLabel: 'सत्यापन इंजन:',
    loadingChallenge: 'सत्यापन चुनौती लोड हो रही है...',
    verifyingServer: 'सर्वर से सत्यापन हो रहा है...',
    fallbackDesc: 'एकल-उपयोग क्रिप्टोग्राफ़िक साइन-इन प्रमाण जारी करने के लिए पुष्टि करें कि आप मानव हैं।',
    verifyingBtn: 'सत्यापित हो रहा है...',
    continueBtn: 'मैं मानव हूँ — जारी रखें',
  },
  id: {
    verifyFailed: 'Verifikasi manusia gagal. Silakan coba lagi.',
    serverUnreachable: 'Tidak dapat menghubungi server verifikasi.',
    turnstileError: 'Kesalahan tantangan verifikasi Turnstile.',
    proofFailed: 'Gagal membuat bukti verifikasi klien.',
    title: 'Verifikasi Manusia & Anti-Bot',
    subtitle: 'Melindungi proses masuk dari penyalahgunaan otomatis',
    engineLabel: 'Mesin Verifikasi:',
    loadingChallenge: 'Memuat tantangan verifikasi...',
    verifyingServer: 'Memverifikasi dengan server...',
    fallbackDesc: 'Konfirmasikan bahwa Anda manusia untuk menerbitkan pengesahan kriptografi sekali pakai.',
    verifyingBtn: 'Memverifikasi...',
    continueBtn: 'Saya manusia — Lanjutkan',
  },
  es: {
    verifyFailed: 'La verificación humana falló. Inténtalo de nuevo.',
    serverUnreachable: 'No se pudo conectar con el servidor de verificación.',
    turnstileError: 'Error en el desafío Turnstile.',
    proofFailed: 'No se pudo crear la prueba de verificación.',
    title: 'Verificación Humana Anti-Bot',
    subtitle: 'Protegiendo el inicio de sesión contra abusos automatizados',
    engineLabel: 'Motor de Verificación:',
    loadingChallenge: 'Cargando desafío...',
    verifyingServer: 'Verificando con el servidor...',
    fallbackDesc: 'Confirma que eres humano para emitir una atestación criptográfica de un solo uso.',
    verifyingBtn: 'Verificando...',
    continueBtn: 'Soy humano — Continuar',
  },
  tr: {
    verifyFailed: 'İnsan doğrulaması başarısız oldu. Lütfen tekrar deneyin.',
    serverUnreachable: 'Doğrulama sunucusuna ulaşılamadı.',
    turnstileError: 'Turnstile doğrulama hatası.',
    proofFailed: 'İstemci doğrulama kanıtı oluşturulamadı.',
    title: 'İnsan ve Anti-Bot Doğrulaması',
    subtitle: 'Girişi otomatik hesap suistimallerine karşı korur',
    engineLabel: 'Doğrulama Motoru:',
    loadingChallenge: 'Doğrulama yükleniyor...',
    verifyingServer: 'Sunucu ile doğrulanıyor...',
    fallbackDesc: 'Tek kullanımlık kriptografik giriş doğrulaması oluşturmak için insan olduğunuzu onaylayın.',
    verifyingBtn: 'Doğrulanıyor...',
    continueBtn: 'Robot değilim — Devam et',
  },
  de: {
    verifyFailed: 'Menschliche Überprüfung fehlgeschlagen. Bitte erneut versuchen.',
    serverUnreachable: 'Verifizierungsserver nicht erreichbar.',
    turnstileError: 'Turnstile-Überprüfungsfehler.',
    proofFailed: 'Client-Nachweis konnte nicht erstellt werden.',
    title: 'Menschliche & Anti-Bot-Prüfung',
    subtitle: 'Schützt die Anmeldung vor automatisiertem Missbrauch',
    engineLabel: 'Prüf-Engine:',
    loadingChallenge: 'Prüfung wird geladen...',
    verifyingServer: 'Wird vom Server geprüft...',
    fallbackDesc: 'Bestätige, dass du ein Mensch bist, um eine einmalige kryptografische Anmeldung zu signieren.',
    verifyingBtn: 'Wird geprüft...',
    continueBtn: 'Ich bin ein Mensch — Weiter',
  },
  it: {
    verifyFailed: 'Verifica umana non riuscita. Riprova.',
    serverUnreachable: 'Impossibile raggiungere il server di verifica.',
    turnstileError: 'Errore nella sfida Turnstile.',
    proofFailed: 'Impossibile creare la prova crittografica.',
    title: 'Verifica Umana e Anti-Bot',
    subtitle: 'Protezione dell’accesso da abusi automatizzati',
    engineLabel: 'Motore di Verifica:',
    loadingChallenge: 'Caricamento sfida...',
    verifyingServer: 'Verifica con il server...',
    fallbackDesc: 'Conferma di essere umano per emettere un’attestazione crittografica monouso.',
    verifyingBtn: 'Verifica in corso...',
    continueBtn: 'Sono umano — Continua',
  },
  fa: {
    verifyFailed: 'تأیید امنیتی ناموفق بود. لطفاً دوباره تلاش کنید.',
    serverUnreachable: 'ارتباط با سرور تأیید در حال حاضر برقرار نشد.',
    turnstileError: 'خطا در بارگذاری چالش Turnstile.',
    proofFailed: 'امکان ایجاد گواهی تأیید امنیتی وجود ندارد.',
    title: 'تأیید انسانی و ضد ربات',
    subtitle: 'محافظت از ورود در برابر حساب‌های خودکار و هرزنامه',
    engineLabel: 'سامانه تأیید:',
    loadingChallenge: 'در حال آماده‌سازی چالش تأیید...',
    verifyingServer: 'در حال تأیید با سرور...',
    fallbackDesc: 'برای جلوگیری از تلاش‌های خودکار، انسانی بودن خود را با امضای رمزنگاری موقت تأیید کنید.',
    verifyingBtn: 'در حال تأیید...',
    continueBtn: 'من ربات نیستم — ادامه',
  },
};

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

  const copy = HV_COPY[language] ?? HV_COPY.en;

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
      setErrorMsg(parsed.error || copy.verifyFailed);
    } catch {
      setErrorMsg(copy.serverUnreachable);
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
              setErrorMsg(copy.turnstileError);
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
      setErrorMsg(copy.proofFailed);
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
                {copy.title}
              </h3>
              <p className="text-xs text-slate-400">
                {copy.subtitle}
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
            <span>{copy.engineLabel}</span>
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
            <span>{copy.loadingChallenge}</span>
          </div>
        ) : provider === 'turnstile' || provider === 'recaptcha' ? (
          <div className="flex flex-col items-center justify-center py-2 space-y-2">
            <div ref={widgetContainerRef} className="min-h-[68px] flex items-center justify-center" />
            {verifying && (
              <div className="flex items-center gap-1.5 text-xs text-cyan-300">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{copy.verifyingServer}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-slate-300 leading-relaxed">
              {copy.fallbackDesc}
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
                {verifying ? copy.verifyingBtn : copy.continueBtn}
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
