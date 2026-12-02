import React, { useEffect, useState } from 'react';
import { Loader2, Lock, LogIn, Mail, ShieldAlert, UserPlus, X } from 'lucide-react';
import type { SupportedLanguage } from '../i18n/translations.ts';
import { useFirebase } from '../firebase/FirebaseContext.tsx';

interface AuthModalProps {
  language: SupportedLanguage;
  externalServerUrl?: string;
  externalServerId?: string;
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
    facebookBtn: string;
    orEmail: string;
    tabSignIn: string;
    tabRegister: string;
    nameLabel: string;
    namePlaceholder: string;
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
    accountExistsDiffCredError: string;
    popupClosedError: string;
  }
> = {
  ar: {
    title: 'تسجيل الدخول إلى حسابك',
    subtitle: 'تسجيل الدخول عبر البريد الإلكتروني أو فيسبوك مطلوب لتأمين إنشاء غرف اللعب المباشرة وحفظ تصنيفك.',
    subtitleMandatory: 'المصادقة الإلزامية مفعّلة: يرجى تسجيل الدخول عبر البريد الإلكتروني أو فيسبوك للمتابعة إلى التطبيق.',
    facebookBtn: 'المتابعة عبر فيسبوك',
    orEmail: 'أو عبر البريد الإلكتروني',
    tabSignIn: 'تسجيل الدخول',
    tabRegister: 'إنشاء حساب',
    nameLabel: 'اسم اللاعب (اختياري)',
    namePlaceholder: 'مثال: بطل الشطرنج',
    emailLabel: 'البريد الإلكتروني',
    emailPlaceholder: 'name@example.com',
    passwordLabel: 'كلمة المرور',
    passwordPlaceholder: '••••••••',
    signInSubmit: 'دخول بالبريد الإلكتروني',
    registerSubmit: 'إنشاء حساب جديد',
    forgotPassword: 'نسيت كلمة المرور؟',
    resetSent: 'تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.',
    enterEmailFirst: 'يرجى إدخال البريد الإلكتروني أولاً.',
    invalidPasswordLength: 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.',
    providerDisabledError: 'هذه الطريقة غير مفعّلة حالياً في إعدادات Firebase Authentication.',
    invalidCredError: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
    emailInUseError: 'هذا البريد الإلكتروني مستخدم بالفعل. يمكنك تسجيل الدخول بدلاً من ذلك.',
    invalidEmailError: 'صيغة البريد الإلكتروني غير صالحة.',
    accountExistsDiffCredError: 'يوجد حساب مرتبط بهذا البريد عبر وسيلة دخول أخرى.',
    popupClosedError: 'تم إلغاء نافذة تسجيل الدخول أو انتهت مهلة الجلسة.',
  },
  en: {
    title: 'Sign In to Your Account',
    subtitle: 'Sign in with Email or Facebook to authenticate live match room creation, joining, and Elo rating sync.',
    subtitleMandatory: 'Mandatory user authentication is active: sign in with Email or Facebook to access the application.',
    facebookBtn: 'Continue with Facebook',
    orEmail: 'or with Email',
    tabSignIn: 'Sign In',
    tabRegister: 'Create Account',
    nameLabel: 'Player Name (Optional)',
    namePlaceholder: 'e.g. GrandPlayer',
    emailLabel: 'Email Address',
    emailPlaceholder: 'name@example.com',
    passwordLabel: 'Password',
    passwordPlaceholder: '••••••••',
    signInSubmit: 'Sign In with Email',
    registerSubmit: 'Create Account',
    forgotPassword: 'Forgot password?',
    resetSent: 'Password reset link sent to your email address.',
    enterEmailFirst: 'Please enter your email address first.',
    invalidPasswordLength: 'Password must be at least 6 characters.',
    providerDisabledError: 'This sign-in method is not enabled yet in Firebase Authentication settings.',
    invalidCredError: 'Invalid email address or password.',
    emailInUseError: 'This email is already registered. Try signing in instead.',
    invalidEmailError: 'Please enter a valid email address.',
    accountExistsDiffCredError: 'An account already exists with this email using another sign-in provider.',
    popupClosedError: 'Sign-in popup was closed or timed out.',
  },
  fr: {
    title: 'Connexion à votre compte',
    subtitle: 'Connectez-vous par E-mail ou Facebook pour sécuriser la création, l’accès aux salons en direct et le classement Elo.',
    subtitleMandatory: 'L’authentification obligatoire est activée : connectez-vous par E-mail ou Facebook pour accéder à l’application.',
    facebookBtn: 'Continuer avec Facebook',
    orEmail: 'ou par E-mail',
    tabSignIn: 'Connexion',
    tabRegister: 'Créer un compte',
    nameLabel: 'Nom du joueur (Optionnel)',
    namePlaceholder: 'ex : GrandJoueur',
    emailLabel: 'Adresse e-mail',
    emailPlaceholder: 'nom@exemple.com',
    passwordLabel: 'Mot de passe',
    passwordPlaceholder: '••••••••',
    signInSubmit: 'Se connecter par E-mail',
    registerSubmit: 'Créer le compte',
    forgotPassword: 'Mot de passe oublié ?',
    resetSent: 'Lien de réinitialisation envoyé à votre adresse e-mail.',
    enterEmailFirst: 'Veuillez d’abord saisir votre adresse e-mail.',
    invalidPasswordLength: 'Le mot de passe doit contenir au moins 6 caractères.',
    providerDisabledError: 'Ce mode de connexion n’est pas encore activé dans Firebase Authentication.',
    invalidCredError: 'E-mail ou mot de passe incorrect.',
    emailInUseError: 'Cet e-mail est déjà utilisé. Essayez de vous connecter.',
    invalidEmailError: 'Adresse e-mail invalide.',
    accountExistsDiffCredError: 'Un compte existe déjà avec cet e-mail via un autre fournisseur.',
    popupClosedError: 'La fenêtre de connexion a été fermée ou a expiré.',
  },
  ru: {
    title: 'Вход в аккаунт',
    subtitle: 'Войдите через Email или Facebook для безопасного создания живых комнат, входа в матчи и сохранения рейтинга Elo.',
    subtitleMandatory: 'Включена обязательная аутентификация: войдите через Email или Facebook для доступа к приложению.',
    facebookBtn: 'Продолжить через Facebook',
    orEmail: 'или по Email',
    tabSignIn: 'Войти',
    tabRegister: 'Регистрация',
    nameLabel: 'Имя игрока (необяз.)',
    namePlaceholder: 'Например: Шахматист',
    emailLabel: 'Электронная почта',
    emailPlaceholder: 'name@example.com',
    passwordLabel: 'Пароль',
    passwordPlaceholder: '••••••••',
    signInSubmit: 'Войти по Email',
    registerSubmit: 'Создать аккаунт',
    forgotPassword: 'Забыли пароль?',
    resetSent: 'Ссылка для сброса пароля отправлена на ваш Email.',
    enterEmailFirst: 'Сначала введите адрес электронной почты.',
    invalidPasswordLength: 'Пароль должен содержать не менее 6 символов.',
    providerDisabledError: 'Этот способ входа ещё не включён в настройках Firebase Authentication.',
    invalidCredError: 'Неверный Email или пароль.',
    emailInUseError: 'Этот Email уже зарегистрирован.',
    invalidEmailError: 'Некорректный адрес Email.',
    accountExistsDiffCredError: 'Аккаунт с этим Email уже создан через другой способ входа.',
    popupClosedError: 'Окно входа было закрыто или время сессии истекло.',
  },
  zh: {
    title: '登录账号',
    subtitle: '使用邮箱或 Facebook 登录后即可安全创建、加入实时对局房间并同步您的 Elo 积分。',
    subtitleMandatory: '已启用强制用户认证：请通过电子邮箱或 Facebook 登录后进入应用。',
    facebookBtn: '通过 Facebook 继续',
    orEmail: '或使用电子邮箱',
    tabSignIn: '登录',
    tabRegister: '注册账号',
    nameLabel: '棋手昵称（可选）',
    namePlaceholder: '例如：棋手',
    emailLabel: '电子邮箱',
    emailPlaceholder: 'name@example.com',
    passwordLabel: '密码',
    passwordPlaceholder: '••••••••',
    signInSubmit: '邮箱登录',
    registerSubmit: '创建账号',
    forgotPassword: '忘记密码？',
    resetSent: '密码重置链接已发送至您的邮箱。',
    enterEmailFirst: '请先输入您的电子邮箱。',
    invalidPasswordLength: '密码长度至少为 6 位。',
    providerDisabledError: 'Firebase Authentication 控制台尚未启用此登录方式。',
    invalidCredError: '邮箱或密码错误。',
    emailInUseError: '该邮箱已注册，请直接登录。',
    invalidEmailError: '电子邮箱格式无效。',
    accountExistsDiffCredError: '该邮箱已绑定其他登录方式。',
    popupClosedError: '登录窗口已关闭或超时。',
  },
};

export const AuthModal: React.FC<AuthModalProps> = ({
  language,
  externalServerUrl,
  externalServerId,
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
    signInWithEmail,
    registerWithEmail,
    sendPasswordReset,
    signInWithFacebook,
    clearAuthError,
  } = useFirebase();

  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [nameInput, setNameInput] = useState(defaultDisplayName);
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  useEffect(() => {
    if (user && !mandatory) {
      onClose();
    }
  }, [mandatory, onClose, user]);

  const resolvedError = (() => {
    if (localError) return localError;
    if (!authError) return null;
    const code = authErrorInfo?.code;
    if (code === 'auth/operation-not-allowed') return copy.providerDisabledError;
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return copy.invalidCredError;
    }
    if (code === 'auth/email-already-in-use') return copy.emailInUseError;
    if (code === 'auth/invalid-email') return copy.invalidEmailError;
    if (code === 'auth/weak-password') return copy.invalidPasswordLength;
    if (code === 'auth/account-exists-with-different-credential') return copy.accountExistsDiffCredError;
    if (code === 'auth/popup-closed-by-user') return copy.popupClosedError;
    return authError;
  })();

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    setLocalError(null);
    setResetNotice(null);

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
        : await registerWithEmail(email, passwordInput, nameInput);

    if (signed) {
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

  const handleFacebookClick = async () => {
    clearAuthError();
    setLocalError(null);
    setResetNotice(null);
    const signed = await signInWithFacebook(externalServerUrl, externalServerId);
    if (signed) {
      onClose();
    }
  };

  const card = (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="max-w-md w-full rounded-2xl border border-slate-700/80 bg-[#111827]/95 backdrop-blur-md p-5 sm:p-6 shadow-2xl space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-white">{copy.title}</h3>
          <p className="text-xs text-slate-300 mt-1 leading-relaxed">
            {mandatory ? copy.subtitleMandatory : copy.subtitle}
          </p>
        </div>
        {!mandatory && (
          <button
            type="button"
            onClick={() => {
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

        {/* Facebook Sign-In */}
        <button
          type="button"
          disabled={authBusy}
          onClick={() => void handleFacebookClick()}
          className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-bold text-white bg-[#1877F2] hover:bg-[#166FE5] active:scale-[0.985] disabled:opacity-60 rounded-xl transition-all cursor-pointer shadow-sm"
        >
          {authBusy ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M22.675 0H1.325C.593 0 0 .593 0 1.325v21.351C0 23.407.593 24 1.325 24H12.82v-9.294H9.692v-3.622h3.128V8.413c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.099 2.795.143v3.24l-1.918.001c-1.504 0-1.795.715-1.795 1.763v2.313h3.587l-.467 3.622h-3.12V24h6.116c.73 0 1.323-.593 1.323-1.325V1.325C24 .593 23.407 0 22.675 0z" />
            </svg>
          )}
          <span>{copy.facebookBtn}</span>
        </button>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-slate-800" />
          <span className="shrink mx-3 text-[11px] font-semibold text-slate-400">{copy.orEmail}</span>
          <div className="flex-grow border-t border-slate-800" />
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
            className={`py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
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
            className={`py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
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
              <input
                type="text"
                maxLength={24}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder={copy.namePlaceholder}
                className="w-full px-3 py-2 text-xs sm:text-sm text-white bg-slate-950/90 border border-slate-700/80 rounded-xl focus:outline-none focus:border-cyan-400"
              />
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
              <label className="block text-xs font-semibold text-slate-300">{copy.passwordLabel}</label>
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
