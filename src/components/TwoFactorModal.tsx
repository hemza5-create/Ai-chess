import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  MailCheck,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Trash2,
  X,
} from 'lucide-react';
import type { SupportedLanguage } from '../i18n/translations.ts';
import { useFirebase } from '../firebase/FirebaseContext.tsx';
import {
  beginTotpMfaEnrollment,
  completeTotpMfaEnrollment,
  parseFirebaseAuthError,
  reauthenticateCurrentUserWithGoogle,
  reauthenticateCurrentUserWithPassword,
  sendAccountEmailVerification,
  unenrollMfaFactor,
  type TotpEnrollmentDraft,
} from '../firebase/firebaseApp.ts';
import { generateQrMatrix } from '../utils/totpQr.ts';

interface TwoFactorModalProps {
  language: SupportedLanguage;
  onClose: () => void;
}

const TWO_FA_COPY: Record<
  SupportedLanguage,
  {
    title: string;
    subtitle: string;
    accountLabel: string;
    emailVerifiedBadge: string;
    emailUnverifiedBadge: string;
    sendVerifyEmailBtn: string;
    verifyEmailSent: string;
    refreshStatusBtn: string;
    verifyEmailRequiredHint: string;
    statusEnabled: string;
    statusDisabled: string;
    enableBtn: string;
    enrolledFactorsTitle: string;
    removeFactorBtn: string;
    scanQrInstruction: string;
    manualKeyLabel: string;
    copyKeyBtn: string;
    copiedKeyBtn: string;
    enterCodeLabel: string;
    confirmActivateBtn: string;
    cancelSetupBtn: string;
    reauthTitle: string;
    reauthPasswordHint: string;
    reauthGoogleHint: string;
    passwordPlaceholder: string;
    reauthPasswordBtn: string;
    reauthGoogleBtn: string;
    successEnrolled: string;
    successRemoved: string;
    invalidCodeError: string;
    mfaConsoleDisabledError: string;
  }
> = {
  ar: {
    title: 'المصادقة الثنائية (2FA)',
    subtitle: 'احمِ حسابك عبر رمز تحقق متغيّر من تطبيق Google Authenticator أو أي تطبيق مصادقة.',
    accountLabel: 'الحساب النشط',
    emailVerifiedBadge: 'البريد مؤكّد',
    emailUnverifiedBadge: 'البريد غير مؤكّد',
    sendVerifyEmailBtn: 'إرسال رابط تأكيد البريد',
    verifyEmailSent: 'تم إرسال رسالة التأكيد إلى بريدك. افتح الرابط ثم اضغط تحديث الحالة.',
    refreshStatusBtn: 'تحديث الحالة',
    verifyEmailRequiredHint:
      'يشترط Firebase تأكيد البريد الإلكتروني أولاً قبل تفعيل المصادقة الثنائية.',
    statusEnabled: 'المصادقة الثنائية مفعّلة',
    statusDisabled: 'المصادقة الثنائية غير مفعّلة',
    enableBtn: 'تفعيل المصادقة الثنائية الآن',
    enrolledFactorsTitle: 'وسائل المصادقة المفعّلة',
    removeFactorBtn: 'إلغاء التفعيل',
    scanQrInstruction:
      'امسح رمز QR التالي باستخدام Google Authenticator أو أدخل المفتاح السري يدوياً:',
    manualKeyLabel: 'المفتاح السري اليدوي',
    copyKeyBtn: 'نسخ المفتاح',
    copiedKeyBtn: 'تم النسخ',
    enterCodeLabel: 'أدخل الرمز المكون من 6 أرقام من التطبيق',
    confirmActivateBtn: 'تأكيد وتفعيل 2FA',
    cancelSetupBtn: 'إلغاء',
    reauthTitle: 'تأكيد الهوية أولاً',
    reauthPasswordHint: 'أدخل كلمة المرور الحالية لإكمال إعدادات المصادقة الثنائية.',
    reauthGoogleHint: 'أعد تأكيد دخولك عبر نافذة Google لإكمال إعدادات المصادقة الثنائية.',
    passwordPlaceholder: 'كلمة المرور الحالية',
    reauthPasswordBtn: 'تأكيد كلمة المرور',
    reauthGoogleBtn: 'إعادة التحقق عبر Google',
    successEnrolled: 'تم تفعيل المصادقة الثنائية لحسابك بنجاح.',
    successRemoved: 'تم إلغاء المصادقة الثنائية.',
    invalidCodeError: 'يرجى إدخال رمز مكون من 6 أرقام صحيحة.',
    mfaConsoleDisabledError:
      'يرجى تفعيل خيار TOTP ضمن Multi-factor authentication في إعدادات Firebase Authentication (يتطلب ترقية Identity Platform في وحدة تحكم Firebase).',
  },
  en: {
    title: 'Two-Factor Authentication (2FA)',
    subtitle: 'Protect your account with time-based 6-digit codes from Google Authenticator or Authy.',
    accountLabel: 'Active Account',
    emailVerifiedBadge: 'Email Verified',
    emailUnverifiedBadge: 'Email Unverified',
    sendVerifyEmailBtn: 'Send Verification Email',
    verifyEmailSent: 'Verification email sent. Open the link in your inbox, then click Refresh.',
    refreshStatusBtn: 'Refresh Status',
    verifyEmailRequiredHint: 'Firebase requires verifying your email before enrolling 2FA.',
    statusEnabled: '2FA is Enabled',
    statusDisabled: '2FA is Not Enabled',
    enableBtn: 'Enable 2FA Now',
    enrolledFactorsTitle: 'Enrolled Second Factors',
    removeFactorBtn: 'Disable',
    scanQrInstruction: 'Scan this QR code in Google Authenticator or enter the secret key manually:',
    manualKeyLabel: 'Manual Secret Key',
    copyKeyBtn: 'Copy Key',
    copiedKeyBtn: 'Copied',
    enterCodeLabel: 'Enter the 6-digit code from your authenticator app',
    confirmActivateBtn: 'Verify & Enable 2FA',
    cancelSetupBtn: 'Cancel',
    reauthTitle: 'Re-authentication Required',
    reauthPasswordHint: 'Enter your current password to modify 2FA security settings.',
    reauthGoogleHint: 'Confirm your Google sign-in via popup to modify 2FA settings.',
    passwordPlaceholder: 'Current password',
    reauthPasswordBtn: 'Confirm Password',
    reauthGoogleBtn: 'Re-authenticate with Google',
    successEnrolled: 'Two-factor authentication has been enabled on your account.',
    successRemoved: 'Two-factor authentication has been removed.',
    invalidCodeError: 'Please enter a valid 6-digit verification code.',
    mfaConsoleDisabledError:
      'Enable TOTP under Authentication -> Settings -> Multi-factor authentication in Firebase Console (requires Identity Platform).',
  },
  fr: {
    title: 'Authentification à deux facteurs (2FA)',
    subtitle: 'Protégez votre compte avec Google Authenticator ou Authy.',
    accountLabel: 'Compte actif',
    emailVerifiedBadge: 'E-mail vérifié',
    emailUnverifiedBadge: 'E-mail non vérifié',
    sendVerifyEmailBtn: 'Envoyer l’e-mail de vérification',
    verifyEmailSent: 'E-mail envoyé. Validez le lien puis cliquez sur Actualiser.',
    refreshStatusBtn: 'Actualiser',
    verifyEmailRequiredHint: 'Firebase exige la vérification de l’e-mail avant d’activer la 2FA.',
    statusEnabled: '2FA activée',
    statusDisabled: '2FA désactivée',
    enableBtn: 'Activer la 2FA',
    enrolledFactorsTitle: 'Facteurs enregistrés',
    removeFactorBtn: 'Désactiver',
    scanQrInstruction: 'Scannez ce QR code ou saisissez la clé manuellement :',
    manualKeyLabel: 'Clé secrète manuelle',
    copyKeyBtn: 'Copier',
    copiedKeyBtn: 'Copié',
    enterCodeLabel: 'Code à 6 chiffres',
    confirmActivateBtn: 'Vérifier et activer',
    cancelSetupBtn: 'Annuler',
    reauthTitle: 'Ré-authentification requise',
    reauthPasswordHint: 'Saisissez votre mot de passe actuel pour continuer.',
    reauthGoogleHint: 'Confirmez votre compte Google pour continuer.',
    passwordPlaceholder: 'Mot de passe actuel',
    reauthPasswordBtn: 'Confirmer',
    reauthGoogleBtn: 'Vérifier via Google',
    successEnrolled: 'Authentification 2FA activée avec succès.',
    successRemoved: 'Authentification 2FA désactivée.',
    invalidCodeError: 'Veuillez saisir un code à 6 chiffres.',
    mfaConsoleDisabledError:
      'Activez TOTP dans Firebase Console (Authentication -> Settings -> Multi-factor authentication).',
  },
  ru: {
    title: 'Двухфакторная аутентификация (2FA)',
    subtitle: 'Защитите аккаунт с помощью Google Authenticator.',
    accountLabel: 'Аккаунт',
    emailVerifiedBadge: 'Email подтверждён',
    emailUnverifiedBadge: 'Email не подтверждён',
    sendVerifyEmailBtn: 'Отправить письмо подтверждения',
    verifyEmailSent: 'Письмо отправлено. Перейдите по ссылке и нажмите «Обновить».',
    refreshStatusBtn: 'Обновить',
    verifyEmailRequiredHint: 'Перед включением 2FA необходимо подтвердить Email.',
    statusEnabled: '2FA включена',
    statusDisabled: '2FA отключена',
    enableBtn: 'Включить 2FA',
    enrolledFactorsTitle: 'Подключённые факторы',
    removeFactorBtn: 'Отключить',
    scanQrInstruction: 'Отсканируйте QR-код в приложении или введите ключ вручную:',
    manualKeyLabel: 'Секретный ключ',
    copyKeyBtn: 'Копировать',
    copiedKeyBtn: 'Скопировано',
    enterCodeLabel: 'Введите 6-значный код',
    confirmActivateBtn: 'Подтвердить и включить',
    cancelSetupBtn: 'Отмена',
    reauthTitle: 'Требуется повторный вход',
    reauthPasswordHint: 'Введите текущий пароль для продолжения.',
    reauthGoogleHint: 'Подтвердите вход через Google для продолжения.',
    passwordPlaceholder: 'Текущий пароль',
    reauthPasswordBtn: 'Подтвердить',
    reauthGoogleBtn: 'Подтвердить через Google',
    successEnrolled: 'Двухфакторная аутентификация включена.',
    successRemoved: 'Двухфакторная аутентификация отключена.',
    invalidCodeError: 'Введите 6-значный код.',
    mfaConsoleDisabledError:
      'Включите TOTP в Firebase Console (Authentication -> Settings -> Multi-factor authentication).',
  },
  zh: {
    title: '双因素身份验证 (2FA)',
    subtitle: '使用 Google Authenticator 为您的账号添加 6 位动态验证码保护。',
    accountLabel: '当前账号',
    emailVerifiedBadge: '邮箱已验证',
    emailUnverifiedBadge: '邮箱未验证',
    sendVerifyEmailBtn: '发送验证邮件',
    verifyEmailSent: '验证邮件已发送，点击邮件链接后请刷新状态。',
    refreshStatusBtn: '刷新状态',
    verifyEmailRequiredHint: '启用 2FA 前必须先验证您的邮箱地址。',
    statusEnabled: '2FA 已启用',
    statusDisabled: '2FA 未启用',
    enableBtn: '立即启用 2FA',
    enrolledFactorsTitle: '已绑定的验证方式',
    removeFactorBtn: '停用',
    scanQrInstruction: '请使用 Google Authenticator 扫描二维码或手动输入密钥：',
    manualKeyLabel: '手动密钥',
    copyKeyBtn: '复制密钥',
    copiedKeyBtn: '已复制',
    enterCodeLabel: '输入 6 位动态验证码',
    confirmActivateBtn: '验证并启用',
    cancelSetupBtn: '取消',
    reauthTitle: '需要重新验证身份',
    reauthPasswordHint: '请输入当前密码以继续配置 2FA。',
    reauthGoogleHint: '请通过 Google 弹窗重新验证身份。',
    passwordPlaceholder: '当前密码',
    reauthPasswordBtn: '确认密码',
    reauthGoogleBtn: '通过 Google 重新验证',
    successEnrolled: '已成功开启双因素身份验证。',
    successRemoved: '已停用双因素身份验证。',
    invalidCodeError: '请输入 6 位数字验证码。',
    mfaConsoleDisabledError:
      '请在 Firebase 控制台的 Authentication -> Settings -> Multi-factor authentication 中启用 TOTP。',
  },
  pt: {
    title: 'Autenticação em Duas Etapas (2FA)',
    subtitle: 'Proteja sua conta com códigos de 6 dígitos do Google Authenticator ou Authy.',
    accountLabel: 'Conta Ativa',
    emailVerifiedBadge: 'E-mail Verificado',
    emailUnverifiedBadge: 'E-mail Não Verificado',
    sendVerifyEmailBtn: 'Enviar E-mail de Verificação',
    verifyEmailSent: 'E-mail enviado. Abra o link e clique em Atualizar.',
    refreshStatusBtn: 'Atualizar Status',
    verifyEmailRequiredHint: 'O Firebase exige a verificação do e-mail antes de ativar o 2FA.',
    statusEnabled: '2FA Ativado',
    statusDisabled: '2FA Desativado',
    enableBtn: 'Ativar 2FA Agora',
    enrolledFactorsTitle: 'Fatores Configurados',
    removeFactorBtn: 'Desativar',
    scanQrInstruction: 'Escaneie este QR code no Google Authenticator ou insira a chave manualmente:',
    manualKeyLabel: 'Chave Secreta Manual',
    copyKeyBtn: 'Copiar Chave',
    copiedKeyBtn: 'Copiada',
    enterCodeLabel: 'Digite o código de 6 dígitos do aplicativo autenticador',
    confirmActivateBtn: 'Verificar e Ativar 2FA',
    cancelSetupBtn: 'Cancelar',
    reauthTitle: 'Reautenticação Necessária',
    reauthPasswordHint: 'Digite sua senha atual para alterar as configurações de 2FA.',
    reauthGoogleHint: 'Confirme sua conta Google no pop-up para alterar as configurações de 2FA.',
    passwordPlaceholder: 'Senha atual',
    reauthPasswordBtn: 'Confirmar Senha',
    reauthGoogleBtn: 'Reautenticar com Google',
    successEnrolled: 'Autenticação em duas etapas ativada com sucesso.',
    successRemoved: 'Autenticação em duas etapas desativada.',
    invalidCodeError: 'Digite um código válido de 6 dígitos.',
    mfaConsoleDisabledError:
      'Ative o TOTP em Authentication -> Settings -> Multi-factor authentication no Console do Firebase.',
  },
  hi: {
    title: 'दो-चरणीय प्रमाणीकरण (2FA)',
    subtitle: 'Google Authenticator या Authy के 6-अंकीय कोड से अपने खाते को सुरक्षित रखें।',
    accountLabel: 'सक्रिय खाता',
    emailVerifiedBadge: 'ईमेल सत्यापित',
    emailUnverifiedBadge: 'ईमेल असत्यापित',
    sendVerifyEmailBtn: 'सत्यापन ईमेल भेजें',
    verifyEmailSent: 'सत्यापन ईमेल भेजा गया। इनबॉक्स में लिंक खोलें और रिफ्रेश करें।',
    refreshStatusBtn: 'स्थिति रीफ्रेश करें',
    verifyEmailRequiredHint: '2FA चालू करने से पहले Firebase को ईमेल सत्यापन की आवश्यकता होती है।',
    statusEnabled: '2FA सक्षम है',
    statusDisabled: '2FA सक्षम नहीं है',
    enableBtn: 'अभी 2FA सक्षम करें',
    enrolledFactorsTitle: 'पंजीकृत द्वितीयक कारक',
    removeFactorBtn: 'अक्षम करें',
    scanQrInstruction: 'Google Authenticator से यह QR कोड स्कैन करें या कुंजी मैन्युअल दर्ज करें:',
    manualKeyLabel: 'मैन्युअल गुप्त कुंजी',
    copyKeyBtn: 'कुंजी कॉपी करें',
    copiedKeyBtn: 'कॉपी हो गई',
    enterCodeLabel: 'अपने ऑथेंटिकेटर ऐप से 6-अंकीय कोड दर्ज करें',
    confirmActivateBtn: 'सत्यापित करें और 2FA सक्षम करें',
    cancelSetupBtn: 'रद्द करें',
    reauthTitle: 'पुनः प्रमाणीकरण आवश्यक',
    reauthPasswordHint: '2FA सुरक्षा सेटिंग्स बदलने के लिए अपना वर्तमान पासवर्ड दर्ज करें।',
    reauthGoogleHint: '2FA सेटिंग्स बदलने के लिए पॉपअप में Google साइन-इन की पुष्टि करें।',
    passwordPlaceholder: 'वर्तमान पासवर्ड',
    reauthPasswordBtn: 'पासवर्ड की पुष्टि करें',
    reauthGoogleBtn: 'Google से पुनः प्रमाणित करें',
    successEnrolled: 'आपके खाते पर दो-चरणीय प्रमाणीकरण सक्षम हो गया है।',
    successRemoved: 'दो-चरणीय प्रमाणीकरण हटा दिया गया है।',
    invalidCodeError: 'कृपया मान्य 6-अंकीय सत्यापन कोड दर्ज करें।',
    mfaConsoleDisabledError:
      'Firebase कंसोल में Authentication -> Settings -> Multi-factor authentication के तहत TOTP सक्षम करें।',
  },
  id: {
    title: 'Autentikasi Dua Faktor (2FA)',
    subtitle: 'Lindungi akun Anda dengan kode 6 digit dari Google Authenticator atau Authy.',
    accountLabel: 'Akun Aktif',
    emailVerifiedBadge: 'Email Terverifikasi',
    emailUnverifiedBadge: 'Email Belum Terverifikasi',
    sendVerifyEmailBtn: 'Kirim Email Verifikasi',
    verifyEmailSent: 'Email verifikasi terkirim. Buka tautan di kotak masuk lalu klik Segarkan.',
    refreshStatusBtn: 'Segarkan Status',
    verifyEmailRequiredHint: 'Firebase mewajibkan verifikasi email sebelum mengaktifkan 2FA.',
    statusEnabled: '2FA Aktif',
    statusDisabled: '2FA Tidak Aktif',
    enableBtn: 'Aktifkan 2FA Sekarang',
    enrolledFactorsTitle: 'Faktor Kedua Terdaftar',
    removeFactorBtn: 'Nonaktifkan',
    scanQrInstruction: 'Pindai kode QR ini di Google Authenticator atau masukkan kunci secara manual:',
    manualKeyLabel: 'Kunci Rahasia Manual',
    copyKeyBtn: 'Salin Kunci',
    copiedKeyBtn: 'Disalin',
    enterCodeLabel: 'Masukkan kode 6 digit dari aplikasi autentikator Anda',
    confirmActivateBtn: 'Verifikasi & Aktifkan 2FA',
    cancelSetupBtn: 'Batal',
    reauthTitle: 'Diperlukan Autentikasi Ulang',
    reauthPasswordHint: 'Masukkan kata sandi Anda saat ini untuk mengubah pengaturan keamanan 2FA.',
    reauthGoogleHint: 'Konfirmasikan login Google melalui pop-up untuk mengubah pengaturan 2FA.',
    passwordPlaceholder: 'Kata sandi saat ini',
    reauthPasswordBtn: 'Konfirmasi Kata Sandi',
    reauthGoogleBtn: 'Autentikasi Ulang dengan Google',
    successEnrolled: 'Autentikasi dua faktor telah diaktifkan di akun Anda.',
    successRemoved: 'Autentikasi dua faktor telah dinonaktifkan.',
    invalidCodeError: 'Masukkan kode verifikasi 6 digit yang valid.',
    mfaConsoleDisabledError:
      'Aktifkan TOTP pada Authentication -> Settings -> Multi-factor authentication di Konsol Firebase.',
  },
  es: {
    title: 'Autenticación en Dos Pasos (2FA)',
    subtitle: 'Protege tu cuenta con códigos de 6 dígitos de Google Authenticator o Authy.',
    accountLabel: 'Cuenta Activa',
    emailVerifiedBadge: 'Correo Verificado',
    emailUnverifiedBadge: 'Correo Sin Verificar',
    sendVerifyEmailBtn: 'Enviar Correo de Verificación',
    verifyEmailSent: 'Correo enviado. Abre el enlace en tu bandeja y haz clic en Actualizar.',
    refreshStatusBtn: 'Actualizar Estado',
    verifyEmailRequiredHint: 'Firebase requiere verificar tu correo antes de activar 2FA.',
    statusEnabled: '2FA Activada',
    statusDisabled: '2FA Desactivada',
    enableBtn: 'Activar 2FA Ahora',
    enrolledFactorsTitle: 'Factores Registrados',
    removeFactorBtn: 'Desactivar',
    scanQrInstruction: 'Escanea este código QR en Google Authenticator o ingresa la clave manualmente:',
    manualKeyLabel: 'Clave Secreta Manual',
    copyKeyBtn: 'Copiar Clave',
    copiedKeyBtn: 'Copiada',
    enterCodeLabel: 'Ingresa el código de 6 dígitos de tu app de autenticación',
    confirmActivateBtn: 'Verificar y Activar 2FA',
    cancelSetupBtn: 'Cancelar',
    reauthTitle: 'Reautenticación Requerida',
    reauthPasswordHint: 'Ingresa tu contraseña actual para modificar la configuración de 2FA.',
    reauthGoogleHint: 'Confirma tu cuenta de Google en la ventana emergente para modificar 2FA.',
    passwordPlaceholder: 'Contraseña actual',
    reauthPasswordBtn: 'Confirmar Contraseña',
    reauthGoogleBtn: 'Reautenticar con Google',
    successEnrolled: 'Autenticación en dos pasos activada en tu cuenta.',
    successRemoved: 'Autenticación en dos pasos eliminada.',
    invalidCodeError: 'Ingresa un código de verificación válido de 6 dígitos.',
    mfaConsoleDisabledError:
      'Habilita TOTP en Authentication -> Settings -> Multi-factor authentication en Firebase Console.',
  },
  tr: {
    title: 'İki Faktörlü Doğrulama (2FA)',
    subtitle: 'Hesabınızı Google Authenticator veya Authy’den alınan 6 haneli kodlarla koruyun.',
    accountLabel: 'Etkin Hesap',
    emailVerifiedBadge: 'E-posta Doğrulandı',
    emailUnverifiedBadge: 'E-posta Doğrulanmadı',
    sendVerifyEmailBtn: 'Doğrulama E-postası Gönder',
    verifyEmailSent: 'Doğrulama e-postası gönderildi. Bağlantıyı açın ve Yenile’ye tıklayın.',
    refreshStatusBtn: 'Durumu Yenile',
    verifyEmailRequiredHint: '2FA eklemeden önce Firebase e-posta doğrulaması gerektirir.',
    statusEnabled: '2FA Etkin',
    statusDisabled: '2FA Etkin Değil',
    enableBtn: '2FA’yı Şimdi Etkinleştir',
    enrolledFactorsTitle: 'Kayıtlı İkinci Faktörler',
    removeFactorBtn: 'Devre Dışı Bırak',
    scanQrInstruction: 'Bu QR kodunu Google Authenticator ile tarayın veya anahtarı manuel girin:',
    manualKeyLabel: 'Manuel Gizli Anahtar',
    copyKeyBtn: 'Anahtarı Kopyala',
    copiedKeyBtn: 'Kopyalandı',
    enterCodeLabel: 'Doğrulayıcı uygulamanızdaki 6 haneli kodu girin',
    confirmActivateBtn: 'Doğrula ve 2FA’yı Etkinleştir',
    cancelSetupBtn: 'İptal',
    reauthTitle: 'Yeniden Kimlik Doğrulama Gerekli',
    reauthPasswordHint: '2FA güvenlik ayarlarını değiştirmek için mevcut şifrenizi girin.',
    reauthGoogleHint: '2FA ayarlarını değiştirmek için Google oturumunuzu doğrulayın.',
    passwordPlaceholder: 'Mevcut şifre',
    reauthPasswordBtn: 'Şifreyi Onayla',
    reauthGoogleBtn: 'Google ile Yeniden Doğrula',
    successEnrolled: 'Hesabınızda iki faktörlü doğrulama etkinleştirildi.',
    successRemoved: 'İki faktörlü doğrulama kaldırıldı.',
    invalidCodeError: 'Lütfen geçerli 6 haneli doğrulama kodunu girin.',
    mfaConsoleDisabledError:
      'Firebase Konsolu’nda Authentication -> Settings -> Multi-factor authentication altından TOTP’yi etkinleştirin.',
  },
  de: {
    title: 'Zwei-Faktor-Authentifizierung (2FA)',
    subtitle: 'Schütze dein Konto mit zeitbasierten 6-stelligen Codes von Google Authenticator oder Authy.',
    accountLabel: 'Aktives Konto',
    emailVerifiedBadge: 'E-Mail verifiziert',
    emailUnverifiedBadge: 'E-Mail nicht verifiziert',
    sendVerifyEmailBtn: 'Bestätigungs-E-Mail senden',
    verifyEmailSent: 'Bestätigungs-E-Mail gesendet. Öffne den Link und klicke auf Aktualisieren.',
    refreshStatusBtn: 'Status aktualisieren',
    verifyEmailRequiredHint: 'Firebase erfordert vor der 2FA-Aktivierung eine verifizierte E-Mail.',
    statusEnabled: '2FA ist aktiviert',
    statusDisabled: '2FA ist nicht aktiviert',
    enableBtn: '2FA jetzt aktivieren',
    enrolledFactorsTitle: 'Registrierte Faktoren',
    removeFactorBtn: 'Deaktivieren',
    scanQrInstruction: 'Scanne diesen QR-Code in Google Authenticator oder gib den Schlüssel manuell ein:',
    manualKeyLabel: 'Manueller geheimer Schlüssel',
    copyKeyBtn: 'Schlüssel kopieren',
    copiedKeyBtn: 'Kopiert',
    enterCodeLabel: 'Gib den 6-stelligen Code deiner Authenticator-App ein',
    confirmActivateBtn: 'Bestätigen & 2FA aktivieren',
    cancelSetupBtn: 'Abbrechen',
    reauthTitle: 'Erneute Anmeldung erforderlich',
    reauthPasswordHint: 'Gib dein aktuelles Passwort ein, um 2FA-Einstellungen zu ändern.',
    reauthGoogleHint: 'Bestätige deine Google-Anmeldung im Popup, um 2FA zu ändern.',
    passwordPlaceholder: 'Aktuelles Passwort',
    reauthPasswordBtn: 'Passwort bestätigen',
    reauthGoogleBtn: 'Mit Google bestätigen',
    successEnrolled: 'Zwei-Faktor-Authentifizierung wurde für dein Konto aktiviert.',
    successRemoved: 'Zwei-Faktor-Authentifizierung wurde entfernt.',
    invalidCodeError: 'Bitte gib einen gültigen 6-stelligen Bestätigungscode ein.',
    mfaConsoleDisabledError:
      'Aktiviere TOTP in der Firebase Console unter Authentication -> Settings -> Multi-factor authentication.',
  },
  it: {
    title: 'Autenticazione a Due Fattori (2FA)',
    subtitle: 'Proteggi il tuo account con codici a 6 cifre di Google Authenticator o Authy.',
    accountLabel: 'Account Attivo',
    emailVerifiedBadge: 'Email Verificata',
    emailUnverifiedBadge: 'Email Non Verificata',
    sendVerifyEmailBtn: 'Invia Email di Verifica',
    verifyEmailSent: 'Email di verifica inviata. Apri il link nella posta e clicca su Aggiorna.',
    refreshStatusBtn: 'Aggiorna Stato',
    verifyEmailRequiredHint: 'Firebase richiede la verifica dell’email prima di attivare il 2FA.',
    statusEnabled: '2FA Attivato',
    statusDisabled: '2FA Non Attivato',
    enableBtn: 'Attiva 2FA Ora',
    enrolledFactorsTitle: 'Fattori Registrati',
    removeFactorBtn: 'Disattiva',
    scanQrInstruction: 'Scansiona questo codice QR in Google Authenticator o inserisci la chiave manualmente:',
    manualKeyLabel: 'Chiave Segreta Manuale',
    copyKeyBtn: 'Copia Chiave',
    copiedKeyBtn: 'Copiata',
    enterCodeLabel: 'Inserisci il codice a 6 cifre dalla tua app di autenticazione',
    confirmActivateBtn: 'Verifica e Attiva 2FA',
    cancelSetupBtn: 'Annulla',
    reauthTitle: 'Riautenticazione Richiesta',
    reauthPasswordHint: 'Inserisci la password attuale per modificare le impostazioni 2FA.',
    reauthGoogleHint: 'Conferma l’accesso Google tramite popup per modificare il 2FA.',
    passwordPlaceholder: 'Password attuale',
    reauthPasswordBtn: 'Conferma Password',
    reauthGoogleBtn: 'Riautentica con Google',
    successEnrolled: 'Autenticazione a due fattori attivata sul tuo account.',
    successRemoved: 'Autenticazione a due fattori rimossa.',
    invalidCodeError: 'Inserisci un codice di verifica valido a 6 cifre.',
    mfaConsoleDisabledError:
      'Abilita TOTP in Authentication -> Settings -> Multi-factor authentication nella Console Firebase.',
  },
  fa: {
    title: 'احراز هویت دو مرحله‌ای (2FA)',
    subtitle: 'از حساب خود با کدهای ۶ رقمی متغیر Google Authenticator یا Authy محافظت کنید.',
    accountLabel: 'حساب فعال',
    emailVerifiedBadge: 'ایمیل تأیید شد',
    emailUnverifiedBadge: 'ایمیل تأیید نشده',
    sendVerifyEmailBtn: 'ارسال ایمیل تأیید',
    verifyEmailSent: 'ایمیل تأیید ارسال شد. پیوند را باز کنید و سپس بروزرسانی را بزنید.',
    refreshStatusBtn: 'بروزرسانی وضعیت',
    verifyEmailRequiredHint: 'Firebase پیش از فعال‌سازی 2FA نیاز به تأیید ایمیل دارد.',
    statusEnabled: '2FA فعال است',
    statusDisabled: '2FA فعال نیست',
    enableBtn: 'فعال‌سازی فوری 2FA',
    enrolledFactorsTitle: 'روش‌های تأیید ثبت‌شده',
    removeFactorBtn: 'غیرفعال کردن',
    scanQrInstruction: 'این کد QR را با Google Authenticator اسکن کنید یا کلید را دستی وارد کنید:',
    manualKeyLabel: 'کلید محرمانه دستی',
    copyKeyBtn: 'کپی کلید',
    copiedKeyBtn: 'کپی شد',
    enterCodeLabel: 'کد ۶ رقمی برنامه احراز هویت را وارد کنید',
    confirmActivateBtn: 'تأیید و فعال‌سازی 2FA',
    cancelSetupBtn: 'لغو',
    reauthTitle: 'تأیید مجدد هویت لازم است',
    reauthPasswordHint: 'برای تغییر تنظیمات امنیتی 2FA رمز عبور فعلی خود را وارد کنید.',
    reauthGoogleHint: 'برای تغییر تنظیمات 2FA ورود خود با Google را در پاپ‌آپ تأیید کنید.',
    passwordPlaceholder: 'رمز عبور فعلی',
    reauthPasswordBtn: 'تأیید رمز عبور',
    reauthGoogleBtn: 'تأیید مجدد با Google',
    successEnrolled: 'احراز هویت دو مرحله‌ای با موفقیت برای حساب شما فعال شد.',
    successRemoved: 'احراز هویت دو مرحله‌ای غیرفعال شد.',
    invalidCodeError: 'لطفاً یک کد تأیید ۶ رقمی معتبر وارد کنید.',
    mfaConsoleDisabledError:
      'گزینه TOTP را در کنسول Firebase بخش Authentication -> Settings -> Multi-factor authentication فعال کنید.',
  },
};

export const TwoFactorModal: React.FC<TwoFactorModalProps> = ({ language, onClose }) => {
  const copy = TWO_FA_COPY[language] ?? TWO_FA_COPY.en;
  const isAr = language === 'ar' || language === 'fa';
  const { user, enrolledMfaFactors, refreshAuthUser } = useFirebase();

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [draft, setDraft] = useState<TotpEnrollmentDraft | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [pendingReauthAction, setPendingReauthAction] = useState<
    { type: 'enroll' } | { type: 'unenroll'; factorUid: string } | null
  >(null);
  const [reauthPassword, setReauthPassword] = useState('');

  const qrMatrix = useMemo(() => {
    if (!draft?.qrCodeUrl) return null;
    try {
      return generateQrMatrix(draft.qrCodeUrl);
    } catch {
      return null;
    }
  }, [draft?.qrCodeUrl]);

  if (!user || user.isAnonymous) {
    return null;
  }

  const usesGoogleProvider = user.providerData.some((p) => p.providerId === 'google.com');
  const usesPasswordProvider = user.providerData.some((p) => p.providerId === 'password');

  const formatMfaError = (err: unknown): string => {
    const parsed = parseFirebaseAuthError(err);
    if (
      parsed.code === 'auth/operation-not-allowed' ||
      parsed.code === 'auth/unsupported-first-factor' ||
      parsed.code === 'auth/admin-restricted-operation'
    ) {
      return copy.mfaConsoleDisabledError;
    }
    if (parsed.code === 'auth/unverified-email') {
      return copy.verifyEmailRequiredHint;
    }
    if (parsed.code === 'auth/invalid-verification-code') {
      return copy.invalidCodeError;
    }
    return parsed.message;
  };

  const handleSendVerificationEmail = async () => {
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await sendAccountEmailVerification();
      setNoticeMsg(copy.verifyEmailSent);
    } catch (err) {
      setErrorMsg(formatMfaError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshUser = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await refreshAuthUser();
    } finally {
      setBusy(false);
    }
  };

  const startEnrollmentFlow = async () => {
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const nextDraft = await beginTotpMfaEnrollment(user.email || user.displayName || user.uid);
      setDraft(nextDraft);
      setTotpCode('');
      setPendingReauthAction(null);
    } catch (err) {
      const parsed = parseFirebaseAuthError(err);
      if (parsed.code === 'auth/requires-recent-login') {
        setPendingReauthAction({ type: 'enroll' });
      } else {
        setErrorMsg(formatMfaError(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const digits = totpCode.replace(/\D+/g, '');
    if (digits.length !== 6) {
      setErrorMsg(copy.invalidCodeError);
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await completeTotpMfaEnrollment(draft.secret, digits, 'Google Authenticator');
      await refreshAuthUser();
      setDraft(null);
      setTotpCode('');
      setNoticeMsg(copy.successEnrolled);
    } catch (err) {
      setErrorMsg(formatMfaError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveFactor = async (factorUid: string) => {
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await unenrollMfaFactor(factorUid);
      await refreshAuthUser();
      setPendingReauthAction(null);
      setNoticeMsg(copy.successRemoved);
    } catch (err) {
      const parsed = parseFirebaseAuthError(err);
      if (parsed.code === 'auth/requires-recent-login') {
        setPendingReauthAction({ type: 'unenroll', factorUid });
      } else {
        setErrorMsg(formatMfaError(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const resumePendingReauth = async () => {
    const action = pendingReauthAction;
    setPendingReauthAction(null);
    if (!action) return;
    if (action.type === 'enroll') {
      await startEnrollmentFlow();
    } else {
      await handleRemoveFactor(action.factorUid);
    }
  };

  const handlePasswordReauth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reauthPassword) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await reauthenticateCurrentUserWithPassword(reauthPassword);
      setReauthPassword('');
      await resumePendingReauth();
    } catch (err) {
      setErrorMsg(formatMfaError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleReauth = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await reauthenticateCurrentUserWithGoogle();
      await resumePendingReauth();
    } catch (err) {
      setErrorMsg(formatMfaError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        className="max-w-md w-full rounded-2xl border border-slate-700/80 bg-[#111827]/95 backdrop-blur-md p-5 sm:p-6 shadow-2xl space-y-4 my-auto"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-300 shrink-0" />
              <span>{copy.title}</span>
            </h3>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">{copy.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Account & Verification Summary */}
        <div className="p-3 rounded-xl border border-slate-800 bg-slate-950/65 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-400">{copy.accountLabel}</span>
            <span dir="ltr" className="font-mono font-semibold text-white truncate max-w-[220px]">
              {user.email || user.displayName || user.uid}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span
              className={`font-semibold ${
                user.emailVerified ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              {user.emailVerified ? copy.emailVerifiedBadge : copy.emailUnverifiedBadge}
            </span>
            <span
              className={`font-semibold ${
                enrolledMfaFactors.length > 0 ? 'text-emerald-300' : 'text-slate-400'
              }`}
            >
              {enrolledMfaFactors.length > 0 ? copy.statusEnabled : copy.statusDisabled}
            </span>
          </div>
        </div>

        {/* Unverified Email Gate */}
        {!user.emailVerified && (
          <div className="p-3.5 rounded-xl border border-amber-400/45 bg-amber-500/10 text-amber-100 text-xs space-y-2.5">
            <p className="leading-relaxed">{copy.verifyEmailRequiredHint}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSendVerificationEmail()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-950 bg-amber-300 hover:bg-amber-200 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                <MailCheck className="w-3.5 h-3.5" />
                <span>{copy.sendVerifyEmailBtn}</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRefreshUser()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-600 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                <span>{copy.refreshStatusBtn}</span>
              </button>
            </div>
          </div>
        )}

        {/* Reauthentication Challenge */}
        {pendingReauthAction && (
          <div className="p-3.5 rounded-xl border border-cyan-400/45 bg-cyan-500/10 space-y-3 text-xs">
            <div className="font-bold text-cyan-200">{copy.reauthTitle}</div>
            {usesGoogleProvider && (
              <div className="space-y-2">
                <p className="text-slate-200">{copy.reauthGoogleHint}</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleGoogleReauth()}
                  className="w-full py-2 px-3 font-bold text-slate-950 bg-white hover:bg-slate-100 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {copy.reauthGoogleBtn}
                </button>
              </div>
            )}
            {(usesPasswordProvider || !usesGoogleProvider) && (
              <form onSubmit={(e) => void handlePasswordReauth(e)} className="space-y-2">
                <p className="text-slate-200">{copy.reauthPasswordHint}</p>
                <div className="relative">
                  <Lock className="w-3.5 h-3.5 text-slate-500 absolute top-1/2 -translate-y-1/2 start-3" />
                  <input
                    type="password"
                    dir="ltr"
                    required
                    value={reauthPassword}
                    onChange={(e) => setReauthPassword(e.target.value)}
                    placeholder={copy.passwordPlaceholder}
                    className="w-full ps-8 pe-3 py-2 text-xs text-white bg-slate-950 border border-slate-700 rounded-lg focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2 px-3 font-bold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {copy.reauthPasswordBtn}
                </button>
              </form>
            )}
          </div>
        )}

        {/* Active Enrolled Factors */}
        {enrolledMfaFactors.length > 0 && !draft && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-300">{copy.enrolledFactorsTitle}</div>
            {enrolledMfaFactors.map((factor) => (
              <div
                key={factor.uid}
                className="flex items-center justify-between gap-2 p-3 rounded-xl border border-emerald-400/35 bg-emerald-500/10 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span className="font-semibold text-white truncate">
                    {factor.displayName || 'Authenticator App'}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRemoveFactor(factor.uid)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-rose-200 bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 rounded-lg cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{copy.removeFactorBtn}</span>
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Active TOTP QR Setup */}
        {draft ? (
          <form onSubmit={(e) => void handleCompleteEnrollment(e)} className="space-y-3.5">
            <p className="text-xs text-slate-200 leading-relaxed">{copy.scanQrInstruction}</p>

            {qrMatrix && (
              <div className="flex justify-center">
                <div className="p-3 rounded-xl bg-white shadow-inner">
                  <svg
                    width={168}
                    height={168}
                    viewBox={`0 0 ${qrMatrix.length} ${qrMatrix.length}`}
                    shapeRendering="crispEdges"
                    aria-label="TOTP QR Code"
                  >
                    <rect width={qrMatrix.length} height={qrMatrix.length} fill="#ffffff" />
                    {qrMatrix.map((row, r) =>
                      row.map((dark, c) =>
                        dark ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0f172a" /> : null
                      )
                    )}
                  </svg>
                </div>
              </div>
            )}

            <div className="p-2.5 rounded-xl border border-slate-700/80 bg-slate-950/80 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>{copy.manualKeyLabel}</span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(draft.secretKey);
                    setCopiedSecret(true);
                    globalThis.setTimeout(() => setCopiedSecret(false), 1600);
                  }}
                  className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 font-semibold cursor-pointer"
                >
                  {copiedSecret ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedSecret ? copy.copiedKeyBtn : copy.copyKeyBtn}</span>
                </button>
              </div>
              <code
                dir="ltr"
                className="block text-xs font-mono text-amber-200 break-all select-all text-center py-1"
              >
                {draft.secretKey}
              </code>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">
                {copy.enterCodeLabel}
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
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D+/g, '').slice(0, 6))}
                  placeholder="123456"
                  className="w-full ps-9 pe-3 py-2.5 text-center text-base font-mono font-bold tracking-[0.3em] text-white bg-slate-950/90 border border-slate-700/80 rounded-xl focus:outline-none focus:border-emerald-400"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-60 rounded-xl cursor-pointer"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                <span>{copy.confirmActivateBtn}</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setDraft(null);
                  setTotpCode('');
                  setErrorMsg(null);
                }}
                className="px-3.5 py-2.5 text-xs font-bold text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-xl cursor-pointer"
              >
                {copy.cancelSetupBtn}
              </button>
            </div>
          </form>
        ) : (
          user.emailVerified &&
          !pendingReauthAction && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void startEnrollmentFlow()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : enrolledMfaFactors.length > 0 ? (
                <ShieldCheck className="w-4 h-4" />
              ) : (
                <ShieldOff className="w-4 h-4" />
              )}
              <span>{copy.enableBtn}</span>
            </button>
          )
        )}

        {errorMsg && (
          <div className="flex items-start gap-2 p-2.5 rounded-xl border border-rose-400/50 bg-rose-950/60 text-rose-200 text-xs">
            <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{errorMsg}</span>
          </div>
        )}

        {noticeMsg && (
          <div className="p-2.5 rounded-xl border border-emerald-400/50 bg-emerald-950/60 text-emerald-200 text-xs leading-relaxed">
            {noticeMsg}
          </div>
        )}
      </div>
    </div>
  );
};
