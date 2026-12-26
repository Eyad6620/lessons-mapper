import React, { useState } from 'react';
import {
  BookOpenCheck,
  Check,
  Copy,
  Target,
  BookMarked,
  Calculator,
  Lightbulb,
  AlertTriangle,
  FileDown,
  Loader2,
  Globe,
  ExternalLink,
} from 'lucide-react';
import type { LessonPackage } from '../types/lesson';
import { exportLessonSummaryPdf } from '../utils/pdfExport';
import { getUiText, translateStageLabel, translateTermLabel, type UiLanguage } from '../utils/i18n';
import { LessonAudioPlayer } from './LessonAudioPlayer';

interface LessonSummaryViewProps {
  lesson: LessonPackage;
  uiLang?: UiLanguage;
}

export const LessonSummaryView: React.FC<LessonSummaryViewProps> = ({ lesson, uiLang = 'ar' }) => {
  const t = getUiText(uiLang);
  const [copied, setCopied] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const handleDownloadPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await exportLessonSummaryPdf(lesson);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleCopySummary = async () => {
    const lines: string[] = [
      `${lesson.title}`,
      [
        lesson.language,
        lesson.country,
        translateStageLabel(lesson.stage, uiLang),
        lesson.grade,
        translateTermLabel(lesson.term, uiLang),
      ]
        .filter(Boolean)
        .join(' · '),
      '',
      lesson.overview,
      '',
      'أهداف التعلم:',
      ...lesson.learningObjectives.map((obj, i) => `${i + 1}. ${obj}`),
      '',
      ...lesson.summarySections.flatMap((sec, i) => [
        `0${i + 1}. ${sec.heading}`,
        sec.content,
        ...sec.keyPoints.map((pt) => `- ${pt}`),
        sec.formulaOrRule ? `القاعدة الذهبية: ${sec.formulaOrRule}` : '',
        sec.solvedExample ? `مثال تطبيقي محلول: ${sec.solvedExample}` : '',
        '',
      ]),
      ...(lesson.commonMistakes && lesson.commonMistakes.length > 0
        ? [
            'أخطاء شائعة ونصائح الامتحان:',
            ...lesson.commonMistakes.map((m, i) => `${i + 1}. ${m}`),
          ]
        : []),
    ];

    try {
      await navigator.clipboard.writeText(lines.filter(Boolean).join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  return (
    <div className="space-y-8">
      {/* Executive Overview & Objectives */}
      <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-6 md:p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800/80 pb-5">
          <div className="space-y-2 max-w-3xl">
            <div className="flex items-center gap-2 text-xs text-sky-400 font-medium">
              <BookOpenCheck className="w-4 h-4 shrink-0" />
              <span>{t.summarySectionBadge}</span>
            </div>
            <h2 className="text-xl md:text-2xl font-bold text-slate-50 leading-snug" dir="auto">
              {lesson.title}
            </h2>
            <p className="text-sm md:text-base text-slate-300 leading-relaxed" dir="auto">
              {lesson.overview}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isExportingPdf}
              className="h-10 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-400 text-xs font-semibold text-slate-950 flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {isExportingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileDown className="w-4 h-4" />
              )}
              <span>{isExportingPdf ? t.preparingPdf : t.downloadSummaryPdf}</span>
            </button>

            <button
              type="button"
              onClick={handleCopySummary}
              className="h-10 px-4 rounded-xl bg-[#070B14] border border-slate-800 hover:border-sky-500/50 text-xs font-medium text-slate-200 flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span className="text-emerald-300">{t.summaryCopied}</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-slate-400" />
                  <span>{t.copySummary}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Fun Interactive Voice Summary Player */}
        <LessonAudioPlayer lesson={lesson} uiLang={uiLang} />

        {/* Learning Objectives */}
        {lesson.learningObjectives.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <Target className="w-4 h-4 text-sky-400 shrink-0" />
              <span>{t.learningObjectivesTitle} ({lesson.learningObjectives.length})</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {lesson.learningObjectives.map((obj, idx) => (
                <div
                  key={`obj-${idx}`}
                  className="p-3.5 rounded-xl bg-[#070B14] border border-slate-800/80 flex items-start gap-3"
                >
                  <span className="font-mono-tabular text-xs font-semibold text-sky-400 mt-0.5 shrink-0">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="text-sm text-slate-300 leading-relaxed">{obj}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Main Detailed Sections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {lesson.summarySections.map((sec, idx) => (
          <section
            key={`sec-${idx}`}
            className="bg-[#0B1120] border border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-5"
          >
            <div className="space-y-4">
              <div className="flex items-baseline gap-2.5 border-b border-slate-800/80 pb-3">
                <span className="font-mono-tabular text-xs font-semibold text-sky-400">
                  {String(idx + 1).padStart(2, '0')}.
                </span>
                <h3 className="text-lg font-bold text-slate-50 leading-snug" dir="auto">{sec.heading}</h3>
              </div>

              <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-line" dir="auto">
                {sec.content}
              </p>

              {sec.keyPoints.length > 0 && (
                <ul className="space-y-2 pt-1" dir="auto">
                  {sec.keyPoints.map((point, pIdx) => (
                    <li
                      key={`pt-${idx}-${pIdx}`}
                      className="flex items-start gap-2.5 text-sm text-slate-200 leading-relaxed"
                    >
                      <span className="text-sky-400 mt-1.5 text-[10px] shrink-0">◆</span>
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-3">
              {sec.formulaOrRule && sec.formulaOrRule.trim() !== '' && (
                <div className="p-3.5 rounded-xl bg-[#070B14] border border-sky-500/25 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-sky-400">
                    <Calculator className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.formulaRuleLabel}</span>
                  </div>
                  <p className="font-mono-tabular text-xs md:text-sm text-slate-100 leading-relaxed" dir="auto">
                    {sec.formulaOrRule}
                  </p>
                </div>
              )}

              {sec.solvedExample && sec.solvedExample.trim() !== '' && (
                <div className="p-3.5 rounded-xl bg-[#070B14] border border-emerald-500/25 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                    <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.solvedExampleLabel}</span>
                  </div>
                  <p className="text-xs md:text-sm text-slate-200 leading-relaxed whitespace-pre-line" dir="auto">
                    {sec.solvedExample}
                  </p>
                </div>
              )}
            </div>
          </section>
        ))}
      </div>

      {/* Common Mistakes & Exam Tips */}
      {lesson.commonMistakes && lesson.commonMistakes.length > 0 && (
        <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-6 md:p-8 space-y-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{t.commonMistakesTitle}</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {lesson.commonMistakes.map((mistake, idx) => (
              <div
                key={`mistake-${idx}`}
                className="p-4 rounded-xl bg-[#070B14] border border-amber-500/20 flex items-start gap-3"
              >
                <span className="font-mono-tabular text-xs font-semibold text-amber-400 mt-0.5 shrink-0">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <p className="text-xs md:text-sm text-slate-200 leading-relaxed" dir="auto">{mistake}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Key Terms Glossary */}
      {lesson.keyTerms.length > 0 && (
        <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-6 md:p-8 space-y-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <BookMarked className="w-4 h-4 text-sky-400 shrink-0" />
            <span>{t.keyTermsTitle} ({lesson.keyTerms.length})</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {lesson.keyTerms.map((item, idx) => (
              <div
                key={`term-${idx}`}
                className="p-4 rounded-xl bg-[#070B14] border border-slate-800/80 space-y-1.5"
              >
                <h4 className="text-sm font-bold text-sky-300">{item.term}</h4>
                <p className="text-xs md:text-sm text-slate-300 leading-relaxed">
                  {item.definition}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
      {/* Verified Search & Encyclopedia Sources */}
      {lesson.googleSources && lesson.googleSources.length > 0 && (() => {
        const directSources = lesson.googleSources.filter((s) => s.domain !== 'google.com');
        const displaySources = (directSources.length > 0 ? directSources : lesson.googleSources).slice(0, 6);
        const headingText = uiLang === 'ar'
          ? 'مصادر البحث المعتمدة لهذا الملخص والخريطة'
          : 'Verified Sources Used for Summary & Mind Map';
        return (
          <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <Globe className="w-4 h-4 text-sky-400 shrink-0" />
              <span>{headingText}</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className="font-mono-tabular text-xs font-normal text-slate-400">
                {displaySources.length}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3">
              {displaySources.map((src, idx) => (
                <a
                  key={`sum-src-${idx}`}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group py-2 border-b border-slate-800/80 flex items-start justify-between gap-2 text-xs hover:border-sky-500/40 transition-colors"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p
                      dir="auto"
                      className="font-medium text-slate-200 group-hover:text-sky-300 transition-colors truncate"
                    >
                      {src.title}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">{src.domain}</p>
                  </div>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-500 group-hover:text-sky-400 shrink-0 mt-0.5 transition-colors" />
                </a>
              ))}
            </div>
          </div>
        );
      })()}
    </div>
  );
};
