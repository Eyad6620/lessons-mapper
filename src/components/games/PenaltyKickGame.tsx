import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Heart,
  RotateCcw,
  Sparkles,
  Trophy,
  User,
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

interface PenaltyKickGameProps {
  lesson: LessonPackage | null;
  onStatsChange?: () => void;
}

type KickMode = 'solo' | 'ai' | 'pvp';
type KickPhase = 'PLAYING' | 'ANIMATING' | 'AI_TURN' | 'GAME_OVER';
type ShotDirection = 'left' | 'center' | 'right';

const TOTAL_KICKS = 8;
const MAX_HEARTS = 3;

export const PenaltyKickGame: React.FC<PenaltyKickGameProps> = ({ lesson, onStatsChange }) => {
  const questionBank = useMemo(() => buildLessonQuestionBank(lesson), [lesson]);

  const [mode, setMode] = useState<KickMode>('solo');
  const [phase, setPhase] = useState<KickPhase>('PLAYING');
  const [kickIdx, setKickIdx] = useState<number>(0);
  const [currentPlayer, setCurrentPlayer] = useState<1 | 2>(1);
  const [goals, setGoals] = useState<[number, number]>([0, 0]);
  const [hearts, setHearts] = useState<number>(MAX_HEARTS);
  const [shotCorner, setShotCorner] = useState<ShotDirection>('center');

  const [ballPos, setBallPos] = useState<{ x: number; y: number; scale: number }>({
    x: 160,
    y: 175,
    scale: 1,
  });
  const [keeperX, setKeeperX] = useState<number>(160);
  const [activeQuestion, setActiveQuestion] = useState<GameLessonQuestion | null>(null);
  const [chosenIdx, setChosenIdx] = useState<number | null>(null);
  const [statusNote, setStatusNote] = useState<string>(
    'اختر زاوية التسديد ثم أجب إجابة صحيحة لتسجيل الهدف!'
  );

  const usedIdsRef = useRef<Set<string>>(new Set());
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const recordedRef = useRef<boolean>(false);

  const clearTimers = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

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
    return () => clearTimers();
  }, [clearTimers, drawQuestion]);

  const animateKick = useCallback(
    (corner: ShotDirection, isGoal: boolean, onDone: () => void) => {
      clearTimers();
      const targetX = corner === 'left' ? 98 : corner === 'right' ? 222 : 160;
      const targetY = isGoal ? 74 : 84;
      const keeperTargetX = isGoal
        ? corner === 'left'
          ? 215
          : 105
        : targetX;

      const startTime = performance.now();
      const duration = 620;

      const step = (now: number) => {
        const t = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - t, 2);
        const arc = Math.sin(t * Math.PI) * 28;
        setBallPos({
          x: 160 + (targetX - 160) * eased,
          y: 175 + (targetY - 175) * eased - arc,
          scale: 1 - 0.35 * eased,
        });
        setKeeperX(160 + (keeperTargetX - 160) * eased);

        if (t < 1) {
          rafRef.current = requestAnimationFrame(step);
        } else {
          rafRef.current = null;
          onDone();
        }
      };

      rafRef.current = requestAnimationFrame(step);
    },
    [clearTimers]
  );

  const finishMatch = useCallback(
    (finalGoals: [number, number], finalHearts: number, activeMode: KickMode) => {
      setPhase('GAME_OVER');
      if (recordedRef.current) return;
      recordedRef.current = true;

      const won =
        activeMode === 'solo'
          ? finalHearts > 0 && finalGoals[0] > 0
          : finalGoals[0] > finalGoals[1];

      if (won) {
        gameAudio.win();
        saveGameStats((prev) => ({
          ...prev,
          penaltyWins: prev.penaltyWins + 1,
        }));
        onStatsChange?.();
      } else if (activeMode !== 'solo' && finalGoals[0] === finalGoals[1]) {
        gameAudio.draw();
      } else {
        gameAudio.lose();
      }
    },
    [onStatsChange]
  );

  const resetGame = (nextMode: KickMode = mode) => {
    clearTimers();
    usedIdsRef.current.clear();
    recordedRef.current = false;
    setMode(nextMode);
    setPhase('PLAYING');
    setKickIdx(0);
    setCurrentPlayer(1);
    setGoals([0, 0]);
    setHearts(MAX_HEARTS);
    setShotCorner('center');
    setBallPos({ x: 160, y: 175, scale: 1 });
    setKeeperX(160);
    setChosenIdx(null);
    setActiveQuestion(drawQuestion());
    setStatusNote('اختر زاوية التسديد ثم أجب إجابة صحيحة لتسجيل الهدف!');
  };

  const runAiKick = useCallback(
    (nextKickIdx: number, curGoals: [number, number], curHearts: number) => {
      setPhase('AI_TURN');
      setCurrentPlayer(2);
      const q = drawQuestion();
      setActiveQuestion(q);
      setChosenIdx(null);
      setBallPos({ x: 160, y: 175, scale: 1 });
      setKeeperX(160);
      setStatusNote('الذكاء الاصطناعي يستعد لتنفيذ ركلة الترجيح...');

      timerRef.current = window.setTimeout(() => {
        const aiCorrect = Math.random() < 0.7;
        const wrongs = q.options.map((_, i) => i).filter((i) => i !== q.correctIndex);
        const aiPick = aiCorrect
          ? q.correctIndex
          : wrongs[Math.floor(Math.random() * wrongs.length)] ?? 0;

        setChosenIdx(aiPick);
        const corners: ShotDirection[] = ['left', 'center', 'right'];
        const aiCorner = corners[Math.floor(Math.random() * corners.length)];
        let nextGoals: [number, number] = [...curGoals] as [number, number];

        animateKick(aiCorner, aiCorrect, () => {
          if (aiCorrect) {
            gameAudio.coin();
            nextGoals = [nextGoals[0], nextGoals[1] + 1];
            setGoals(nextGoals);
            setStatusNote('سجل الذكاء الاصطناعي هدفاً في الشباك!');
          } else {
            gameAudio.lose();
            setStatusNote('تصدى الحارس لتسديدة الذكاء الاصطناعي!');
          }

          timerRef.current = window.setTimeout(() => {
            if (nextKickIdx + 1 >= TOTAL_KICKS) {
              finishMatch(nextGoals, curHearts, 'ai');
            } else {
              setKickIdx(nextKickIdx + 1);
              setCurrentPlayer(1);
              setChosenIdx(null);
              setBallPos({ x: 160, y: 175, scale: 1 });
              setKeeperX(160);
              setActiveQuestion(drawQuestion());
              setPhase('PLAYING');
              setStatusNote('دورك الآن لتسديد ركلة الترجيح!');
            }
          }, 850);
        });
      }, 750);
    },
    [animateKick, drawQuestion, finishMatch]
  );

  const handleAnswer = (optIdx: number) => {
    if (phase !== 'PLAYING' || !activeQuestion || chosenIdx !== null) return;
    setChosenIdx(optIdx);
    setPhase('ANIMATING');
    const isGoal = optIdx === activeQuestion.correctIndex;
    const pIdx = currentPlayer === 1 ? 0 : 1;

    const nextGoals: [number, number] = [...goals] as [number, number];
    let nextHearts = hearts;

    animateKick(shotCorner, isGoal, () => {
      if (isGoal) {
        gameAudio.coin();
        nextGoals[pIdx] += 1;
        setGoals(nextGoals);
        setStatusNote('هدف رائع في الزاوية! (+1)');
      } else {
        gameAudio.lose();
        if (mode === 'solo') {
          nextHearts = Math.max(0, hearts - 1);
          setHearts(nextHearts);
          setStatusNote('تصدى الحارس للكرة! خسرت فرصة');
        } else {
          setStatusNote('أمسك الحارس الكرة! ضاعت الركلة');
        }
      }

      timerRef.current = window.setTimeout(() => {
        const finished =
          kickIdx + 1 >= TOTAL_KICKS || (mode === 'solo' && nextHearts <= 0);
        if (finished) {
          finishMatch(nextGoals, nextHearts, mode);
          return;
        }

        const nextIdx = kickIdx + 1;
        setKickIdx(nextIdx);

        if (mode === 'ai' && currentPlayer === 1) {
          runAiKick(nextIdx, nextGoals, nextHearts);
        } else {
          const nextPlayer: 1 | 2 = mode === 'pvp' ? (currentPlayer === 1 ? 2 : 1) : 1;
          setCurrentPlayer(nextPlayer);
          setChosenIdx(null);
          setBallPos({ x: 160, y: 175, scale: 1 });
          setKeeperX(160);
          setActiveQuestion(drawQuestion());
          setPhase('PLAYING');
          setStatusNote(
            mode === 'pvp'
              ? `دور اللاعب ${nextPlayer} لتنفيذ الركلة`
              : 'اختر زاوية التسديد ثم أجب عن السؤال!'
          );
        }
      }, 850);
    });
  };

  const p1Label = mode === 'solo' ? 'أهدافك' : 'اللاعب 1';
  const p2Label = mode === 'ai' ? 'الذكاء الاصطناعي' : 'اللاعب 2';

  return (
    <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-4 sm:p-6 space-y-5">
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-[#070B14] border border-slate-800 p-1 gap-1">
          <button
            type="button"
            onClick={() => resetGame('solo')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              mode === 'solo'
                ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>فردي</span>
          </button>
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
        <div className="rounded-xl bg-[#070B14] border border-slate-800 px-3 py-2 flex items-center justify-between">
          <span className="text-xs text-slate-400">{p1Label}</span>
          <span className="text-base font-bold font-mono tabular-nums text-sky-300">
            {goals[0]}
          </span>
        </div>

        <div className="rounded-xl bg-[#070B14] border border-slate-800 px-3 py-2 flex items-center justify-between">
          <span className="text-xs text-slate-400">الركلة</span>
          <span className="text-base font-bold font-mono tabular-nums text-amber-300">
            {Math.min(kickIdx + 1, TOTAL_KICKS)}/{TOTAL_KICKS}
          </span>
        </div>

        {mode === 'solo' ? (
          <div className="rounded-xl bg-[#070B14] border border-slate-800 px-3 py-2 flex items-center justify-between">
            <span className="text-xs text-slate-400">الفرص</span>
            <div className="flex items-center gap-1">
              {Array.from({ length: MAX_HEARTS }).map((_, idx) => (
                <Heart
                  key={idx}
                  className={`w-4 h-4 ${
                    idx < hearts ? 'text-rose-400 fill-rose-400' : 'text-slate-700'
                  }`}
                />
              ))}
            </div>
          </div>
        ) : (
          <div className="rounded-xl bg-[#070B14] border border-slate-800 px-3 py-2 flex items-center justify-between">
            <span className="text-xs text-slate-400">{p2Label}</span>
            <span className="text-base font-bold font-mono tabular-nums text-amber-300">
              {goals[1]}
            </span>
          </div>
        )}
      </div>

      {/* Pitch SVG + Question */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch">
        <div className="md:col-span-5 bg-[#070B14] border border-slate-800 rounded-2xl p-3 flex flex-col justify-between gap-3">
          <div dir="ltr">
            <svg viewBox="0 0 320 200" className="w-full h-auto rounded-xl">
              {/* Stadium Night Sky + Grass */}
              <rect x="0" y="0" width="320" height="118" fill="#09152b" />
              <rect x="0" y="118" width="320" height="82" fill="#065f46" />
              <line x1="20" y1="138" x2="300" y2="138" stroke="#34d399" strokeOpacity="0.35" strokeWidth="2" />

              {/* Goal Frame & Net */}
              <rect
                x="62"
                y="42"
                width="196"
                height="76"
                fill="rgba(15, 23, 42, 0.45)"
                stroke="#f8fafc"
                strokeWidth="4"
              />
              <line x1="110" y1="44" x2="110" y2="116" stroke="#cbd5e1" strokeOpacity="0.25" />
              <line x1="160" y1="44" x2="160" y2="116" stroke="#cbd5e1" strokeOpacity="0.25" />
              <line x1="210" y1="44" x2="210" y2="116" stroke="#cbd5e1" strokeOpacity="0.25" />
              <line x1="64" y1="80" x2="256" y2="80" stroke="#cbd5e1" strokeOpacity="0.25" />

              {/* Goalkeeper */}
              <g transform={`translate(${keeperX}, 94)`}>
                <circle cx="0" cy="-16" r="9" fill="#fbbf24" />
                <rect x="-12" y="-6" width="24" height="24" rx="5" fill="#e11d48" />
                <line x1="-22" y1="2" x2="-12" y2="2" stroke="#fbbf24" strokeWidth="5" strokeLinecap="round" />
                <line x1="12" y1="2" x2="22" y2="2" stroke="#fbbf24" strokeWidth="5" strokeLinecap="round" />
              </g>

              {/* Soccer Ball */}
              <g transform={`translate(${ballPos.x}, ${ballPos.y}) scale(${ballPos.scale})`}>
                <circle cx="0" cy="0" r="12" fill="#f8fafc" stroke="#0f172a" strokeWidth="2" />
                <polygon points="0,-6 5,-2 3,5 -3,5 -5,-2" fill="#0f172a" />
              </g>
            </svg>
          </div>

          {/* Aim Selector */}
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'right', label: 'يمين المرمى' },
                { id: 'center', label: 'المنتصف' },
                { id: 'left', label: 'يسار المرمى' },
              ] as { id: ShotDirection; label: string }[]
            ).map((dir) => (
              <button
                key={dir.id}
                type="button"
                disabled={phase !== 'PLAYING'}
                onClick={() => setShotCorner(dir.id)}
                className={`py-2 px-2 rounded-xl border text-[11px] font-bold transition-colors cursor-pointer ${
                  shotCorner === dir.id
                    ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                    : 'bg-[#0B1120] border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {dir.label}
              </button>
            ))}
          </div>
        </div>

        <div className="md:col-span-7 bg-[#070B14] border border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-800 text-xs text-sky-300 font-medium">
            <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{statusNote}</span>
          </div>

          {phase === 'GAME_OVER' ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-4 space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-400/40 text-amber-300 flex items-center justify-center">
                <Trophy className="w-7 h-7" />
              </div>
              <h3 className="text-lg font-bold text-slate-50">
                {mode === 'solo'
                  ? hearts > 0
                    ? 'مبارك! سددت ركلات الترجيح بنجاح'
                    : 'انتهت الفرص!'
                  : goals[0] > goals[1]
                    ? `فاز ${p1Label} بركلات الترجيح!`
                    : goals[0] < goals[1]
                      ? `فاز ${p2Label} بركلات الترجيح`
                      : 'تعادل في ركلات الترجيح!'}
              </h3>
              <p className="text-sm text-slate-300 font-mono tabular-nums">
                {mode === 'solo'
                  ? `الأهداف المسجلة: ${goals[0]}/${TOTAL_KICKS}`
                  : `${p1Label}: ${goals[0]} — ${p2Label}: ${goals[1]}`}
              </p>
              <button
                type="button"
                onClick={() => resetGame(mode)}
                className="h-10 px-5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>العب مرة أخرى</span>
              </button>
            </div>
          ) : activeQuestion ? (
            <div className="flex-1 flex flex-col justify-between space-y-3">
              <div className="space-y-1">
                <span className="text-[11px] text-slate-400">{activeQuestion.sourceLabel}</span>
                <h3 className="text-sm sm:text-base font-bold text-slate-100 leading-relaxed">
                  {activeQuestion.question}
                </h3>
              </div>

              <div className="grid grid-cols-1 gap-2">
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
                      disabled={isAnswered || phase !== 'PLAYING'}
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
