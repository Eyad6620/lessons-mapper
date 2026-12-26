import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Disc3,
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

interface SpinWheelGameProps {
  lesson: LessonPackage | null;
  onStatsChange?: () => void;
}

type WheelMode = 'solo' | 'ai' | 'pvp';
type WheelPhase = 'READY' | 'SPINNING' | 'QUESTION' | 'AI_TURN' | 'GAME_OVER';

interface WheelSegment {
  id: number;
  label: string;
  shortLabel: string;
  points: number;
  isDouble?: boolean;
  color: string;
  accent: string;
}

const WHEEL_SEGMENTS: WheelSegment[] = [
  { id: 0, label: '+50 نقطة', shortLabel: '+50', points: 50, color: '#0284c7', accent: '#bae6fd' },
  { id: 1, label: '+100 نقطة', shortLabel: '+100', points: 100, color: '#059669', accent: '#a7f3d0' },
  {
    id: 2,
    label: 'مضاعفة ×2',
    shortLabel: '×2',
    points: 100,
    isDouble: true,
    color: '#d97706',
    accent: '#fde68a',
  },
  { id: 3, label: '+150 نقطة', shortLabel: '+150', points: 150, color: '#7c3aed', accent: '#ddd6fe' },
  { id: 4, label: 'هدية +75', shortLabel: '+75', points: 75, color: '#0891b2', accent: '#a5f3fc' },
  { id: 5, label: '+200 نقطة', shortLabel: '+200', points: 200, color: '#e11d48', accent: '#fecdd3' },
  { id: 6, label: 'تحدي +120', shortLabel: '+120', points: 120, color: '#4f46e5', accent: '#c7d2fe' },
  { id: 7, label: 'جائزة +250', shortLabel: '+250', points: 250, color: '#0d9488', accent: '#99f6e4' },
];

const TOTAL_TURNS = 8;
const MAX_HEARTS = 3;

function polarToCartesian(cx: number, cy: number, r: number, angleDegFromTop: number) {
  const rad = ((angleDegFromTop - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function createWedgePath(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y} Z`;
}

export const SpinWheelGame: React.FC<SpinWheelGameProps> = ({ lesson, onStatsChange }) => {
  const questionBank = useMemo(() => buildLessonQuestionBank(lesson), [lesson]);

  const [mode, setMode] = useState<WheelMode>('solo');
  const [phase, setPhase] = useState<WheelPhase>('READY');
  const [turnIndex, setTurnIndex] = useState<number>(0); // 0..TOTAL_TURNS-1
  const [currentPlayer, setCurrentPlayer] = useState<1 | 2>(1);
  const [scores, setScores] = useState<[number, number]>([0, 0]);
  const [hearts, setHearts] = useState<number>(MAX_HEARTS);

  const [wheelAngle, setWheelAngle] = useState<number>(0);
  const [selectedSegment, setSelectedSegment] = useState<WheelSegment | null>(null);
  const [activeQuestion, setActiveQuestion] = useState<GameLessonQuestion | null>(null);
  const [chosenIdx, setChosenIdx] = useState<number | null>(null);
  const [statusNote, setStatusNote] = useState<string>('أدر العجلة واكسب جائزتك بالإجابة الصحيحة');

  const usedIdsRef = useRef<Set<string>>(new Set());
  const angleRef = useRef<number>(0);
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

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const finishGame = useCallback(
    (finalScores: [number, number], finalHearts: number, activeMode: WheelMode) => {
      setPhase('GAME_OVER');
      if (recordedRef.current) return;
      recordedRef.current = true;

      const won =
        activeMode === 'solo'
          ? finalHearts > 0 && finalScores[0] > 0
          : finalScores[0] > finalScores[1];

      if (won) {
        gameAudio.win();
      } else if (activeMode !== 'solo' && finalScores[0] === finalScores[1]) {
        gameAudio.draw();
      } else {
        gameAudio.lose();
      }

      saveGameStats((prev) => ({
        ...prev,
        wheelWins: won ? prev.wheelWins + 1 : prev.wheelWins,
        wheelBestScore: Math.max(prev.wheelBestScore, finalScores[0]),
      }));
      onStatsChange?.();
    },
    [onStatsChange]
  );

  const resetGame = useCallback(
    (nextMode: WheelMode = mode) => {
      clearTimers();
      usedIdsRef.current.clear();
      recordedRef.current = false;
      angleRef.current = 0;
      setWheelAngle(0);
      setMode(nextMode);
      setPhase('READY');
      setTurnIndex(0);
      setCurrentPlayer(1);
      setScores([0, 0]);
      setHearts(MAX_HEARTS);
      setSelectedSegment(null);
      setActiveQuestion(null);
      setChosenIdx(null);
      setStatusNote('أدر العجلة واكسب جائزتك بالإجابة الصحيحة');
    },
    [clearTimers, mode]
  );

  const drawNextQuestion = useCallback((): GameLessonQuestion => {
    if (usedIdsRef.current.size >= questionBank.length) {
      usedIdsRef.current.clear();
    }
    const q = pickNextLessonQuestion(questionBank, usedIdsRef.current);
    usedIdsRef.current.add(q.id);
    return q;
  }, [questionBank]);

  const animateWheelSpin = useCallback(
    (onLanded: (segment: WheelSegment) => void) => {
      clearTimers();
      const targetIdx = Math.floor(Math.random() * WHEEL_SEGMENTS.length);
      const seg = WHEEL_SEGMENTS[targetIdx];
      const segCenter = targetIdx * 45 + 22.5;
      const desiredMod = (360 - segCenter + 360) % 360;
      const jitter = (Math.random() - 0.5) * 20;

      const startAngle = angleRef.current;
      const currentMod = ((startAngle % 360) + 360) % 360;
      const deltaMod = (desiredMod - currentMod + 360) % 360;
      const totalDelta = 4 * 360 + deltaMod + jitter;
      const duration = 2200;
      const startTime = performance.now();
      let lastBucket = Math.floor(startAngle / 45);

      const step = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        const current = startAngle + totalDelta * eased;

        angleRef.current = current;
        setWheelAngle(current);

        const bucket = Math.floor(current / 45);
        if (bucket !== lastBucket) {
          lastBucket = bucket;
          gameAudio.secondaryMove();
        }

        if (progress < 1) {
          rafRef.current = requestAnimationFrame(step);
        } else {
          rafRef.current = null;
          setSelectedSegment(seg);
          onLanded(seg);
        }
      };

      rafRef.current = requestAnimationFrame(step);
    },
    [clearTimers]
  );

  const triggerAiTurn = useCallback(
    (nextTurnIdx: number, currentScores: [number, number]) => {
      setPhase('AI_TURN');
      setCurrentPlayer(2);
      setChosenIdx(null);
      setActiveQuestion(null);
      setStatusNote('الذكاء الاصطناعي يدير العجلة الآن...');

      animateWheelSpin((seg) => {
        const q = drawNextQuestion();
        setActiveQuestion(q);
        setStatusNote(`سقطت العجلة على (${seg.label}) — الذكاء الاصطناعي يفكر...`);

        timerRef.current = window.setTimeout(() => {
          const aiCorrect = Math.random() < 0.72;
          const wrongChoices = q.options
            .map((_, idx) => idx)
            .filter((idx) => idx !== q.correctIndex);
          const aiPick = aiCorrect
            ? q.correctIndex
            : wrongChoices[Math.floor(Math.random() * wrongChoices.length)] ?? 0;

          setChosenIdx(aiPick);
          let updatedScores: [number, number] = [...currentScores] as [number, number];

          if (aiCorrect) {
            gameAudio.coin();
            const delta = seg.isDouble ? Math.max(100, updatedScores[1]) : seg.points;
            updatedScores = [updatedScores[0], updatedScores[1] + delta];
            setScores(updatedScores);
            setStatusNote(`أجاب الذكاء الاصطناعي بشكل صحيح وحصل على +${delta} نقطة`);
          } else {
            gameAudio.lose();
            setStatusNote('أخطأ الذكاء الاصطناعي وفقد فرصة هذه الجولة');
          }

          timerRef.current = window.setTimeout(() => {
            if (nextTurnIdx + 1 >= TOTAL_TURNS) {
              finishGame(updatedScores, hearts, 'ai');
            } else {
              setTurnIndex(nextTurnIdx + 1);
              setCurrentPlayer(1);
              setActiveQuestion(null);
              setSelectedSegment(null);
              setChosenIdx(null);
              setPhase('READY');
              setStatusNote('دورك الآن! أدر العجلة لجمع النقاط');
            }
          }, 1150);
        }, 900);
      });
    },
    [animateWheelSpin, drawNextQuestion, finishGame, hearts]
  );

  const handleSpinClick = () => {
    if (phase !== 'READY') return;
    setPhase('SPINNING');
    setChosenIdx(null);
    setActiveQuestion(null);
    setStatusNote('العجلة تدور...');
    gameAudio.move();

    animateWheelSpin((seg) => {
      const q = drawNextQuestion();
      setActiveQuestion(q);
      setPhase('QUESTION');
      setStatusNote(`سقطت العجلة على (${seg.label}) — أجب عن السؤال لتحصل على الجائزة`);
    });
  };

  const handleAnswer = (optIdx: number) => {
    if (phase !== 'QUESTION' || !activeQuestion || !selectedSegment || chosenIdx !== null) return;
    setChosenIdx(optIdx);
    const isCorrect = optIdx === activeQuestion.correctIndex;

    let updatedScores: [number, number] = [...scores] as [number, number];
    let updatedHearts = hearts;

    if (isCorrect) {
      gameAudio.coin();
      const playerIdx = currentPlayer === 1 ? 0 : 1;
      const gain = selectedSegment.isDouble
        ? Math.max(100, updatedScores[playerIdx])
        : selectedSegment.points;
      updatedScores[playerIdx] += gain;
      setScores(updatedScores);
      setStatusNote(`إجابة صحيحة! +${gain} نقطة للـ${currentPlayer === 1 ? 'لاعب 1' : 'لاعب 2'}`);
    } else {
      gameAudio.lose();
      if (mode === 'solo') {
        updatedHearts = Math.max(0, hearts - 1);
        setHearts(updatedHearts);
        setStatusNote('إجابة غير صحيحة! خسرت قلباً واحداً');
      } else {
        setStatusNote('إجابة غير صحيحة! لم تحصل على نقاط هذه الجولة');
      }
    }

    timerRef.current = window.setTimeout(() => {
      const finished =
        (mode === 'solo' && updatedHearts <= 0) || turnIndex + 1 >= TOTAL_TURNS;

      if (finished) {
        finishGame(updatedScores, updatedHearts, mode);
        return;
      }

      const nextTurn = turnIndex + 1;
      setTurnIndex(nextTurn);

      if (mode === 'ai' && currentPlayer === 1) {
        triggerAiTurn(nextTurn, updatedScores);
      } else {
        const nextPlayer: 1 | 2 = mode === 'pvp' ? (currentPlayer === 1 ? 2 : 1) : 1;
        setCurrentPlayer(nextPlayer);
        setActiveQuestion(null);
        setSelectedSegment(null);
        setChosenIdx(null);
        setPhase('READY');
        setStatusNote(
          mode === 'pvp'
            ? `دور اللاعب ${nextPlayer} الآن — أدر العجلة`
            : 'أدر العجلة للجولة التالية'
        );
      }
    }, 1150);
  };

  const playerOneLabel = mode === 'solo' ? 'نقاطك' : 'اللاعب 1';
  const playerTwoLabel = mode === 'ai' ? 'الذكاء الاصطناعي' : 'اللاعب 2';

  return (
    <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-4 sm:p-6 space-y-5">
      {/* Top Controls & Mode Switcher */}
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
          <span>لعبة جديدة</span>
        </button>
      </div>

      {/* HUD Stats Row */}
      <div className="grid grid-cols-3 gap-3">
        <div
          className={`rounded-xl border px-3 py-2.5 flex items-center justify-between ${
            currentPlayer === 1 && phase !== 'GAME_OVER'
              ? 'bg-[#0F1B33] border-sky-400/60'
              : 'bg-[#070B14] border-slate-800'
          }`}
        >
          <span className="text-xs text-slate-400">{playerOneLabel}</span>
          <span className="text-base font-bold font-mono tabular-nums text-sky-300">
            {scores[0]}
          </span>
        </div>

        <div className="rounded-xl bg-[#070B14] border border-slate-800 px-3 py-2.5 flex items-center justify-between">
          <span className="text-xs text-slate-400">الجولة</span>
          <span className="text-base font-bold font-mono tabular-nums text-amber-300">
            {Math.min(turnIndex + 1, TOTAL_TURNS)}/{TOTAL_TURNS}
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
          <div
            className={`rounded-xl border px-3 py-2.5 flex items-center justify-between ${
              currentPlayer === 2 && phase !== 'GAME_OVER'
                ? 'bg-[#0F1B33] border-amber-400/60'
                : 'bg-[#070B14] border-slate-800'
            }`}
          >
            <span className="text-xs text-slate-400">{playerTwoLabel}</span>
            <span className="text-base font-bold font-mono tabular-nums text-amber-300">
              {scores[1]}
            </span>
          </div>
        )}
      </div>

      {/* Wheel + Action Area */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
        {/* SVG Prize Wheel */}
        <div className="md:col-span-5 flex flex-col items-center justify-center bg-[#070B14] border border-slate-800 rounded-2xl p-4 relative">
          <div className="relative w-64 h-64 select-none" dir="ltr">
            <svg viewBox="0 0 280 280" className="w-full h-full drop-shadow-lg">
              {/* Outer Rim */}
              <circle cx="140" cy="140" r="130" fill="#0f172a" stroke="#334155" strokeWidth="4" />

              {/* Rotating Wheel Group */}
              <g transform={`rotate(${wheelAngle} 140 140)`}>
                {WHEEL_SEGMENTS.map((seg, idx) => {
                  const startDeg = idx * 45;
                  const endDeg = (idx + 1) * 45;
                  const midDeg = startDeg + 22.5;
                  const labelPos = polarToCartesian(140, 140, 86, midDeg);
                  const pegPos = polarToCartesian(140, 140, 122, startDeg);

                  return (
                    <g key={seg.id}>
                      <path
                        d={createWedgePath(140, 140, 122, startDeg, endDeg)}
                        fill={seg.color}
                        stroke="#070B14"
                        strokeWidth="2.5"
                      />
                      <text
                        x={labelPos.x}
                        y={labelPos.y}
                        fill={seg.accent}
                        fontSize="14"
                        fontWeight="800"
                        textAnchor="middle"
                        dominantBaseline="middle"
                        transform={`rotate(${midDeg} ${labelPos.x} ${labelPos.y})`}
                      >
                        {seg.shortLabel}
                      </text>
                      <circle cx={pegPos.x} cy={pegPos.y} r="3.5" fill="#f8fafc" />
                    </g>
                  );
                })}
                <circle cx="140" cy="140" r="24" fill="#0B1120" stroke="#f8fafc" strokeWidth="3" />
                <circle cx="140" cy="140" r="10" fill="#38bdf8" />
              </g>

              {/* Fixed Top Pointer Needle */}
              <polygon
                points="140,26 128,4 152,4"
                fill="#fbbf24"
                stroke="#070B14"
                strokeWidth="2"
              />
            </svg>
          </div>

          <button
            type="button"
            onClick={handleSpinClick}
            disabled={phase !== 'READY'}
            className="mt-3 w-full h-11 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Disc3 className={`w-4 h-4 ${phase === 'SPINNING' ? 'animate-spin' : ''}`} />
            <span>
              {phase === 'SPINNING'
                ? 'العجلة تدور...'
                : phase === 'AI_TURN'
                  ? 'دور الذكاء الاصطناعي...'
                  : phase === 'QUESTION'
                    ? 'أجب عن السؤال أولاً'
                    : 'أدر العجلة الآن'}
            </span>
          </button>
        </div>

        {/* Right Column: Question / Result / Game Over */}
        <div className="md:col-span-7 bg-[#070B14] border border-slate-800 rounded-2xl p-5 min-h-[296px] flex flex-col justify-between gap-4">
          {/* Status Banner */}
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2 text-xs text-sky-300 font-medium">
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{statusNote}</span>
            </div>
            {selectedSegment && (
              <span className="text-xs font-bold font-mono tabular-nums text-amber-300 shrink-0">
                {selectedSegment.label}
              </span>
            )}
          </div>

          {phase === 'GAME_OVER' ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-4 space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-400/40 text-amber-300 flex items-center justify-center">
                <Trophy className="w-7 h-7" />
              </div>
              <h3 className="text-lg font-bold text-slate-50">
                {mode === 'solo'
                  ? hearts > 0
                    ? 'مبارك! أنهيت جولات عجلة الحظ بنجاح'
                    : 'انتهت المحاولات!'
                  : scores[0] > scores[1]
                    ? `فاز ${playerOneLabel} بنهاية التحدي!`
                    : scores[0] < scores[1]
                      ? `فاز ${playerTwoLabel} في التحدي`
                      : 'تعادل رائع بين الفريقين!'}
              </h3>
              <p className="text-sm text-slate-300 font-mono tabular-nums">
                {mode === 'solo'
                  ? `مجموع نقاطك النهائي: ${scores[0]}`
                  : `${playerOneLabel}: ${scores[0]} — ${playerTwoLabel}: ${scores[1]}`}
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
              <div className="space-y-1.5">
                <span className="text-[11px] text-slate-400">
                  {activeQuestion.sourceLabel}
                </span>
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
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-6 space-y-2">
              <Disc3 className="w-10 h-10 text-sky-400/70" />
              <p className="text-sm font-semibold text-slate-200">
                اضغط على زر «أدر العجلة الآن» لبدء الجولة
              </p>
              <p className="text-xs text-slate-400 max-w-sm leading-relaxed">
                أجب عن سؤال الدرس بعد توقف العجلة لتربح النقاط أو تضاعف رصيدك بـ ×2.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
