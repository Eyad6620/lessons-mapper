import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Bot,
  Crosshair,
  Flame,
  Heart,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  User,
  Users,
} from 'lucide-react';
import type { LessonPackage } from '../../types/lesson';
import { gameAudio } from '../../utils/gameAudio';
import { saveGameStats } from '../../utils/gameStats';
import {
  buildLessonQuestionBank,
  pickNextLessonQuestion,
  type GameLessonQuestion,
} from '../../utils/lessonQuestionBank';

type PlayMode = 'solo' | 'ai' | 'pvp';
type GamePhase = 'TITLE_MENU' | 'PLAYING' | 'GAME_OVER';

interface TargetHuntGameProps {
  lesson: LessonPackage | null;
  onStatsChange?: () => void;
}

interface PortalSlot {
  slotIndex: number;
  kind: 'option' | 'bonus' | 'empty';
  optionIndex?: number;
  label?: string;
}

const TOTAL_ROUNDS = 8;

function shuffleIndices(len: number): number[] {
  const arr = Array.from({ length: len }, (_, i) => i);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function generatePortalWave(q: GameLessonQuestion): PortalSlot[] {
  const slots: PortalSlot[] = Array.from({ length: 9 }, (_, i) => ({
    slotIndex: i,
    kind: 'empty',
  }));
  const pickedCells = shuffleIndices(9);
  const optOrder = shuffleIndices(q.options.length);

  optOrder.forEach((optIdx, pos) => {
    const cellIdx = pickedCells[pos];
    slots[cellIdx] = {
      slotIndex: cellIdx,
      kind: 'option',
      optionIndex: optIdx,
      label: q.options[optIdx],
    };
  });

  // Occasional bonus golden star portal in remaining slot
  if (pickedCells.length > optOrder.length && Math.random() < 0.45) {
    const bonusCell = pickedCells[optOrder.length];
    slots[bonusCell] = {
      slotIndex: bonusCell,
      kind: 'bonus',
      label: '+15 نجمة',
    };
  }

  return slots;
}

export const TargetHuntGame: React.FC<TargetHuntGameProps> = ({ lesson, onStatsChange }) => {
  const questionBank = useMemo(() => buildLessonQuestionBank(lesson), [lesson]);

  const [playMode, setPlayMode] = useState<PlayMode>('solo');
  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [round, setRound] = useState(1);
  const [turn, setTurn] = useState<1 | 2>(1);
  const [scores, setScores] = useState({ p1: 0, p2: 0 });
  const [hearts, setHearts] = useState(3);
  const [streak, setStreak] = useState(0);
  const [portals, setPortals] = useState<PortalSlot[]>([]);
  const [waveTick, setWaveTick] = useState(0);
  const [lastFeedback, setLastFeedback] = useState<{ text: string; ok: boolean } | null>(null);
  const [roundLocked, setRoundLocked] = useState(false);

  const usedIdsRef = useRef<Set<string>>(new Set());
  const [question, setQuestion] = useState<GameLessonQuestion>(() => {
    const q = pickNextLessonQuestion(questionBank, usedIdsRef.current);
    usedIdsRef.current.add(q.id);
    return q;
  });

  const statsRecordedRef = useRef(false);
  const nextTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (nextTimerRef.current !== null) {
      window.clearTimeout(nextTimerRef.current);
      nextTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const loadRoundQuestion = useCallback(
    (nextRoundNum: number, nextTurnSide: 1 | 2) => {
      const nextQ = pickNextLessonQuestion(questionBank, usedIdsRef.current);
      usedIdsRef.current.add(nextQ.id);
      if (usedIdsRef.current.size >= questionBank.length) {
        usedIdsRef.current.clear();
      }
      setQuestion(nextQ);
      setPortals(generatePortalWave(nextQ));
      setRound(nextRoundNum);
      setTurn(nextTurnSide);
      setRoundLocked(false);
      setWaveTick((t) => t + 1);
    },
    [questionBank]
  );

  const startGame = useCallback(
    (mode: PlayMode = playMode) => {
      clearTimers();
      statsRecordedRef.current = false;
      usedIdsRef.current.clear();
      setPlayMode(mode);
      setScores({ p1: 0, p2: 0 });
      setHearts(3);
      setStreak(0);
      setLastFeedback(null);
      loadRoundQuestion(1, 1);
      setPhase('PLAYING');
      gameAudio.move();
    },
    [clearTimers, loadRoundQuestion, playMode]
  );

  // Periodically relocate portals inside current round so the student hunts actively
  useEffect(() => {
    if (phase !== 'PLAYING' || roundLocked) return;
    const id = window.setInterval(() => {
      setPortals(generatePortalWave(question));
      setWaveTick((t) => t + 1);
    }, 4200);
    return () => window.clearInterval(id);
  }, [phase, roundLocked, question]);

  // Save stats on GAME_OVER
  useEffect(() => {
    if (phase !== 'GAME_OVER' || statsRecordedRef.current) return;
    statsRecordedRef.current = true;
    const won =
      playMode === 'solo'
        ? hearts > 0 && scores.p1 >= 80
        : scores.p1 >= scores.p2;
    if (won) gameAudio.win();
    else gameAudio.lose();
    saveGameStats((prev) => ({
      ...prev,
      whackWins: prev.whackWins + (won ? 1 : 0),
      whackBestScore: Math.max(prev.whackBestScore, scores.p1),
    }));
    onStatsChange?.();
  }, [phase, playMode, hearts, scores.p1, scores.p2, onStatsChange]);

  const handlePortalClick = (slot: PortalSlot) => {
    if (phase !== 'PLAYING' || roundLocked || slot.kind === 'empty') return;

    if (slot.kind === 'bonus') {
      gameAudio.coin();
      setScores((prev) =>
        turn === 1 ? { ...prev, p1: prev.p1 + 15 } : { ...prev, p2: prev.p2 + 15 }
      );
      setPortals((prev) =>
        prev.map((p) => (p.slotIndex === slot.slotIndex ? { ...p, kind: 'empty' } : p))
      );
      setLastFeedback({ text: 'نجمة ذهبية إضافية! (+15 نقطة)', ok: true });
      return;
    }

    setRoundLocked(true);
    const isRight = slot.optionIndex === question.correctIndex;
    let nextHearts = hearts;

    let aiNote = '';
    if (playMode === 'ai') {
      const aiHits = Math.random() < 0.7;
      if (aiHits) {
        setScores((prev) => ({ ...prev, p2: prev.p2 + 25 }));
        aiNote = ' · الذكاء: +25 نقطة';
      } else {
        aiNote = ' · الذكاء: أخطأ';
      }
    }

    if (isRight) {
      const nextStreak = streak + 1;
      const gained = 25 + (nextStreak - 1) * 5;
      setStreak(nextStreak);
      setScores((prev) =>
        turn === 1 ? { ...prev, p1: prev.p1 + gained } : { ...prev, p2: prev.p2 + gained }
      );
      setLastFeedback({
        text: `إصابة موفّقة (+${gained} نقطة)! ${question.explanation}${aiNote}`,
        ok: true,
      });
      gameAudio.match();
    } else {
      setStreak(0);
      if (playMode === 'solo') {
        nextHearts = Math.max(0, hearts - 1);
        setHearts(nextHearts);
      }
      setLastFeedback({
        text: `بوابة خاطئة! الصحيح هو: ${question.options[question.correctIndex]}${aiNote}`,
        ok: false,
      });
      gameAudio.lose();
    }

    nextTimerRef.current = window.setTimeout(() => {
      if ((playMode === 'solo' && nextHearts <= 0) || round >= TOTAL_ROUNDS) {
        setPhase('GAME_OVER');
      } else {
        const nextSide: 1 | 2 = playMode === 'pvp' ? (turn === 1 ? 2 : 1) : 1;
        loadRoundQuestion(round + 1, nextSide);
      }
    }, 1050);
  };

  return (
    <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
        <div className="inline-flex p-1 rounded-xl bg-[#070B14] border border-slate-800">
          <button
            type="button"
            onClick={() => startGame('solo')}
            className={`h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              playMode === 'solo'
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-slate-100'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>فردي</span>
          </button>
          <button
            type="button"
            onClick={() => startGame('ai')}
            className={`h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              playMode === 'ai'
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-slate-100'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            <span>ضد الذكاء</span>
          </button>
          <button
            type="button"
            onClick={() => startGame('pvp')}
            className={`h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              playMode === 'pvp'
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-slate-100'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>فريقان</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => startGame(playMode)}
          className="h-9 px-3.5 rounded-xl bg-[#070B14] border border-slate-700 hover:border-sky-400 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
          <span>جولة جديدة</span>
        </button>
      </div>

      {/* Lesson Info */}
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[#070B14] border border-slate-800 text-xs">
        <div className="flex items-center gap-2 text-slate-300 min-w-0">
          <BookOpen className="w-4 h-4 text-sky-400 shrink-0" />
          <span className="truncate">
            انقر البوابة التي تحمل الإجابة الصحيحة قبل تغيير مواقعها ({lesson ? lesson.title : 'أسئلة عامة'})
          </span>
        </div>
        <span className="font-mono tabular-nums text-sky-300 shrink-0">
          {TOTAL_ROUNDS} جولات
        </span>
      </div>

      {/* HUD */}
      <div className="grid grid-cols-3 gap-3 text-center">
        <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
          <div className="text-[11px] text-slate-400">الجولة</div>
          <div className="text-xl font-bold text-slate-100 font-mono tabular-nums mt-0.5">
            {round} / {TOTAL_ROUNDS}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
          {playMode === 'solo' ? (
            <>
              <div className="text-[11px] text-slate-400">النقاط</div>
              <div className="text-xl font-bold text-amber-400 font-mono tabular-nums mt-0.5">
                {scores.p1}
              </div>
            </>
          ) : (
            <>
              <div className="text-[11px] text-slate-400">
                الأحمر · {playMode === 'ai' ? 'الذكاء' : 'الأزرق'}
              </div>
              <div className="text-xl font-bold font-mono tabular-nums mt-0.5">
                <span className="text-rose-400">{scores.p1}</span>
                <span className="text-slate-500 mx-1">-</span>
                <span className="text-sky-400">{scores.p2}</span>
              </div>
            </>
          )}
        </div>
        <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
          {playMode === 'solo' ? (
            <>
              <div className="text-[11px] text-slate-400">القلوب</div>
              <div className="mt-1.5 flex items-center justify-center gap-1.5">
                {[0, 1, 2].map((i) => (
                  <Heart
                    key={i}
                    className={`w-5 h-5 ${
                      i < hearts ? 'text-rose-500 fill-rose-500' : 'text-slate-700'
                    }`}
                  />
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="text-[11px] text-slate-400">تتابع الإصابة</div>
              <div className="text-xl font-bold text-emerald-400 font-mono tabular-nums mt-0.5 inline-flex items-center justify-center gap-1">
                <Flame className="w-4 h-4 text-amber-400" />
                <span>{streak}</span>
              </div>
            </>
          )}
        </div>
      </div>

      {phase === 'TITLE_MENU' ? (
        <div className="py-6 px-4 text-center space-y-5 bg-[#070B14] border border-slate-800 rounded-2xl">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-sky-500/15 border border-sky-400/40 text-sky-400 flex items-center justify-center">
            <Crosshair className="w-7 h-7" />
          </div>
          <div className="space-y-2 max-w-lg mx-auto">
            <h3 className="text-xl font-bold text-slate-50">اصطياد الإجابة الصحيحة</h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              تظهر الخيارات داخل بوابات متغيرة على الشبكة — ركّز واضغط البوابة الصحيحة بسرعة لبناء سلسلة مضاعفة والتقاط النجوم الذهبية!
            </p>
          </div>
          <button
            type="button"
            onClick={() => startGame(playMode)}
            className="h-11 px-7 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm inline-flex items-center gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>ابدأ الصيد الآن</span>
          </button>
        </div>
      ) : phase === 'GAME_OVER' ? (
        <div className="p-6 rounded-2xl bg-[#070B14] border border-slate-800 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-400 flex items-center justify-center">
            <Trophy className="w-7 h-7" />
          </div>
          <h3 className="text-xl font-bold text-slate-50">
            {playMode === 'solo'
              ? `انتهى التحدي! مجموع نقاطك: ${scores.p1}`
              : scores.p1 > scores.p2
                ? `فاز الفريق الأحمر (${scores.p1} مقابل ${scores.p2})!`
                : scores.p2 > scores.p1
                  ? `فاز ${playMode === 'ai' ? 'الذكاء' : 'الفريق الأزرق'} (${scores.p2} مقابل ${scores.p1})!`
                  : `تعادل (${scores.p1} - ${scores.p2})!`}
          </h3>
          <button
            type="button"
            onClick={() => startGame(playMode)}
            className="h-10 px-6 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs inline-flex items-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>العب مرة أخرى</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Active Question Header */}
          <div className="p-4 rounded-xl bg-[#070B14] border border-sky-500/35 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>{question.sourceLabel}</span>
              {playMode === 'pvp' && (
                <span className={turn === 1 ? 'text-rose-400 font-bold' : 'text-sky-400 font-bold'}>
                  دور {turn === 1 ? 'الفريق الأحمر' : 'الفريق الأزرق'}
                </span>
              )}
            </div>
            <h3 className="text-base font-bold text-slate-50 leading-relaxed">
              {question.question}
            </h3>
          </div>

          {/* 3x3 Pop-up Portals Grid */}
          <div className="grid grid-cols-3 gap-3">
            {portals.map((slot) => {
              const isOption = slot.kind === 'option';
              const isBonus = slot.kind === 'bonus';
              const isCorrectLocked =
                roundLocked && isOption && slot.optionIndex === question.correctIndex;

              return (
                <button
                  key={`${slot.slotIndex}-${waveTick}`}
                  type="button"
                  disabled={slot.kind === 'empty' || roundLocked}
                  onClick={() => handlePortalClick(slot)}
                  className={`min-h-[86px] sm:min-h-[96px] p-3 rounded-2xl border transition-all duration-150 flex flex-col items-center justify-center text-center gap-1.5 ${
                    isCorrectLocked
                      ? 'bg-emerald-950/60 border-emerald-400 text-emerald-100 scale-[1.02]'
                      : isBonus
                        ? 'bg-amber-950/45 border-amber-400/70 hover:bg-amber-900/50 text-amber-200 cursor-pointer active:scale-95'
                        : isOption
                          ? 'bg-[#070B14] border-sky-500/45 hover:border-sky-300 hover:bg-sky-950/35 text-slate-100 cursor-pointer active:scale-95'
                          : 'bg-[#070B14]/40 border-slate-800/50 text-slate-700 cursor-default'
                  }`}
                >
                  {isBonus ? (
                    <>
                      <Sparkles className="w-5 h-5 text-amber-300" />
                      <span className="text-xs font-bold">{slot.label}</span>
                    </>
                  ) : isOption ? (
                    <span className="text-xs sm:text-sm font-semibold leading-snug line-clamp-3">
                      {slot.label}
                    </span>
                  ) : (
                    <span className="text-[11px] font-mono opacity-40">·</span>
                  )}
                </button>
              );
            })}
          </div>

          {lastFeedback && (
            <div
              className={`p-3 rounded-xl border text-xs font-medium ${
                lastFeedback.ok
                  ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-200'
                  : 'bg-rose-950/35 border-rose-500/40 text-rose-200'
              }`}
            >
              {lastFeedback.text}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
