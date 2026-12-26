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

type CellValue = 'X' | 'O' | null;
type OpponentMode = 'ai' | 'pvp';
type Difficulty = 'easy' | 'medium' | 'hard';
type BoardSize = 3 | 4;

interface TicTacToeGameProps {
  lesson: LessonPackage | null;
  onStatsChange?: () => void;
}

function generateWinLines(size: BoardSize): number[][] {
  const lines: number[][] = [];
  for (let r = 0; r < size; r++) {
    const row: number[] = [];
    for (let c = 0; c < size; c++) row.push(r * size + c);
    lines.push(row);
  }
  for (let c = 0; c < size; c++) {
    const col: number[] = [];
    for (let r = 0; r < size; r++) col.push(r * size + c);
    lines.push(col);
  }
  const d1: number[] = [];
  const d2: number[] = [];
  for (let i = 0; i < size; i++) {
    d1.push(i * size + i);
    d2.push(i * size + (size - 1 - i));
  }
  lines.push(d1, d2);
  return lines;
}

function checkWinner(
  board: CellValue[],
  lines: number[][]
): { winner: 'X' | 'O' | 'draw' | null; line: number[] | null } {
  for (const line of lines) {
    const first = board[line[0]];
    if (first && line.every((idx) => board[idx] === first)) {
      return { winner: first, line };
    }
  }
  if (board.every((cell) => cell !== null)) {
    return { winner: 'draw', line: null };
  }
  return { winner: null, line: null };
}

function minimax3x3(
  board: CellValue[],
  depth: number,
  isMaximizing: boolean,
  lines: number[][]
): number {
  const { winner } = checkWinner(board, lines);
  if (winner === 'O') return 10 - depth;
  if (winner === 'X') return depth - 10;
  if (winner === 'draw') return 0;

  if (isMaximizing) {
    let best = -Infinity;
    for (let i = 0; i < board.length; i++) {
      if (board[i] === null) {
        board[i] = 'O';
        best = Math.max(best, minimax3x3(board, depth + 1, false, lines));
        board[i] = null;
      }
    }
    return best;
  } else {
    let best = Infinity;
    for (let i = 0; i < board.length; i++) {
      if (board[i] === null) {
        board[i] = 'X';
        best = Math.min(best, minimax3x3(board, depth + 1, true, lines));
        board[i] = null;
      }
    }
    return best;
  }
}

function pickAiMove(
  board: CellValue[],
  size: BoardSize,
  difficulty: Difficulty,
  lines: number[][]
): number {
  const emptyIndices = board
    .map((val, idx) => (val === null ? idx : -1))
    .filter((idx) => idx !== -1);

  if (emptyIndices.length === 0) return -1;

  if (difficulty === 'easy') {
    return emptyIndices[Math.floor(Math.random() * emptyIndices.length)];
  }

  for (const idx of emptyIndices) {
    const copy = [...board];
    copy[idx] = 'O';
    if (checkWinner(copy, lines).winner === 'O') return idx;
  }
  for (const idx of emptyIndices) {
    const copy = [...board];
    copy[idx] = 'X';
    if (checkWinner(copy, lines).winner === 'X') return idx;
  }

  if (difficulty === 'medium' && Math.random() < 0.45) {
    return emptyIndices[Math.floor(Math.random() * emptyIndices.length)];
  }

  if (size === 3) {
    let bestScore = -Infinity;
    let bestMove = emptyIndices[0];
    for (const idx of emptyIndices) {
      const copy = [...board];
      copy[idx] = 'O';
      const score = minimax3x3(copy, 0, false, lines);
      if (score > bestScore) {
        bestScore = score;
        bestMove = idx;
      }
    }
    return bestMove;
  }

  let bestMove = emptyIndices[0];
  let bestScore = -Infinity;
  const centerCells = new Set([5, 6, 9, 10]);

  for (const idx of emptyIndices) {
    let score = centerCells.has(idx) ? 3 : 0;
    for (const line of lines) {
      if (!line.includes(idx)) continue;
      let oCount = 0;
      let xCount = 0;
      for (const cell of line) {
        if (board[cell] === 'O') oCount++;
        if (board[cell] === 'X') xCount++;
      }
      if (xCount === 0) score += (oCount + 1) * 4;
      if (oCount === 0 && xCount >= 2) score += xCount * 3;
    }
    if (score > bestScore) {
      bestScore = score;
      bestMove = idx;
    }
  }
  return bestMove;
}

export const TicTacToeGame: React.FC<TicTacToeGameProps> = ({ lesson, onStatsChange }) => {
  const [boardSize, setBoardSize] = useState<BoardSize>(3);
  const [opponent, setOpponent] = useState<OpponentMode>('ai');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [board, setBoard] = useState<CellValue[]>(Array(9).fill(null));
  const [turn, setTurn] = useState<'X' | 'O'>('X');
  const [isBotThinking, setIsBotThinking] = useState(false);
  const [sessionScore, setSessionScore] = useState({ x: 0, o: 0, draws: 0 });
  const [quizScore, setQuizScore] = useState({ p1: 0, p2: 0 });
  const [pendingChallenge, setPendingChallenge] = useState<{
    q1: GameLessonQuestion;
    q2: GameLessonQuestion;
  } | null>(null);

  const botTimerRef = useRef<number | null>(null);
  const resultRecordedRef = useRef(false);
  const usedQuestionIdsRef = useRef<Set<string>>(new Set());

  const questionBank = useMemo(() => buildLessonQuestionBank(lesson), [lesson]);
  const winLines = useMemo(() => generateWinLines(boardSize), [boardSize]);
  const { winner, line: winningLine } = useMemo(
    () => checkWinner(board, winLines),
    [board, winLines]
  );

  useEffect(() => {
    usedQuestionIdsRef.current.clear();
  }, [lesson?.id]);

  const openDualTurnChallenge = () => {
    const q1 = pickNextLessonQuestion(questionBank, usedQuestionIdsRef.current);
    usedQuestionIdsRef.current.add(q1.id);
    const q2 = pickNextLessonQuestion(questionBank, usedQuestionIdsRef.current);
    usedQuestionIdsRef.current.add(q2.id);
    setPendingChallenge({ q1, q2 });
  };

  const resetBoard = (nextSize: BoardSize = boardSize) => {
    if (botTimerRef.current !== null) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    resultRecordedRef.current = false;
    setIsBotThinking(false);
    setPendingChallenge(null);
    setBoard(Array(nextSize * nextSize).fill(null));
    setTurn('X');
  };

  useEffect(() => {
    return () => {
      if (botTimerRef.current !== null) {
        window.clearTimeout(botTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!winner || resultRecordedRef.current) return;
    resultRecordedRef.current = true;

    if (winner === 'X') {
      gameAudio.win();
      setSessionScore((prev) => ({ ...prev, x: prev.x + 1 }));
      saveGameStats((prev) => ({ ...prev, xoWins: prev.xoWins + 1 }));
      onStatsChange?.();
    } else if (winner === 'O') {
      if (opponent === 'ai') gameAudio.lose();
      else gameAudio.win();
      setSessionScore((prev) => ({ ...prev, o: prev.o + 1 }));
    } else {
      gameAudio.draw();
      setSessionScore((prev) => ({ ...prev, draws: prev.draws + 1 }));
    }
  }, [winner, opponent, onStatsChange]);

  useEffect(() => {
    if (opponent !== 'ai' || turn !== 'O' || winner !== null || pendingChallenge) return;

    setIsBotThinking(true);
    botTimerRef.current = window.setTimeout(() => {
      const moveIdx = pickAiMove(board, boardSize, difficulty, winLines);
      if (moveIdx >= 0) {
        const nextBoard = [...board];
        if (nextBoard[moveIdx] === null) {
          nextBoard[moveIdx] = 'O';
          setBoard(nextBoard);
          gameAudio.secondaryMove();
          setTurn('X');

          const afterAi = checkWinner(nextBoard, winLines);
          if (afterAi.winner === null) {
            openDualTurnChallenge();
          }
        }
      }
      setIsBotThinking(false);
      botTimerRef.current = null;
    }, 420);

    return () => {
      if (botTimerRef.current !== null) {
        window.clearTimeout(botTimerRef.current);
        botTimerRef.current = null;
      }
    };
  }, [opponent, turn, winner, board, boardSize, difficulty, winLines, pendingChallenge]);

  const handleCellClick = (index: number) => {
    if (board[index] !== null || winner !== null || isBotThinking || pendingChallenge) return;
    if (opponent === 'ai' && turn === 'O') return;

    const nextBoard = [...board];
    nextBoard[index] = turn;
    setBoard(nextBoard);
    if (turn === 'X') gameAudio.move();
    else gameAudio.secondaryMove();

    const afterMove = checkWinner(nextBoard, winLines);
    if (opponent === 'pvp' && turn === 'O' && afterMove.winner === null) {
      setTurn('X');
      openDualTurnChallenge();
      return;
    }

    setTurn(turn === 'X' ? 'O' : 'X');
  };

  return (
    <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-6">
      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-xl bg-[#070B14] border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setOpponent('ai');
                resetBoard();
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
                resetBoard();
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

          <div className="inline-flex p-1 rounded-xl bg-[#070B14] border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setBoardSize(3);
                resetBoard(3);
              }}
              className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                boardSize === 3
                  ? 'bg-slate-800 text-sky-300 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              3 × 3
            </button>
            <button
              type="button"
              onClick={() => {
                setBoardSize(4);
                resetBoard(4);
              }}
              className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                boardSize === 4
                  ? 'bg-slate-800 text-sky-300 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              4 × 4
            </button>
          </div>

          {opponent === 'ai' && (
            <div className="inline-flex p-1 rounded-xl bg-[#070B14] border border-slate-800">
              {(['easy', 'medium', 'hard'] as Difficulty[]).map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => {
                    setDifficulty(level);
                    resetBoard();
                  }}
                  className={`h-8 px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    difficulty === level
                      ? 'bg-slate-800 text-amber-300 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {level === 'easy' ? 'سهل' : level === 'medium' ? 'متوسط' : 'صعب'}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => resetBoard()}
          className="h-9 px-3.5 rounded-xl bg-[#070B14] border border-slate-700 hover:border-sky-400 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
          <span>جولة جديدة</span>
        </button>
      </div>

      {/* Lesson Link Note */}
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[#070B14] border border-slate-800 text-xs">
        <div className="flex items-center gap-2 text-slate-300 min-w-0">
          <BookOpen className="w-4 h-4 text-sky-400 shrink-0" />
          <span className="truncate">
            بعد كل دور يظهر سؤال من الدرس للفريقين ({lesson ? lesson.title : 'أسئلة عامة'})
          </span>
        </div>
        <span className="font-mono tabular-nums text-sky-300 shrink-0">
          أسئلة الدرس: {quizScore.p1} - {quizScore.p2}
        </span>
      </div>

      {/* Scoreboard */}
      <div className="grid grid-cols-3 gap-3 text-center">
        <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
          <div className="text-[11px] text-rose-300 font-semibold">الفريق الأحمر (X)</div>
          <div className="text-xl font-bold text-rose-400 font-mono tabular-nums mt-0.5">
            {sessionScore.x}
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
            نقاط الدرس: {quizScore.p1}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
          <div className="text-[11px] text-slate-400">التعادل</div>
          <div className="text-xl font-bold text-slate-300 font-mono tabular-nums mt-0.5">
            {sessionScore.draws}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
          <div className="text-[11px] text-sky-300 font-semibold">
            {opponent === 'ai' ? 'الفريق الأزرق (الذكاء O)' : 'الفريق الأزرق (O)'}
          </div>
          <div className="text-xl font-bold text-sky-400 font-mono tabular-nums mt-0.5">
            {sessionScore.o}
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
            نقاط الدرس: {quizScore.p2}
          </div>
        </div>
      </div>

      {/* Post-Turn Dual Question Challenge */}
      {pendingChallenge && (
        <LessonTurnChallenge
          mode="dual-round"
          playerOneLabel="الفريق الأحمر (X)"
          playerTwoLabel={opponent === 'ai' ? 'الفريق الأزرق (الذكاء O)' : 'الفريق الأزرق (O)'}
          isPlayerTwoAi={opponent === 'ai'}
          aiAccuracy={difficulty === 'easy' ? 0.55 : difficulty === 'medium' ? 0.75 : 0.9}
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

      {/* Active Turn / Result Banner */}
      <div className="text-center text-sm font-semibold">
        {winner === 'X' ? (
          <span className="inline-flex items-center gap-2 text-rose-400">
            <Trophy className="w-4 h-4" />
            <span>فاز الفريق الأحمر (X)!</span>
          </span>
        ) : winner === 'O' ? (
          <span className="inline-flex items-center gap-2 text-sky-400">
            <Trophy className="w-4 h-4" />
            <span>{opponent === 'ai' ? 'فاز الفريق الأزرق — الذكاء (O)!' : 'فاز الفريق الأزرق (O)!'}</span>
          </span>
        ) : winner === 'draw' ? (
          <span className="text-slate-300">انتهت الجولة بالتعادل!</span>
        ) : pendingChallenge ? (
          <span className="text-sky-300">أجيبوا على سؤال الدرس لبدء الدور التالي</span>
        ) : isBotThinking ? (
          <span className="text-sky-300">الفريق الأزرق (الذكاء) يفكر في حركته...</span>
        ) : (
          <span className={turn === 'X' ? 'text-rose-400' : 'text-sky-400'}>
            الدور الآن: {turn === 'X' ? 'الفريق الأحمر (X)' : opponent === 'ai' ? 'الفريق الأزرق (الذكاء O)' : 'الفريق الأزرق (O)'}
          </span>
        )}
      </div>

      {/* Game Grid */}
      <div
        dir="ltr"
        className={`mx-auto grid gap-3 ${
          boardSize === 3 ? 'grid-cols-3 max-w-[340px]' : 'grid-cols-4 max-w-[400px]'
        } ${pendingChallenge ? 'opacity-60 pointer-events-none' : ''}`}
      >
        {board.map((cell, idx) => {
          const isWinningCell = winningLine?.includes(idx) ?? false;
          return (
            <button
              key={idx}
              type="button"
              onClick={() => handleCellClick(idx)}
              disabled={cell !== null || winner !== null || isBotThinking || Boolean(pendingChallenge)}
              aria-label={`خانة ${idx + 1}`}
              className={`aspect-square rounded-2xl border text-3xl sm:text-4xl font-extrabold flex items-center justify-center transition-transform duration-150 active:scale-95 cursor-pointer disabled:cursor-default ${
                isWinningCell
                  ? 'bg-emerald-500/20 border-emerald-400 shadow-lg shadow-emerald-500/15'
                  : 'bg-[#070B14] border-slate-800 hover:border-sky-500/50'
              }`}
            >
              {cell === 'X' && <span className="text-rose-400">X</span>}
              {cell === 'O' && <span className="text-sky-400">O</span>}
            </button>
          );
        })}
      </div>

      {winner && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => resetBoard()}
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
