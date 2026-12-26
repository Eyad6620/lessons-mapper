import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Building2,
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

interface StackTowerGameProps {
  lesson: LessonPackage | null;
  onStatsChange?: () => void;
}

type TowerMode = 'solo' | 'ai' | 'pvp';
type TowerPhase = 'PLAYING' | 'AI_TURN' | 'GAME_OVER';

const TARGET_FLOORS = 8;
const MAX_HEARTS = 3;

const FLOOR_COLORS = [
  '#0284c7',
  '#0891b2',
  '#0d9488',
  '#059669',
  '#4f46e5',
  '#7c3aed',
  '#d97706',
  '#eab308',
];

export const StackTowerGame: React.FC<StackTowerGameProps> = ({ lesson, onStatsChange }) => {
  const questionBank = useMemo(() => buildLessonQuestionBank(lesson), [lesson]);

  const [mode, setMode] = useState<TowerMode>('solo');
  const [phase, setPhase] = useState<TowerPhase>('PLAYING');
  const [currentPlayer, setCurrentPlayer] = useState<1 | 2>(1);
  const [floors, setFloors] = useState<[number, number]>([0, 0]);
  const [scores, setScores] = useState<[number, number]>([0, 0]);
  const [hearts, setHearts] = useState<number>(MAX_HEARTS);

  const [activeQuestion, setActiveQuestion] = useState<GameLessonQuestion | null>(null);
  const [chosenIdx, setChosenIdx] = useState<number | null>(null);
  const [statusNote, setStatusNote] = useState<string>(
    'أجب إجابة صحيحة لتركيب الطابق الأول من برجك!'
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

  const finishGame = useCallback(
    (finalFloors: [number, number], finalHearts: number, activeMode: TowerMode) => {
      setPhase('GAME_OVER');
      if (recordedRef.current) return;
      recordedRef.current = true;

      const won =
        activeMode === 'solo'
          ? finalFloors[0] >= TARGET_FLOORS && finalHearts > 0
          : finalFloors[0] >= TARGET_FLOORS || finalFloors[0] > finalFloors[1];

      if (won) {
        gameAudio.win();
        saveGameStats((prev) => ({
          ...prev,
          towerWins: prev.towerWins + 1,
        }));
        onStatsChange?.();
      } else {
        gameAudio.lose();
      }
    },
    [onStatsChange]
  );

  const resetGame = (nextMode: TowerMode = mode) => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    usedIdsRef.current.clear();
    recordedRef.current = false;
    setMode(nextMode);
    setPhase('PLAYING');
    setCurrentPlayer(1);
    setFloors([0, 0]);
    setScores([0, 0]);
    setHearts(MAX_HEARTS);
    setChosenIdx(null);
    setActiveQuestion(drawQuestion());
    setStatusNote('أجب إجابة صحيحة لتركيب الطابق الأول من برجك!');
  };

  const runAiTurn = useCallback(
    (curFloors: [number, number], curScores: [number, number], curHearts: number) => {
      setPhase('AI_TURN');
      setCurrentPlayer(2);
      const q = drawQuestion();
      setActiveQuestion(q);
      setChosenIdx(null);
      setStatusNote('الذكاء الاصطناعي يختار قطعة البرج...');

      timerRef.current = window.setTimeout(() => {
        const aiCorrect = Math.random() < 0.74;
        const wrongs = q.options.map((_, i) => i).filter((i) => i !== q.correctIndex);
        const aiPick = aiCorrect
          ? q.correctIndex
          : wrongs[Math.floor(Math.random() * wrongs.length)] ?? 0;

        setChosenIdx(aiPick);
        let nextFloors: [number, number] = [...curFloors] as [number, number];
        let nextScores: [number, number] = [...curScores] as [number, number];

        if (aiCorrect) {
          gameAudio.coin();
          nextFloors = [nextFloors[0], Math.min(TARGET_FLOORS, nextFloors[1] + 1)];
          nextScores = [nextScores[0], nextScores[1] + 100 + nextFloors[1] * 20];
          setFloors(nextFloors);
          setScores(nextScores);
          setStatusNote(`أضاف الذكاء الاصطناعي الطابق رقم ${nextFloors[1]}`);
        } else {
          gameAudio.lose();
          setStatusNote('أخطأ الذكاء الاصطناعي وتوقف البناء في دوره');
        }

        timerRef.current = window.setTimeout(() => {
          if (nextFloors[1] >= TARGET_FLOORS) {
            finishGame(nextFloors, curHearts, 'ai');
          } else {
            setCurrentPlayer(1);
            setChosenIdx(null);
            setActiveQuestion(drawQuestion());
            setPhase('PLAYING');
            setStatusNote('دورك الآن لرفع برجك!');
          }
        }, 1000);
      }, 900);
    },
    [drawQuestion, finishGame]
  );

  const handleAnswer = (optIdx: number) => {
    if (phase !== 'PLAYING' || !activeQuestion || chosenIdx !== null) return;
    setChosenIdx(optIdx);
    const isCorrect = optIdx === activeQuestion.correctIndex;
    const pIdx = currentPlayer === 1 ? 0 : 1;

    const nextFloors: [number, number] = [...floors] as [number, number];
    const nextScores: [number, number] = [...scores] as [number, number];
    let nextHearts = hearts;

    if (isCorrect) {
      gameAudio.coin();
      nextFloors[pIdx] = Math.min(TARGET_FLOORS, nextFloors[pIdx] + 1);
      nextScores[pIdx] += 100 + nextFloors[pIdx] * 20;
      setFloors(nextFloors);
      setScores(nextScores);
      setStatusNote(
        `أحسنت! تم تثبيت الطابق ${nextFloors[pIdx]} من ${TARGET_FLOORS}`
      );
    } else {
      gameAudio.lose();
      if (mode === 'solo') {
        nextHearts = Math.max(0, hearts - 1);
        setHearts(nextHearts);
        setStatusNote('إجابة غير صحيحة! سقطت القطعة وخسرت قلباً');
      } else {
        setStatusNote('إجابة غير صحيحة! لم يتم بناء طابق في هذا الدور');
      }
    }

    timerRef.current = window.setTimeout(() => {
      if (nextFloors[pIdx] >= TARGET_FLOORS || (mode === 'solo' && nextHearts <= 0)) {
        finishGame(nextFloors, nextHearts, mode);
        return;
      }

      if (mode === 'ai' && currentPlayer === 1) {
        runAiTurn(nextFloors, nextScores, nextHearts);
      } else {
        const nextPlayer: 1 | 2 = mode === 'pvp' ? (currentPlayer === 1 ? 2 : 1) : 1;
        setCurrentPlayer(nextPlayer);
        setChosenIdx(null);
        setActiveQuestion(drawQuestion());
        setStatusNote(
          mode === 'pvp'
            ? `دور اللاعب ${nextPlayer} لإضافة طابق جديد`
            : 'أجب عن السؤال التالي لإضافة طابق جديد'
        );
      }
    }, 1000);
  };

  const renderTowerColumn = (count: number, label: string, isActive: boolean, xCenter: number) => {
    const baseY = 232;
    const blockH = 22;
    const gap = 3;

    return (
      <g>
        {/* Base Platform */}
        <rect
          x={xCenter - 52}
          y={baseY}
          width="104"
          height="10"
          rx="4"
          fill={isActive ? '#38bdf8' : '#334155'}
        />

        {/* Target Height Ghost Outline */}
        <rect
          x={xCenter - 40}
          y={baseY - TARGET_FLOORS * (blockH + gap)}
          width="80"
          height={TARGET_FLOORS * (blockH + gap)}
          rx="6"
          fill="none"
          stroke="#1e293b"
          strokeDasharray="4 4"
          strokeWidth="1.5"
        />

        {/* Built Floors */}
        {Array.from({ length: count }).map((_, idx) => {
          const yPos = baseY - (idx + 1) * blockH - idx * gap;
          const color = FLOOR_COLORS[idx % FLOOR_COLORS.length];
          return (
            <g key={idx}>
              <rect
                x={xCenter - 40}
                y={yPos}
                width="80"
                height={blockH}
                rx="5"
                fill={color}
                stroke="#070B14"
                strokeWidth="1.5"
              />
              {/* Lit Windows */}
              <rect x={xCenter - 26} y={yPos + 6} width="10" height="9" rx="2" fill="#fef08a" />
              <rect x={xCenter - 5} y={yPos + 6} width="10" height="9" rx="2" fill="#fef08a" />
              <rect x={xCenter + 16} y={yPos + 6} width="10" height="9" rx="2" fill="#fef08a" />
            </g>
          );
        })}

        {/* Crown Flag on Completion */}
        {count >= TARGET_FLOORS && (
          <g>
            <line
              x1={xCenter}
              y1={baseY - TARGET_FLOORS * (blockH + gap)}
              x2={xCenter}
              y2={baseY - TARGET_FLOORS * (blockH + gap) - 20}
              stroke="#fbbf24"
              strokeWidth="2.5"
            />
            <polygon
              points={`${xCenter},${baseY - TARGET_FLOORS * (blockH + gap) - 20} ${xCenter + 18},${
                baseY - TARGET_FLOORS * (blockH + gap) - 14
              } ${xCenter},${baseY - TARGET_FLOORS * (blockH + gap) - 8}`}
              fill="#fbbf24"
            />
          </g>
        )}

        {/* Label */}
        <text
          x={xCenter}
          y="258"
          fill={isActive ? '#7dd3fc' : '#94a3b8'}
          fontSize="12"
          fontWeight="700"
          textAnchor="middle"
        >
          {label} ({count}/{TARGET_FLOORS})
        </text>
      </g>
    );
  };

  const p1Label = mode === 'solo' ? 'برجك' : 'اللاعب 1';
  const p2Label = mode === 'ai' ? 'الذكاء الاصطناعي' : 'اللاعب 2';

  return (
    <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-4 sm:p-6 space-y-5">
      {/* Mode Controls */}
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
          <span>إعادة البناء</span>
        </button>
      </div>

      {/* HUD */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl bg-[#070B14] border border-slate-800 px-3 py-2.5 flex items-center justify-between">
          <span className="text-xs text-slate-400">{p1Label}</span>
          <span className="text-base font-bold font-mono tabular-nums text-sky-300">
            {floors[0]}/{TARGET_FLOORS}
          </span>
        </div>

        <div className="rounded-xl bg-[#070B14] border border-slate-800 px-3 py-2.5 flex items-center justify-between">
          <span className="text-xs text-slate-400">النقاط</span>
          <span className="text-base font-bold font-mono tabular-nums text-amber-300">
            {scores[0]}
          </span>
        </div>

        {mode === 'solo' ? (
          <div className="rounded-xl bg-[#070B14] border border-slate-800 px-3 py-2.5 flex items-center justify-between">
            <span className="text-xs text-slate-400">المحاولات</span>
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
          <div className="rounded-xl bg-[#070B14] border border-slate-800 px-3 py-2.5 flex items-center justify-between">
            <span className="text-xs text-slate-400">{p2Label}</span>
            <span className="text-base font-bold font-mono tabular-nums text-amber-300">
              {floors[1]}/{TARGET_FLOORS}
            </span>
          </div>
        )}
      </div>

      {/* Tower Visual + Question Area */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch">
        {/* Tower Skyscraper SVG */}
        <div className="md:col-span-5 bg-[#070B14] border border-slate-800 rounded-2xl p-3 flex items-center justify-center">
          <svg viewBox="0 0 280 270" className="w-full max-w-[280px] h-auto">
            {/* Night Sky Stars */}
            <circle cx="32" cy="28" r="1.5" fill="#94a3b8" />
            <circle cx="88" cy="18" r="1.8" fill="#cbd5e1" />
            <circle cx="235" cy="34" r="1.5" fill="#94a3b8" />
            <circle cx="192" cy="20" r="1.3" fill="#e2e8f0" />
            <circle cx="145" cy="40" r="1.2" fill="#38bdf8" />

            {mode === 'solo' ? (
              renderTowerColumn(floors[0], 'برج المعرفة', true, 140)
            ) : (
              <>
                {renderTowerColumn(floors[0], 'اللاعب 1', currentPlayer === 1, 78)}
                {renderTowerColumn(
                  floors[1],
                  mode === 'ai' ? 'الذكاء' : 'اللاعب 2',
                  currentPlayer === 2,
                  202
                )}
              </>
            )}
          </svg>
        </div>

        {/* Question Panel */}
        <div className="md:col-span-7 bg-[#070B14] border border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2 text-xs text-sky-300 font-medium">
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{statusNote}</span>
            </div>
            <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
          </div>

          {phase === 'GAME_OVER' ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-4 space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-400/40 text-amber-300 flex items-center justify-center">
                <Trophy className="w-7 h-7" />
              </div>
              <h3 className="text-lg font-bold text-slate-50">
                {mode === 'solo'
                  ? floors[0] >= TARGET_FLOORS
                    ? 'مبارك! شيدت البرج الذكي كاملاً'
                    : 'انتهت المحاولات قبل اكتمال البرج'
                  : floors[0] >= TARGET_FLOORS
                    ? `فاز ${p1Label} بإكمال البرج أولاً!`
                    : `فاز ${p2Label} بإكمال البرج أولاً!`}
              </h3>
              <p className="text-sm text-slate-300 font-mono tabular-nums">
                {mode === 'solo'
                  ? `الارتفاع: ${floors[0]}/${TARGET_FLOORS} طوابق · النقاط: ${scores[0]}`
                  : `${p1Label}: ${floors[0]} طوابق — ${p2Label}: ${floors[1]} طوابق`}
              </p>
              <button
                type="button"
                onClick={() => resetGame(mode)}
                className="h-10 px-5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>ابدأ برجاً جديداً</span>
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
    </div>
  );
};
