import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Compass,
  Gem,
  Heart,
  HelpCircle,
  Lock,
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

interface TreasureMazeGameProps {
  lesson: LessonPackage | null;
  onStatsChange?: () => void;
}

type TileKind = 'start' | 'chest' | 'trap' | 'coin' | 'heart' | 'clue';
type MazePhase = 'EXPLORING' | 'CHALLENGE' | 'GAME_OVER';

interface MazeTile {
  index: number;
  row: number;
  col: number;
  kind: TileKind;
  revealed: boolean;
  resolved: boolean;
}

const GRID_SIZE = 5;
const TOTAL_CHESTS = 3;
const MAX_HEARTS = 3;

function createTreasureBoard(): MazeTile[] {
  const pool: TileKind[] = [
    'chest',
    'chest',
    'chest',
    'trap',
    'trap',
    'trap',
    'trap',
    'heart',
    'coin',
    'coin',
    'coin',
    'coin',
    'coin',
    'coin',
    'coin',
    'clue',
    'clue',
    'clue',
    'clue',
    'clue',
    'clue',
    'clue',
    'clue',
    'clue',
  ];

  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const tiles: MazeTile[] = [];
  let cursor = 0;

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const index = r * GRID_SIZE + c;
      const isCenter = r === 2 && c === 2;
      tiles.push({
        index,
        row: r,
        col: c,
        kind: isCenter ? 'start' : pool[cursor++],
        revealed: isCenter,
        resolved: isCenter,
      });
    }
  }

  return tiles;
}

function getNearestChestHint(tiles: MazeTile[], fromTile: MazeTile): string {
  const hiddenChests = tiles.filter((t) => t.kind === 'chest' && !t.resolved);
  if (hiddenChests.length === 0) return 'تم فتح جميع الصناديق!';

  let best = hiddenChests[0];
  let bestDist =
    Math.abs(best.row - fromTile.row) + Math.abs(best.col - fromTile.col);

  for (const chest of hiddenChests) {
    const d = Math.abs(chest.row - fromTile.row) + Math.abs(chest.col - fromTile.col);
    if (d < bestDist) {
      best = chest;
      bestDist = d;
    }
  }

  const dirs: string[] = [];
  if (best.row < fromTile.row) dirs.push('شمال');
  else if (best.row > fromTile.row) dirs.push('جنوب');
  if (best.col > fromTile.col) dirs.push('شرق');
  else if (best.col < fromTile.col) dirs.push('غرب');

  return `أقرب كنز: ${bestDist} خطوات (${dirs.join(' - ') || 'قريب جداً'})`;
}

export const TreasureMazeGame: React.FC<TreasureMazeGameProps> = ({ lesson, onStatsChange }) => {
  const questionBank = useMemo(() => buildLessonQuestionBank(lesson), [lesson]);

  const [tiles, setTiles] = useState<MazeTile[]>(() => createTreasureBoard());
  const [phase, setPhase] = useState<MazePhase>('EXPLORING');
  const [chestsFound, setChestsFound] = useState<number>(0);
  const [hearts, setHearts] = useState<number>(MAX_HEARTS);
  const [score, setScore] = useState<number>(0);
  const [pendingTileIdx, setPendingTileIdx] = useState<number | null>(null);
  const [pendingKind, setPendingKind] = useState<'chest' | 'trap' | null>(null);
  const [lastTileIdx, setLastTileIdx] = useState<number>(12);
  const [activeQuestion, setActiveQuestion] = useState<GameLessonQuestion | null>(null);
  const [chosenIdx, setChosenIdx] = useState<number | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>(
    'ابدأ من نقطة المنتصف واكشف البلاطات للعثور على 3 صناديق كنز'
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

  const finishGame = useCallback(
    (won: boolean) => {
      setPhase('GAME_OVER');
      if (recordedRef.current) return;
      recordedRef.current = true;

      if (won) {
        gameAudio.win();
        saveGameStats((prev) => ({
          ...prev,
          treasureWins: prev.treasureWins + 1,
        }));
        onStatsChange?.();
      } else {
        gameAudio.lose();
      }
    },
    [onStatsChange]
  );

  const resetGame = () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    usedIdsRef.current.clear();
    recordedRef.current = false;
    setTiles(createTreasureBoard());
    setPhase('EXPLORING');
    setChestsFound(0);
    setHearts(MAX_HEARTS);
    setScore(0);
    setPendingTileIdx(null);
    setPendingKind(null);
    setLastTileIdx(12);
    setActiveQuestion(null);
    setChosenIdx(null);
    setStatusMessage('ابدأ من نقطة المنتصف واكشف البلاطات للعثور على 3 صناديق كنز');
  };

  const handleTileClick = (tile: MazeTile) => {
    if (phase !== 'EXPLORING' || tile.resolved) return;
    setLastTileIdx(tile.index);

    const updatedTiles = tiles.map((t) =>
      t.index === tile.index
        ? {
            ...t,
            revealed: true,
            resolved: t.kind !== 'chest' && t.kind !== 'trap',
          }
        : t
    );
    setTiles(updatedTiles);

    if (tile.kind === 'coin') {
      gameAudio.coin();
      setScore((s) => s + 25);
      setStatusMessage('عثرت على عملات ذهبية! +25 نقطة');
      return;
    }

    if (tile.kind === 'heart') {
      gameAudio.match();
      setHearts((h) => Math.min(MAX_HEARTS, h + 1));
      setScore((s) => s + 40);
      setStatusMessage('ترياق الطاقة! استعدت قلباً +40 نقطة');
      return;
    }

    if (tile.kind === 'clue') {
      gameAudio.move();
      setScore((s) => s + 10);
      setStatusMessage(getNearestChestHint(updatedTiles, tile));
      return;
    }

    if (tile.kind === 'chest' || tile.kind === 'trap') {
      gameAudio.secondaryMove();
      setPendingTileIdx(tile.index);
      setPendingKind(tile.kind);
      setActiveQuestion(drawQuestion());
      setChosenIdx(null);
      setPhase('CHALLENGE');
      setStatusMessage(
        tile.kind === 'chest'
          ? 'صندوق كنز مقفل! أجب عن السؤال لفتحه'
          : 'فخ قديم! أجب عن السؤال لتعطيله بأمان'
      );
    }
  };

  const handleAnswer = (optIdx: number) => {
    if (phase !== 'CHALLENGE' || !activeQuestion || chosenIdx !== null || pendingTileIdx === null) {
      return;
    }
    setChosenIdx(optIdx);
    const isCorrect = optIdx === activeQuestion.correctIndex;

    let nextChests = chestsFound;
    let nextHearts = hearts;

    if (pendingKind === 'chest') {
      if (isCorrect) {
        gameAudio.coin();
        nextChests += 1;
        setChestsFound(nextChests);
        setScore((s) => s + 120);
        setTiles((prev) =>
          prev.map((t) => (t.index === pendingTileIdx ? { ...t, resolved: true } : t))
        );
        setStatusMessage(`رائع! فتحت الكنز (${nextChests}/${TOTAL_CHESTS}) وكسبت +120 نقطة`);
      } else {
        gameAudio.lose();
        nextHearts = Math.max(0, hearts - 1);
        setHearts(nextHearts);
        setTiles((prev) =>
          prev.map((t) => (t.index === pendingTileIdx ? { ...t, revealed: true, resolved: false } : t))
        );
        setStatusMessage('بقي الصندوق مقفلاً وخسرت قلباً! يمكنك النقر عليه مجدداً للمحاولة');
      }
    } else if (pendingKind === 'trap') {
      setTiles((prev) =>
        prev.map((t) => (t.index === pendingTileIdx ? { ...t, resolved: true } : t))
      );
      if (isCorrect) {
        gameAudio.match();
        setScore((s) => s + 35);
        setStatusMessage('تم تعطيل الفخ بنجاح! +35 نقطة');
      } else {
        gameAudio.lose();
        nextHearts = Math.max(0, hearts - 1);
        setHearts(nextHearts);
        setStatusMessage('تفعّل الفخ! خسرت قلباً واحداً');
      }
    }

    timerRef.current = window.setTimeout(() => {
      setPendingTileIdx(null);
      setPendingKind(null);
      setActiveQuestion(null);
      setChosenIdx(null);

      if (nextChests >= TOTAL_CHESTS) {
        finishGame(true);
      } else if (nextHearts <= 0) {
        finishGame(false);
      } else {
        setPhase('EXPLORING');
      }
    }, 1050);
  };

  const activeAnchorTile = tiles[lastTileIdx] || tiles[12];
  const centerHint = useMemo(
    () => getNearestChestHint(tiles, activeAnchorTile),
    [tiles, activeAnchorTile]
  );

  return (
    <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-4 sm:p-6 space-y-5">
      {/* Top HUD */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <Compass className="w-4 h-4 text-sky-400" />
          <span>{centerHint}</span>
        </div>

        <button
          type="button"
          onClick={resetGame}
          className="h-9 px-3 rounded-xl bg-[#070B14] border border-slate-800 hover:border-sky-400/60 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
          <span>خريطة جديدة</span>
        </button>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl bg-[#070B14] border border-slate-800 px-3 py-2.5 flex items-center justify-between">
          <span className="text-xs text-slate-400">الكنوز</span>
          <span className="text-base font-bold font-mono tabular-nums text-amber-300">
            {chestsFound}/{TOTAL_CHESTS}
          </span>
        </div>

        <div className="rounded-xl bg-[#070B14] border border-slate-800 px-3 py-2.5 flex items-center justify-between">
          <span className="text-xs text-slate-400">النقاط</span>
          <span className="text-base font-bold font-mono tabular-nums text-sky-300">{score}</span>
        </div>

        <div className="rounded-xl bg-[#070B14] border border-slate-800 px-3 py-2.5 flex items-center justify-between">
          <span className="text-xs text-slate-400">الأرواح</span>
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
      </div>

      {/* Main Split: 5x5 Map + Challenge Panel */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
        {/* 5x5 Treasure Grid */}
        <div className="md:col-span-6 bg-[#070B14] border border-slate-800 rounded-2xl p-4">
          <div className="grid grid-cols-5 gap-2" dir="ltr">
            {tiles.map((tile) => {
              const isPending = pendingTileIdx === tile.index;

              let tileClass =
                'bg-[#0F172A] border-slate-700 hover:border-sky-400/70 text-slate-400 cursor-pointer';
              if (tile.revealed) {
                if (tile.kind === 'chest') {
                  tileClass = tile.resolved
                    ? 'bg-amber-500/20 border-amber-400/70 text-amber-300'
                    : 'bg-amber-500/10 border-amber-400 text-amber-300';
                } else if (tile.kind === 'trap') {
                  tileClass = 'bg-rose-500/15 border-rose-400/50 text-rose-300';
                } else if (tile.kind === 'coin') {
                  tileClass = 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300';
                } else if (tile.kind === 'heart') {
                  tileClass = 'bg-pink-500/15 border-pink-400/50 text-pink-300';
                } else {
                  tileClass = 'bg-sky-500/10 border-sky-400/40 text-sky-300';
                }
              }

              return (
                <button
                  key={tile.index}
                  type="button"
                  disabled={tile.resolved || phase !== 'EXPLORING'}
                  onClick={() => handleTileClick(tile)}
                  className={`aspect-square rounded-xl border flex flex-col items-center justify-center gap-0.5 transition-all ${tileClass} ${
                    isPending ? 'ring-2 ring-amber-400 scale-[1.03]' : ''
                  } disabled:cursor-default`}
                >
                  {!tile.revealed ? (
                    <HelpCircle className="w-5 h-5 text-slate-500" />
                  ) : tile.kind === 'chest' ? (
                    tile.resolved ? (
                      <Gem className="w-5 h-5 text-amber-300" />
                    ) : (
                      <Lock className="w-5 h-5 text-amber-300" />
                    )
                  ) : tile.kind === 'trap' ? (
                    <ShieldAlert className="w-5 h-5 text-rose-400" />
                  ) : tile.kind === 'coin' ? (
                    <Coins className="w-5 h-5 text-emerald-400" />
                  ) : tile.kind === 'heart' ? (
                    <Heart className="w-5 h-5 text-pink-400 fill-pink-400" />
                  ) : (
                    <Compass className="w-5 h-5 text-sky-400" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Side: Clue / Challenge Question / Result */}
        <div className="md:col-span-6 bg-[#070B14] border border-slate-800 rounded-2xl p-5 min-h-[280px] flex flex-col justify-between gap-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-800 text-xs text-sky-300 font-medium">
            <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{statusMessage}</span>
          </div>

          {phase === 'GAME_OVER' ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-4 space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-400/40 text-amber-300 flex items-center justify-center">
                <Trophy className="w-7 h-7" />
              </div>
              <h3 className="text-lg font-bold text-slate-50">
                {chestsFound >= TOTAL_CHESTS
                  ? 'مبارك! جمعت جميع كنوز الخريطة'
                  : 'نفدت الأرواح وسط المتاهة!'}
              </h3>
              <p className="text-sm text-slate-300 font-mono tabular-nums">
                الكنوز المفتوحة: {chestsFound}/{TOTAL_CHESTS} · النقاط: {score}
              </p>
              <button
                type="button"
                onClick={resetGame}
                className="h-10 px-5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>مغامرة جديدة</span>
              </button>
            </div>
          ) : phase === 'CHALLENGE' && activeQuestion ? (
            <div className="flex-1 flex flex-col justify-between space-y-3">
              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-amber-300">
                  {pendingKind === 'chest' ? 'تحدي فتح الكنز' : 'تحدي تعطيل الفخ'} ·{' '}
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

                  let btnClass =
                    'bg-[#0B1120] border-slate-800 hover:border-sky-400/70 text-slate-200';
                  if (isAnswered) {
                    if (isCorrectOpt) {
                      btnClass = 'bg-emerald-500/15 border-emerald-400/60 text-emerald-200';
                    } else if (isChosenOpt) {
                      btnClass = 'bg-rose-500/15 border-rose-400/60 text-rose-200';
                    } else {
                      btnClass = 'bg-[#0B1120] border-slate-800/60 text-slate-500';
                    }
                  }

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={isAnswered}
                      onClick={() => handleAnswer(idx)}
                      className={`w-full text-right px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:cursor-default ${btnClass}`}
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
            <div className="flex-1 flex flex-col justify-center space-y-3 text-xs text-slate-300">
              <p className="font-semibold text-slate-100 text-sm">دليل المستكشف:</p>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="flex items-center gap-2 bg-[#0B1120] border border-slate-800 rounded-xl p-2.5">
                  <Lock className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>صندوق كنز (سؤال)</span>
                </div>
                <div className="flex items-center gap-2 bg-[#0B1120] border border-slate-800 rounded-xl p-2.5">
                  <Compass className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>بوصلة توجهك للكنز</span>
                </div>
                <div className="flex items-center gap-2 bg-[#0B1120] border border-slate-800 rounded-xl p-2.5">
                  <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>فخ (أجب لتعطيله)</span>
                </div>
                <div className="flex items-center gap-2 bg-[#0B1120] border border-slate-800 rounded-xl p-2.5">
                  <Coins className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>عملات (+25 نقطة)</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
