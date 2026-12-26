import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Compass,
  Crosshair,
  Flame,
  Radar,
  RotateCcw,
  Shield,
  Ship,
  Sparkles,
  Trophy,
  Waves,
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

interface BattleshipQuizGameProps {
  lesson: LessonPackage | null;
  onStatsChange?: () => void;
}

type FleetMode = 'solo' | 'ai';
type GamePhase = 'PLAYING' | 'RELOAD_QUIZ' | 'AI_TURN' | 'GAME_OVER';

interface ShipSpec {
  id: string;
  name: string;
  size: number;
  cells: number[];
}

type CellState = 'hidden' | 'miss' | 'hit';

const GRID_SIZE = 6;
const TOTAL_CELLS = GRID_SIZE * GRID_SIZE;
const COL_LABELS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
const SHIP_TEMPLATES = [
  { id: 'carrier', name: 'حاملة القيادة', size: 3 },
  { id: 'destroyer', name: 'المدمرة السريعة', size: 2 },
  { id: 'corvette', name: 'طراد الاستطلاع', size: 2 },
];
const TOTAL_SHIP_SEGMENTS = SHIP_TEMPLATES.reduce((sum, s) => sum + s.size, 0);

function generateFleetLayout(): ShipSpec[] {
  const occupied = new Set<number>();
  const placed: ShipSpec[] = [];

  for (const tpl of SHIP_TEMPLATES) {
    let success = false;
    for (let attempt = 0; attempt < 200; attempt++) {
      const horizontal = Math.random() < 0.5;
      const startRow = horizontal
        ? Math.floor(Math.random() * GRID_SIZE)
        : Math.floor(Math.random() * (GRID_SIZE - tpl.size + 1));
      const startCol = horizontal
        ? Math.floor(Math.random() * (GRID_SIZE - tpl.size + 1))
        : Math.floor(Math.random() * GRID_SIZE);

      const candidate: number[] = [];
      let conflict = false;
      for (let i = 0; i < tpl.size; i++) {
        const r = horizontal ? startRow : startRow + i;
        const c = horizontal ? startCol + i : startCol;
        const idx = r * GRID_SIZE + c;
        if (occupied.has(idx)) {
          conflict = true;
          break;
        }
        candidate.push(idx);
      }

      if (!conflict) {
        candidate.forEach((idx) => occupied.add(idx));
        placed.push({ ...tpl, cells: candidate });
        success = true;
        break;
      }
    }

    if (!success) {
      // Deterministic fallback slot
      const fallbackStart = placed.length * GRID_SIZE;
      const cells = Array.from({ length: tpl.size }, (_, i) => fallbackStart + i);
      cells.forEach((idx) => occupied.add(idx));
      placed.push({ ...tpl, cells });
    }
  }

  return placed;
}

function getNearestShipDistance(idx: number, ships: ShipSpec[], enemyBoard: CellState[]): number {
  const r1 = Math.floor(idx / GRID_SIZE);
  const c1 = idx % GRID_SIZE;
  let minDistance = 99;
  for (const ship of ships) {
    for (const cell of ship.cells) {
      if (enemyBoard[cell] === 'hit') continue;
      const r2 = Math.floor(cell / GRID_SIZE);
      const c2 = cell % GRID_SIZE;
      const dist = Math.abs(r1 - r2) + Math.abs(c1 - c2);
      if (dist < minDistance) minDistance = dist;
    }
  }
  return minDistance;
}

export const BattleshipQuizGame: React.FC<BattleshipQuizGameProps> = ({
  lesson,
  onStatsChange,
}) => {
  const questionBank = useMemo(() => buildLessonQuestionBank(lesson), [lesson]);

  const [mode, setMode] = useState<FleetMode>('ai');
  const [phase, setPhase] = useState<GamePhase>('PLAYING');
  const [enemyShips, setEnemyShips] = useState<ShipSpec[]>(() => generateFleetLayout());
  const [enemyBoard, setEnemyBoard] = useState<CellState[]>(() =>
    Array(TOTAL_CELLS).fill('hidden')
  );
  const [sonarHints, setSonarHints] = useState<Record<number, number>>({});
  const [revealedSafeCell, setRevealedSafeCell] = useState<number | null>(null);

  const [ammo, setAmmo] = useState<number>(3);
  const [radarCharges, setRadarCharges] = useState<number>(1);
  const [shotsFired, setShotsFired] = useState<number>(0);

  // Friendly fleet hull integrity for AI counter-fire mode
  const [playerShips, setPlayerShips] = useState<ShipSpec[]>(() => generateFleetLayout());
  const [playerBoard, setPlayerBoard] = useState<CellState[]>(() =>
    Array(TOTAL_CELLS).fill('hidden')
  );

  const [activeQuestion, setActiveQuestion] = useState<GameLessonQuestion | null>(null);
  const [chosenIdx, setChosenIdx] = useState<number | null>(null);
  const [winner, setWinner] = useState<'player' | 'ai' | null>(null);
  const [statusNote, setStatusNote] = useState<string>(
    'أطلق الطوربيدات على الشبكة البحرية واستعن بإشارات الرادار لتحديد مواقع السفن'
  );

  const usedIdsRef = useRef<Set<string>>(new Set());
  const timerRef = useRef<number | null>(null);
  const recordedRef = useRef<boolean>(false);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const drawQuestion = useCallback((): GameLessonQuestion => {
    if (usedIdsRef.current.size >= questionBank.length) {
      usedIdsRef.current.clear();
    }
    const q = pickNextLessonQuestion(questionBank, usedIdsRef.current);
    usedIdsRef.current.add(q.id);
    return q;
  }, [questionBank]);

  const enemyHitsCount = useMemo(
    () => enemyBoard.filter((c) => c === 'hit').length,
    [enemyBoard]
  );
  const playerHitsTaken = useMemo(
    () => playerBoard.filter((c) => c === 'hit').length,
    [playerBoard]
  );

  const sunkEnemyShips = useMemo(
    () => enemyShips.filter((s) => s.cells.every((idx) => enemyBoard[idx] === 'hit')),
    [enemyShips, enemyBoard]
  );

  const finishMatch = useCallback(
    (didWin: boolean) => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setPhase('GAME_OVER');
      setWinner(didWin ? 'player' : 'ai');
      if (recordedRef.current) return;
      recordedRef.current = true;

      if (didWin) {
        gameAudio.win();
        saveGameStats((prev) => ({
          ...prev,
          battleshipWins: prev.battleshipWins + 1,
        }));
        onStatsChange?.();
      } else {
        gameAudio.lose();
      }
    },
    [onStatsChange]
  );

  const resetGame = (nextMode: FleetMode = mode) => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    usedIdsRef.current.clear();
    recordedRef.current = false;
    setMode(nextMode);
    setPhase('PLAYING');
    setEnemyShips(generateFleetLayout());
    setEnemyBoard(Array(TOTAL_CELLS).fill('hidden'));
    setSonarHints({});
    setRevealedSafeCell(null);
    setAmmo(3);
    setRadarCharges(1);
    setShotsFired(0);
    setPlayerShips(generateFleetLayout());
    setPlayerBoard(Array(TOTAL_CELLS).fill('hidden'));
    setActiveQuestion(null);
    setChosenIdx(null);
    setWinner(null);
    setStatusNote('أطلق الطوربيدات على الشبكة البحرية واستعن بإشارات الرادار لتحديد مواقع السفن');
  };

  const runAiCounterSalvo = useCallback(
    (currentPlayerBoard: CellState[]) => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setPhase('AI_TURN');
      setStatusNote('الأسطول المنافس يطلق دفعة طوربيدات مضادة...');

      timerRef.current = window.setTimeout(() => {
        const updated = [...currentPlayerBoard];
        const enemyTargetIndices = new Set<number>();

        // Pick 2 shots smartly: prioritize neighbors of existing hits
        for (let shot = 0; shot < 2; shot++) {
          const hiddenCells = updated
            .map((state, idx) => ({ state, idx }))
            .filter((item) => item.state === 'hidden' && !enemyTargetIndices.has(item.idx))
            .map((item) => item.idx);

          if (hiddenCells.length === 0) break;

          const activeHits = updated
            .map((state, idx) => ({ state, idx }))
            .filter((item) => item.state === 'hit')
            .map((item) => item.idx);

          const adjacentTargets: number[] = [];
          for (const hitIdx of activeHits) {
            const r = Math.floor(hitIdx / GRID_SIZE);
            const c = hitIdx % GRID_SIZE;
            const neighbors = [
              r > 0 ? (r - 1) * GRID_SIZE + c : -1,
              r < GRID_SIZE - 1 ? (r + 1) * GRID_SIZE + c : -1,
              c > 0 ? r * GRID_SIZE + (c - 1) : -1,
              c < GRID_SIZE - 1 ? r * GRID_SIZE + (c + 1) : -1,
            ].filter((n) => n >= 0 && updated[n] === 'hidden' && !enemyTargetIndices.has(n));
            adjacentTargets.push(...neighbors);
          }

          const target =
            adjacentTargets.length > 0
              ? adjacentTargets[Math.floor(Math.random() * adjacentTargets.length)]
              : hiddenCells[Math.floor(Math.random() * hiddenCells.length)];

          enemyTargetIndices.add(target);
          const hitPlayerShip = playerShips.some((ship) => ship.cells.includes(target));
          updated[target] = hitPlayerShip ? 'hit' : 'miss';
        }

        setPlayerBoard(updated);
        const totalDamage = updated.filter((c) => c === 'hit').length;
        if (totalDamage >= TOTAL_SHIP_SEGMENTS) {
          setStatusNote('أغرق الخصم سفنك! أعد التشكيل وجرب خطة بحرية جديدة');
          finishMatch(false);
          return;
        }

        setPhase('PLAYING');
        setStatusNote('عادت المبادرة إليك! اختر إحداثيات القصف أو فعّل الرادار');
      }, 750);
    },
    [finishMatch, playerShips]
  );

  const openReloadQuiz = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setActiveQuestion(drawQuestion());
    setChosenIdx(null);
    setPhase('RELOAD_QUIZ');
    setStatusNote('أجب عن سؤال الدرس لإعادة شحن 3 طوربيدات وإشارة رادار');
  }, [drawQuestion]);

  const handleCellFire = (idx: number) => {
    if (phase !== 'PLAYING' || ammo <= 0) return;
    if (enemyBoard[idx] !== 'hidden') return;

    const hitShip = enemyShips.find((s) => s.cells.includes(idx));
    const nextBoard = [...enemyBoard];
    nextBoard[idx] = hitShip ? 'hit' : 'miss';
    const nextAmmo = ammo - 1;

    setEnemyBoard(nextBoard);
    setAmmo(nextAmmo);
    setShotsFired((s) => s + 1);
    if (revealedSafeCell === idx) setRevealedSafeCell(null);

    if (hitShip) {
      gameAudio.match();
      const isNowSunk = hitShip.cells.every((cellIdx) => nextBoard[cellIdx] === 'hit');
      const totalHits = nextBoard.filter((c) => c === 'hit').length;

      if (totalHits >= TOTAL_SHIP_SEGMENTS) {
        setStatusNote(`انتصار بحري ساحق! أغرقت جميع السفن في ${shotsFired + 1} طلقة`);
        finishMatch(true);
        return;
      }

      if (isNowSunk) {
        setStatusNote(`ضربة قاضية! تم إغراق "${hitShip.name}" بالكامل`);
      } else {
        setStatusNote(`إصابة مباشرة في الهدف! واصل القصف في الخلايا المجاورة`);
      }
    } else {
      gameAudio.move();
      const dist = getNearestShipDistance(idx, enemyShips, nextBoard);
      setSonarHints((prev) => ({ ...prev, [idx]: dist }));
      const hintLabel =
        dist === 1
          ? 'إشارة قوية جداً: سفينة على بُعد مربع واحد!'
          : dist === 2
          ? 'إشارة متوسطة: سفينة على بُعد مربعين'
          : `مياه خالية: أقرب سفينة تبعد ${dist} خطوات`;
      setStatusNote(hintLabel);
    }

    if (nextAmmo === 0) {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        openReloadQuiz();
      }, 450);
    }
  };

  const handleUseRadar = () => {
    if (phase !== 'PLAYING' || radarCharges <= 0) return;

    const unhitShipCells = enemyShips
      .flatMap((s) => s.cells)
      .filter((idx) => enemyBoard[idx] === 'hidden' && idx !== revealedSafeCell);

    if (unhitShipCells.length === 0) return;
    const picked = unhitShipCells[Math.floor(Math.random() * unhitShipCells.length)];
    const r = Math.floor(picked / GRID_SIZE) + 1;
    const c = COL_LABELS[picked % GRID_SIZE];

    gameAudio.coin();
    setRadarCharges((rCount) => rCount - 1);
    setRevealedSafeCell(picked);
    setStatusNote(`التقط الرادار توقيعاً معدنياً مؤكداً عند الإحداثي ${c}${r}!`);
  };

  const handleReloadAnswer = (optionIdx: number) => {
    if (phase !== 'RELOAD_QUIZ' || !activeQuestion || chosenIdx !== null) return;
    setChosenIdx(optionIdx);
    const isCorrect = optionIdx === activeQuestion.correctIndex;

    if (isCorrect) {
      gameAudio.match();
      setAmmo(3);
      setRadarCharges((r) => Math.min(2, r + 1));
      setStatusNote('تعبئة مثالية! +3 طوربيدات وشحنة رادار إضافية');
    } else {
      gameAudio.lose();
      setAmmo(2);
      setStatusNote('تعبئة جزئية (+2 طوربيد). انتبه للرد المضاد!');
    }

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setActiveQuestion(null);
      setChosenIdx(null);
      if (mode === 'ai' && !isCorrect) {
        runAiCounterSalvo(playerBoard);
      } else {
        setPhase('PLAYING');
      }
    }, 850);
  };

  return (
    <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-5 space-y-5">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => resetGame('ai')}
            className={`h-9 px-3.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              mode === 'ai'
                ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                : 'bg-[#070B14] border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Bot className="w-4 h-4" />
            <span>معركة ضد الخصم</span>
          </button>

          <button
            type="button"
            onClick={() => resetGame('solo')}
            className={`h-9 px-3.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              mode === 'solo'
                ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                : 'bg-[#070B14] border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Compass className="w-4 h-4" />
            <span>استطلاع فردي</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleUseRadar}
            disabled={phase !== 'PLAYING' || radarCharges <= 0}
            className="h-9 px-3.5 rounded-xl bg-[#070B14] border border-cyan-500/40 hover:border-cyan-400 disabled:opacity-40 text-xs font-medium text-cyan-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Radar className="w-4 h-4" />
            <span>مسح رادار ({radarCharges})</span>
          </button>

          <button
            type="button"
            onClick={() => resetGame(mode)}
            className="h-9 px-3.5 rounded-xl bg-[#070B14] border border-slate-800 hover:border-sky-400 text-xs font-medium text-slate-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>إعادة المعركة</span>
          </button>
        </div>
      </div>

      {/* Tactical Status Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="bg-[#070B14] border border-slate-800 rounded-xl p-3 flex items-center justify-between">
          <span className="text-xs text-slate-400">الذخيرة</span>
          <span className="text-sm font-bold font-mono tabular-nums text-sky-400 inline-flex items-center gap-1">
            <Crosshair className="w-4 h-4" />
            {ammo}/3
          </span>
        </div>

        <div className="bg-[#070B14] border border-slate-800 rounded-xl p-3 flex items-center justify-between">
          <span className="text-xs text-slate-400">إصابات العدو</span>
          <span className="text-sm font-bold font-mono tabular-nums text-emerald-400 inline-flex items-center gap-1">
            <Flame className="w-4 h-4" />
            {enemyHitsCount}/{TOTAL_SHIP_SEGMENTS}
          </span>
        </div>

        <div className="bg-[#070B14] border border-slate-800 rounded-xl p-3 flex items-center justify-between">
          <span className="text-xs text-slate-400">سفن غارقة</span>
          <span className="text-sm font-bold font-mono tabular-nums text-amber-400 inline-flex items-center gap-1">
            <Ship className="w-4 h-4" />
            {sunkEnemyShips.length}/{SHIP_TEMPLATES.length}
          </span>
        </div>

        <div className="bg-[#070B14] border border-slate-800 rounded-xl p-3 flex items-center justify-between">
          <span className="text-xs text-slate-400">
            {mode === 'ai' ? 'سلامة أسطولك' : 'الطلقات'}
          </span>
          <span
            className={`text-sm font-bold font-mono tabular-nums inline-flex items-center gap-1 ${
              mode === 'ai'
                ? playerHitsTaken >= 5
                  ? 'text-rose-400'
                  : 'text-sky-300'
                : 'text-slate-200'
            }`}
          >
            <Shield className="w-4 h-4" />
            {mode === 'ai' ? `${TOTAL_SHIP_SEGMENTS - playerHitsTaken}/${TOTAL_SHIP_SEGMENTS}` : shotsFired}
          </span>
        </div>
      </div>

      {/* Live Feedback Strip */}
      <div className="bg-[#070B14] border border-slate-800/90 rounded-xl px-4 py-2.5 flex items-center justify-between gap-3">
        <p className="text-xs font-medium text-sky-200">{statusNote}</p>
        {phase === 'PLAYING' && ammo > 0 && (
          <button
            type="button"
            onClick={openReloadQuiz}
            className="text-[11px] font-bold text-amber-300 hover:text-amber-200 underline underline-offset-4 shrink-0 cursor-pointer"
          >
            شحن مبكر بسؤال
          </button>
        )}
      </div>

      {/* Main Arena: Naval 6x6 Grid + Fleet Tracker / Reload Question */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
        {/* 6x6 Sea Grid */}
        <div className="md:col-span-7 bg-[#070B14] border border-slate-800 rounded-2xl p-4">
          <div className="grid grid-cols-7 gap-1.5 text-center mb-1.5" dir="ltr">
            <div />
            {COL_LABELS.map((col) => (
              <div key={col} className="text-[11px] font-bold text-slate-500 py-0.5">
                {col}
              </div>
            ))}
          </div>

          <div className="space-y-1.5" dir="ltr">
            {Array.from({ length: GRID_SIZE }, (_, r) => (
              <div key={r} className="grid grid-cols-7 gap-1.5 items-center">
                <div className="text-center text-[11px] font-mono font-bold text-slate-500">
                  {r + 1}
                </div>
                {Array.from({ length: GRID_SIZE }, (_, c) => {
                  const idx = r * GRID_SIZE + c;
                  const state = enemyBoard[idx];
                  const hintDist = sonarHints[idx];
                  const isRadarPing = revealedSafeCell === idx && state === 'hidden';
                  const belongsToSunk = sunkEnemyShips.some((s) => s.cells.includes(idx));

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={phase !== 'PLAYING' || ammo <= 0 || state !== 'hidden'}
                      onClick={() => handleCellFire(idx)}
                      aria-label={`مربع ${COL_LABELS[c]}${r + 1}`}
                      className={`aspect-square rounded-xl border flex flex-col items-center justify-center transition-all cursor-pointer disabled:cursor-default ${
                        state === 'hit'
                          ? belongsToSunk
                            ? 'bg-amber-500/25 border-amber-400 text-amber-300'
                            : 'bg-rose-500/25 border-rose-400 text-rose-300'
                          : state === 'miss'
                          ? 'bg-slate-900/90 border-slate-800 text-sky-400'
                          : isRadarPing
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200 animate-pulse'
                          : 'bg-[#0E1A30] border-slate-700/80 hover:border-sky-400 hover:bg-sky-500/15 text-slate-500'
                      }`}
                    >
                      {state === 'hit' ? (
                        <Flame className="w-5 h-5" />
                      ) : state === 'miss' ? (
                        <span className="text-xs font-mono font-bold tabular-nums">
                          {hintDist !== undefined ? hintDist : '•'}
                        </span>
                      ) : isRadarPing ? (
                        <Crosshair className="w-5 h-5" />
                      ) : (
                        <Waves className="w-4 h-4 opacity-40" />
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          <p className="text-[11px] text-slate-500 text-center mt-3">
            الرقم الظاهر في المربع المائي يوضح بُعد أقرب سفينة متبقية بالخطوات
          </p>
        </div>

        {/* Side Panel: Enemy Fleet Tracker or Active Question */}
        <div className="md:col-span-5 space-y-3">
          {phase === 'RELOAD_QUIZ' && activeQuestion ? (
            <div className="bg-[#070B14] border border-sky-400/60 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-sky-400 inline-flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  سؤال تعبئة الذخيرة والرادار
                </span>
              </div>

              <h3 className="text-sm font-bold text-slate-100 leading-relaxed">
                {activeQuestion.question}
              </h3>

              <div className="space-y-2">
                {activeQuestion.options.map((option, idx) => {
                  const isPicked = chosenIdx === idx;
                  const isRight = idx === activeQuestion.correctIndex;
                  let style =
                    'bg-[#0B1120] border-slate-800 hover:border-sky-400 text-slate-200';
                  if (chosenIdx !== null) {
                    if (isRight) {
                      style = 'bg-emerald-500/20 border-emerald-400 text-emerald-200';
                    } else if (isPicked) {
                      style = 'bg-rose-500/20 border-rose-400 text-rose-200';
                    } else {
                      style = 'bg-[#0B1120] border-slate-800 text-slate-500 opacity-60';
                    }
                  }

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={chosenIdx !== null}
                      onClick={() => handleReloadAnswer(idx)}
                      className={`w-full text-right px-3.5 py-2.5 rounded-xl border text-xs font-medium transition-colors flex items-center justify-between gap-2 cursor-pointer ${style}`}
                    >
                      <span>{option}</span>
                      {chosenIdx !== null && isRight && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      )}
                      {chosenIdx !== null && isPicked && !isRight && (
                        <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : phase === 'GAME_OVER' ? (
            <div className="bg-[#070B14] border border-slate-700 rounded-2xl p-5 text-center space-y-4">
              <div
                className={`w-12 h-12 rounded-2xl mx-auto flex items-center justify-center border ${
                  winner === 'player'
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                    : 'bg-rose-500/20 border-rose-400 text-rose-300'
                }`}
              >
                <Trophy className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-50">
                  {winner === 'player' ? 'سيطرة بحرية كاملة!' : 'تفوق الخصم هذه الجولة'}
                </h3>
                <p className="text-xs text-slate-400">
                  أغرقت {sunkEnemyShips.length} من أصل {SHIP_TEMPLATES.length} سفن في {shotsFired}{' '}
                  طلقة.
                </p>
              </div>
              <button
                type="button"
                onClick={() => resetGame(mode)}
                className="w-full h-10 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold transition-colors cursor-pointer"
              >
                ابدأ معركة بحرية جديدة
              </button>
            </div>
          ) : (
            <div className="bg-[#070B14] border border-slate-800 rounded-2xl p-4 space-y-3">
              <h3 className="text-xs font-bold text-slate-300">حالة الأسطول المعادي</h3>
              <div className="space-y-2">
                {enemyShips.map((ship) => {
                  const hitsOnShip = ship.cells.filter((idx) => enemyBoard[idx] === 'hit').length;
                  const sunk = hitsOnShip === ship.size;
                  return (
                    <div
                      key={ship.id}
                      className={`p-3 rounded-xl border flex items-center justify-between ${
                        sunk
                          ? 'bg-amber-500/10 border-amber-400/50 text-amber-200'
                          : 'bg-[#0B1120] border-slate-800 text-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Ship className="w-4 h-4 shrink-0" />
                        <span className="text-xs font-bold">{ship.name}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        {Array.from({ length: ship.size }, (_, idx) => (
                          <span
                            key={idx}
                            className={`w-3 h-3 rounded-sm border ${
                              sunk
                                ? 'bg-amber-400 border-amber-300'
                                : idx < hitsOnShip
                                ? 'bg-rose-400 border-rose-300'
                                : 'bg-slate-800 border-slate-700'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              {mode === 'ai' && (
                <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs">
                  <span className="text-slate-400">إصابات أسطولك</span>
                  <span className="font-mono tabular-nums font-bold text-slate-200">
                    {playerHitsTaken} / {TOTAL_SHIP_SEGMENTS}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
