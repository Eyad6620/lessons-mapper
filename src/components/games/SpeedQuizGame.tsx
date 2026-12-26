import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Bot,
  CheckCircle2,
  Clock,
  Play,
  RotateCcw,
  Trophy,
  User,
  Users,
  XCircle,
  Zap,
} from 'lucide-react';
import type { LessonPackage } from '../../types/lesson';
import { gameAudio } from '../../utils/gameAudio';
import { saveGameStats } from '../../utils/gameStats';
import {
  buildLessonQuestionBank,
  distributeQuestionOptions,
  STARTER_FALLBACK_QUESTIONS,
  type GameLessonQuestion,
} from '../../utils/lessonQuestionBank';

type PlayMode = 'solo' | 'ai' | 'pvp';
type Difficulty = 'easy' | 'medium' | 'hard';
type GamePhase = 'TITLE_MENU' | 'PLAYING' | 'GAME_OVER';

interface SpeedQuizGameProps {
  lesson: LessonPackage | null;
  onStatsChange?: () => void;
}

interface QuestionRecord {
  question: GameLessonQuestion;
  side: 1 | 2;
  selectedIndex: number | null; // null = timeout
  isCorrect: boolean;
  timedOut: boolean;
  responseTimeMs: number;
  aiCorrect?: boolean;
}

const QUESTION_DURATION_MS = 5000;
const TOTAL_QUESTIONS = 10;

function shuffleList<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildTenSpeedQuestions(lesson: LessonPackage | null): GameLessonQuestion[] {
  const lessonBank = buildLessonQuestionBank(lesson);
  const selected: GameLessonQuestion[] = [];
  const usedQuestions = new Set<string>();

  const pushUnique = (pool: GameLessonQuestion[]) => {
    for (const item of shuffleList(pool)) {
      if (selected.length >= TOTAL_QUESTIONS) break;
      if (!usedQuestions.has(item.question)) {
        usedQuestions.add(item.question);
        selected.push(item);
      }
    }
  };

  pushUnique(lessonBank);
  if (selected.length < TOTAL_QUESTIONS) {
    pushUnique(distributeQuestionOptions(shuffleList(STARTER_FALLBACK_QUESTIONS)));
  }

  // Safety pad only if somehow total unique pool < 10
  let padIdx = 0;
  while (selected.length < TOTAL_QUESTIONS && lessonBank.length > 0) {
    const base = lessonBank[padIdx % lessonBank.length];
    selected.push({ ...base, id: `${base.id}-spd-${padIdx}` });
    padIdx++;
  }

  return distributeQuestionOptions(selected.slice(0, TOTAL_QUESTIONS));
}

export const SpeedQuizGame: React.FC<SpeedQuizGameProps> = ({ lesson, onStatsChange }) => {
  const [playMode, setPlayMode] = useState<PlayMode>('solo');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [questions, setQuestions] = useState<GameLessonQuestion[]>(() =>
    buildTenSpeedQuestions(lesson)
  );
  const [currentIdx, setCurrentIdx] = useState(0);
  const [timeLeftMs, setTimeLeftMs] = useState(QUESTION_DURATION_MS);
  const [lockedSelection, setLockedSelection] = useState<number | null>(null);
  const [didTimeout, setDidTimeout] = useState(false);
  const [lastAiCorrect, setLastAiCorrect] = useState<boolean | null>(null);
  const [records, setRecords] = useState<QuestionRecord[]>([]);

  const questionStartRef = useRef<number>(Date.now());
  const advanceTimerRef = useRef<number | null>(null);
  const tickTimerRef = useRef<number | null>(null);
  const lastWarnSecondRef = useRef<number>(5);
  const isResolvingRef = useRef<boolean>(false);
  const statsRecordedRef = useRef<boolean>(false);

  const clearTimers = useCallback(() => {
    if (tickTimerRef.current !== null) {
      window.clearInterval(tickTimerRef.current);
      tickTimerRef.current = null;
    }
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const activeQuestion = questions[currentIdx];
  const activeSide: 1 | 2 = playMode === 'pvp' && currentIdx % 2 === 1 ? 2 : 1;

  const startQuestionTimer = useCallback(() => {
    clearTimers();
    isResolvingRef.current = false;
    setLockedSelection(null);
    setDidTimeout(false);
    setLastAiCorrect(null);
    setTimeLeftMs(QUESTION_DURATION_MS);
    lastWarnSecondRef.current = 5;
    questionStartRef.current = Date.now();
  }, [clearTimers]);

  const startNewGame = useCallback(
    (nextMode: PlayMode = playMode) => {
      clearTimers();
      statsRecordedRef.current = false;
      setPlayMode(nextMode);
      setQuestions(buildTenSpeedQuestions(lesson));
      setCurrentIdx(0);
      setRecords([]);
      setPhase('PLAYING');
      startQuestionTimer();
      gameAudio.move();
    },
    [clearTimers, lesson, playMode, startQuestionTimer]
  );

  const advanceToNext = useCallback(() => {
    clearTimers();
    if (currentIdx + 1 >= TOTAL_QUESTIONS) {
      setPhase('GAME_OVER');
      return;
    }
    setCurrentIdx((prev) => prev + 1);
    startQuestionTimer();
  }, [clearTimers, currentIdx, startQuestionTimer]);

  const resolveCurrentQuestion = useCallback(
    (selectedIdx: number | null, timedOut: boolean) => {
      if (isResolvingRef.current || !activeQuestion) return;
      isResolvingRef.current = true;
      clearTimers();

      const elapsed = timedOut
        ? QUESTION_DURATION_MS
        : Math.min(QUESTION_DURATION_MS, Math.max(100, Date.now() - questionStartRef.current));
      const isCorrect = !timedOut && selectedIdx === activeQuestion.correctIndex;

      let aiCorrect: boolean | undefined;
      if (playMode === 'ai') {
        const aiAccuracy = difficulty === 'easy' ? 0.55 : difficulty === 'medium' ? 0.72 : 0.88;
        aiCorrect = Math.random() < aiAccuracy;
        setLastAiCorrect(aiCorrect);
      }

      if (isCorrect) {
        gameAudio.match();
      } else {
        gameAudio.lose();
      }

      setLockedSelection(selectedIdx);
      setDidTimeout(timedOut);

      const newRecord: QuestionRecord = {
        question: activeQuestion,
        side: activeSide,
        selectedIndex: selectedIdx,
        isCorrect,
        timedOut,
        responseTimeMs: elapsed,
        aiCorrect,
      };

      setRecords((prev) => [...prev, newRecord]);

      advanceTimerRef.current = window.setTimeout(() => {
        if (currentIdx + 1 >= TOTAL_QUESTIONS) {
          setPhase('GAME_OVER');
        } else {
          setCurrentIdx((prev) => prev + 1);
          startQuestionTimer();
        }
      }, 1150);
    },
    [
      activeQuestion,
      activeSide,
      clearTimers,
      currentIdx,
      difficulty,
      playMode,
      startQuestionTimer,
    ]
  );

  // 5-second countdown interval while PLAYING & unlocked
  useEffect(() => {
    if (phase !== 'PLAYING' || lockedSelection !== null || didTimeout) {
      return;
    }

    tickTimerRef.current = window.setInterval(() => {
      const elapsed = Date.now() - questionStartRef.current;
      const remaining = Math.max(0, QUESTION_DURATION_MS - elapsed);
      setTimeLeftMs(remaining);

      const secCeil = Math.ceil(remaining / 1000);
      if (secCeil <= 2 && secCeil > 0 && secCeil !== lastWarnSecondRef.current) {
        lastWarnSecondRef.current = secCeil;
        gameAudio.secondaryMove();
      }

      if (remaining <= 0) {
        resolveCurrentQuestion(null, true);
      }
    }, 80);

    return () => {
      if (tickTimerRef.current !== null) {
        window.clearInterval(tickTimerRef.current);
        tickTimerRef.current = null;
      }
    };
  }, [phase, lockedSelection, didTimeout, resolveCurrentQuestion]);

  // Keyboard shortcuts 1..4 during active question
  useEffect(() => {
    if (phase !== 'PLAYING' || lockedSelection !== null || didTimeout || !activeQuestion) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const num = Number(e.key);
      if (num >= 1 && num <= activeQuestion.options.length) {
        resolveCurrentQuestion(num - 1, false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, lockedSelection, didTimeout, activeQuestion, resolveCurrentQuestion]);

  // Save stats on GAME_OVER
  useEffect(() => {
    if (phase !== 'GAME_OVER' || statsRecordedRef.current || records.length === 0) return;
    statsRecordedRef.current = true;

    const p1Score = records.filter((r) => r.side === 1 && r.isCorrect).length;
    const p2Score = records.filter((r) => r.side === 2 && r.isCorrect).length;
    const aiScore = records.filter((r) => r.aiCorrect).length;

    if (playMode === 'solo') {
      if (p1Score >= 6) gameAudio.win();
      else gameAudio.draw();
      saveGameStats((prev) => ({
        ...prev,
        speedQuizBestScore: Math.max(prev.speedQuizBestScore, p1Score),
        speedQuizWins: prev.speedQuizWins + (p1Score >= 6 ? 1 : 0),
      }));
    } else if (playMode === 'ai') {
      if (p1Score > aiScore) gameAudio.win();
      else if (p1Score === aiScore) gameAudio.draw();
      else gameAudio.lose();
      saveGameStats((prev) => ({
        ...prev,
        speedQuizBestScore: Math.max(prev.speedQuizBestScore, p1Score),
        speedQuizWins: prev.speedQuizWins + (p1Score > aiScore ? 1 : 0),
      }));
    } else {
      if (p1Score === p2Score) gameAudio.draw();
      else gameAudio.win();
      saveGameStats((prev) => ({
        ...prev,
        speedQuizWins: prev.speedQuizWins + (p1Score > p2Score ? 1 : 0),
      }));
    }
    onStatsChange?.();
  }, [phase, playMode, records, onStatsChange]);

  const p1CorrectCount = useMemo(
    () => records.filter((r) => r.side === 1 && r.isCorrect).length,
    [records]
  );
  const p2CorrectCount = useMemo(
    () => records.filter((r) => r.side === 2 && r.isCorrect).length,
    [records]
  );
  const aiCorrectCount = useMemo(
    () => records.filter((r) => r.aiCorrect).length,
    [records]
  );
  const timeoutCount = useMemo(
    () => records.filter((r) => r.timedOut).length,
    [records]
  );
  const avgResponseSec = useMemo(() => {
    if (records.length === 0) return '0.0';
    const avgMs = records.reduce((acc, r) => acc + r.responseTimeMs, 0) / records.length;
    return (avgMs / 1000).toFixed(1);
  }, [records]);

  const timeSecondsStr = (timeLeftMs / 1000).toFixed(1);
  const timePercent = Math.max(0, Math.min(100, (timeLeftMs / QUESTION_DURATION_MS) * 100));
  const timerColorClass =
    timeLeftMs > 2500
      ? 'bg-sky-400'
      : timeLeftMs > 1200
        ? 'bg-amber-400'
        : 'bg-rose-500';

  const isQuestionLocked = lockedSelection !== null || didTimeout;

  return (
    <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-6">
      {/* Top Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-xl bg-[#070B14] border border-slate-800">
            <button
              type="button"
              onClick={() => {
                clearTimers();
                setPlayMode('solo');
                setPhase('TITLE_MENU');
              }}
              className={`h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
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
              onClick={() => {
                clearTimers();
                setPlayMode('ai');
                setPhase('TITLE_MENU');
              }}
              className={`h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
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
              onClick={() => {
                clearTimers();
                setPlayMode('pvp');
                setPhase('TITLE_MENU');
              }}
              className={`h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                playMode === 'pvp'
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-slate-100'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>لاعبان</span>
            </button>
          </div>

          {playMode === 'ai' && (
            <div className="inline-flex p-1 rounded-xl bg-[#070B14] border border-slate-800">
              {(['easy', 'medium', 'hard'] as Difficulty[]).map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => {
                    clearTimers();
                    setDifficulty(level);
                    setPhase('TITLE_MENU');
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
          onClick={() => startNewGame(playMode)}
          className="h-9 px-3.5 rounded-xl bg-[#070B14] border border-slate-700 hover:border-sky-400 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
          <span>تحدٍّ جديد (10 أسئلة)</span>
        </button>
      </div>

      {/* Lesson Info Strip */}
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[#070B14] border border-slate-800 text-xs">
        <div className="flex items-center gap-2 text-slate-300 min-w-0">
          <BookOpen className="w-4 h-4 text-sky-400 shrink-0" />
          <span className="truncate">
            أسئلة الدرس ({lesson ? lesson.title : 'أسئلة عامة'}) — مهلة 5 ثوانٍ لكل سؤال
          </span>
        </div>
        <span className="font-mono tabular-nums text-sky-300 shrink-0">
          10 أسئلة · 5.0 ث
        </span>
      </div>

      {/* STATE 1: TITLE MENU */}
      {phase === 'TITLE_MENU' && (
        <div className="py-6 px-4 text-center space-y-6">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-sky-500/15 border border-sky-400/40 text-sky-400 flex items-center justify-center">
            <Zap className="w-8 h-8" />
          </div>

          <div className="space-y-2 max-w-lg mx-auto">
            <h3 className="text-xl font-bold text-slate-50">تحدي الاختبار السريع</h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              أجب عن <span className="text-sky-300 font-bold">10 أسئلة</span> متتالية من الدرس. لديك{' '}
              <span className="text-amber-300 font-bold">5 ثوانٍ فقط</span> لقراءة كل سؤال واختيار الإجابة الصحيحة قبل انتهاء المؤقت!
            </p>
            <p className="text-xs text-slate-400">
              {playMode === 'solo'
                ? 'الوضع الفردي: حاول تحقيق أعلى نتيجة خلال 10 أسئلة.'
                : playMode === 'ai'
                  ? 'ضد الذكاء الاصطناعي: تتنافس (الفريق الأحمر) مع الفريق الأزرق (الذكاء) في نفس الأسئلة العشرة.'
                  : 'وضع اللاعبين: يتناوب الفريق الأحمر والفريق الأزرق الإجابة على الأسئلة (5 أسئلة لكل فريق).'}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 max-w-md mx-auto text-center">
            <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
              <div className="text-lg font-bold text-sky-400 font-mono tabular-nums">10</div>
              <div className="text-[11px] text-slate-400">عدد الأسئلة</div>
            </div>
            <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
              <div className="text-lg font-bold text-amber-400 font-mono tabular-nums">5 ثوانٍ</div>
              <div className="text-[11px] text-slate-400">لكل سؤال</div>
            </div>
            <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
              <div className="text-lg font-bold text-emerald-400 font-mono tabular-nums">1-4</div>
              <div className="text-[11px] text-slate-400">اختيار سريع</div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => startNewGame(playMode)}
            className="h-12 px-8 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>ابدأ الاختبار السريع الآن</span>
          </button>
        </div>
      )}

      {/* STATE 2: ACTIVE QUESTION PLAYING */}
      {phase === 'PLAYING' && activeQuestion && (
        <div className="space-y-5">
          {/* HUD Bar: Question Progress + Score + 5s Countdown */}
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
              <div className="text-[11px] text-slate-400">السؤال</div>
              <div className="text-lg font-bold text-slate-100 font-mono tabular-nums mt-0.5">
                {currentIdx + 1} / {TOTAL_QUESTIONS}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
              <div className="text-[11px] text-slate-400">الوقت المتبقي</div>
              <div
                className={`text-xl font-extrabold font-mono tabular-nums mt-0.5 inline-flex items-center justify-center gap-1.5 ${
                  timeLeftMs > 2500
                    ? 'text-sky-400'
                    : timeLeftMs > 1200
                      ? 'text-amber-400'
                      : 'text-rose-400'
                }`}
              >
                <Clock className="w-4 h-4" />
                <span>{timeSecondsStr} ث</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
              {playMode === 'solo' ? (
                <>
                  <div className="text-[11px] text-slate-400">إجاباتك الصحيحة</div>
                  <div className="text-lg font-bold text-emerald-400 font-mono tabular-nums mt-0.5">
                    {p1CorrectCount}
                  </div>
                </>
              ) : playMode === 'ai' ? (
                <>
                  <div className="text-[11px] text-slate-400">الأحمر · الأزرق (الذكاء)</div>
                  <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
                    <span className="text-rose-400">{p1CorrectCount}</span>
                    <span className="text-slate-500 mx-1">-</span>
                    <span className="text-sky-400">{aiCorrectCount}</span>
                  </div>
                </>
              ) : (
                <>
                  <div className="text-[11px] text-slate-400">الأحمر · الأزرق</div>
                  <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
                    <span className="text-rose-400">{p1CorrectCount}</span>
                    <span className="text-slate-500 mx-1">-</span>
                    <span className="text-sky-400">{p2CorrectCount}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* 5-Second Visual Drain Bar */}
          <div className="w-full h-2.5 rounded-full bg-[#070B14] border border-slate-800 overflow-hidden">
            <div
              className={`h-full transition-[width] duration-75 ${timerColorClass}`}
              style={{ width: `${timePercent}%` }}
            />
          </div>

          {/* Active Turn Badge (in 2-player mode) */}
          {playMode === 'pvp' && (
            <div className="text-center text-xs font-bold">
              <span className={activeSide === 1 ? 'text-rose-400' : 'text-sky-400'}>
                دور {activeSide === 1 ? 'الفريق الأحمر' : 'الفريق الأزرق'} للإجابة خلال 5 ثوانٍ
              </span>
            </div>
          )}

          {/* Question Card */}
          <div className="p-5 rounded-2xl bg-[#070B14] border border-slate-800 space-y-4">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>{activeQuestion.sourceLabel}</span>
              <span>اضغط الخيار أو المفتاح (1 - {activeQuestion.options.length})</span>
            </div>

            <h3 className="text-base sm:text-lg font-bold text-slate-50 leading-relaxed">
              {activeQuestion.question}
            </h3>

            <div className="grid grid-cols-1 gap-2.5">
              {activeQuestion.options.map((opt, idx) => {
                const isSelected = lockedSelection === idx;
                const isRight = idx === activeQuestion.correctIndex;

                let btnClass =
                  'bg-[#0B1120] border-slate-800 hover:border-sky-400 text-slate-100';
                if (isQuestionLocked) {
                  if (isRight) {
                    btnClass = 'bg-emerald-950/50 border-emerald-500 text-emerald-100';
                  } else if (isSelected && !isRight) {
                    btnClass = 'bg-rose-950/50 border-rose-500 text-rose-100';
                  } else {
                    btnClass = 'bg-[#0B1120] border-slate-800/50 text-slate-500';
                  }
                }

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={isQuestionLocked}
                    onClick={() => resolveCurrentQuestion(idx, false)}
                    className={`w-full text-right p-3.5 rounded-xl border text-sm font-medium flex items-center justify-between gap-3 transition-colors cursor-pointer disabled:cursor-default ${btnClass}`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-7 h-7 rounded-lg bg-[#070B14] border border-slate-700 font-mono tabular-nums text-xs font-bold text-slate-300 flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <span className="leading-relaxed">{opt}</span>
                    </div>

                    {isQuestionLocked && isRight && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    )}
                    {isQuestionLocked && isSelected && !isRight && (
                      <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Instant Feedback Strip */}
            {isQuestionLocked && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80 text-xs">
                <div className="flex items-center gap-2">
                  {didTimeout ? (
                    <span className="text-rose-400 font-bold">
                      انتهى الوقت (5 ثوانٍ)! الإجابة الصحيحة محددة بالأخضر.
                    </span>
                  ) : lockedSelection === activeQuestion.correctIndex ? (
                    <span className="text-emerald-400 font-bold">إجابة سريعة وصحيحة!</span>
                  ) : (
                    <span className="text-rose-400 font-bold">إجابة غير صحيحة!</span>
                  )}

                  {playMode === 'ai' && lastAiCorrect !== null && (
                    <span className="text-sky-300">
                      · الفريق الأزرق (الذكاء): {lastAiCorrect ? 'أجاب صح' : 'أخطأ'}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={advanceToNext}
                  className="text-sky-400 hover:text-sky-300 font-bold cursor-pointer"
                >
                  {currentIdx + 1 >= TOTAL_QUESTIONS ? 'عرض النتيجة الآن' : 'السؤال التالي فوراً ←'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* STATE 3: GAME OVER SUMMARY */}
      {phase === 'GAME_OVER' && (
        <div className="space-y-6">
          <div className="text-center space-y-2 py-2">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-400 flex items-center justify-center">
              <Trophy className="w-7 h-7" />
            </div>
            <h3 className="text-xl font-bold text-slate-50">
              {playMode === 'solo'
                ? `حصلت على ${p1CorrectCount} من ${TOTAL_QUESTIONS}`
                : playMode === 'ai'
                  ? p1CorrectCount > aiCorrectCount
                    ? `فاز الفريق الأحمر (${p1CorrectCount} مقابل ${aiCorrectCount})!`
                    : p1CorrectCount === aiCorrectCount
                      ? `تعادل الفريق الأحمر والأزرق (${p1CorrectCount} - ${aiCorrectCount})`
                      : `فاز الفريق الأزرق — الذكاء (${aiCorrectCount} مقابل ${p1CorrectCount})`
                  : p1CorrectCount > p2CorrectCount
                    ? `فاز الفريق الأحمر (${p1CorrectCount} مقابل ${p2CorrectCount})!`
                    : p2CorrectCount > p1CorrectCount
                      ? `فاز الفريق الأزرق (${p2CorrectCount} مقابل ${p1CorrectCount})!`
                      : `تعادل الفريقان (${p1CorrectCount} - ${p2CorrectCount})!`}
            </h3>
            <p className="text-xs text-slate-400 font-mono tabular-nums">
              متوسط سرعة الإجابة: {avgResponseSec} ث · الأسئلة المنتهي وقتها: {timeoutCount}
            </p>
          </div>

          {/* Quick Review of the 10 Speed Questions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[360px] overflow-y-auto pr-1">
            {records.map((rec, idx) => (
              <div
                key={`${rec.question.id}-${idx}`}
                className="p-3.5 rounded-xl bg-[#070B14] border border-slate-800 space-y-1.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono tabular-nums text-slate-400">
                    سؤال {idx + 1}
                    {playMode === 'pvp'
                      ? ` · ${rec.side === 1 ? 'الفريق الأحمر' : 'الفريق الأزرق'}`
                      : ''}
                  </span>
                  <span
                    className={`font-bold font-mono tabular-nums ${
                      rec.isCorrect ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {rec.timedOut
                      ? 'انتهى الوقت'
                      : rec.isCorrect
                        ? `صحيح (${(rec.responseTimeMs / 1000).toFixed(1)} ث)`
                        : `خطأ (${(rec.responseTimeMs / 1000).toFixed(1)} ث)`}
                  </span>
                </div>
                <p className="font-semibold text-slate-100 line-clamp-2">{rec.question.question}</p>
                <p className="text-emerald-300">
                  الصحيح: {rec.question.options[rec.question.correctIndex]}
                </p>
              </div>
            ))}
          </div>

          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => startNewGame(playMode)}
              className="h-11 px-6 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>العب تحدياً جديداً (10 أسئلة)</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
