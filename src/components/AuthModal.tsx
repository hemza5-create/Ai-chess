import React, { useEffect, useState } from 'react';
import { Loader2, Lock, LogIn, Mail, ShieldAlert, User, UserPlus, X } from 'lucide-react';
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
  }
> = {
  ar: {
    title: 'الحساب الشخصي عبر البريد الإلكتروني',
    subtitle:
      'سجّل الدخول أو أنشئ حسابك بالبريد الإلكتروني لحماية غرف المباريات المباشرة ومزامنة تصنيفك.',
    subtitleMandatory:
      'المصادقة عبر البريد الإلكتروني مطلوبة للمتابعة إلى التطبيق.',
    tabSignIn: 'تسجيل الدخول',
    tabRegister: 'إنشاء حساب',
    nameLabel: 'الاسم المختار',
    namePlaceholder: 'أدخل اسمك الذي سيظهر للاعبين',
    nameRequiredError: 'يرجى إدخال الاسم المختار (حرفان على الأقل).',
    emailLabel: 'عنوان البريد الإلكتروني',
    emailPlaceholder: 'name@example.com',
    passwordLabel: 'كلمة المرور',
    passwordPlaceholder: '••••••••',
    signInSubmit: 'تسجيل الدخول بالبريد الإلكتروني',
    registerSubmit: 'إنشاء الحساب بالبريد الإلكتروني',
    forgotPassword: 'نسيت كلمة المرور؟',
    resetSent: 'تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.',
    enterEmailFirst: 'يرجى إدخال عنوان البريد الإلكتروني أولاً.',
    invalidPasswordLength: 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.',
    providerDisabledError:
      'التسجيل بالبريد الإلكتروني غير مفعّل حالياً في إعدادات Firebase Authentication.',
    invalidCredError: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
    emailInUseError:
      'هذا البريد الإلكتروني مستخدم بالفعل. يمكنك تسجيل الدخول بدلاً من ذلك.',
    invalidEmailError: 'صيغة البريد الإلكتروني غير صالحة.',
    sessionAlreadyActiveError:
      'هذا الحساب مستخدم حالياً من قِبل مستخدم أو جهاز أو نافذة أخرى. يُمنع الدخول بنفس الحساب في آن واحد.',
  },
  en: {
    title: 'Email Account Sign In',
    subtitle:
      'Sign in or create an account exclusively with your email address to secure live match rooms and sync your Elo rating.',
    subtitleMandatory:
      'Email authentication is required to access the application.',
    tabSignIn: 'Sign In',
    tabRegister: 'Create Account',
    nameLabel: 'Chosen Name',
    namePlaceholder: 'Enter your display name',
    nameRequiredError: 'Please enter your chosen name (at least 2 characters).',
    emailLabel: 'Email Address',
    emailPlaceholder: 'name@example.com',
    passwordLabel: 'Password',
    passwordPlaceholder: '••••••••',
    signInSubmit: 'Sign In with Email',
    registerSubmit: 'Create Account with Email',
    forgotPassword: 'Forgot password?',
    resetSent: 'Password reset link sent to your email address.',
    enterEmailFirst: 'Please enter your email address first.',
    invalidPasswordLength: 'Password must be at least 6 characters.',
    providerDisabledError:
      'Email/Password authentication is not enabled yet in Firebase Authentication settings.',
    invalidCredError: 'Invalid email address or password.',
    emailInUseError: 'This email is already registered. Try signing in instead.',
    invalidEmailError: 'Please enter a valid email address.',
    sessionAlreadyActiveError:
      'This account is currently in use on another device, browser, or tab. Simultaneous logins with the same account are not allowed.',
  },
  fr: {
    title: 'Compte par E-mail',
    subtitle:
      'Connectez-vous ou créez un compte exclusivement avec votre adresse e-mail pour sécuriser les salons en direct et votre classement Elo.',
    subtitleMandatory:
      'L’authentification par e-mail est requise pour accéder à l’application.',
    tabSignIn: 'Connexion',
    tabRegister: 'Créer un compte',
    nameLabel: 'Nom choisi',
    namePlaceholder: 'Entrez votre nom affiché',
    nameRequiredError: 'Veuillez saisir votre nom choisi (2 caractères minimum).',
    emailLabel: 'Adresse e-mail',
    emailPlaceholder: 'nom@exemple.com',
    passwordLabel: 'Mot de passe',
    passwordPlaceholder: '••••••••',
    signInSubmit: 'Se connecter par E-mail',
    registerSubmit: 'Créer le compte par E-mail',
    forgotPassword: 'Mot de passe oublié ?',
    resetSent: 'Lien de réinitialisation envoyé à votre adresse e-mail.',
    enterEmailFirst: 'Veuillez d’abord saisir votre adresse e-mail.',
    invalidPasswordLength: 'Le mot de passe doit contenir au moins 6 caractères.',
    providerDisabledError:
      'La connexion par e-mail/mot de passe n’est pas encore activée dans Firebase Authentication.',
    invalidCredError: 'E-mail ou mot de passe incorrect.',
    emailInUseError: 'Cet e-mail est déjà utilisé. Essayez de vous connecter.',
    invalidEmailError: 'Adresse e-mail invalide.',
    sessionAlreadyActiveError:
      'Ce compte est actuellement utilisé sur un autre appareil, navigateur ou onglet. Les connexions simultanées sont interdites.',
  },
  ru: {
    title: 'Вход и регистрация по Email',
    subtitle:
      'Войдите или создайте аккаунт исключительно по Email для создания живых комнат и сохранения рейтинга Elo.',
    subtitleMandatory:
      'Для доступа к приложению требуется вход по электронной почте.',
    tabSignIn: 'Войти',
    tabRegister: 'Регистрация',
    nameLabel: 'Выбранное имя',
    namePlaceholder: 'Введите ваше отображаемое имя',
    nameRequiredError: 'Укажите выбранное имя (минимум 2 символа).',
    emailLabel: 'Электронная почта',
    emailPlaceholder: 'name@example.com',
    passwordLabel: 'Пароль',
    passwordPlaceholder: '••••••••',
    signInSubmit: 'Войти по Email',
    registerSubmit: 'Создать аккаунт по Email',
    forgotPassword: 'Забыли пароль?',
    resetSent: 'Ссылка для сброса пароля отправлена на ваш Email.',
    enterEmailFirst: 'Сначала введите адрес электронной почты.',
    invalidPasswordLength: 'Пароль должен содержать не менее 6 символов.',
    providerDisabledError:
      'Вход по Email и паролю ещё не включён в настройках Firebase Authentication.',
    invalidCredError: 'Неверный Email или пароль.',
    emailInUseError: 'Этот Email уже зарегистрирован.',
    invalidEmailError: 'Некорректный адрес Email.',
    sessionAlreadyActiveError:
      'Этот аккаунт уже используется на другом устройстве, в браузере или во вкладке. Одновременный вход запрещён.',
  },
  zh: {
    title: '电子邮箱账号',
    subtitle:
      '仅使用电子邮箱登录或注册，即可安全创建、加入实时对局房间并同步您的 Elo 积分。',
    subtitleMandatory: '需要通过电子邮箱登录后才能进入应用。',
    tabSignIn: '登录',
    tabRegister: '注册账号',
    nameLabel: '您的昵称',
    namePlaceholder: '输入您想使用的显示名称',
    nameRequiredError: '请输入您选择的名称（至少 2 个字符）。',
    emailLabel: '电子邮箱',
    emailPlaceholder: 'name@example.com',
    passwordLabel: '密码',
    passwordPlaceholder: '••••••••',
    signInSubmit: '使用邮箱登录',
    registerSubmit: '使用邮箱创建账号',
    forgotPassword: '忘记密码？',
    resetSent: '密码重置链接已发送至您的邮箱。',
    enterEmailFirst: '请先输入您的电子邮箱。',
    invalidPasswordLength: '密码长度至少为 6 位。',
    providerDisabledError:
      'Firebase Authentication 控制台尚未启用邮箱/密码登录方式。',
    invalidCredError: '邮箱或密码错误。',
    emailInUseError: '该邮箱已注册，请直接登录。',
    invalidEmailError: '电子邮箱格式无效。',
    sessionAlreadyActiveError:
      '此账号当前已在其他设备、浏览器或标签页中使用，禁止同一账号同时登录。',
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
    signInWithEmail,
    registerWithEmail,
    sendPasswordReset,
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
