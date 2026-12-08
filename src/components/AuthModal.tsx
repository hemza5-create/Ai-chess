import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  Mail,
  ShieldAlert,
  ShieldCheck,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import type { SupportedLanguage } from '../i18n/translations.ts';
import { useFirebase } from '../firebase/FirebaseContext.tsx';

interface AuthModalProps {
  language: SupportedLanguage;
  defaultDisplayName?: string;
  mandatory?: boolean;
  onClose: () => void;
}

const AUTH_COPY: Record<
  SupportedLanguage,
  {
    title: string;
    subtitle: string;
    subtitleMandatory: string;
    tabSignIn: string;
    tabRegister: string;
    googleSignInBtn: string;
    orDivider: string;
    nameLabel: string;
    namePlaceholder: string;
    nameRequiredError: string;
    emailLabel: string;
    emailPlaceholder: string;
    passwordLabel: string;
    passwordPlaceholder: string;
    signInSubmit: string;
    registerSubmit: string;
    forgotPassword: string;
    resetSent: string;
    enterEmailFirst: string;
    invalidPasswordLength: string;
    providerDisabledError: string;
    invalidCredError: string;
    emailInUseError: string;
    invalidEmailError: string;
    sessionAlreadyActiveError: string;
    mfaTitle: string;
    mfaSubtitle: string;
    mfaCodeLabel: string;
    mfaCodePlaceholder: string;
    mfaCodeError: string;
    mfaInvalidCodeError: string;
    mfaTimeoutError: string;
    mfaVerifyBtn: string;
    mfaBackBtn: string;
    popupClosedError: string;
    popupBlockedError: string;
    unauthorizedDomainError: (host: string) => string;
  }
> = {
  ar: {
    title: 'الحساب الشخصي والأمان',
    subtitle:
      'سجّل الدخول بحساب جوجل (Gmail) أو بالبريد الإلكتروني لحماية غرف المباريات المباشرة ومزامنة تصنيفك.',
    subtitleMandatory:
      'المصادقة عبر البريد الإلكتروني أو Google مطلوبة للمتابعة إلى التطبيق.',
    tabSignIn: 'تسجيل الدخول',
    tabRegister: 'إنشاء حساب',
    googleSignInBtn: 'المتابعة بحساب Gmail / Google',
    orDivider: 'أو بالبريد الإلكتروني وكلمة المرور',
    nameLabel: 'الاسم المختار',
    namePlaceholder: 'أدخل اسمك الذي سيظهر للاعبين',
    nameRequiredError: 'يرجى إدخال الاسم المختار (حرفان على الأقل).',
    emailLabel: 'عنوان البريد الإلكتروني',
    emailPlaceholder: 'name@gmail.com',
    passwordLabel: 'كلمة المرور',
    passwordPlaceholder: '••••••••',
    signInSubmit: 'تسجيل الدخول بالبريد الإلكتروني',
    registerSubmit: 'إنشاء الحساب بالبريد الإلكتروني',
    forgotPassword: 'نسيت كلمة المرور؟',
    resetSent: 'تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.',
    enterEmailFirst: 'يرجى إدخال عنوان البريد الإلكتروني أولاً.',
    invalidPasswordLength: 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.',
    providerDisabledError:
      'طريقة تسجيل الدخول هذه غير مفعّلة حالياً في إعدادات Firebase Authentication.',
    invalidCredError: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
    emailInUseError:
      'هذا البريد الإلكتروني مستخدم بالفعل. يمكنك تسجيل الدخول بدلاً من ذلك.',
    invalidEmailError: 'صيغة البريد الإلكتروني غير صالحة.',
    sessionAlreadyActiveError:
      'هذا الحساب مستخدم حالياً من قِبل مستخدم أو جهاز أو نافذة أخرى. يُمنع الدخول بنفس الحساب في آن واحد.',
    mfaTitle: 'التحقق بالمصادقة الثنائية (2FA)',
    mfaSubtitle:
      'أدخل الرمز المكون من 6 أرقام من تطبيق المصادقة (مثل Google Authenticator) لإكمال تسجيل الدخول.',
    mfaCodeLabel: 'رمز التحقق (6 أرقام)',
    mfaCodePlaceholder: '123456',
    mfaCodeError: 'يرجى إدخال رمز التحقق المكون من 6 أرقام.',
    mfaInvalidCodeError: 'رمز المصادقة الثنائية غير صحيح أو انتهت صلاحيته.',
    mfaTimeoutError: 'انتهت مهلة التحقق الثنائي. يرجى المحاولة مرة أخرى.',
    mfaVerifyBtn: 'تأكيد الرمز والدخول',
    mfaBackBtn: 'العودة لتسجيل الدخول',
    popupClosedError: 'تم إغلاق نافذة تسجيل الدخول قبل الإكمال.',
    popupBlockedError: 'حظر المتصفح النافذة المنبثقة. يرجى السماح بالنوافذ المنبثقة والمحاولة مجدداً.',
    unauthorizedDomainError: (host) =>
      `النطاق (${host}) غير مضاف بعد ضمن النطاقات المصرح بها (Authorized Domains) في Firebase Authentication OAuth.`,
  },
  en: {
    title: 'Account & Security',
    subtitle:
      'Sign in with Google (Gmail) or Email to secure live match rooms, enable 2FA, and sync your Elo rating.',
    subtitleMandatory: 'Authentication is required to access the application.',
    tabSignIn: 'Sign In',
    tabRegister: 'Create Account',
    googleSignInBtn: 'Continue with Gmail / Google',
    orDivider: 'Or use email and password',
    nameLabel: 'Chosen Name',
    namePlaceholder: 'Enter your display name',
    nameRequiredError: 'Please enter your chosen name (at least 2 characters).',
    emailLabel: 'Email Address',
    emailPlaceholder: 'name@gmail.com',
    passwordLabel: 'Password',
    passwordPlaceholder: '••••••••',
    signInSubmit: 'Sign In with Email',
    registerSubmit: 'Create Account with Email',
    forgotPassword: 'Forgot password?',
    resetSent: 'Password reset link sent to your email address.',
    enterEmailFirst: 'Please enter your email address first.',
    invalidPasswordLength: 'Password must be at least 6 characters.',
    providerDisabledError:
      'This sign-in provider is not enabled yet in Firebase Authentication settings.',
    invalidCredError: 'Invalid email address or password.',
    emailInUseError: 'This email is already registered. Try signing in instead.',
    invalidEmailError: 'Please enter a valid email address.',
    sessionAlreadyActiveError:
      'This account is currently in use on another device, browser, or tab. Simultaneous logins with the same account are not allowed.',
    mfaTitle: 'Two-Factor Authentication (2FA)',
    mfaSubtitle:
      'Enter the 6-digit verification code from your authenticator app to finish signing in.',
    mfaCodeLabel: '6-digit verification code',
    mfaCodePlaceholder: '123456',
    mfaCodeError: 'Please enter a valid 6-digit code.',
    mfaInvalidCodeError: 'Invalid or expired 2FA code.',
    mfaTimeoutError: '2FA challenge timed out. Please sign in again.',
    mfaVerifyBtn: 'Verify & Sign In',
    mfaBackBtn: 'Back to Sign In',
    popupClosedError: 'Sign-in popup was closed before finishing.',
    popupBlockedError: 'Popup was blocked by your browser. Please allow popups and try again.',
    unauthorizedDomainError: (host) =>
      `Domain (${host}) is not listed in Firebase Authentication Authorized Domains for OAuth.`,
  },
  fr: {
    title: 'Compte & Sécurité',
    subtitle:
      'Connectez-vous avec Google (Gmail) ou par e-mail pour sécuriser vos parties et activer la double authentification (2FA).',
    subtitleMandatory: 'L’authentification est requise pour accéder à l’application.',
    tabSignIn: 'Connexion',
    tabRegister: 'Créer un compte',
    googleSignInBtn: 'Continuer avec Gmail / Google',
    orDivider: 'Ou par e-mail et mot de passe',
    nameLabel: 'Nom choisi',
    namePlaceholder: 'Entrez votre nom affiché',
    nameRequiredError: 'Veuillez saisir votre nom choisi (2 caractères minimum).',
    emailLabel: 'Adresse e-mail',
    emailPlaceholder: 'nom@gmail.com',
    passwordLabel: 'Mot de passe',
    passwordPlaceholder: '••••••••',
    signInSubmit: 'Se connecter par E-mail',
    registerSubmit: 'Créer le compte par E-mail',
    forgotPassword: 'Mot de passe oublié ?',
    resetSent: 'Lien de réinitialisation envoyé à votre adresse e-mail.',
    enterEmailFirst: 'Veuillez d’abord saisir votre adresse e-mail.',
    invalidPasswordLength: 'Le mot de passe doit contenir au moins 6 caractères.',
    providerDisabledError:
      'Ce mode de connexion n’est pas encore activé dans Firebase Authentication.',
    invalidCredError: 'E-mail ou mot de passe incorrect.',
    emailInUseError: 'Cet e-mail est déjà utilisé. Essayez de vous connecter.',
    invalidEmailError: 'Adresse e-mail invalide.',
    sessionAlreadyActiveError:
      'Ce compte est actuellement utilisé sur un autre appareil, navigateur ou onglet. Les connexions simultanées sont interdites.',
    mfaTitle: 'Authentification à deux facteurs (2FA)',
    mfaSubtitle:
      'Saisissez le code à 6 chiffres généré par votre application d’authentification.',
    mfaCodeLabel: 'Code à 6 chiffres',
    mfaCodePlaceholder: '123456',
    mfaCodeError: 'Veuillez saisir un code à 6 chiffres valide.',
    mfaInvalidCodeError: 'Code 2FA invalide ou expiré.',
    mfaTimeoutError: 'La session 2FA a expiré. Veuillez réessayer.',
    mfaVerifyBtn: 'Vérifier et se connecter',
    mfaBackBtn: 'Retour',
    popupClosedError: 'La fenêtre de connexion a été fermée.',
    popupBlockedError: 'Fenêtre contextuelle bloquée par le navigateur.',
    unauthorizedDomainError: (host) =>
      `Le domaine (${host}) n’est pas encore autorisé dans Firebase Authentication (Authorized Domains).`,
  },
  ru: {
    title: 'Аккаунт и безопасность',
    subtitle:
      'Войдите через Google (Gmail) или Email, чтобы защитить комнаты и включить 2FA.',
    subtitleMandatory: 'Для доступа к приложению требуется вход.',
    tabSignIn: 'Войти',
    tabRegister: 'Регистрация',
    googleSignInBtn: 'Войти через Gmail / Google',
    orDivider: 'Или по Email и паролю',
    nameLabel: 'Выбранное имя',
    namePlaceholder: 'Введите ваше отображаемое имя',
    nameRequiredError: 'Укажите выбранное имя (минимум 2 символа).',
    emailLabel: 'Электронная почта',
    emailPlaceholder: 'name@gmail.com',
    passwordLabel: 'Пароль',
    passwordPlaceholder: '••••••••',
    signInSubmit: 'Войти по Email',
    registerSubmit: 'Создать аккаунт по Email',
    forgotPassword: 'Забыли пароль?',
    resetSent: 'Ссылка для сброса пароля отправлена на ваш Email.',
    enterEmailFirst: 'Сначала введите адрес электронной почты.',
    invalidPasswordLength: 'Пароль должен содержать не менее 6 символов.',
    providerDisabledError:
      'Этот способ входа ещё не включён в настройках Firebase Authentication.',
    invalidCredError: 'Неверный Email или пароль.',
    emailInUseError: 'Этот Email уже зарегистрирован.',
    invalidEmailError: 'Некорректный адрес Email.',
    sessionAlreadyActiveError:
      'Этот аккаунт уже используется на другом устройстве, в браузере или во вкладке. Одновременный вход запрещён.',
    mfaTitle: 'Двухфакторная аутентификация (2FA)',
    mfaSubtitle: 'Введите 6-значный код из приложения-аутентификатора.',
    mfaCodeLabel: '6-значный код подтверждения',
    mfaCodePlaceholder: '123456',
    mfaCodeError: 'Введите корректный 6-значный код.',
    mfaInvalidCodeError: 'Неверный или просроченный код 2FA.',
    mfaTimeoutError: 'Время ожидания 2FA истекло. Попробуйте снова.',
    mfaVerifyBtn: 'Подтвердить и войти',
    mfaBackBtn: 'Назад',
    popupClosedError: 'Окно входа было закрыто.',
    popupBlockedError: 'Браузер заблокировал всплывающее окно.',
    unauthorizedDomainError: (host) =>
      `Домен (${host}) не добавлен в список разрешённых доменов (Authorized Domains) Firebase OAuth.`,
  },
  zh: {
    title: '账号与安全',
    subtitle: '使用 Google (Gmail) 或邮箱登录以保护对局房间、启用双因素认证 (2FA) 并同步积分。',
    subtitleMandatory: '需要登录后才能进入应用。',
    tabSignIn: '登录',
    tabRegister: '注册账号',
    googleSignInBtn: '使用 Gmail / Google 继续',
    orDivider: '或使用邮箱和密码',
    nameLabel: '您的昵称',
    namePlaceholder: '输入您想使用的显示名称',
    nameRequiredError: '请输入您选择的名称（至少 2 个字符）。',
    emailLabel: '电子邮箱',
    emailPlaceholder: 'name@gmail.com',
    passwordLabel: '密码',
    passwordPlaceholder: '••••••••',
    signInSubmit: '使用邮箱登录',
    registerSubmit: '使用邮箱创建账号',
    forgotPassword: '忘记密码？',
    resetSent: '密码重置链接已发送至您的邮箱。',
    enterEmailFirst: '请先输入您的电子邮箱。',
    invalidPasswordLength: '密码长度至少为 6 位。',
    providerDisabledError: 'Firebase Authentication 控制台尚未启用该登录方式。',
    invalidCredError: '邮箱或密码错误。',
    emailInUseError: '该邮箱已注册，请直接登录。',
    invalidEmailError: '电子邮箱格式无效。',
    sessionAlreadyActiveError:
      '此账号当前已在其他设备、浏览器或标签页中使用，禁止同一账号同时登录。',
    mfaTitle: '双因素身份验证 (2FA)',
    mfaSubtitle: '请输入身份验证器应用中的 6 位验证码以完成登录。',
    mfaCodeLabel: '6 位验证码',
    mfaCodePlaceholder: '123456',
    mfaCodeError: '请输入有效的 6 位验证码。',
    mfaInvalidCodeError: '2FA 验证码无效或已过期。',
    mfaTimeoutError: '2FA 验证超时，请重新登录。',
    mfaVerifyBtn: '验证并登录',
    mfaBackBtn: '返回登录',
    popupClosedError: '登录弹窗已关闭。',
    popupBlockedError: '浏览器拦截了弹窗，请允许弹窗后重试。',
    unauthorizedDomainError: (host) =>
      `域名 (${host}) 尚未添加到 Firebase Authentication OAuth 的授权域名列表中。`,
  },
};

export const AuthModal: React.FC<AuthModalProps> = ({
  language,
  defaultDisplayName = '',
  mandatory = false,
  onClose,
}) => {
  const copy = AUTH_COPY[language] ?? AUTH_COPY.en;
  const isAr = language === 'ar';
  const {
    user,
    authBusy,
    authError,
    authErrorInfo,
    pendingMfaResolver,
    signInWithEmail,
    signInWithGoogle,
    resolveMfaSignIn,
    cancelMfaSignIn,
    registerWithEmail,
    sendPasswordReset,
    clearAuthError,
  } = useFirebase();

  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [nameInput, setNameInput] = useState(defaultDisplayName);
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [mfaCodeInput, setMfaCodeInput] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  useEffect(() => {
    if (user && !user.isAnonymous && !mandatory) {
      onClose();
    }
  }, [mandatory, onClose, user]);

  const resolvedError = (() => {
    if (localError) return localError;
    if (!authError) return null;
    const code = authErrorInfo?.code;
    if (code === 'auth/operation-not-allowed') return copy.providerDisabledError;
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found'
    ) {
      return copy.invalidCredError;
    }
    if (code === 'auth/email-already-in-use') return copy.emailInUseError;
    if (code === 'auth/invalid-email') return copy.invalidEmailError;
    if (code === 'auth/weak-password') return copy.invalidPasswordLength;
    if (code === 'auth/session-already-active') return copy.sessionAlreadyActiveError;
    if (code === 'auth/invalid-verification-code') return copy.mfaInvalidCodeError;
    if (code === 'auth/totp-challenge-timeout') return copy.mfaTimeoutError;
    if (code === 'auth/popup-closed-by-user') return copy.popupClosedError;
    if (code === 'auth/popup-blocked') return copy.popupBlockedError;
    if (code === 'auth/unauthorized-domain') {
      return copy.unauthorizedDomainError(authErrorInfo?.hostname || 'localhost');
    }
    return authError;
  })();

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    setLocalError(null);
    setResetNotice(null);

    const trimmedName = nameInput.trim();
    if (mode === 'register' && trimmedName.length < 2) {
      setLocalError(copy.nameRequiredError);
      return;
    }

    const email = emailInput.trim();
    if (!email || !email.includes('@')) {
      setLocalError(copy.invalidEmailError);
      return;
    }
    if (passwordInput.length < 6) {
      setLocalError(copy.invalidPasswordLength);
      return;
    }

    const signed =
      mode === 'signin'
        ? await signInWithEmail(email, passwordInput)
        : await registerWithEmail(email, passwordInput, trimmedName);

    if (signed) {
      onClose();
    }
  };

  const handleGoogleSignIn = async () => {
    clearAuthError();
    setLocalError(null);
    setResetNotice(null);
    const signed = await signInWithGoogle();
    if (signed) {
      onClose();
    }
  };

  const handleMfaVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    setLocalError(null);
    const digits = mfaCodeInput.replace(/\D+/g, '');
    if (digits.length !== 6) {
      setLocalError(copy.mfaCodeError);
      return;
    }
    const resolved = await resolveMfaSignIn(digits);
    if (resolved) {
      setMfaCodeInput('');
      onClose();
    }
  };

  const handleResetPassword = async () => {
    clearAuthError();
    setLocalError(null);
    setResetNotice(null);
    const email = emailInput.trim();
    if (!email) {
      setLocalError(copy.enterEmailFirst);
      return;
    }
    const ok = await sendPasswordReset(email);
    if (ok) {
      setResetNotice(copy.resetSent);
    }
  };

  const card = (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="max-w-md w-full rounded-2xl border border-slate-700/80 bg-[#111827]/95 backdrop-blur-md p-5 sm:p-6 shadow-2xl space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
            {pendingMfaResolver && <ShieldCheck className="w-5 h-5 text-emerald-300 shrink-0" />}
            <span>{pendingMfaResolver ? copy.mfaTitle : copy.title}</span>
          </h3>
          <p className="text-xs text-slate-300 mt-1 leading-relaxed">
            {pendingMfaResolver
              ? copy.mfaSubtitle
              : mandatory
              ? copy.subtitleMandatory
              : copy.subtitle}
          </p>
        </div>
        {!mandatory && (
          <button
            type="button"
            onClick={() => {
              cancelMfaSignIn();
              clearAuthError();
              onClose();
            }}
            aria-label="Close"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {pendingMfaResolver ? (
        <form onSubmit={(e) => void handleMfaVerify(e)} className="space-y-3.5">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-300">
              {copy.mfaCodeLabel}
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-emerald-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="text"
                dir="ltr"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={mfaCodeInput}
                onChange={(e) => setMfaCodeInput(e.target.value.replace(/\D+/g, '').slice(0, 6))}
                placeholder={copy.mfaCodePlaceholder}
                className="w-full ps-9 pe-3 py-2.5 text-center text-base font-mono font-bold tracking-[0.3em] text-white bg-slate-950/90 border border-slate-700/80 rounded-xl focus:outline-none focus:border-emerald-400"
              />
            </div>
          </div>

          {resolvedError && (
            <div className="flex items-start gap-2 p-2.5 rounded-xl border border-rose-400/50 bg-rose-950/60 text-rose-200 text-xs">
              <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
              <span>{resolvedError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={authBusy}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 active:scale-[0.985] disabled:opacity-60 rounded-xl transition-all cursor-pointer"
          >
            {authBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
            <span>{copy.mfaVerifyBtn}</span>
          </button>

          <button
            type="button"
            disabled={authBusy}
            onClick={() => {
              setMfaCodeInput('');
              setLocalError(null);
              cancelMfaSignIn();
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white bg-slate-900/70 hover:bg-slate-800 border border-slate-700/70 rounded-xl transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{copy.mfaBackBtn}</span>
          </button>
        </form>
      ) : (
        <>
          <button
            type="button"
            disabled={authBusy}
            onClick={() => void handleGoogleSignIn()}
            className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-950 bg-white hover:bg-slate-100 active:scale-[0.985] disabled:opacity-60 rounded-xl transition-all shadow-sm cursor-pointer"
          >
            {authBusy ? (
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
            <span>{copy.googleSignInBtn}</span>
          </button>

          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            <span className="h-px flex-1 bg-slate-800" />
            <span>{copy.orDivider}</span>
            <span className="h-px flex-1 bg-slate-800" />
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-900/90 border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setLocalError(null);
                clearAuthError();
              }}
              className={`py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                mode === 'signin' ? 'bg-cyan-400 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              {copy.tabSignIn}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setLocalError(null);
                clearAuthError();
              }}
              className={`py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                mode === 'register' ? 'bg-cyan-400 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              {copy.tabRegister}
            </button>
          </div>

          <form onSubmit={(e) => void handleEmailSubmit(e)} className="space-y-3">
            {mode === 'register' && (
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-300">{copy.nameLabel}</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-500 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={24}
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder={copy.namePlaceholder}
                    className="w-full ps-9 pe-3 py-2 text-xs sm:text-sm text-white bg-slate-950/90 border border-slate-700/80 rounded-xl focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-300">{copy.emailLabel}</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                <input
                  type="email"
                  dir="ltr"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder={copy.emailPlaceholder}
                  className="w-full ps-9 pe-3 py-2 text-xs sm:text-sm text-white bg-slate-950/90 border border-slate-700/80 rounded-xl focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-slate-300">
                  {copy.passwordLabel}
                </label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void handleResetPassword()}
                    className="text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
                  >
                    {copy.forgotPassword}
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                <input
                  type="password"
                  dir="ltr"
                  required
                  minLength={6}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder={copy.passwordPlaceholder}
                  className="w-full ps-9 pe-3 py-2 text-xs sm:text-sm text-white bg-slate-950/90 border border-slate-700/80 rounded-xl focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            {resolvedError && (
              <div className="flex items-start gap-2 p-2.5 rounded-xl border border-rose-400/50 bg-rose-950/60 text-rose-200 text-xs">
                <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                <span>{resolvedError}</span>
              </div>
            )}

            {resetNotice && (
              <div className="p-2.5 rounded-xl border border-emerald-400/50 bg-emerald-950/60 text-emerald-200 text-xs">
                {resetNotice}
              </div>
            )}

            <button
              type="submit"
              disabled={authBusy}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 active:scale-[0.985] disabled:opacity-60 rounded-xl transition-all cursor-pointer"
            >
              {authBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : mode === 'signin' ? (
                <LogIn className="w-4 h-4" />
              ) : (
                <UserPlus className="w-4 h-4" />
              )}
              <span>{mode === 'signin' ? copy.signInSubmit : copy.registerSubmit}</span>
            </button>
          </form>
        </>
      )}
    </div>
  );

  if (mandatory) {
    return card;
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      {card}
    </div>
  );
};
