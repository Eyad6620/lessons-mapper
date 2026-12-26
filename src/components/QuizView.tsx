import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  RotateCcw,
  Sparkles,
  Award,
  ArrowLeft,
  Loader2,
} from 'lucide-react';
import type { LessonPackage, QuizQuestion } from '../types/lesson';
import { distributeQuestionOptions } from '../utils/lessonQuestionBank';
import { getUiText, type UiLanguage } from '../utils/i18n';
import { parseApiJson } from '../utils/apiResponse';

interface QuizViewProps {
  lesson: LessonPackage;
  onUpdateQuiz: (newQuiz: QuizQuestion[]) => void;
  uiLang?: UiLanguage;
}

export const QuizView: React.FC<QuizViewProps> = ({ lesson, onUpdateQuiz, uiLang = 'ar' }) => {
  const t = getUiText(uiLang);
  const [currentIdx, setCurrentIdx] = useState<number>(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [isFinished, setIsFinished] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const questions = useMemo(() => distributeQuestionOptions(lesson.quiz), [lesson.quiz]);
  const safeIdx = questions.length > 0 ? Math.min(currentIdx, questions.length - 1) : 0;
  const activeQuestion = questions[safeIdx];

  const correctCount = questions.reduce((acc, q) => {
    return answers[q.id] === q.correctIndex ? acc + 1 : acc;
  }, 0);

  const handleSelectOption = (optionIndex: number) => {
    if (!activeQuestion || answers[activeQuestion.id] !== undefined) return;
    setAnswers((prev) => ({ ...prev, [activeQuestion.id]: optionIndex }));
  };

  const handleNext = () => {
    if (currentIdx + 1 < questions.length) {
      setCurrentIdx((i) => i + 1);
    } else {
      setIsFinished(true);
    }
  };

  const handleRetake = () => {
    setAnswers({});
    setCurrentIdx(0);
    setIsFinished(false);
  };

  const handleRegenerateQuiz = async () => {
    setIsGenerating(true);
    setError(null);
    try {
      const res = await fetch('/api/lessons/quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: lesson.title,
          country: lesson.country,
          language: lesson.language,
          stage: lesson.stage,
          grade: lesson.grade,
          term: lesson.term,
          overview: lesson.overview,
          summarySections: lesson.summarySections,
        }),
      });
      const data = await parseApiJson<{ quiz?: QuizQuestion[]; error?: string }>(
        res,
        'تعذر توليد أسئلة جديدة.'
      );
      if (Array.isArray(data.quiz) && data.quiz.length > 0) {
        onUpdateQuiz(data.quiz);
        setAnswers({});
        setCurrentIdx(0);
        setIsFinished(false);
      } else {
        setError(data.error || 'تعذر توليد أسئلة جديدة.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ أثناء توليد الاختبار.');
    } finally {
      setIsGenerating(false);
    }
  };

  if (!questions || questions.length === 0) {
    return (
      <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-8 text-center space-y-4">
        {error && (
          <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 text-start">
            {error}
          </div>
        )}
        <p className="text-sm text-slate-300">{t.noQuizAvailable}</p>
        <button
          type="button"
          onClick={handleRegenerateQuiz}
          disabled={isGenerating}
          className="h-10 px-5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-400 text-slate-950 font-semibold text-sm inline-flex items-center gap-2 cursor-pointer"
        >
          {isGenerating ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Sparkles className="w-4 h-4" />
          )}
          <span>{t.generateQuizNow}</span>
        </button>
      </div>
    );
  }

  if (isFinished) {
    const scorePercent = Math.round((correctCount / questions.length) * 100);
    return (
      <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-6 md:p-10 space-y-8">
        {error && (
          <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">
            {error}
          </div>
        )}
        <div className="flex flex-col md:flex-row items-center justify-between gap-6 border-b border-slate-800 pb-6">
          <div className="space-y-2 text-center md:text-start">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-sky-400">
              <Award className="w-4 h-4" />
              <span>{t.quizResultBadge}</span>
            </div>
            <h2 className="text-2xl font-bold text-slate-50 font-mono-tabular">
              <span className="text-sky-400">{correctCount}</span> / {questions.length} ({scorePercent}%)
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleRetake}
              className="h-10 px-4 rounded-xl bg-[#070B14] border border-slate-700 hover:border-slate-500 text-xs font-medium text-slate-200 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{t.retakeQuiz}</span>
            </button>
            <button
              type="button"
              onClick={handleRegenerateQuiz}
              disabled={isGenerating}
              className="h-10 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              {isGenerating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>{t.generateNewQuiz}</span>
            </button>
          </div>
        </div>

        {/* Full Answer Review */}
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-slate-200">{t.reviewAllAnswers}</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {questions.map((q, idx) => {
              const userAns = answers[q.id];
              const isCorrect = userAns === q.correctIndex;
              return (
                <div
                  key={q.id}
                  className="p-4 rounded-xl bg-[#070B14] border border-slate-800 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono-tabular text-slate-400">{t.questionWord} {idx + 1}</span>
                    {isCorrect ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{t.correctWord}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-rose-400 font-medium">
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{t.wrongWord}</span>
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-slate-100 leading-snug" dir="auto">{q.question}</p>
                  <p className="text-xs text-emerald-300" dir="auto">
                    {t.correctAnswerPrefix} {q.options[q.correctIndex]}
                  </p>
                  <p className="text-xs text-slate-400 leading-relaxed" dir="auto">{q.explanation}</p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  const selectedOption = answers[activeQuestion.id];
  const hasAnswered = selectedOption !== undefined;
  const isCorrect = selectedOption === activeQuestion.correctIndex;

  return (
    <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-6 md:p-8 space-y-6">
      {error && (
        <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Quiz Header & Progress */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3 text-xs text-slate-300">
          <span className="font-mono-tabular font-semibold text-sky-400">
            {t.questionWord} {safeIdx + 1} {t.ofWord} {questions.length}
          </span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span>{t.levelWord} {activeQuestion.difficulty}</span>
        </div>

        <button
          type="button"
          onClick={handleRegenerateQuiz}
          disabled={isGenerating}
          className="h-9 px-3.5 rounded-lg bg-[#070B14] border border-slate-800 hover:border-sky-500/50 text-xs font-medium text-slate-300 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          {isGenerating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
          ) : (
            <Sparkles className="w-3.5 h-3.5 text-sky-400" />
          )}
          <span>{t.generateNewQuiz}</span>
        </button>
      </div>

      {/* Progress Bar */}
      <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
        <div
          className="h-full bg-sky-500 transition-all duration-200"
          style={{ width: `${((safeIdx + 1) / questions.length) * 100}%` }}
        />
      </div>

      {/* Question Text */}
      <div className="space-y-4 pt-2">
        <h2 className="text-lg md:text-xl font-bold text-slate-50 leading-relaxed" dir="auto">
          {activeQuestion.question}
        </h2>

        {/* Options */}
        <div className="grid grid-cols-1 gap-3">
          {activeQuestion.options.map((opt, idx) => {
            const isThisSelected = selectedOption === idx;
            const isThisCorrect = idx === activeQuestion.correctIndex;

            let optionClasses =
              'bg-[#070B14] border-slate-800 text-slate-200 hover:border-sky-500/50';
            if (hasAnswered) {
              if (isThisCorrect) {
                optionClasses = 'bg-emerald-950/35 border-emerald-500/70 text-emerald-100';
              } else if (isThisSelected && !isThisCorrect) {
                optionClasses = 'bg-rose-950/35 border-rose-500/70 text-rose-100';
              } else {
                optionClasses = 'bg-[#070B14] border-slate-800/50 text-slate-500';
              }
            }

            return (
              <button
                key={`opt-${idx}`}
                type="button"
                disabled={hasAnswered}
                onClick={() => handleSelectOption(idx)}
                className={`w-full text-start p-4 rounded-xl border text-sm font-medium flex items-center justify-between gap-3 transition-colors ${
                  hasAnswered ? 'cursor-default' : 'cursor-pointer'
                } ${optionClasses}`}
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono-tabular text-xs font-semibold text-slate-400 w-6 h-6 rounded-md bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <span className="leading-relaxed" dir="auto">{opt}</span>
                </div>

                {hasAnswered && isThisCorrect && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400 shrink-0">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{t.correctWord}</span>
                  </span>
                )}
                {hasAnswered && isThisSelected && !isThisCorrect && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-rose-400 shrink-0">
                    <XCircle className="w-4 h-4" />
                    <span>{t.wrongWord}</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Explanation & Next Button */}
      {hasAnswered && (
        <div className="p-4 rounded-xl bg-[#070B14] border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold">
              {isCorrect ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{t.correctWord}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-rose-400">
                  <XCircle className="w-4 h-4" />
                  <span>{t.wrongWord}</span>
                </span>
              )}
            </div>
            <p className="text-xs md:text-sm text-slate-300 leading-relaxed" dir="auto">
              {activeQuestion.explanation}
            </p>
          </div>

          <button
            type="button"
            onClick={handleNext}
            className="h-10 px-5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{safeIdx + 1 < questions.length ? t.nextQuestion : t.showFinalResult}</span>
            <ArrowLeft className="w-4 h-4 ltr:rotate-180" />
          </button>
        </div>
      )}
    </div>
  );
};
