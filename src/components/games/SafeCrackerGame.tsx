import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  EyeOff,
  Heart,
  Lock,
  LockOpen,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import type { LessonPackage } from '../../types/lesson';
import {
  buildLessonQuestionBank,
  pickNextLessonQuestion,
  type GameLessonQuestion,
} from '../../utils/lessonQuestionBank';
import { gameAudio } from '../../utils/gameAudio';
import { saveGameStats } from '../../utils/gameStats';

interface SafeCrackerGameProps {
  lesson: LessonPackage | null;
  onStatsChange?: () => void;
}

type VaultPhase = 'CRACKING' | 'GAME_OVER';

const TOTAL_LOCKS = 6;
const MAX_ALARMS = 3;

export const SafeCrackerGame: React.FC<SafeCrackerGameProps> = ({ lesson, onStatsChange }) => {
  const questionBank = useMemo(() => buildLessonQuestionBank(lesson), [lesson]);

  const [phase, setPhase] = useState<VaultPhase>('CRACKING');
  const [unlockedCount, setUnlockedCount] = useState<number>(0);
  const [alarmsLeft, setAlarmsLeft] = useState<number>(MAX_ALARMS);
  const [helpersLeft, setHelpersLeft] = useState<number>(2);
  const [hiddenOptions, setHiddenOptions] = useState<Set<number>>(() => new Set());
  const [activeQuestion, setActiveQuestion] = useState<GameLessonQuestion | null>(null);
  const [chosenIdx, setChosenIdx] = useState<number | null>(null);
  const [statusNote, setStatusNote] = useState<string>(
    'فك رموز الأقفال الستة لفتح الخزنة الذهبية!'
  );

  const usedIdsRef = useRef<Set<string>>(new Set());
  const timerRef = useRef<number | null>(null);
  const recordedRef = useRef<boolean>(false);

  const drawQuestion = useCallback((): GameLessonQuestion => {
    if (usedIdsRef.current.size >= questionBank.length) {
      usedIdsRef.current.clear();
    }
    const q = pickNextLessonQuestion(questionBank, usedIdsRef.current);
    usedIdsRef.current.add(q.id);
    return q;
  }, [questionBank]);

  useEffect(() => {
    setActiveQuestion(drawQuestion());
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [drawQuestion]);

  const finishVault = useCallback(
    (won: boolean) => {
      setPhase('GAME_OVER');
      if (recordedRef.current) return;
      recordedRef.current = true;

      if (won) {
        gameAudio.win();
        saveGameStats((prev) => ({
          ...prev,
          vaultWins: prev.vaultWins + 1,
        }));
        onStatsChange?.();
      } else {
        gameAudio.lose();
      }
    },
    [onStatsChange]
  );

  const resetVault = () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    usedIdsRef.current.clear();
    recordedRef.current = false;
    setPhase('CRACKING');
    setUnlockedCount(0);
    setAlarmsLeft(MAX_ALARMS);
    setHelpersLeft(2);
    setHiddenOptions(new Set());
    setChosenIdx(null);
    setActiveQuestion(drawQuestion());
    setStatusNote('فك رموز الأقفال الستة لفتح الخزنة الذهبية!');
  };

  const handleUseFiftyFifty = () => {
    if (phase !== 'CRACKING' || helpersLeft <= 0 || !activeQuestion || chosenIdx !== null) return;
    const wrongIndices = activeQuestion.options
      .map((_, i) => i)
      .filter((i) => i !== activeQuestion.correctIndex && !hiddenOptions.has(i));
    if (wrongIndices.length <= 1) return;

    const toHide = new Set(hiddenOptions);
    const shuffled = [...wrongIndices].sort(() => Math.random() - 0.5);
    const hideLimit = Math.min(2, wrongIndices.length - 0);
    for (let i = 0; i < hideLimit && toHide.size < activeQuestion.options.length - 2; i++) {
      toHide.add(shuffled[i]);
    }
    if (toHide.size === hiddenOptions.size && shuffled.length > 0) {
      toHide.add(shuffled[0]);
    }

    gameAudio.move();
    setHelpersLeft((h) => h - 1);
    setHiddenOptions(toHide);
    setStatusNote('تم تفعيل أداة 50/50 واستبعاد خيارات غير صحيحة');
  };

  const handleAnswer = (optIdx: number) => {
    if (phase !== 'CRACKING' || !activeQuestion || chosenIdx !== null) return;
    setChosenIdx(optIdx);
    const isCorrect = optIdx === activeQuestion.correctIndex;

    let nextUnlocked = unlockedCount;
    let nextAlarms = alarmsLeft;

    if (isCorrect) {
      gameAudio.match();
      nextUnlocked += 1;
      setUnlockedCount(nextUnlocked);
      setStatusNote(`انفتح القفل رقم ${nextUnlocked} بنجاح!`);
    } else {
      gameAudio.lose();
      nextAlarms = Math.max(0, alarmsLeft - 1);
      setAlarmsLeft(nextAlarms);
      setStatusNote('انطلق الإنذار! رمز القفل غير صحيح');
    }

    timerRef.current = window.setTimeout(() => {
      if (nextUnlocked >= TOTAL_LOCKS) {
        finishVault(true);
      } else if (nextAlarms <= 0) {
        finishVault(false);
      } else {
        setHiddenOptions(new Set());
        setChosenIdx(null);
        setActiveQuestion(drawQuestion());
      }
    }, 950);
  };

  const dialRotation = unlockedCount * 60;
  const remainingWrongCount = activeQuestion
    ? activeQuestion.options.filter(
        (_, i) => i !== activeQuestion.correctIndex && !hiddenOptions.has(i)
      ).length
    : 0;
  const canUseFiftyFifty =
    phase === 'CRACKING' &&
    helpersLeft > 0 &&
    chosenIdx === null &&
    remainingWrongCount > 1;

  return (
    <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-4 sm:p-6 space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-sky-300 font-medium">
          <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{statusNote}</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!canUseFiftyFifty}
            title={
              activeQuestion && activeQuestion.options.length <= 2
                ? 'أداة الحذف متاحة للأسئلة ذات 3 خيارات فأكثر'
                : 'استبعاد خيارات غير صحيحة'
            }
            onClick={handleUseFiftyFifty}
            className="h-9 px-3 rounded-xl bg-[#070B14] border border-slate-800 hover:border-amber-400/60 disabled:opacity-50 text-xs font-medium text-amber-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span>حذف خيارات ({helpersLeft})</span>
          </button>

          <button
            type="button"
            onClick={resetVault}
            className="h-9 px-3 rounded-xl bg-[#070B14] border border-slate-800 hover:border-sky-400/60 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
            <span>خزنة جديدة</span>
          </button>
        </div>
      </div>

      {/* HUD */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl bg-[#070B14] border border-slate-800 px-3 py-2 flex items-center justify-between">
          <span className="text-xs text-slate-400">الأقفال المفتوحة</span>
          <span className="text-base font-bold font-mono tabular-nums text-emerald-300">
            {unlockedCount}/{TOTAL_LOCKS}
          </span>
        </div>

        <div className="rounded-xl bg-[#070B14] border border-slate-800 px-3 py-2 flex items-center justify-between">
          <span className="text-xs text-slate-400">حالة الخزنة</span>
          <span className="text-xs font-bold text-amber-300 inline-flex items-center gap-1">
            {unlockedCount >= TOTAL_LOCKS ? (
              <>
                <LockOpen className="w-3.5 h-3.5 text-emerald-400" />
                مفتوحة
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5 text-amber-400" />
                مؤمّنة
              </>
            )}
          </span>
        </div>

        <div className="rounded-xl bg-[#070B14] border border-slate-800 px-3 py-2 flex items-center justify-between">
          <span className="text-xs text-slate-400">الإنذار</span>
          <div className="flex items-center gap-1">
            {Array.from({ length: MAX_ALARMS }).map((_, idx) => (
              <Heart
                key={idx}
                className={`w-4 h-4 ${
                  idx < alarmsLeft ? 'text-rose-400 fill-rose-400' : 'text-slate-700'
                }`}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Vault Door Visual + Question */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch">
        <div className="md:col-span-5 bg-[#070B14] border border-slate-800 rounded-2xl p-4 flex flex-col items-center justify-center gap-4">
          {/* SVG Safe Dial */}
          <div dir="ltr">
            <svg viewBox="0 0 180 180" className="w-40 h-40">
              <rect
                x="14"
                y="14"
                width="152"
                height="152"
                rx="22"
                fill="#0f172a"
                stroke={unlockedCount >= TOTAL_LOCKS ? '#34d399' : '#334155'}
                strokeWidth="4"
              />
              <circle cx="90" cy="90" r="52" fill="#1e293b" stroke="#475569" strokeWidth="3" />
              <g transform={`rotate(${dialRotation} 90 90)`}>
                <circle cx="90" cy="90" r="34" fill="#0B1120" stroke="#38bdf8" strokeWidth="2.5" />
                <line x1="90" y1="56" x2="90" y2="90" stroke="#fbbf24" strokeWidth="3.5" strokeLinecap="round" />
                <circle cx="90" cy="90" r="8" fill="#38bdf8" />
              </g>
            </svg>
          </div>

          {/* 6 Lock Nodes */}
          <div className="grid grid-cols-6 gap-2 w-full">
            {Array.from({ length: TOTAL_LOCKS }).map((_, idx) => {
              const open = idx < unlockedCount;
              return (
                <div
                  key={idx}
                  className={`h-9 rounded-lg border flex items-center justify-center ${
                    open
                      ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                      : 'bg-[#0B1120] border-slate-800 text-slate-500'
                  }`}
                >
                  {open ? <LockOpen className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                </div>
              );
            })}
          </div>
        </div>

        <div className="md:col-span-7 bg-[#070B14] border border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-4">
          {phase === 'GAME_OVER' ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-4 space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-400/40 text-amber-300 flex items-center justify-center">
                {unlockedCount >= TOTAL_LOCKS ? (
                  <Trophy className="w-7 h-7" />
                ) : (
                  <ShieldAlert className="w-7 h-7 text-rose-400" />
                )}
              </div>
              <h3 className="text-lg font-bold text-slate-50">
                {unlockedCount >= TOTAL_LOCKS
                  ? 'مبارك! فتحت الخزنة السرية بنجاح'
                  : 'أُغلقت الخزنة بعد انطلاق الإنذار!'}
              </h3>
              <p className="text-sm text-slate-300 font-mono tabular-nums">
                الأقفال المفتوحة: {unlockedCount}/{TOTAL_LOCKS}
              </p>
              <button
                type="button"
                onClick={resetVault}
                className="h-10 px-5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>خزنة جديدة</span>
              </button>
            </div>
          ) : activeQuestion ? (
            <div className="flex-1 flex flex-col justify-between space-y-3">
              <div className="space-y-1">
                <span className="text-[11px] text-slate-400">
                  القفل {unlockedCount + 1} · {activeQuestion.sourceLabel}
                </span>
                <h3 className="text-sm sm:text-base font-bold text-slate-100 leading-relaxed">
                  {activeQuestion.question}
                </h3>
              </div>

              <div className="grid grid-cols-1 gap-2">
                {activeQuestion.options.map((opt, idx) => {
                  const isHidden = hiddenOptions.has(idx);
                  const isAnswered = chosenIdx !== null;
                  const isCorrectOpt = idx === activeQuestion.correctIndex;
                  const isChosenOpt = idx === chosenIdx;

                  let styleClass =
                    'bg-[#0B1120] border-slate-800 hover:border-sky-400/70 text-slate-200';
                  if (isHidden) {
                    styleClass = 'bg-[#0B1120]/40 border-slate-800/40 text-slate-600 line-through';
                  } else if (isAnswered) {
                    if (isCorrectOpt) {
                      styleClass = 'bg-emerald-500/15 border-emerald-400/60 text-emerald-200';
                    } else if (isChosenOpt) {
                      styleClass = 'bg-rose-500/15 border-rose-400/60 text-rose-200';
                    } else {
                      styleClass = 'bg-[#0B1120] border-slate-800/60 text-slate-500';
                    }
                  }

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={isHidden || isAnswered}
                      onClick={() => handleAnswer(idx)}
                      className={`w-full text-right px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:cursor-default ${styleClass}`}
                    >
                      <span>{opt}</span>
                      {isAnswered && isCorrectOpt && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      )}
                      {isAnswered && isChosenOpt && !isCorrectOpt && (
                        <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
