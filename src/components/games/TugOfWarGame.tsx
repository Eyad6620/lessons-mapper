import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Flame,
  RotateCcw,
  Sparkles,
  Trophy,
  Users,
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

interface TugOfWarGameProps {
  lesson: LessonPackage | null;
  onStatsChange?: () => void;
}

type TugMode = 'ai' | 'pvp';
type TugPhase = 'PLAYING' | 'AI_TURN' | 'GAME_OVER';

const WIN_THRESHOLD = 4;

export const TugOfWarGame: React.FC<TugOfWarGameProps> = ({ lesson, onStatsChange }) => {
  const questionBank = useMemo(() => buildLessonQuestionBank(lesson), [lesson]);

  const [mode, setMode] = useState<TugMode>('ai');
  const [phase, setPhase] = useState<TugPhase>('PLAYING');
  const [currentPlayer, setCurrentPlayer] = useState<1 | 2>(1);
  // Positive = toward Player 1 (left side in LTR SVG), Negative = toward Player 2 (right side)
  const [ropeBalance, setRopeBalance] = useState<number>(0);
  const [activeQuestion, setActiveQuestion] = useState<GameLessonQuestion | null>(null);
  const [chosenIdx, setChosenIdx] = useState<number | null>(null);
  const [statusNote, setStatusNote] = useState<string>(
    'أجب بسرعة لتسحب الحبل نحو فريقك! السحب المزدوج خلال 3.5 ثوانٍ'
  );

  const usedIdsRef = useRef<Set<string>>(new Set());
  const questionShownAtRef = useRef<number>(Date.now());
  const timerRef = useRef<number | null>(null);
  const recordedRef = useRef<boolean>(false);

  const drawQuestion = useCallback((): GameLessonQuestion => {
    if (usedIdsRef.current.size >= questionBank.length) {
      usedIdsRef.current.clear();
    }
    const q = pickNextLessonQuestion(questionBank, usedIdsRef.current);
    usedIdsRef.current.add(q.id);
    questionShownAtRef.current = Date.now();
    return q;
  }, [questionBank]);

  useEffect(() => {
    setActiveQuestion(drawQuestion());
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [drawQuestion]);

  const finishMatch = useCallback(
    (finalBalance: number) => {
      setPhase('GAME_OVER');
      if (recordedRef.current) return;
      recordedRef.current = true;

      const p1Won = finalBalance >= WIN_THRESHOLD;
      if (p1Won) {
        gameAudio.win();
        saveGameStats((prev) => ({
          ...prev,
          tugOfWarWins: prev.tugOfWarWins + 1,
        }));
        onStatsChange?.();
      } else {
        gameAudio.lose();
      }
    },
    [onStatsChange]
  );

  const resetGame = (nextMode: TugMode = mode) => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    usedIdsRef.current.clear();
    recordedRef.current = false;
    setMode(nextMode);
    setPhase('PLAYING');
    setCurrentPlayer(1);
    setRopeBalance(0);
    setChosenIdx(null);
    setActiveQuestion(drawQuestion());
    setStatusNote('أجب بسرعة لتسحب الحبل نحو فريقك! السحب المزدوج خلال 3.5 ثوانٍ');
  };

  const runAiTurn = useCallback(
    (curBalance: number) => {
      setPhase('AI_TURN');
      setCurrentPlayer(2);
      const q = drawQuestion();
      setActiveQuestion(q);
      setChosenIdx(null);
      setStatusNote('الذكاء الاصطناعي يشد الحبل...');

      timerRef.current = window.setTimeout(() => {
        const aiCorrect = Math.random() < 0.68;
        const wrongs = q.options.map((_, i) => i).filter((i) => i !== q.correctIndex);
        const aiPick = aiCorrect
          ? q.correctIndex
          : wrongs[Math.floor(Math.random() * wrongs.length)] ?? 0;

        setChosenIdx(aiPick);
        let nextBalance = curBalance;

        if (aiCorrect) {
          gameAudio.coin();
          nextBalance = Math.max(-WIN_THRESHOLD, curBalance - 1);
          setRopeBalance(nextBalance);
          setStatusNote('سحب الذكاء الاصطناعي الحبل خطوة نحو جانبه!');
        } else {
          gameAudio.lose();
          nextBalance = Math.min(WIN_THRESHOLD, curBalance + 1);
          setRopeBalance(nextBalance);
          setStatusNote('انزلق الذكاء الاصطناعي وتقدّم الحبل نحوك خطوة!');
        }

        timerRef.current = window.setTimeout(() => {
          if (Math.abs(nextBalance) >= WIN_THRESHOLD) {
            finishMatch(nextBalance);
          } else {
            setCurrentPlayer(1);
            setChosenIdx(null);
            setActiveQuestion(drawQuestion());
            setPhase('PLAYING');
            setStatusNote('دورك الآن — اسحب الحبل بقوة!');
          }
        }, 900);
      }, 800);
    },
    [drawQuestion, finishMatch]
  );

  const handleAnswer = (optIdx: number) => {
    if (phase !== 'PLAYING' || !activeQuestion || chosenIdx !== null) return;
    setChosenIdx(optIdx);
    const isCorrect = optIdx === activeQuestion.correctIndex;
    const isFast = Date.now() - questionShownAtRef.current <= 3500;
    const pullForce = isFast ? 2 : 1;

    let nextBalance = ropeBalance;
    if (currentPlayer === 1) {
      if (isCorrect) {
        gameAudio.coin();
        nextBalance = Math.min(WIN_THRESHOLD, ropeBalance + pullForce);
        setStatusNote(isFast ? 'شدّ مضاعف سريع! (+2)' : 'سحبت الحبل بنجاح! (+1)');
      } else {
        gameAudio.lose();
        nextBalance = Math.max(-WIN_THRESHOLD, ropeBalance - 1);
        setStatusNote('تراجعت خطوة بسبب إجابة غير صحيحة!');
      }
    } else {
      if (isCorrect) {
        gameAudio.coin();
        nextBalance = Math.max(-WIN_THRESHOLD, ropeBalance - pullForce);
        setStatusNote(isFast ? 'شدّ مضاعف للاعب 2! (+2)' : 'سحب اللاعب 2 الحبل بنجاح! (+1)');
      } else {
        gameAudio.lose();
        nextBalance = Math.min(WIN_THRESHOLD, ropeBalance + 1);
        setStatusNote('تراجع اللاعب 2 خطوة!');
      }
    }
    setRopeBalance(nextBalance);

    timerRef.current = window.setTimeout(() => {
      if (Math.abs(nextBalance) >= WIN_THRESHOLD) {
        finishMatch(nextBalance);
        return;
      }

      if (mode === 'ai' && currentPlayer === 1) {
        runAiTurn(nextBalance);
      } else {
        const nextPlayer: 1 | 2 = mode === 'pvp' ? (currentPlayer === 1 ? 2 : 1) : 1;
        setCurrentPlayer(nextPlayer);
        setChosenIdx(null);
        setActiveQuestion(drawQuestion());
        setStatusNote(`دور اللاعب ${nextPlayer} لشد الحبل!`);
      }
    }, 900);
  };

  const p2Label = mode === 'ai' ? 'الذكاء الاصطناعي' : 'اللاعب 2';
  const shiftX = ropeBalance * 32; // positive balance moves flag right toward Player 1 in RTL layout

  return (
    <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-4 sm:p-6 space-y-5">
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-[#070B14] border border-slate-800 p-1 gap-1">
          <button
            type="button"
            onClick={() => resetGame('ai')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              mode === 'ai'
                ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            <span>ضد الذكاء</span>
          </button>
          <button
            type="button"
            onClick={() => resetGame('pvp')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              mode === 'pvp'
                ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>لاعبان</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => resetGame(mode)}
          className="h-9 px-3 rounded-xl bg-[#070B14] border border-slate-800 hover:border-sky-400/60 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
          <span>مباراة جديدة</span>
        </button>
      </div>

      {/* HUD */}
      <div className="grid grid-cols-3 gap-3">
        <div
          className={`rounded-xl border px-3 py-2 flex items-center justify-between ${
            currentPlayer === 1 && phase !== 'GAME_OVER'
              ? 'bg-[#0F1B33] border-sky-400/60'
              : 'bg-[#070B14] border-slate-800'
          }`}
        >
          <span className="text-xs text-slate-400">اللاعب 1</span>
          <span className="text-base font-bold font-mono tabular-nums text-sky-300">
            {Math.max(0, ropeBalance)}/{WIN_THRESHOLD}
          </span>
        </div>

        <div className="rounded-xl bg-[#070B14] border border-slate-800 px-3 py-2 flex items-center justify-between">
          <span className="text-xs text-slate-400">الشد المضاعف</span>
          <span className="text-xs font-bold text-amber-300 inline-flex items-center gap-1">
            <Flame className="w-3.5 h-3.5 text-amber-400" />
            &lt; 3.5ث
          </span>
        </div>

        <div
          className={`rounded-xl border px-3 py-2 flex items-center justify-between ${
            currentPlayer === 2 && phase !== 'GAME_OVER'
              ? 'bg-[#0F1B33] border-amber-400/60'
              : 'bg-[#070B14] border-slate-800'
          }`}
        >
          <span className="text-xs text-slate-400">{p2Label}</span>
          <span className="text-base font-bold font-mono tabular-nums text-amber-300">
            {Math.max(0, -ropeBalance)}/{WIN_THRESHOLD}
          </span>
        </div>
      </div>

      {/* SVG Tug of War Arena */}
      <div className="bg-[#070B14] border border-slate-800 rounded-2xl p-3" dir="ltr">
        <svg viewBox="0 0 560 140" className="w-full h-auto">
          {/* Ground & Pit */}
          <rect x="0" y="96" width="560" height="44" fill="#0f172a" />
          <rect x="220" y="96" width="120" height="44" fill="#450a0a" />
          <line x1="152" y1="26" x2="152" y2="112" stroke="#fbbf24" strokeDasharray="4 4" strokeWidth="2" />
          <line x1="408" y1="26" x2="408" y2="112" stroke="#38bdf8" strokeDasharray="4 4" strokeWidth="2" />

          {/* Moving Rope + Players (Left = P2/AI amber, Right = P1 sky to match RTL HUD) */}
          <g transform={`translate(${shiftX}, 0)`}>
            <line x1="80" y1="68" x2="480" y2="68" stroke="#d97706" strokeWidth="6" strokeLinecap="round" />
            {/* Center Ribbon */}
            <polygon points="280,68 270,92 290,92" fill="#f43f5e" />
            <circle cx="280" cy="68" r="6" fill="#f43f5e" />

            {/* Team 2 / AI (Left) */}
            <circle cx="95" cy="44" r="11" fill="#fbbf24" />
            <rect x="85" y="56" width="20" height="28" rx="6" fill="#d97706" />
            <text x="95" y="118" fill="#fcd34d" fontSize="11" fontWeight="700" textAnchor="middle">
              {mode === 'ai' ? 'AI' : 'P2'}
            </text>

            {/* Team 1 (Right) */}
            <circle cx="465" cy="44" r="11" fill="#38bdf8" />
            <rect x="455" y="56" width="20" height="28" rx="6" fill="#0284c7" />
            <text x="465" y="118" fill="#7dd3fc" fontSize="11" fontWeight="700" textAnchor="middle">
              P1
            </text>
          </g>
        </svg>
      </div>

      {/* Question / Result */}
      <div className="bg-[#070B14] border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-800 text-xs text-sky-300 font-medium">
          <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{statusNote}</span>
        </div>

        {phase === 'GAME_OVER' ? (
          <div className="flex flex-col items-center justify-center text-center py-4 space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-400/40 text-amber-300 flex items-center justify-center">
              <Trophy className="w-7 h-7" />
            </div>
            <h3 className="text-lg font-bold text-slate-50">
              {ropeBalance >= WIN_THRESHOLD
                ? 'فاز اللاعب 1 في شد الحبل المعرفي!'
                : `فاز ${p2Label} بسحب الحبل إلى منطقته!`}
            </h3>
            <button
              type="button"
              onClick={() => resetGame(mode)}
              className="h-10 px-5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>مباراة جديدة</span>
            </button>
          </div>
        ) : activeQuestion ? (
          <div className="space-y-3">
            <div className="space-y-1">
              <span className="text-[11px] text-slate-400">{activeQuestion.sourceLabel}</span>
              <h3 className="text-sm sm:text-base font-bold text-slate-100 leading-relaxed">
                {activeQuestion.question}
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {activeQuestion.options.map((opt, idx) => {
                const isAnswered = chosenIdx !== null;
                const isCorrectOpt = idx === activeQuestion.correctIndex;
                const isChosenOpt = idx === chosenIdx;

                let styleClass =
                  'bg-[#0B1120] border-slate-800 hover:border-sky-400/70 text-slate-200';
                if (isAnswered) {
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
                    disabled={isAnswered || phase === 'AI_TURN'}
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
  );
};
