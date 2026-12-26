import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  User as UserIcon,
  X,
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, facebookProvider, googleProvider } from '../firebase';
import { syncUserProfileToFirestore } from '../services/userLessonsService';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthSuccess?: () => void;
}

type AuthMode = 'login' | 'register';

function mapAuthErrorToArabic(
  err: unknown,
  providerType?: 'email' | 'google' | 'facebook'
): {
  message: string;
  setupHint?: string;
} {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: string }).code || '')
      : '';
  const authHandlerUrl = `https://${firebaseConfig.authDomain}/__/auth/handler`;
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';

  switch (code) {
    case 'auth/invalid-email':
      return { message: 'صيغة البريد الإلكتروني غير صحيحة.' };
    case 'auth/user-disabled':
      return { message: 'تم تعطيل هذا الحساب مؤقتاً.' };
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return {
        message:
          providerType === 'facebook'
            ? 'تعذر التحقق من بيانات تطبيق فيسبوك في إعدادات Firebase.'
            : providerType === 'google'
              ? 'تعذر التحقق من بيانات تسجيل الدخول عبر Google. أعد المحاولة أو تحقق من إعداد مزود Google في Firebase.'
            : 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
        setupHint:
          providerType === 'facebook'
            ? `تأكد في لوحة تحكم Firebase (المشروع ${firebaseConfig.projectId}) من إدخال App ID و App Secret الصحيحين لتطبيق Meta for Developers، وإضافة رابط إعادة التوجيه: ${authHandlerUrl}`
            : undefined,
      };
    case 'auth/email-already-in-use':
      return { message: 'هذا البريد الإلكتروني مسجل بالفعل. يمكنك تسجيل الدخول مباشرة.' };
    case 'auth/weak-password':
      return { message: 'كلمة المرور ضعيفة؛ يرجى اختيار 6 أحرف أو أرقام على الأقل.' };
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return { message: 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.' };
    case 'auth/popup-blocked':
      return {
        message: 'حظر المتصفح نافذة تسجيل الدخول المنبثقة. يرجى السماح بالنوافذ المنبثقة ثم المحاولة مجدداً.',
      };
    case 'auth/account-exists-with-different-credential':
      return {
        message: 'هذا البريد الإلكتروني مرتبط بطريقة تسجيل دخول أخرى (مثل جوجل أو البريد الإلكتروني). سجل الدخول بها أولاً.',
      };
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
      return {
        message:
          providerType === 'facebook'
            ? 'تسجيل الدخول بفيسبوك غير مُفعّل بعد في مشروع Firebase.'
            : providerType === 'google'
              ? 'تسجيل الدخول عبر Google غير مُفعّل في مشروع Firebase.'
            : 'لم يتم تفعيل طريقة تسجيل الدخول هذه بعد في إعدادات Firebase للمشروع.',
        setupHint:
          providerType === 'facebook'
            ? `لتشغيل فيسبوك: من Firebase Console (${firebaseConfig.projectId}) -> Authentication -> Sign-in method -> فعّل Facebook وأدخل App ID و App Secret من Meta for Developers، ثم أضف الرابط التالي في Valid OAuth Redirect URIs داخل تطبيق فيسبوك: ${authHandlerUrl}`
            : providerType === 'google'
              ? `من Firebase Console (${firebaseConfig.projectId}) -> Authentication -> Sign-in method، فعّل Google وتأكد من ضبط بريد دعم المشروع. أضف النطاق ${currentHost} إلى Authorized domains.`
            : `من لوحة تحكم Firebase -> Authentication -> Sign-in method، قم بتفعيل مزود الدخول المطلوب مع رابط إعادة التوجيه: ${authHandlerUrl}`,
      };
    case 'auth/unauthorized-domain':
      return {
        message: 'النطاق الحالي غير مضاف إلى النطاقات المصرح بها في Firebase Authentication.',
        setupHint: `من Firebase Console -> Authentication -> Settings -> Authorized domains، أضف النطاق: ${currentHost}`,
      };
    case 'auth/internal-error':
      return {
        message: 'حدث خطأ أثناء الاتصال بنافذة المصادقة الخارجية.',
        setupHint:
          providerType === 'facebook'
            ? `تحقق من تفعيل Facebook في Firebase Console، ومن ضبط App Domains و Valid OAuth Redirect URIs (${authHandlerUrl}) في لوحة مطوري فيسبوك.`
            : providerType === 'google'
              ? `تحقق من تفعيل Google في Firebase Console (${firebaseConfig.projectId}) ومن إضافة النطاق ${currentHost} إلى Authorized domains.`
            : undefined,
      };
    case 'auth/invalid-oauth-client-id':
      return {
        message: 'إعداد عميل OAuth الخاص بتسجيل الدخول عبر Google غير صالح.',
        setupHint: `تحقق من إعداد Google ضمن Firebase Console (${firebaseConfig.projectId}) -> Authentication -> Sign-in method، ومن أن OAuth client مرتبط بالمشروع نفسه.`,
      };
    case 'auth/network-request-failed':
      return { message: 'تعذر الاتصال بالشبكة. تحقق من اتصال الإنترنت ثم أعد المحاولة.' };
    case 'auth/too-many-requests':
      return { message: 'تم إرسال محاولات كثيرة متتالية. يرجى الانتظار قليلاً ثم المحاولة.' };
    default:
      return {
        message:
          err instanceof Error && err.message
            ? err.message
            : 'تعذر إتمام تسجيل الدخول. يرجى المحاولة مرة أخرى.',
      };
  }
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, onAuthSuccess }) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busyProvider, setBusyProvider] = useState<'email' | 'google' | 'facebook' | null>(null);
  const [errorState, setErrorState] = useState<{ message: string; setupHint?: string } | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const resetMessages = () => {
    setErrorState(null);
    setInfoMsg(null);
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    const trimmedEmail = email.trim();
    const trimmedName = fullName.trim();

    if (!trimmedEmail || !password) {
      setErrorState({ message: 'يرجى إدخال البريد الإلكتروني وكلمة المرور.' });
      return;
    }

    if (mode === 'register' && trimmedName.length < 2) {
      setErrorState({ message: 'يرجى إدخال اسم صاحب الحساب (حرفين على الأقل).' });
      return;
    }

    setBusyProvider('email');
    try {
      if (mode === 'register') {
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        await updateProfile(cred.user, { displayName: trimmedName.slice(0, 120) });
        await cred.user.reload();
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Ignore verification email rate limits during signup
        }
        onAuthSuccess?.();
        onClose();
      } else {
        const cred = await signInWithEmailAndPassword(auth, trimmedEmail, password);
        if (cred.user.emailVerified) {
          await syncUserProfileToFirestore(cred.user);
        }
        onAuthSuccess?.();
        onClose();
      }
    } catch (err) {
      setErrorState(mapAuthErrorToArabic(err, 'email'));
    } finally {
      setBusyProvider(null);
    }
  };

  const handleOAuthLogin = async (providerType: 'google' | 'facebook') => {
    resetMessages();
    setBusyProvider(providerType);
    try {
      const provider = providerType === 'google' ? googleProvider : facebookProvider;
      await signInWithPopup(auth, provider);
      onAuthSuccess?.();
      onClose();
    } catch (err) {
      setErrorState(mapAuthErrorToArabic(err, providerType));
    } finally {
      setBusyProvider(null);
    }
  };

  const handleResetPassword = async () => {
    resetMessages();
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorState({ message: 'اكتب بريدك الإلكتروني أولاً لإرسال رابط استعادة كلمة المرور.' });
      return;
    }
    setBusyProvider('email');
    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
      setInfoMsg('تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.');
    } catch (err) {
      setErrorState(mapAuthErrorToArabic(err, 'email'));
    } finally {
      setBusyProvider(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      dir="rtl"
    >
      <div className="w-full max-w-md bg-[#0B1120] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h2 id="auth-modal-title" className="text-lg font-bold text-slate-50">
              {mode === 'login' ? 'تسجيل الدخول إلى حسابك' : 'إنشاء حساب جديد'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              اختر الدخول بالبريد الإلكتروني أو جوجل أو فيسبوك
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة تسجيل الدخول"
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 inline-flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Segmented Mode Switch */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#070B14] border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                resetMessages();
              }}
              className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-300 hover:text-slate-100'
              }`}
            >
              تسجيل الدخول
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                resetMessages();
              }}
              className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-300 hover:text-slate-100'
              }`}
            >
              حساب جديد
            </button>
          </div>

          {/* Feedback messages */}
          {errorState && (
            <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 space-y-1.5 text-xs text-rose-200">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{errorState.message}</span>
              </div>
              {errorState.setupHint && (
                <p className="text-[11px] text-rose-300/90 leading-relaxed pr-6" dir="auto">
                  {errorState.setupHint}
                </p>
              )}
            </div>
          )}

          {infoMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-500/40 flex items-start gap-2 text-xs text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {/* Social Login Buttons (Google + Facebook) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={busyProvider !== null}
              onClick={() => handleOAuthLogin('google')}
              className="h-11 px-4 rounded-xl bg-[#070B14] border border-slate-700 hover:border-sky-400/70 hover:bg-slate-900 text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60"
            >
              {busyProvider === 'google' ? (
                <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
              ) : (
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.24 1.26-.96 2.33-2.04 3.04l3.3 2.56c1.93-1.78 3.04-4.4 3.04-7.5 0-.72-.06-1.41-.19-2.08H12z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 22c2.7 0 4.96-.9 6.62-2.43l-3.3-2.56c-.91.61-2.08.97-3.32.97-2.56 0-4.73-1.73-5.51-4.05H3.08v2.64A9.99 9.99 0 0 0 12 22z"
                  />
                  <path
                    fill="#4A90E2"
                    d="M6.49 13.93A5.99 5.99 0 0 1 6.18 12c0-.67.12-1.32.31-1.93V7.43H3.08A9.99 9.99 0 0 0 2 12c0 1.61.39 3.14 1.08 4.57l3.41-2.64z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M12 6.02c1.47 0 2.79.51 3.83 1.5l2.87-2.87C16.95 3.02 14.7 2 12 2A9.99 9.99 0 0 0 3.08 7.43l3.41 2.64C7.27 7.75 9.44 6.02 12 6.02z"
                  />
                </svg>
              )}
              <span>الدخول بجوجل</span>
            </button>

            <button
              type="button"
              disabled={busyProvider !== null}
              onClick={() => handleOAuthLogin('facebook')}
              className="h-11 px-4 rounded-xl bg-[#1877F2]/15 border border-[#1877F2]/50 hover:bg-[#1877F2]/25 hover:border-[#1877F2] text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60"
            >
              {busyProvider === 'facebook' ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#60A5FA]" />
              ) : (
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#1877F2"
                    d="M24 12.073C24 5.404 18.627 0 12 0S0 5.404 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.41c0-3.025 1.791-4.697 4.533-4.697 1.312 0 2.686.235 2.686.235v2.97h-1.513c-1.491 0-1.956.93-1.956 1.886v2.269h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073z"
                  />
                </svg>
              )}
              <span>الدخول بفيسبوك</span>
            </button>
          </div>

          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-800" />
            <span className="text-[11px] text-slate-500">أو بالبريد الإلكتروني</span>
            <div className="h-px flex-1 bg-slate-800" />
          </div>

          {/* Email & Password Form */}
          <form onSubmit={handleEmailSubmit} className="space-y-4">
            {mode === 'register' && (
              <div className="space-y-1.5">
                <label htmlFor="auth-fullname" className="block text-xs font-medium text-slate-300">
                  اسم صاحب الحساب
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-fullname"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="مثال: إياد محمد"
                    maxLength={120}
                    required
                    className="w-full h-11 pr-10 pl-3.5 rounded-xl bg-[#070B14] border border-slate-800 focus:border-sky-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-600"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300">
                البريد الإلكتروني
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-email"
                  type="email"
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  required
                  className="w-full h-11 pr-10 pl-3.5 rounded-xl bg-[#070B14] border border-slate-800 focus:border-sky-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-600 text-left"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300">
                  كلمة المرور
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={handleResetPassword}
                    className="text-[11px] text-sky-400 hover:text-sky-300 cursor-pointer"
                  >
                    نسيت كلمة المرور؟
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  minLength={6}
                  required
                  className="w-full h-11 pr-10 pl-10 rounded-xl bg-[#070B14] border border-slate-800 focus:border-sky-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-600 text-left"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={busyProvider !== null}
              className="w-full h-11 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              {busyProvider === 'email' && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{mode === 'login' ? 'تسجيل الدخول' : 'إنشاء الحساب والدخول'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
