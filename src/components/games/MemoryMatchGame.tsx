import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Bot, CheckCircle2, HelpCircle, RotateCcw, Sparkles, Trophy, Users } from 'lucide-react';
import type { LessonPackage } from '../../types/lesson';
import { gameAudio } from '../../utils/gameAudio';
import { saveGameStats } from '../../utils/gameStats';
import {
  buildLessonQuestionBank,
  pickNextLessonQuestion,
  STARTER_FALLBACK_QUESTIONS,
  type GameLessonQuestion,
} from '../../utils/lessonQuestionBank';
import { LessonTurnChallenge } from './LessonTurnChallenge';

type OpponentMode = 'ai' | 'pvp';
type Difficulty = 'easy' | 'medium' | 'hard';
type CardKind = 'question' | 'answer';

interface MemoryQaCard {
  uid: string;
  pairId: string;
  kind: CardKind;
  text: string;
  explanation: string;
  matched: boolean;
  matchedBy: 1 | 2 | null;
}

interface MemoryMatchGameProps {
  lesson: LessonPackage | null;
  onStatsChange?: () => void;
}

function shuffleCards<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function createEightQaCards(bank: GameLessonQuestion[]): MemoryQaCard[] {
  const selectedPairs: GameLessonQuestion[] = [];
  const usedIds = new Set<string>();
  const usedQuestions = new Set<string>();

  const tryAdd = (candidates: GameLessonQuestion[]) => {
    for (const q of shuffleCards(candidates)) {
      if (selectedPairs.length >= 4) break;
      const ans = q.options[q.correctIndex] || q.options[0] || '';
      if (!usedIds.has(q.id) && !usedQuestions.has(q.question) && ans) {
        usedIds.add(q.id);
        usedQuestions.add(q.question);
        selectedPairs.push(q);
      }
    }
  };

  tryAdd(bank);
  if (selectedPairs.length < 4) {
    tryAdd(STARTER_FALLBACK_QUESTIONS);
  }

  const rawCards: MemoryQaCard[] = [];
  selectedPairs.forEach((q, idx) => {
    const pairId = `pair-${idx}-${q.id}`;
    const answerText = q.options[q.correctIndex] || q.options[0] || '';
    rawCards.push({
      uid: `${pairId}-q`,
      pairId,
      kind: 'question',
      text: q.question,
      explanation: q.explanation,
      matched: false,
      matchedBy: null,
    });
    rawCards.push({
      uid: `${pairId}-a`,
      pairId,
      kind: 'answer',
      text: answerText,
      explanation: q.explanation,
      matched: false,
      matchedBy: null,
    });
  });

  return shuffleCards(rawCards);
}

export const MemoryMatchGame: React.FC<MemoryMatchGameProps> = ({ lesson, onStatsChange }) => {
  const questionBank = useMemo(() => buildLessonQuestionBank(lesson), [lesson]);

  const [opponent, setOpponent] = useState<OpponentMode>('ai');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [cards, setCards] = useState<MemoryQaCard[]>(() => createEightQaCards(questionBank));
  const [flippedIndices, setFlippedIndices] = useState<number[]>([]);
  const [turn, setTurn] = useState<1 | 2>(1);
  const [isResolving, setIsResolving] = useState(false);
  const [isBotThinking, setIsBotThinking] = useState(false);
  const [pairScore, setPairScore] = useState({ p1: 0, p2: 0 });
  const [quizScore, setQuizScore] = useState({ p1: 0, p2: 0 });
  const [attempts, setAttempts] = useState(0);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [pendingChallenge, setPendingChallenge] = useState<{
    q1: GameLessonQuestion;
    q2: GameLessonQuestion;
  } | null>(null);

  const timersRef = useRef<number[]>([]);
  const seenCardIndicesRef = useRef<Set<number>>(new Set());
  const usedQuestionIdsRef = useRef<Set<string>>(new Set());
  const resultRecordedRef = useRef(false);

  const clearAllTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => {
    return () => clearAllTimers();
  }, []);

  useEffect(() => {
    usedQuestionIdsRef.current.clear();
  }, [lesson?.id]);

  const matchedPairsCount = useMemo(
    () => cards.filter((c) => c.matched).length / 2,
    [cards]
  );
  const isGameFinished = matchedPairsCount === 4;

  const openDualTurnChallenge = useCallback(() => {
    const q1 = pickNextLessonQuestion(questionBank, usedQuestionIdsRef.current);
    usedQuestionIdsRef.current.add(q1.id);
    const q2 = pickNextLessonQuestion(questionBank, usedQuestionIdsRef.current);
    usedQuestionIdsRef.current.add(q2.id);
    setPendingChallenge({ q1, q2 });
  }, [questionBank]);

  const resetRound = useCallback(() => {
    clearAllTimers();
    seenCardIndicesRef.current.clear();
    resultRecordedRef.current = false;
    setCards(createEightQaCards(questionBank));
    setFlippedIndices([]);
    setTurn(1);
    setIsResolving(false);
    setIsBotThinking(false);
    setPairScore({ p1: 0, p2: 0 });
    setQuizScore({ p1: 0, p2: 0 });
    setAttempts(0);
    setFeedbackMsg(null);
    setPendingChallenge(null);
  }, [questionBank]);

  // Record win/draw when all 4 pairs (8 cards) are matched
  useEffect(() => {
    if (!isGameFinished || resultRecordedRef.current) return;
    resultRecordedRef.current = true;

    const p1Total = pairScore.p1 + quizScore.p1;
    const p2Total = pairScore.p2 + quizScore.p2;

    if (p1Total > p2Total || (p1Total === p2Total && pairScore.p1 >= pairScore.p2)) {
      gameAudio.win();
      saveGameStats((prev) => ({
        ...prev,
        memoryWins: prev.memoryWins + 1,
        memoryBestMoves:
          prev.memoryBestMoves === null ? attempts : Math.min(prev.memoryBestMoves, attempts),
      }));
      onStatsChange?.();
    } else {
      if (opponent === 'ai') gameAudio.lose();
      else gameAudio.win();
    }
  }, [isGameFinished, pairScore, quizScore, attempts, opponent, onStatsChange]);

  const resolveFlipPair = useCallback(
    (firstIdx: number, secondIdx: number, actingSide: 1 | 2, currentCards: MemoryQaCard[]) => {
      setIsResolving(true);
      setAttempts((prev) => prev + 1);
      seenCardIndicesRef.current.add(firstIdx);
      seenCardIndicesRef.current.add(secondIdx);

      const cardA = currentCards[firstIdx];
      const cardB = currentCards[secondIdx];
      const isMatch = cardA.pairId === cardB.pairId && cardA.kind !== cardB.kind;

      const delay = isMatch ? 520 : 950;
      const timerId = window.setTimeout(() => {
        if (isMatch) {
          gameAudio.match();
          const updatedCards = currentCards.map((c, idx) =>
            idx === firstIdx || idx === secondIdx
              ? { ...c, matched: true, matchedBy: actingSide }
              : c
          );
          setCards(updatedCards);
          setPairScore((prev) => ({
            p1: actingSide === 1 ? prev.p1 + 1 : prev.p1,
            p2: actingSide === 2 ? prev.p2 + 1 : prev.p2,
          }));
          setFeedbackMsg(`تطابق صحيح! ${cardA.explanation}`);

          const remainingUnmatched = updatedCards.some((c) => !c.matched);
          setFlippedIndices([]);
          setIsResolving(false);

          if (actingSide === 2 && remainingUnmatched) {
            setTurn(1);
            openDualTurnChallenge();
          } else {
            setTurn(actingSide === 1 ? 2 : 1);
          }
        } else {
          gameAudio.secondaryMove();
          if (cardA.kind === cardB.kind) {
            setFeedbackMsg('اخترت بطاقتين من نفس النوع — طابق سؤالاً مع إجابته الصحيحة.');
          } else {
            setFeedbackMsg('الإجابة لا تطابق هذا السؤال، تذكّر موقعيهما للمحاولة التالية!');
          }
          setFlippedIndices([]);
          setIsResolving(false);

          if (actingSide === 2) {
            setTurn(1);
            openDualTurnChallenge();
          } else {
            setTurn(2);
          }
        }
      }, delay);

      timersRef.current.push(timerId);
    },
    [openDualTurnChallenge]
  );

  // AI turn logic when opponent === 'ai' and turn === 2
  useEffect(() => {
    if (
      opponent !== 'ai' ||
      turn !== 2 ||
      isGameFinished ||
      isResolving ||
      pendingChallenge ||
      flippedIndices.length > 0
    ) {
      return;
    }

    const unmatchedIndices = cards
      .map((c, idx) => (!c.matched ? idx : -1))
      .filter((idx) => idx !== -1);

    if (unmatchedIndices.length < 2) return;

    setIsBotThinking(true);

    const thinkTimer = window.setTimeout(() => {
      const recallChance = difficulty === 'easy' ? 0.35 : difficulty === 'medium' ? 0.65 : 0.92;
      let firstPick = -1;
      let secondPick = -1;

      // Try to match two seen cards if AI recalls them
      if (Math.random() < recallChance) {
        const seenUnmatched = unmatchedIndices.filter((idx) => seenCardIndicesRef.current.has(idx));
        for (let i = 0; i < seenUnmatched.length; i++) {
          for (let j = i + 1; j < seenUnmatched.length; j++) {
            const a = cards[seenUnmatched[i]];
            const b = cards[seenUnmatched[j]];
            if (a.pairId === b.pairId && a.kind !== b.kind) {
              firstPick = seenUnmatched[i];
              secondPick = seenUnmatched[j];
              break;
            }
          }
          if (firstPick !== -1) break;
        }
      }

      if (firstPick === -1) {
        const unseen = unmatchedIndices.filter((idx) => !seenCardIndicesRef.current.has(idx));
        const pool = unseen.length > 0 ? unseen : unmatchedIndices;
        firstPick = pool[Math.floor(Math.random() * pool.length)];

        // Check if partner of firstPick was already seen
        if (Math.random() < recallChance) {
          const partnerIdx = unmatchedIndices.find(
            (idx) =>
              idx !== firstPick &&
              seenCardIndicesRef.current.has(idx) &&
              cards[idx].pairId === cards[firstPick].pairId
          );
          if (partnerIdx !== undefined) {
            secondPick = partnerIdx;
          }
        }

        if (secondPick === -1) {
          // Prefer opposite kind from remaining cards
          const oppositePool = unmatchedIndices.filter(
            (idx) => idx !== firstPick && cards[idx].kind !== cards[firstPick].kind
          );
          const fallbackPool = unmatchedIndices.filter((idx) => idx !== firstPick);
          const choices = oppositePool.length > 0 ? oppositePool : fallbackPool;
          secondPick = choices[Math.floor(Math.random() * choices.length)];
        }
      }

      setFlippedIndices([firstPick]);
      gameAudio.move();

      const secondFlipTimer = window.setTimeout(() => {
        setFlippedIndices([firstPick, secondPick]);
        gameAudio.secondaryMove();
        setIsBotThinking(false);
        resolveFlipPair(firstPick, secondPick, 2, cards);
      }, 520);

      timersRef.current.push(secondFlipTimer);
    }, 520);

    timersRef.current.push(thinkTimer);

    return () => {
      // Cleanup handled if unmount or reset occurs before next turn
    };
  }, [
    opponent,
    turn,
    isGameFinished,
    isResolving,
    pendingChallenge,
    flippedIndices.length,
    cards,
    difficulty,
    resolveFlipPair,
  ]);

  const handleCardClick = (index: number) => {
    if (
      isGameFinished ||
      isResolving ||
      isBotThinking ||
      pendingChallenge ||
      cards[index].matched ||
      flippedIndices.includes(index)
    ) {
      return;
    }
    if (opponent === 'ai' && turn === 2) return;

    if (flippedIndices.length === 0) {
      gameAudio.move();
      setFeedbackMsg(null);
      setFlippedIndices([index]);
      return;
    }

    if (flippedIndices.length === 1) {
      const firstIdx = flippedIndices[0];
      const nextFlipped = [firstIdx, index];
      setFlippedIndices(nextFlipped);
      gameAudio.move();
      resolveFlipPair(firstIdx, index, turn, cards);
    }
  };

  const p1Total = pairScore.p1 + quizScore.p1;
  const p2Total = pairScore.p2 + quizScore.p2;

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
                resetRound();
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
                resetRound();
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

          {opponent === 'ai' && (
            <div className="inline-flex p-1 rounded-xl bg-[#070B14] border border-slate-800">
              {(['easy', 'medium', 'hard'] as Difficulty[]).map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => {
                    setDifficulty(level);
                    resetRound();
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
          onClick={resetRound}
          className="h-9 px-3.5 rounded-xl bg-[#070B14] border border-slate-700 hover:border-sky-400 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
          <span>جولة جديدة (8 بطاقات)</span>
        </button>
      </div>

      {/* Lesson Link Note */}
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[#070B14] border border-slate-800 text-xs">
        <div className="flex items-center gap-2 text-slate-300 min-w-0">
          <BookOpen className="w-4 h-4 text-sky-400 shrink-0" />
          <span className="truncate">
            8 بطاقات (4 أسئلة و4 إجابات) من الدرس ({lesson ? lesson.title : 'أسئلة عامة'}) — مع تحدي أسئلة بعد كل دور
          </span>
        </div>
        <span className="font-mono tabular-nums text-sky-300 shrink-0">
          الأزواج: {matchedPairsCount}/4
        </span>
      </div>

      {/* Scoreboard */}
      <div className="grid grid-cols-3 gap-3 text-center">
        <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
          <div className="text-[11px] text-rose-300 font-semibold">الفريق الأحمر</div>
          <div className="text-xl font-bold text-rose-400 font-mono tabular-nums mt-0.5">
            {p1Total}
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
            تطابق: {pairScore.p1} · أسئلة: {quizScore.p1}
          </div>
        </div>

        <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
          <div className="text-[11px] text-slate-400">المحاولات</div>
          <div className="text-xl font-bold text-slate-200 font-mono tabular-nums mt-0.5">
            {attempts}
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
            المتبقية: {4 - matchedPairsCount} أزواج
          </div>
        </div>

        <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
          <div className="text-[11px] text-sky-300 font-semibold">
            {opponent === 'ai' ? 'الفريق الأزرق (الذكاء)' : 'الفريق الأزرق'}
          </div>
          <div className="text-xl font-bold text-sky-400 font-mono tabular-nums mt-0.5">
            {p2Total}
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
            تطابق: {pairScore.p2} · أسئلة: {quizScore.p2}
          </div>
        </div>
      </div>

      {/* Post-Turn Dual Question Challenge */}
      {pendingChallenge && (
        <LessonTurnChallenge
          mode="dual-round"
          playerOneLabel="الفريق الأحمر"
          playerTwoLabel={opponent === 'ai' ? 'الفريق الأزرق (الذكاء)' : 'الفريق الأزرق'}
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
      <div className="text-center text-sm font-semibold space-y-1.5">
        {isGameFinished ? (
          <div className="inline-flex items-center gap-2 text-emerald-400">
            <Trophy className="w-4 h-4" />
            <span>
              {p1Total > p2Total
                ? 'فاز الفريق الأحمر بتحدي الذاكرة!'
                : p2Total > p1Total
                  ? opponent === 'ai'
                    ? 'فاز الفريق الأزرق (الذكاء) في هذه الجولة!'
                    : 'فاز الفريق الأزرق بتحدي الذاكرة!'
                  : 'تعادل الفريقان في النتيجة الإجمالية!'}
            </span>
          </div>
        ) : pendingChallenge ? (
          <span className="text-sky-300 block">أجيبوا على سؤال الدرس لبدء الدور التالي</span>
        ) : isBotThinking ? (
          <span className="text-sky-300 block">الفريق الأزرق (الذكاء) يختار بطاقتين...</span>
        ) : (
          <span className={`block ${turn === 1 ? 'text-rose-400' : 'text-sky-400'}`}>
            الدور الآن:{' '}
            {turn === 1
              ? 'الفريق الأحمر — اكشف سؤالاً وطابقه بإجابته'
              : opponent === 'ai'
                ? 'الفريق الأزرق (الذكاء)'
                : 'الفريق الأزرق — اكشف سؤالاً وطابقه بإجابته'}
          </span>
        )}

        {feedbackMsg && !pendingChallenge && (
          <p className="text-xs text-slate-300 font-normal bg-[#070B14] border border-slate-800 rounded-xl px-4 py-2 max-w-2xl mx-auto">
            {feedbackMsg}
          </p>
        )}
      </div>

      {/* 8-Card Grid (4 Questions + 4 Answers) */}
      <div
        className={`grid grid-cols-2 sm:grid-cols-4 gap-3.5 ${
          pendingChallenge ? 'opacity-60 pointer-events-none' : ''
        }`}
      >
        {cards.map((card, idx) => {
          const isFlipped = flippedIndices.includes(idx) || card.matched;
          const isQuestion = card.kind === 'question';

          return (
            <button
              key={card.uid}
              type="button"
              onClick={() => handleCardClick(idx)}
              disabled={
                isFlipped ||
                isResolving ||
                isBotThinking ||
                isGameFinished ||
                Boolean(pendingChallenge)
              }
              aria-label={`بطاقة رقم ${idx + 1}`}
              title={isFlipped ? card.text : `بطاقة ${idx + 1}`}
              className={`min-h-[155px] sm:min-h-[175px] p-3.5 rounded-2xl border text-right flex flex-col justify-between gap-2 transition-all duration-200 cursor-pointer disabled:cursor-default ${
                card.matched
                  ? 'bg-emerald-950/35 border-emerald-500/70 text-emerald-100'
                  : isFlipped
                    ? isQuestion
                      ? 'bg-[#0F1F3D] border-sky-400 text-slate-50'
                      : 'bg-[#1D1609] border-amber-400 text-slate-50'
                    : 'bg-[#070B14] border-slate-800 hover:border-sky-500/60 active:scale-[0.98]'
              }`}
            >
              {isFlipped ? (
                <>
                  <div className="flex items-center justify-between gap-2 w-full border-b border-white/10 pb-2">
                    <span
                      className={`text-[11px] font-bold inline-flex items-center gap-1 ${
                        card.matched
                          ? 'text-emerald-300'
                          : isQuestion
                            ? 'text-sky-300'
                            : 'text-amber-300'
                      }`}
                    >
                      {card.matched ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>متطابق</span>
                        </>
                      ) : isQuestion ? (
                        <>
                          <HelpCircle className="w-3.5 h-3.5" />
                          <span>سؤال</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>إجابة</span>
                        </>
                      )}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400">
                      #{idx + 1}
                    </span>
                  </div>

                  <p className="text-xs sm:text-[13px] font-semibold leading-relaxed text-slate-100 line-clamp-5 my-auto">
                    {card.text}
                  </p>
                </>
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-center py-4">
                  <div className="w-10 h-10 rounded-xl bg-[#0B1120] border border-slate-800 flex items-center justify-center text-sky-400 font-mono tabular-nums text-base font-bold">
                    {idx + 1}
                  </div>
                  <span className="text-[11px] font-medium text-slate-400">
                    بطاقة ذاكرة
                  </span>
                </div>
              )}
            </button>
          );
        })}
      </div>

      {isGameFinished && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={resetRound}
            className="h-10 px-6 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>جولة جديدة بـ 8 بطاقات جديدة</span>
          </button>
        </div>
      )}
    </div>
  );
};
