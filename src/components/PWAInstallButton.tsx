import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Monitor,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'inline';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) {
    return null;
  }

  const appUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://lessonsmapper.app';

  const handleTrigger = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuideModal(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <>
      {variant === 'header' ? (
        <button
          type="button"
          onClick={handleTrigger}
          className="h-10 px-3.5 rounded-xl bg-[#0B1120] border border-emerald-500/40 hover:border-emerald-400 text-emerald-300 font-semibold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>تحميل التطبيق</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleTrigger}
          className="h-10 px-4 rounded-xl bg-emerald-500/15 border border-emerald-500/45 hover:bg-emerald-500/25 hover:border-emerald-400 text-emerald-200 font-semibold text-xs inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>تحميل التطبيق على جهازك</span>
        </button>
      )}

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-download-title"
          dir="rtl"
        >
          <div className="w-full max-w-lg bg-[#0B1120] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-6 py-5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="Lessons Mapper"
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-xl border border-sky-400/30 object-cover"
                />
                <div>
                  <h3 id="pwa-download-title" className="text-base font-bold text-slate-50">
                    تحميل تطبيق Lessons Mapper
                  </h3>
                  <p className="text-xs text-slate-400">
                    ثبّت التطبيق على الهاتف أو الكمبيوتر ليعمل كتطبيق مستقل وسريع
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="إغلاق نافذة التحميل"
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {isInstallable && (
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await install();
                    if (ok) setShowGuideModal(false);
                  }}
                  className="w-full h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>تثبيت التطبيق الآن مباشرة</span>
                </button>
              )}

              {/* Direct Website / App Link */}
              <div className="p-4 rounded-xl bg-[#070B14] border border-slate-800 space-y-2.5">
                <span className="block text-xs font-semibold text-sky-300">
                  رابط تحميل وفتح التطبيق المباشر
                </span>
                <div className="flex items-center gap-2">
                  <div
                    dir="ltr"
                    className="flex-1 px-3 py-2 rounded-lg bg-[#0B1120] border border-slate-800 text-xs text-slate-300 truncate font-mono"
                  >
                    {appUrl}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>تم النسخ</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>نسخ الرابط</span>
                      </>
                    )}
                  </button>
                </div>
                <a
                  href={appUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-10 rounded-xl bg-sky-500/15 border border-sky-500/40 hover:bg-sky-500/25 text-sky-300 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>فتح رابط الموقع في نافذة مستقلة للتثبيت</span>
                </a>
              </div>

              {/* Platform Guide */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div
                  className={`p-4 rounded-xl bg-[#070B14] border space-y-2 ${
                    isIOS ? 'border-sky-500/50' : 'border-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold text-slate-100">
                    <Smartphone className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>الهاتف (أندرويد وآيفون)</span>
                  </div>
                  {isIOS ? (
                    <ol className="space-y-1 text-slate-400 list-decimal list-inside leading-relaxed">
                      <li>افتح الرابط في متصفح Safari.</li>
                      <li>اضغط على زر المشاركة (Share) بالأسفل.</li>
                      <li>اختر «إضافة إلى الشاشة الرئيسية».</li>
                    </ol>
                  ) : (
                    <ol className="space-y-1 text-slate-400 list-decimal list-inside leading-relaxed">
                      <li>افتح الرابط في متصفح Chrome.</li>
                      <li>اضغط قائمة المتصفح (⋮) بالأعلى.</li>
                      <li>اختر «تثبيت التطبيق» أو «الإضافة للشاشة الرئيسية».</li>
                    </ol>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-[#070B14] border border-slate-800 space-y-2">
                  <div className="flex items-center gap-2 font-semibold text-slate-100">
                    <Monitor className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>الكمبيوتر (Windows / Mac)</span>
                  </div>
                  <ol className="space-y-1 text-slate-400 list-decimal list-inside leading-relaxed">
                    <li>افتح الموقع في Chrome أو Edge.</li>
                    <li>اضغط أيقونة التثبيت في شريط العنوان.</li>
                    <li>أكّد «تثبيت / Install» لتشغيله كتطبيق.</li>
                  </ol>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
