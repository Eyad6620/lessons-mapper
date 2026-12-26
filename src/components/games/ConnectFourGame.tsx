import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Bot, RotateCcw, Trophy, Users } from 'lucide-react';
import type { LessonPackage } from '../../types/lesson';
import { gameAudio } from '../../utils/gameAudio';
import { saveGameStats } from '../../utils/gameStats';
import {
  buildLessonQuestionBank,
  pickNextLessonQuestion,
  type GameLessonQuestion,
} from '../../utils/lessonQuestionBank';
import { LessonTurnChallenge } from './LessonTurnChallenge';

const ROWS = 6;
const COLS = 7;

type Disc = 0 | 1 | 2;
type OpponentMode = 'ai' | 'pvp';

interface ConnectFourGameProps {
  lesson: LessonPackage | null;
  onStatsChange?: () => void;
}

function createEmptyGrid(): Disc[][] {
  return Array.from({ length: ROWS }, () => Array<Disc>(COLS).fill(0));
}

function findAvailableRow(grid: Disc[][], col: number): number {
  for (let r = ROWS - 1; r >= 0; r--) {
    if (grid[r][col] === 0) return r;
  }
  return -1;
}

function findWinCells(grid: Disc[][]): { winner: Disc | 'draw' | 0; cells: [number, number][] } {
  const dirs: [number, number][] = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const player = grid[r][c];
      if (player === 0) continue;

      for (const [dr, dc] of dirs) {
        const line: [number, number][] = [[r, c]];
        for (let k = 1; k < 4; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS || grid[nr][nc] !== player) break;
          line.push([nr, nc]);
        }
        if (line.length === 4) {
          return { winner: player, cells: line };
        }
      }
    }
  }

  const hasSpace = grid[0].some((cell) => cell === 0);
  if (!hasSpace) return { winner: 'draw', cells: [] };
  return { winner: 0, cells: [] };
}

function chooseBestAiCol(grid: Disc[][]): number {
  const validCols: number[] = [];
  for (let c = 0; c < COLS; c++) {
    if (findAvailableRow(grid, c) !== -1) validCols.push(c);
  }
  if (validCols.length === 0) return -1;

  for (const col of validCols) {
    const r = findAvailableRow(grid, col);
    const copy = grid.map((row) => [...row]);
    copy[r][col] = 2;
    if (findWinCells(copy).winner === 2) return col;
  }

  for (const col of validCols) {
    const r = findAvailableRow(grid, col);
    const copy = grid.map((row) => [...row]);
    copy[r][col] = 1;
    if (findWinCells(copy).winner === 1) return col;
  }

  let bestCol = validCols[0];
  let bestScore = -Infinity;

  for (const col of validCols) {
    const r = findAvailableRow(grid, col);
    let score = 4 - Math.abs(3 - col);

    if (r > 0) {
      const copy = grid.map((row) => [...row]);
      copy[r][col] = 2;
      copy[r - 1][col] = 1;
      if (findWinCells(copy).winner === 1) {
        score -= 50;
      }
    }

    const neighbors: [number, number][] = [
      [0, 1],
      [0, -1],
      [1, 0],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ];
    for (const [dr, dc] of neighbors) {
      const nr = r + dr;
      const nc = col + dc;
      if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && grid[nr][nc] === 2) {
        score += 3;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestCol = col;
    }
  }

  return bestCol;
}

export const ConnectFourGame: React.FC<ConnectFourGameProps> = ({ lesson, onStatsChange }) => {
  const [grid, setGrid] = useState<Disc[][]>(createEmptyGrid);
  const [opponent, setOpponent] = useState<OpponentMode>('ai');
  const [turn, setTurn] = useState<1 | 2>(1);
  const [hoverCol, setHoverCol] = useState<number | null>(null);
  const [isBotThinking, setIsBotThinking] = useState(false);
  const [score, setScore] = useState({ p1: 0, p2: 0, draws: 0 });
  const [quizScore, setQuizScore] = useState({ p1: 0, p2: 0 });
  const [pendingChallenge, setPendingChallenge] = useState<{
    q1: GameLessonQuestion;
    q2: GameLessonQuestion;
  } | null>(null);

  const botTimerRef = useRef<number | null>(null);
  const recordedRef = useRef(false);
  const usedIdsRef = useRef<Set<string>>(new Set());

  const questionBank = useMemo(() => buildLessonQuestionBank(lesson), [lesson]);
  const { winner, cells: winningCells } = findWinCells(grid);

  useEffect(() => {
    usedIdsRef.current.clear();
  }, [lesson?.id]);

  const openDualChallenge = () => {
    const q1 = pickNextLessonQuestion(questionBank, usedIdsRef.current);
    usedIdsRef.current.add(q1.id);
    const q2 = pickNextLessonQuestion(questionBank, usedIdsRef.current);
    usedIdsRef.current.add(q2.id);
    setPendingChallenge({ q1, q2 });
  };

  const resetGame = () => {
    if (botTimerRef.current !== null) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    recordedRef.current = false;
    setIsBotThinking(false);
    setPendingChallenge(null);
    setGrid(createEmptyGrid());
    setTurn(1);
  };

  useEffect(() => {
    return () => {
      if (botTimerRef.current !== null) window.clearTimeout(botTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (winner === 0 || recordedRef.current) return;
    recordedRef.current = true;

    if (winner === 1) {
      gameAudio.win();
      setScore((prev) => ({ ...prev, p1: prev.p1 + 1 }));
      saveGameStats((prev) => ({ ...prev, connect4Wins: prev.connect4Wins + 1 }));
      onStatsChange?.();
    } else if (winner === 2) {
      if (opponent === 'ai') gameAudio.lose();
      else gameAudio.win();
      setScore((prev) => ({ ...prev, p2: prev.p2 + 1 }));
    } else {
      gameAudio.draw();
      setScore((prev) => ({ ...prev, draws: prev.draws + 1 }));
    }
  }, [winner, opponent, onStatsChange]);

  useEffect(() => {
    if (opponent !== 'ai' || turn !== 2 || winner !== 0 || pendingChallenge) return;

    setIsBotThinking(true);
    botTimerRef.current = window.setTimeout(() => {
      const col = chooseBestAiCol(grid);
      if (col >= 0) {
        const row = findAvailableRow(grid, col);
        if (row >= 0) {
          const next = grid.map((r) => [...r]);
          next[row][col] = 2;
          setGrid(next);
          gameAudio.secondaryMove();
          setTurn(1);

          if (findWinCells(next).winner === 0) {
            openDualChallenge();
          }
        }
      }
      setIsBotThinking(false);
      botTimerRef.current = null;
    }, 480);

    return () => {
      if (botTimerRef.current !== null) {
        window.clearTimeout(botTimerRef.current);
        botTimerRef.current = null;
      }
    };
  }, [opponent, turn, winner, grid, pendingChallenge]);

  const dropDisc = (col: number) => {
    if (winner !== 0 || isBotThinking || pendingChallenge) return;
    if (opponent === 'ai' && turn === 2) return;

    const row = findAvailableRow(grid, col);
    if (row === -1) return;

    const next = grid.map((r) => [...r]);
    next[row][col] = turn;
    setGrid(next);
    if (turn === 1) gameAudio.move();
    else gameAudio.secondaryMove();

    const afterDrop = findWinCells(next);
    if (opponent === 'pvp' && turn === 2 && afterDrop.winner === 0) {
      setTurn(1);
      openDualChallenge();
      return;
    }

    setTurn(turn === 1 ? 2 : 1);
  };

  return (
    <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
        <div className="inline-flex p-1 rounded-xl bg-[#070B14] border border-slate-800">
          <button
            type="button"
            onClick={() => {
              setOpponent('ai');
              resetGame();
            }}
            className={`h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              opponent === 'ai'
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-slate-100'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            <span>ضد الذكاء</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setOpponent('pvp');
              resetGame();
            }}
            className={`h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              opponent === 'pvp'
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-slate-100'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>لاعبان</span>
          </button>
        </div>

        <button
          type="button"
          onClick={resetGame}
          className="h-9 px-3.5 rounded-xl bg-[#070B14] border border-slate-700 hover:border-sky-400 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
          <span>جولة جديدة</span>
        </button>
      </div>

      {/* Lesson Info Strip */}
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[#070B14] border border-slate-800 text-xs">
        <div className="flex items-center gap-2 text-slate-300 min-w-0">
          <BookOpen className="w-4 h-4 text-sky-400 shrink-0" />
          <span className="truncate">
            أسئلة للفريق الأحمر والفريق الأزرق بعد كل دور من درس: {lesson ? lesson.title : 'أسئلة عامة'}
          </span>
        </div>
        <span className="font-mono tabular-nums text-sky-300 shrink-0">
          أسئلة الدرس: {quizScore.p1} - {quizScore.p2}
        </span>
      </div>

      {/* Scores */}
      <div className="grid grid-cols-3 gap-3 text-center">
        <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
          <div className="text-[11px] text-rose-300 font-semibold">الفريق الأحمر</div>
          <div className="text-xl font-bold text-rose-400 font-mono tabular-nums mt-0.5">
            {score.p1}
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
            نقاط الدرس: {quizScore.p1}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
          <div className="text-[11px] text-slate-400">التعادل</div>
          <div className="text-xl font-bold text-slate-300 font-mono tabular-nums mt-0.5">
            {score.draws}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
          <div className="text-[11px] text-sky-300 font-semibold">
            {opponent === 'ai' ? 'الفريق الأزرق (الذكاء)' : 'الفريق الأزرق'}
          </div>
          <div className="text-xl font-bold text-sky-400 font-mono tabular-nums mt-0.5">
            {score.p2}
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
            نقاط الدرس: {quizScore.p2}
          </div>
        </div>
      </div>

      {/* Dual Turn Lesson Challenge */}
      {pendingChallenge && (
        <LessonTurnChallenge
          mode="dual-round"
          playerOneLabel="الفريق الأحمر"
          playerTwoLabel={opponent === 'ai' ? 'الفريق الأزرق (الذكاء)' : 'الفريق الأزرق'}
          isPlayerTwoAi={opponent === 'ai'}
          aiAccuracy={0.75}
          activeTurnSide={1}
          questionP1={pendingChallenge.q1}
          questionP2={pendingChallenge.q2}
          onComplete={({ p1Correct, p2Correct }) => {
            setQuizScore((prev) => ({
              p1: prev.p1 + (p1Correct ? 1 : 0),
              p2: prev.p2 + (p2Correct ? 1 : 0),
            }));
            setPendingChallenge(null);
          }}
        />
      )}

      <div className="text-center text-sm font-semibold">
        {winner === 1 ? (
          <span className="inline-flex items-center gap-2 text-rose-400">
            <Trophy className="w-4 h-4" />
            <span>أحسنت! فاز الفريق الأحمر!</span>
          </span>
        ) : winner === 2 ? (
          <span className="inline-flex items-center gap-2 text-sky-400">
            <Trophy className="w-4 h-4" />
            <span>{opponent === 'ai' ? 'فاز الفريق الأزرق (الذكاء)!' : 'فاز الفريق الأزرق!'}</span>
          </span>
        ) : winner === 'draw' ? (
          <span className="text-slate-300">تعادل! اللوحة ممتلئة.</span>
        ) : pendingChallenge ? (
          <span className="text-sky-300">أجيبوا على سؤال الدرس لمتابعة الجولة</span>
        ) : isBotThinking ? (
          <span className="text-sky-300">الفريق الأزرق (الذكاء) يختار عموداً...</span>
        ) : (
          <span className={turn === 1 ? 'text-rose-400' : 'text-sky-400'}>
            الدور الآن: {turn === 1 ? 'الفريق الأحمر' : opponent === 'ai' ? 'الفريق الأزرق (الذكاء)' : 'الفريق الأزرق'}
          </span>
        )}
      </div>

      {/* Board */}
      <div
        dir="ltr"
        className={`mx-auto max-w-[440px] p-3 sm:p-4 rounded-2xl bg-[#0E1B38] border border-sky-500/30 shadow-xl ${
          pendingChallenge ? 'opacity-60 pointer-events-none' : ''
        }`}
      >
        <div className="grid grid-cols-7 gap-2">
          {grid.map((row, rIdx) =>
            row.map((cell, cIdx) => {
              const isWin = winningCells.some(([wr, wc]) => wr === rIdx && wc === cIdx);
              const isColHovered =
                hoverCol === cIdx && winner === 0 && !isBotThinking && !pendingChallenge;
              return (
                <button
                  key={`${rIdx}-${cIdx}`}
                  type="button"
                  disabled={Boolean(pendingChallenge)}
                  onClick={() => dropDisc(cIdx)}
                  onMouseEnter={() => setHoverCol(cIdx)}
                  onMouseLeave={() => setHoverCol(null)}
                  aria-label={`عمود ${cIdx + 1} صف ${rIdx + 1}`}
                  className={`aspect-square rounded-full border transition-all duration-150 cursor-pointer flex items-center justify-center ${
                    cell === 1
                      ? 'bg-rose-500 border-rose-300 shadow-inner'
                      : cell === 2
                        ? 'bg-sky-400 border-sky-200 shadow-inner'
                        : isColHovered
                          ? 'bg-[#081024] border-rose-400/50'
                          : 'bg-[#060913] border-slate-800'
                  } ${isWin ? 'ring-2 ring-emerald-400 scale-105' : ''}`}
                />
              );
            })
          )}
        </div>
      </div>

      {winner !== 0 && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={resetGame}
            className="h-10 px-6 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>العب مجدداً</span>
          </button>
        </div>
      )}
    </div>
  );
};
