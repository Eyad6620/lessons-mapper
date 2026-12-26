import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Sparkles,
  ArrowLeft,
  Layers,
  GraduationCap,
  FileText,
  Globe,
  Languages,
} from 'lucide-react';
import type { AcademicTerm, EducationStage } from '../types/lesson';
import {
  getLessonLanguageLabel,
  getUiText,
  LESSON_LANGUAGES,
  translateStageLabel,
  translateTermLabel,
  UI_LANGUAGE_META,
  type UiLanguage,
} from '../utils/i18n';

export interface LessonRequestPayload {
  topic: string;
  subject: string;
  country: string;
  language: string;
  stage: EducationStage;
  grade: string;
  term: AcademicTerm;
  notes: string;
}

interface LessonInputFormProps {
  onGenerate: (payload: LessonRequestPayload) => void;
  isLoading: boolean;
  stage?: EducationStage;
  onStageChange?: (stage: EducationStage) => void;
  uiLang?: UiLanguage;
}

const STAGE_GRADES: Record<EducationStage, string[]> = {
  'المرحلة الابتدائية': [
    'الصف الأول الابتدائي',
    'الصف الثاني الابتدائي',
    'الصف الثالث الابتدائي',
    'الصف الرابع الابتدائي',
    'الصف الخامس الابتدائي',
    'الصف السادس الابتدائي',
  ],
  'المرحلة الإعدادية': [
    'الصف الأول الإعدادي',
    'الصف الثاني الإعدادي',
    'الصف الثالث الإعدادي',
  ],
  'المرحلة الثانوية': [
    'الصف الأول الثانوي',
    'الصف الثاني الثانوي',
    'الصف الثالث الثانوي',
  ],
  'المرحلة الجامعية': [
    'السنة الأولى',
    'السنة الثانية',
    'السنة الثالثة',
    'السنة الرابعة',
    'تخصص عام',
  ],
};

const ARAB_COUNTRIES: string[] = [
  'مصر',
  'السعودية',
  'الإمارات',
  'الكويت',
  'قطر',
  'البحرين',
  'سلطنة عُمان',
  'الأردن',
  'فلسطين',
  'العراق',
  'سوريا',
  'لبنان',
  'المغرب',
  'الجزائر',
  'تونس',
  'ليبيا',
  'السودان',
  'اليمن',
  'موريتانيا',
];

const CUSTOM_OPTION = '__custom__';

const QUICK_EXAMPLES: Array<{
  topic: string;
  subject: string;
  country: string;
  language: string;
  stage: EducationStage;
  grade: string;
  term: AcademicTerm;
}> = [
  {
    topic: 'قانون أوم والدوائر الكهربائية',
    subject: 'الفيزياء',
    country: 'مصر',
    language: 'العربية',
    stage: 'المرحلة الثانوية',
    grade: 'الصف الثالث الثانوي',
    term: 'الترم الأول',
  },
  {
    topic: 'Photosynthesis in Plants',
    subject: 'Biology',
    country: 'السعودية',
    language: 'English',
    stage: 'المرحلة الثانوية',
    grade: 'الصف الثاني الثانوي',
    term: 'الترم الأول',
  },
  {
    topic: 'الجهاز الهضمي في الإنسان',
    subject: 'العلوم',
    country: 'الأردن',
    language: 'العربية',
    stage: 'المرحلة الإعدادية',
    grade: 'الصف الثاني الإعدادي',
    term: 'الترم الثاني',
  },
  {
    topic: 'الجملة الاسمية وأركانها',
    subject: 'اللغة العربية',
    country: 'الإمارات',
    language: 'العربية',
    stage: 'المرحلة الابتدائية',
    grade: 'الصف الخامس الابتدائي',
    term: 'الترم الأول',
  },
];

export const LessonInputForm: React.FC<LessonInputFormProps> = ({
  onGenerate,
  isLoading,
  stage: controlledStage,
  onStageChange,
  uiLang = 'ar',
}) => {
  const t = getUiText(uiLang);
  const [internalStage, setInternalStage] = useState<EducationStage>(
    controlledStage ?? 'المرحلة الثانوية'
  );
  const stage = controlledStage ?? internalStage;
  const [grade, setGrade] = useState<string>(STAGE_GRADES[stage][0]);
  const effectiveGrade = STAGE_GRADES[stage].includes(grade) ? grade : STAGE_GRADES[stage][0];
  const [term, setTerm] = useState<AcademicTerm>('الترم الأول');
  const [countryChoice, setCountryChoice] = useState<string>('');
  const [customCountry, setCustomCountry] = useState<string>('');
  const [languageChoice, setLanguageChoice] = useState<string>(
    UI_LANGUAGE_META[uiLang].defaultLessonLang
  );
  const [customLanguage, setCustomLanguage] = useState<string>('');
  const [subject, setSubject] = useState<string>('');
  const [topic, setTopic] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [showNotes, setShowNotes] = useState<boolean>(false);

  useEffect(() => {
    setLanguageChoice(UI_LANGUAGE_META[uiLang].defaultLessonLang);
    setCustomLanguage('');
  }, [uiLang]);

  const resolvedCountry =
    countryChoice === CUSTOM_OPTION ? customCountry.trim() : countryChoice.trim();
  const resolvedLanguage =
    languageChoice === CUSTOM_OPTION
      ? customLanguage.trim() || UI_LANGUAGE_META[uiLang].defaultLessonLang
      : languageChoice.trim() || UI_LANGUAGE_META[uiLang].defaultLessonLang;

  const handleStageChange = (newStage: EducationStage) => {
    setInternalStage(newStage);
    onStageChange?.(newStage);
    setGrade(STAGE_GRADES[newStage][0]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim() || isLoading) return;
    onGenerate({
      topic: topic.trim(),
      subject: subject.trim(),
      country: resolvedCountry,
      language: resolvedLanguage,
      stage,
      grade: effectiveGrade,
      term,
      notes: notes.trim(),
    });
  };

  const applyExample = (ex: (typeof QUICK_EXAMPLES)[number]) => {
    setInternalStage(ex.stage);
    onStageChange?.(ex.stage);
    setGrade(ex.grade);
    setTerm(ex.term);
    setCountryChoice(ex.country);
    setCustomCountry('');
    setLanguageChoice(ex.language);
    setCustomLanguage('');
    setSubject(ex.subject);
    setTopic(ex.topic);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-[#0B1120] border border-slate-800/90 rounded-2xl p-6 md:p-8 flex flex-col justify-between gap-6"
    >
      <div className="space-y-5">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs text-sky-400 font-medium">
            <GraduationCap className="w-4 h-4 shrink-0" />
            <span>{t.formBadge}</span>
          </div>
          <h1
            className="text-2xl md:text-3xl font-bold text-slate-50 leading-snug"
            style={{ textWrap: 'balance' }}
          >
            {t.formTitle}
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">{t.formDescription}</p>
        </div>

        {/* Stage & Grade Selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <label htmlFor="stage-select" className="block text-xs font-medium text-slate-300">
              {t.stageLabel}
            </label>
            <select
              id="stage-select"
              value={stage}
              onChange={(e) => handleStageChange(e.target.value as EducationStage)}
              disabled={isLoading}
              className="w-full h-11 px-3.5 rounded-xl bg-[#070B14] border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-sky-500 transition-colors"
            >
              {(Object.keys(STAGE_GRADES) as EducationStage[]).map((st) => (
                <option key={st} value={st}>
                  {translateStageLabel(st, uiLang)}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <label htmlFor="grade-select" className="block text-xs font-medium text-slate-300">
              {t.gradeLabel}
            </label>
            <select
              id="grade-select"
              value={effectiveGrade}
              onChange={(e) => setGrade(e.target.value)}
              disabled={isLoading}
              className="w-full h-11 px-3.5 rounded-xl bg-[#070B14] border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-sky-500 transition-colors"
            >
              {STAGE_GRADES[stage].map((gr) => (
                <option key={gr} value={gr}>
                  {gr}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Country & Lesson Language */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <label htmlFor="country-select" className="block text-xs font-medium text-slate-300">
              {t.countryLabel}
            </label>
            <div className="relative">
              <Globe className="w-4 h-4 text-slate-500 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                id="country-select"
                value={countryChoice}
                onChange={(e) => setCountryChoice(e.target.value)}
                disabled={isLoading}
                className="w-full h-11 ps-10 pe-3.5 rounded-xl bg-[#070B14] border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-sky-500 transition-colors"
              >
                <option value="">{t.countryGeneralOption}</option>
                {ARAB_COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                <option value={CUSTOM_OPTION}>{t.countryCustomOption}</option>
              </select>
            </div>
            {countryChoice === CUSTOM_OPTION && (
              <input
                id="custom-country-input"
                type="text"
                maxLength={80}
                value={customCountry}
                onChange={(e) => setCustomCountry(e.target.value)}
                disabled={isLoading}
                placeholder={t.countryCustomPlaceholder}
                className="w-full h-10 px-3.5 rounded-xl bg-[#070B14] border border-sky-500/50 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400 transition-colors"
              />
            )}
          </div>

          <div className="space-y-2">
            <label htmlFor="lesson-lang-select" className="block text-xs font-medium text-slate-300">
              {t.lessonLangLabel}
            </label>
            <div className="relative">
              <Languages className="w-4 h-4 text-slate-500 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                id="lesson-lang-select"
                value={languageChoice}
                onChange={(e) => setLanguageChoice(e.target.value)}
                disabled={isLoading}
                className="w-full h-11 ps-10 pe-3.5 rounded-xl bg-[#070B14] border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-sky-500 transition-colors"
              >
                {LESSON_LANGUAGES.map((lang) => (
                  <option key={lang.value} value={lang.value}>
                    {getLessonLanguageLabel(lang.value, uiLang)}
                  </option>
                ))}
                <option value={CUSTOM_OPTION}>{t.lessonLangCustomOption}</option>
              </select>
            </div>
            {languageChoice === CUSTOM_OPTION && (
              <input
                id="custom-lesson-lang-input"
                type="text"
                maxLength={60}
                value={customLanguage}
                onChange={(e) => setCustomLanguage(e.target.value)}
                disabled={isLoading}
                placeholder={t.lessonLangCustomPlaceholder}
                className="w-full h-10 px-3.5 rounded-xl bg-[#070B14] border border-sky-500/50 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400 transition-colors"
              />
            )}
          </div>
        </div>

        {/* Term & Subject */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-300">{t.termLabel}</span>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#070B14] border border-slate-800">
              {(['الترم الأول', 'الترم الثاني'] as AcademicTerm[]).map((termVal) => (
                <button
                  key={termVal}
                  type="button"
                  disabled={isLoading}
                  onClick={() => setTerm(termVal)}
                  className={`h-9 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    term === termVal
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {translateTermLabel(termVal, uiLang)}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="subject-input" className="block text-xs font-medium text-slate-300">
              {t.subjectLabel}
            </label>
            <input
              id="subject-input"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              disabled={isLoading}
              placeholder={t.subjectPlaceholder}
              className="w-full h-11 px-3.5 rounded-xl bg-[#070B14] border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500 transition-colors"
            />
          </div>
        </div>

        {/* Topic Input */}
        <div className="space-y-2">
          <label htmlFor="topic-input" className="block text-xs font-medium text-slate-300">
            {t.topicLabel}
          </label>
          <div className="relative">
            <BookOpen className="w-4 h-4 text-slate-500 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="topic-input"
              type="text"
              required
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              disabled={isLoading}
              placeholder={t.topicPlaceholder}
              className="w-full h-12 ps-10 pe-4 rounded-xl bg-[#070B14] border border-slate-700/80 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-sky-400 transition-colors"
            />
          </div>
        </div>

        {/* Optional Notes Toggle */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowNotes((prev) => !prev)}
            className="inline-flex items-center gap-2 text-xs font-medium text-sky-400 hover:text-sky-300 transition-colors cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{showNotes ? t.hideNotesLabel : t.showNotesLabel}</span>
          </button>
          {showNotes && (
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={isLoading}
              rows={3}
              placeholder={t.notesPlaceholder}
              className="w-full p-3.5 rounded-xl bg-[#070B14] border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500 transition-colors resize-y"
            />
          )}
        </div>

        {/* Quick Examples */}
        <div className="space-y-2">
          <span className="block text-xs text-slate-400">{t.quickExamplesLabel}</span>
          <div className="flex flex-wrap gap-2">
            {QUICK_EXAMPLES.map((ex) => (
              <button
                key={ex.topic}
                type="button"
                disabled={isLoading}
                onClick={() => applyExample(ex)}
                className="px-3 py-1.5 rounded-lg bg-[#070B14] border border-slate-800 hover:border-sky-500/50 text-xs text-slate-300 hover:text-sky-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                {ex.topic}
              </button>
            ))}
          </div>
        </div>
      </div>

      <button
        type="submit"
        disabled={isLoading || !topic.trim()}
        className="w-full h-12 px-6 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2.5 transition-colors cursor-pointer whitespace-nowrap"
      >
        {isLoading ? (
          <>
            <Layers className="w-4 h-4 animate-spin" />
            <span>{t.generateBusy}</span>
          </>
        ) : (
          <>
            <Sparkles className="w-4 h-4" />
            <span>{t.generateBtn}</span>
            <ArrowLeft className="w-4 h-4 ltr:rotate-180" />
          </>
        )}
      </button>
    </form>
  );
};
