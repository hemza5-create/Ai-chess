import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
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
import { getFirebaseRedirectDiagnostics } from '../firebase/firebaseApp.ts';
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
      'سجّل الدخول بحساب جوجل (Gmail) أو بالبريد الإلكتروني لحماية حسابك وتفعيل المصادقة الثنائية ومزامنة تقدمك.',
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
      'Sign in with Google (Gmail) or Email to secure your account, enable 2FA, and sync your progress.',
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
      'Войдите через Google (Gmail) или Email, чтобы защитить аккаунт и включить 2FA.',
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
    subtitle: '使用 Google (Gmail) 或邮箱登录以保护您的账号、启用双因素认证 (2FA) 并同步进度。',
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
  pt: {
    title: 'Conta e Segurança',
    subtitle: 'Entre com Google (Gmail) ou e-mail para proteger sua conta, ativar 2FA e sincronizar seu progresso.',
    subtitleMandatory: 'A autenticação é obrigatória para acessar o aplicativo.',
    tabSignIn: 'Entrar',
    tabRegister: 'Criar Conta',
    googleSignInBtn: 'Continuar com Gmail / Google',
    orDivider: 'Ou use e-mail e senha',
    nameLabel: 'Nome Escolhido',
    namePlaceholder: 'Digite seu nome de exibição',
    nameRequiredError: 'Informe seu nome escolhido (pelo menos 2 caracteres).',
    emailLabel: 'Endereço de E-mail',
    emailPlaceholder: 'nome@gmail.com',
    passwordLabel: 'Senha',
    passwordPlaceholder: '••••••••',
    signInSubmit: 'Entrar com E-mail',
    registerSubmit: 'Criar Conta com E-mail',
    forgotPassword: 'Esqueceu a senha?',
    resetSent: 'Link de redefinição enviado para seu e-mail.',
    enterEmailFirst: 'Informe seu endereço de e-mail primeiro.',
    invalidPasswordLength: 'A senha deve ter pelo menos 6 caracteres.',
    providerDisabledError: 'Este método de login ainda não está ativado no Firebase Authentication.',
    invalidCredError: 'E-mail ou senha inválidos.',
    emailInUseError: 'Este e-mail já está cadastrado. Tente entrar.',
    invalidEmailError: 'Informe um endereço de e-mail válido.',
    sessionAlreadyActiveError: 'Esta conta está ativa em outro dispositivo, navegador ou aba. Logins simultâneos são bloqueados.',
    mfaTitle: 'Autenticação em Duas Etapas (2FA)',
    mfaSubtitle: 'Digite o código de 6 dígitos do seu aplicativo autenticador para concluir o login.',
    mfaCodeLabel: 'Código de 6 dígitos',
    mfaCodePlaceholder: '123456',
    mfaCodeError: 'Digite um código válido de 6 dígitos.',
    mfaInvalidCodeError: 'Código 2FA inválido ou expirado.',
    mfaTimeoutError: 'Tempo limite da verificação 2FA esgotado. Entre novamente.',
    mfaVerifyBtn: 'Verificar e Entrar',
    mfaBackBtn: 'Voltar para Login',
    popupClosedError: 'A janela de login foi fechada antes de concluir.',
    popupBlockedError: 'O navegador bloqueou o pop-up. Permita pop-ups e tente novamente.',
    unauthorizedDomainError: (host) =>
      `O domínio (${host}) não está nos Domínios Autorizados do Firebase Authentication OAuth.`,
  },
  hi: {
    title: 'खाता और सुरक्षा',
    subtitle: 'अपने खाते को सुरक्षित करने, 2FA सक्षम करने और अपनी प्रगति सिंक करने के लिए Google या ईमेल से साइन इन करें।',
    subtitleMandatory: 'ऐप का उपयोग करने के लिए साइन इन करना आवश्यक है।',
    tabSignIn: 'साइन इन',
    tabRegister: 'खाता बनाएँ',
    googleSignInBtn: 'Gmail / Google से जारी रखें',
    orDivider: 'या ईमेल और पासवर्ड उपयोग करें',
    nameLabel: 'प्रदर्शन नाम',
    namePlaceholder: 'अपना प्रदर्शन नाम दर्ज करें',
    nameRequiredError: 'कृपया अपना नाम दर्ज करें (कम से कम 2 अक्षर)।',
    emailLabel: 'ईमेल पता',
    emailPlaceholder: 'name@gmail.com',
    passwordLabel: 'पासवर्ड',
    passwordPlaceholder: '••••••••',
    signInSubmit: 'ईमेल से साइन इन करें',
    registerSubmit: 'ईमेल से खाता बनाएँ',
    forgotPassword: 'पासवर्ड भूल गए?',
    resetSent: 'पासवर्ड रीसेट लिंक आपके ईमेल पर भेज दिया गया है।',
    enterEmailFirst: 'कृपया पहले अपना ईमेल पता दर्ज करें।',
    invalidPasswordLength: 'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।',
    providerDisabledError: 'यह साइन-इन तरीका Firebase Authentication सेटिंग्स में अभी सक्षम नहीं है।',
    invalidCredError: 'अमान्य ईमेल पता या पासवर्ड।',
    emailInUseError: 'यह ईमेल पहले से पंजीकृत है। साइन इन करके देखें।',
    invalidEmailError: 'कृपया मान्य ईमेल पता दर्ज करें।',
    sessionAlreadyActiveError: 'यह खाता अभी किसी अन्य डिवाइस या ब्राउज़र में सक्रिय है। एक साथ कई लॉगिन की अनुमति नहीं है।',
    mfaTitle: 'दो-चरणीय प्रमाणीकरण (2FA)',
    mfaSubtitle: 'साइन इन पूरा करने के लिए अपने ऑथेंटिकेटर ऐप का 6-अंकीय कोड दर्ज करें।',
    mfaCodeLabel: '6-अंकीय सत्यापन कोड',
    mfaCodePlaceholder: '123456',
    mfaCodeError: 'कृपया मान्य 6-अंकीय कोड दर्ज करें।',
    mfaInvalidCodeError: 'अमान्य या समाप्त हो चुका 2FA कोड।',
    mfaTimeoutError: '2FA सत्यापन समय समाप्त हो गया। कृपया पुनः साइन इन करें।',
    mfaVerifyBtn: 'सत्यापित करें और साइन इन करें',
    mfaBackBtn: 'साइन इन पर वापस जाएँ',
    popupClosedError: 'पूरा होने से पहले साइन-इन पॉपअप बंद कर दिया गया।',
    popupBlockedError: 'ब्राउज़र ने पॉपअप ब्लॉक कर दिया। कृपया पॉपअप की अनुमति दें और पुनः प्रयास करें।',
    unauthorizedDomainError: (host) =>
      `डोमेन (${host}) Firebase Authentication के अधिकृत डोमेन में सूचीबद्ध नहीं है।`,
  },
  id: {
    title: 'Akun & Keamanan',
    subtitle: 'Masuk dengan Google (Gmail) atau Email untuk melindungi akun Anda, aktifkan 2FA, dan sinkronkan progres.',
    subtitleMandatory: 'Autentikasi diperlukan untuk mengakses aplikasi.',
    tabSignIn: 'Masuk',
    tabRegister: 'Buat Akun',
    googleSignInBtn: 'Lanjutkan dengan Gmail / Google',
    orDivider: 'Atau gunakan email dan kata sandi',
    nameLabel: 'Nama Pilihan',
    namePlaceholder: 'Masukkan nama tampilan Anda',
    nameRequiredError: 'Masukkan nama pilihan Anda (minimal 2 karakter).',
    emailLabel: 'Alamat Email',
    emailPlaceholder: 'nama@gmail.com',
    passwordLabel: 'Kata Sandi',
    passwordPlaceholder: '••••••••',
    signInSubmit: 'Masuk dengan Email',
    registerSubmit: 'Buat Akun dengan Email',
    forgotPassword: 'Lupa kata sandi?',
    resetSent: 'Tautan atur ulang kata sandi telah dikirim ke email Anda.',
    enterEmailFirst: 'Masukkan alamat email Anda terlebih dahulu.',
    invalidPasswordLength: 'Kata sandi harus terdiri dari minimal 6 karakter.',
    providerDisabledError: 'Metode masuk ini belum diaktifkan di pengaturan Firebase Authentication.',
    invalidCredError: 'Alamat email atau kata sandi tidak valid.',
    emailInUseError: 'Email ini sudah terdaftar. Coba masuk.',
    invalidEmailError: 'Masukkan alamat email yang valid.',
    sessionAlreadyActiveError: 'Akun ini sedang digunakan di perangkat atau tab lain. Login bersamaan tidak diizinkan.',
    mfaTitle: 'Autentikasi Dua Faktor (2FA)',
    mfaSubtitle: 'Masukkan kode verifikasi 6 digit dari aplikasi autentikator Anda untuk menyelesaikan login.',
    mfaCodeLabel: 'Kode verifikasi 6 digit',
    mfaCodePlaceholder: '123456',
    mfaCodeError: 'Masukkan kode 6 digit yang valid.',
    mfaInvalidCodeError: 'Kode 2FA tidak valid atau kedaluwarsa.',
    mfaTimeoutError: 'Waktu verifikasi 2FA habis. Silakan masuk lagi.',
    mfaVerifyBtn: 'Verifikasi & Masuk',
    mfaBackBtn: 'Kembali ke Halaman Masuk',
    popupClosedError: 'Jendela pop-up login ditutup sebelum selesai.',
    popupBlockedError: 'Pop-up diblokir oleh browser Anda. Izinkan pop-up dan coba lagi.',
    unauthorizedDomainError: (host) =>
      `Domain (${host}) belum terdaftar di Authorized Domains Firebase Authentication.`,
  },
  es: {
    title: 'Cuenta y Seguridad',
    subtitle: 'Inicia sesión con Google (Gmail) o correo para proteger tu cuenta, activar 2FA y sincronizar tu progreso.',
    subtitleMandatory: 'Se requiere autenticación para acceder a la aplicación.',
    tabSignIn: 'Iniciar Sesión',
    tabRegister: 'Crear Cuenta',
    googleSignInBtn: 'Continuar con Gmail / Google',
    orDivider: 'O usa correo y contraseña',
    nameLabel: 'Nombre Elegido',
    namePlaceholder: 'Ingresa tu nombre visible',
    nameRequiredError: 'Por favor ingresa tu nombre elegido (al menos 2 caracteres).',
    emailLabel: 'Correo Electrónico',
    emailPlaceholder: 'nombre@gmail.com',
    passwordLabel: 'Contraseña',
    passwordPlaceholder: '••••••••',
    signInSubmit: 'Iniciar Sesión con Correo',
    registerSubmit: 'Crear Cuenta con Correo',
    forgotPassword: '¿Olvidaste tu contraseña?',
    resetSent: 'Enlace para restablecer la contraseña enviado a tu correo.',
    enterEmailFirst: 'Ingresa tu correo electrónico primero.',
    invalidPasswordLength: 'La contraseña debe tener al menos 6 caracteres.',
    providerDisabledError: 'Este método de acceso aún no está habilitado en Firebase Authentication.',
    invalidCredError: 'Correo electrónico o contraseña incorrectos.',
    emailInUseError: 'Este correo ya está registrado. Intenta iniciar sesión.',
    invalidEmailError: 'Ingresa un correo electrónico válido.',
    sessionAlreadyActiveError: 'Esta cuenta está en uso en otro dispositivo o pestaña. No se permiten inicios simultáneos.',
    mfaTitle: 'Autenticación en Dos Pasos (2FA)',
    mfaSubtitle: 'Ingresa el código de 6 dígitos de tu app de autenticación para finalizar.',
    mfaCodeLabel: 'Código de 6 dígitos',
    mfaCodePlaceholder: '123456',
    mfaCodeError: 'Ingresa un código válido de 6 dígitos.',
    mfaInvalidCodeError: 'Código 2FA inválido o caducado.',
    mfaTimeoutError: 'Se agotó el tiempo de 2FA. Inicia sesión de nuevo.',
    mfaVerifyBtn: 'Verificar y Entrar',
    mfaBackBtn: 'Volver a Iniciar Sesión',
    popupClosedError: 'Se cerró la ventana emergente antes de finalizar.',
    popupBlockedError: 'El navegador bloqueó la ventana emergente. Permítelas e inténtalo de nuevo.',
    unauthorizedDomainError: (host) =>
      `El dominio (${host}) no está en los Dominios Autorizados de Firebase Authentication OAuth.`,
  },
  tr: {
    title: 'Hesap ve Güvenlik',
    subtitle: 'Hesabınızı korumak, 2FA etkinleştirmek ve ilerlemenizi eşitlemek için Google (Gmail) veya E-posta ile giriş yapın.',
    subtitleMandatory: 'Uygulamaya erişmek için kimlik doğrulama gereklidir.',
    tabSignIn: 'Giriş Yap',
    tabRegister: 'Hesap Oluştur',
    googleSignInBtn: 'Gmail / Google ile Devam Et',
    orDivider: 'Veya e-posta ve şifre kullanın',
    nameLabel: 'Seçilen Ad',
    namePlaceholder: 'Görünen adınızı girin',
    nameRequiredError: 'Lütfen adınızı girin (en az 2 karakter).',
    emailLabel: 'E-posta Adresi',
    emailPlaceholder: 'ad@gmail.com',
    passwordLabel: 'Şifre',
    passwordPlaceholder: '••••••••',
    signInSubmit: 'E-posta ile Giriş Yap',
    registerSubmit: 'E-posta ile Hesap Oluştur',
    forgotPassword: 'Şifremi unuttum?',
    resetSent: 'Şifre sıfırlama bağlantısı e-posta adresinize gönderildi.',
    enterEmailFirst: 'Lütfen önce e-posta adresinizi girin.',
    invalidPasswordLength: 'Şifre en az 6 karakter olmalıdır.',
    providerDisabledError: 'Bu giriş yöntemi henüz Firebase Authentication ayarlarında etkin değil.',
    invalidCredError: 'Geçersiz e-posta adresi veya şifre.',
    emailInUseError: 'Bu e-posta zaten kayıtlı. Giriş yapmayı deneyin.',
    invalidEmailError: 'Lütfen geçerli bir e-posta adresi girin.',
    sessionAlreadyActiveError: 'Bu hesap şu anda başka bir cihazda veya sekmede kullanılıyor. Eşzamanlı oturum açılamaz.',
    mfaTitle: 'İki Faktörlü Doğrulama (2FA)',
    mfaSubtitle: 'Girişi tamamlamak için kimlik doğrulama uygulamanızdaki 6 haneli kodu girin.',
    mfaCodeLabel: '6 haneli doğrulama kodu',
    mfaCodePlaceholder: '123456',
    mfaCodeError: 'Lütfen geçerli 6 haneli bir kod girin.',
    mfaInvalidCodeError: 'Geçersiz veya süresi dolmuş 2FA kodu.',
    mfaTimeoutError: '2FA doğrulama süresi doldu. Lütfen tekrar giriş yapın.',
    mfaVerifyBtn: 'Doğrula ve Giriş Yap',
    mfaBackBtn: 'Girişe Dön',
    popupClosedError: 'Giriş penceresi tamamlanmadan kapatıldı.',
    popupBlockedError: 'Tarayıcı açılır pencereyi engelledi. İzin verip tekrar deneyin.',
    unauthorizedDomainError: (host) =>
      `Alan adı (${host}) Firebase Authentication Yetkili Alan Adları listesinde değil.`,
  },
  de: {
    title: 'Konto & Sicherheit',
    subtitle: 'Mit Google (Gmail) oder E-Mail anmelden, um dein Konto zu schützen, 2FA zu aktivieren und deinen Fortschritt zu synchronisieren.',
    subtitleMandatory: 'Für den Zugriff auf die App ist eine Anmeldung erforderlich.',
    tabSignIn: 'Anmelden',
    tabRegister: 'Konto erstellen',
    googleSignInBtn: 'Weiter mit Gmail / Google',
    orDivider: 'Oder mit E-Mail und Passwort',
    nameLabel: 'Gewählter Name',
    namePlaceholder: 'Anzeigenamen eingeben',
    nameRequiredError: 'Bitte gib deinen Namen ein (mindestens 2 Zeichen).',
    emailLabel: 'E-Mail-Adresse',
    emailPlaceholder: 'name@gmail.com',
    passwordLabel: 'Passwort',
    passwordPlaceholder: '••••••••',
    signInSubmit: 'Mit E-Mail anmelden',
    registerSubmit: 'Konto mit E-Mail erstellen',
    forgotPassword: 'Passwort vergessen?',
    resetSent: 'Link zum Zurücksetzen an deine E-Mail-Adresse gesendet.',
    enterEmailFirst: 'Bitte gib zuerst deine E-Mail-Adresse ein.',
    invalidPasswordLength: 'Das Passwort muss mindestens 6 Zeichen lang sein.',
    providerDisabledError: 'Diese Anmeldemethode ist in Firebase Authentication noch nicht aktiviert.',
    invalidCredError: 'Ungültige E-Mail-Adresse oder falsches Passwort.',
    emailInUseError: 'Diese E-Mail ist bereits registriert. Melde dich stattdessen an.',
    invalidEmailError: 'Bitte gib eine gültige E-Mail-Adresse ein.',
    sessionAlreadyActiveError: 'Dieses Konto wird bereits auf einem anderen Gerät oder Tab verwendet. Gleichzeitige Anmeldungen sind nicht zulässig.',
    mfaTitle: 'Zwei-Faktor-Authentifizierung (2FA)',
    mfaSubtitle: 'Gib den 6-stelligen Code aus deiner Authenticator-App ein.',
    mfaCodeLabel: '6-stelliger Bestätigungscode',
    mfaCodePlaceholder: '123456',
    mfaCodeError: 'Bitte gib einen gültigen 6-stelligen Code ein.',
    mfaInvalidCodeError: 'Ungültiger oder abgelaufener 2FA-Code.',
    mfaTimeoutError: '2FA-Zeitüberschreitung. Bitte erneut anmelden.',
    mfaVerifyBtn: 'Bestätigen & Anmelden',
    mfaBackBtn: 'Zurück zur Anmeldung',
    popupClosedError: 'Anmelde-Popup wurde vorzeitig geschlossen.',
    popupBlockedError: 'Popup wurde vom Browser blockiert. Bitte Popups zulassen und erneut versuchen.',
    unauthorizedDomainError: (host) =>
      `Die Domain (${host}) ist nicht in den autorisierten Firebase-OAuth-Domains aufgeführt.`,
  },
  it: {
    title: 'Account e Sicurezza',
    subtitle: 'Accedi con Google (Gmail) o Email per proteggere il tuo account, attivare il 2FA e sincronizzare i progressi.',
    subtitleMandatory: 'L’autenticazione è obbligatoria per accedere all’app.',
    tabSignIn: 'Accedi',
    tabRegister: 'Crea Account',
    googleSignInBtn: 'Continua con Gmail / Google',
    orDivider: 'Oppure usa email e password',
    nameLabel: 'Nome Scelto',
    namePlaceholder: 'Inserisci il nome visualizzato',
    nameRequiredError: 'Inserisci il nome scelto (almeno 2 caratteri).',
    emailLabel: 'Indirizzo Email',
    emailPlaceholder: 'nome@gmail.com',
    passwordLabel: 'Password',
    passwordPlaceholder: '••••••••',
    signInSubmit: 'Accedi con Email',
    registerSubmit: 'Crea Account con Email',
    forgotPassword: 'Password dimenticata?',
    resetSent: 'Link per reimpostare la password inviato alla tua email.',
    enterEmailFirst: 'Inserisci prima il tuo indirizzo email.',
    invalidPasswordLength: 'La password deve avere almeno 6 caratteri.',
    providerDisabledError: 'Questo metodo di accesso non è ancora abilitato su Firebase Authentication.',
    invalidCredError: 'Email o password non validi.',
    emailInUseError: 'Questa email è già registrata. Prova ad accedere.',
    invalidEmailError: 'Inserisci un indirizzo email valido.',
    sessionAlreadyActiveError: 'Questo account è attualmente in uso su un altro dispositivo o scheda. Accessi simultanei non consentiti.',
    mfaTitle: 'Autenticazione a Due Fattori (2FA)',
    mfaSubtitle: 'Inserisci il codice a 6 cifre dalla tua app di autenticazione per completare l’accesso.',
    mfaCodeLabel: 'Codice di verifica a 6 cifre',
    mfaCodePlaceholder: '123456',
    mfaCodeError: 'Inserisci un codice valido a 6 cifre.',
    mfaInvalidCodeError: 'Codice 2FA non valido o scaduto.',
    mfaTimeoutError: 'Tempo scaduto per 2FA. Accedi di nuovo.',
    mfaVerifyBtn: 'Verifica e Accedi',
    mfaBackBtn: 'Torna ad Accedi',
    popupClosedError: 'La finestra popup di accesso è stata chiusa.',
    popupBlockedError: 'Popup bloccato dal browser. Consenti i popup e riprova.',
    unauthorizedDomainError: (host) =>
      `Il dominio (${host}) non è presente nei domini autorizzati di Firebase Authentication OAuth.`,
  },
  fa: {
    title: 'حساب کاربری و امنیت',
    subtitle: 'برای محافظت از حساب کاربری، فعال‌سازی 2FA و همگام‌سازی پیشرفت خود با گوگل (Gmail) یا ایمیل وارد شوید.',
    subtitleMandatory: 'برای دسترسی به برنامه، احراز هویت الزامی است.',
    tabSignIn: 'ورود',
    tabRegister: 'ایجاد حساب',
    googleSignInBtn: 'ادامه با Gmail / Google',
    orDivider: 'یا با ایمیل و رمز عبور',
    nameLabel: 'نام انتخابی',
    namePlaceholder: 'نام نمایشی خود را وارد کنید',
    nameRequiredError: 'لطفاً نام انتخابی خود را وارد کنید (حداقل ۲ حرف).',
    emailLabel: 'نشانی ایمیل',
    emailPlaceholder: 'name@gmail.com',
    passwordLabel: 'رمز عبور',
    passwordPlaceholder: '••••••••',
    signInSubmit: 'ورود با ایمیل',
    registerSubmit: 'ایجاد حساب با ایمیل',
    forgotPassword: 'رمز عبور را فراموش کرده‌اید؟',
    resetSent: 'پیوند بازنشانی رمز عبور به ایمیل شما ارسال شد.',
    enterEmailFirst: 'لطفاً ابتدا نشانی ایمیل خود را وارد کنید.',
    invalidPasswordLength: 'رمز عبور باید حداقل ۶ نویسه باشد.',
    providerDisabledError: 'این روش ورود هنوز در تنظیمات Firebase Authentication فعال نشده است.',
    invalidCredError: 'ایمیل یا رمز عبور نادرست است.',
    emailInUseError: 'این ایمیل قبلاً ثبت شده است. لطفاً وارد شوید.',
    invalidEmailError: 'لطفاً یک نشانی ایمیل معتبر وارد کنید.',
    sessionAlreadyActiveError: 'این حساب هم‌اکنون در دستگاه یا تب دیگری فعال است. ورود هم‌زمان با یک حساب مجاز نیست.',
    mfaTitle: 'احراز هویت دو مرحله‌ای (2FA)',
    mfaSubtitle: 'کد ۶ رقمی برنامه احراز هویت خود را برای تکمیل ورود وارد کنید.',
    mfaCodeLabel: 'کد تأیید ۶ رقمی',
    mfaCodePlaceholder: '123456',
    mfaCodeError: 'لطفاً یک کد ۶ رقمی معتبر وارد کنید.',
    mfaInvalidCodeError: 'کد 2FA نامعتبر یا منقضی شده است.',
    mfaTimeoutError: 'زمان احراز هویت دو مرحله‌ای به پایان رسید. دوباره وارد شوید.',
    mfaVerifyBtn: 'تأیید و ورود',
    mfaBackBtn: 'بازگشت به ورود',
    popupClosedError: 'پنجره ورود پیش از تکمیل بسته شد.',
    popupBlockedError: 'مرورگر پنجره بازشو را مسدود کرد. لطفاً پاپ‌آپ‌ها را مجاز کرده و دوباره تلاش کنید.',
    unauthorizedDomainError: (host) =>
      `دامنه (${host}) در فهرست دامنه‌های مجاز Firebase Authentication OAuth ثبت نشده است.`,
  },
};

export const AuthModal: React.FC<AuthModalProps> = ({
  language,
  defaultDisplayName = '',
  mandatory = false,
  onClose,
}) => {
  const copy = AUTH_COPY[language] ?? AUTH_COPY.en;
  const isAr = language === 'ar' || language === 'fa';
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
  const [copiedOauthField, setCopiedOauthField] = useState<'host' | 'redirect' | null>(null);
  const redirectDiagnostics = getFirebaseRedirectDiagnostics();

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
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return copy.popupClosedError;
    }
    if (code === 'auth/popup-blocked') return copy.popupBlockedError;
    if (code === 'auth/network-request-failed') {
      return isAr
        ? 'تعذر الاتصال بخدمة المصادقة في Firebase. تحقق من اتصال الإنترنت وأعد المحاولة.'
        : 'Could not reach Firebase Authentication. Check your internet connection and retry.';
    }
    if (code === 'auth/too-many-requests') {
      return isAr
        ? 'تم إرسال محاولات كثيرة متتالية. انتظر قليلاً ثم أعد المحاولة.'
        : 'Too many sign-in attempts. Please wait a moment and try again.';
    }
    if (code === 'auth/mobile-bridge-unconfigured' || code === 'auth/mobile-bridge-unreachable') {
      return isAr
        ? `تعذر فتح صفحة المصادقة على النطاق المباشر (${redirectDiagnostics.liveOrigin}). تحقق من اتصالك بالإنترنت ثم أعد المحاولة.`
        : `Could not open the live authentication page (${redirectDiagnostics.liveOrigin}). Please check your internet connection and retry.`;
    }
    if (code === 'auth/mobile-auth-timeout') {
      return isAr
        ? 'انتهت مهلة المصادقة قبل العودة من المتصفح. يرجى المحاولة مرة أخرى.'
        : 'Authentication timed out before returning from the browser. Please try again.';
    }
    if (
      code === 'auth/unauthorized-domain' ||
      code === 'auth/app-not-authorized' ||
      code === 'auth/unauthorized-continue-uri' ||
      code === 'auth/invalid-continue-uri' ||
      code === 'auth/missing-continue-uri'
    ) {
      return copy.unauthorizedDomainError(
        code === 'auth/unauthorized-continue-uri' || code === 'auth/invalid-continue-uri'
          ? redirectDiagnostics.liveDomain
          : authErrorInfo?.hostname || redirectDiagnostics.activeHostname
      );
    }
    if (code === 'auth/redirect-cancelled-by-user') {
      return copy.popupClosedError;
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
              <div className="space-y-2 p-2.5 rounded-xl border border-rose-400/50 bg-rose-950/60 text-rose-200 text-xs">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                  <span>{resolvedError}</span>
                </div>
                {(authErrorInfo?.code === 'auth/unauthorized-domain' ||
                  authErrorInfo?.code === 'auth/app-not-authorized' ||
                  authErrorInfo?.code === 'auth/unauthorized-continue-uri' ||
                  authErrorInfo?.code === 'auth/invalid-continue-uri' ||
                  authErrorInfo?.code === 'auth/operation-not-allowed' ||
                  authErrorInfo?.code === 'auth/popup-blocked') && (
                  <div className="pt-2 border-t border-rose-400/25 space-y-1.5 text-[11px] text-amber-100">
                    <div className="flex flex-wrap items-center justify-between gap-1.5" dir="ltr">
                      <span className="text-slate-300 font-semibold">Domain:</span>
                      <div className="flex items-center gap-1.5 max-w-full">
                        <code className="px-1.5 py-0.5 rounded bg-slate-950/80 border border-slate-700 font-mono text-cyan-200 truncate max-w-[205px]">
                          {redirectDiagnostics.activeHostname}
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(redirectDiagnostics.activeHostname);
                            setCopiedOauthField('host');
                            globalThis.setTimeout(() => setCopiedOauthField(null), 1500);
                          }}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 cursor-pointer"
                        >
                          {copiedOauthField === 'host' ? (
                            <Check className="w-3 h-3 text-emerald-300" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5" dir="ltr">
                      <span className="text-slate-300 font-semibold">Live Redirect:</span>
                      <code className="px-1.5 py-0.5 rounded bg-slate-950/80 border border-slate-700 font-mono text-emerald-200 truncate max-w-[205px]">
                        {redirectDiagnostics.liveRedirectUrl}
                      </code>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5" dir="ltr">
                      <span className="text-slate-300 font-semibold">Redirect URI:</span>
                      <div className="flex items-center gap-1.5 max-w-full">
                        <code className="px-1.5 py-0.5 rounded bg-slate-950/80 border border-slate-700 font-mono text-cyan-200 truncate max-w-[185px]">
                          {redirectDiagnostics.handlerUrl}
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(redirectDiagnostics.handlerUrl);
                            setCopiedOauthField('redirect');
                            globalThis.setTimeout(() => setCopiedOauthField(null), 1500);
                          }}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 cursor-pointer"
                        >
                          {copiedOauthField === 'redirect' ? (
                            <Check className="w-3 h-3 text-emerald-300" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </div>
                    <a
                      href={
                        authErrorInfo?.code === 'auth/operation-not-allowed'
                          ? redirectDiagnostics.consoleProvidersUrl
                          : redirectDiagnostics.consoleDomainsUrl
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 font-semibold underline underline-offset-2"
                    >
                      <span>Firebase Authentication Console</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}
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
