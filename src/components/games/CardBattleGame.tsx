import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Flame,
  Heart,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Users,
  XCircle,
  Zap,
} from 'lucide-react';
import type { LessonPackage } from '../../types/lesson';
import {
  buildLessonQuestionBank,
  pickNextLessonQuestion,
  type GameLessonQuestion,
} from '../../utils/lessonQuestionBank';
import { gameAudio } from '../../utils/gameAudio';
import { saveGameStats } from '../../utils/gameStats';

interface CardBattleGameProps {
  lesson: LessonPackage | null;
  onStatsChange?: () => void;
}

type DuelMode = 'ai' | 'pvp';
type DuelPhase = 'CHOOSE_CARD' | 'QUIZ_POWER' | 'AI_TURN' | 'GAME_OVER';

type CardEffectKind = 'attack' | 'heavy' | 'shield' | 'drain' | 'shatter';

interface BattleCard {
  uid: string;
  title: string;
  summary: string;
  power: number;
  secondary?: number;
  kind: CardEffectKind;
}

const MAX_HP = 100;

const CARD_TEMPLATES: Omit<BattleCard, 'uid'>[] = [
  {
    title: 'ضربة الصاعقة',
    summary: 'هجوم مباشر على الخصم بقوة 22',
    power: 22,
    kind: 'attack',
  },
  {
    title: 'نيزك المعرفة',
    summary: 'ضربة قاضية بقوة 32 نقطة',
    power: 32,
    kind: 'heavy',
  },
  {
    title: 'درع القلعة',
    summary: 'يضيف 22 درعاً ويشفي 10 نقاط',
    power: 22,
    secondary: 10,
    kind: 'shield',
  },
  {
    title: 'امتصاص الطاقة',
    summary: 'هجوم 16 نقطة وشفاء 12 لنفسك',
    power: 16,
    secondary: 12,
    kind: 'drain',
  },
  {
    title: 'كاسر الدروع',
    summary: 'يحطم درع الخصم ويضرب بقوة 18',
    power: 18,
    kind: 'shatter',
  },
];

let cardUidCounter = 1;
function drawHand(count = 4): BattleCard[] {
  return Array.from({ length: count }, () => {
    const tpl = CARD_TEMPLATES[Math.floor(Math.random() * CARD_TEMPLATES.length)];
    return { ...tpl, uid: `card-${cardUidCounter++}` };
  });
}

function drawReplacementCard(): BattleCard {
  const tpl = CARD_TEMPLATES[Math.floor(Math.random() * CARD_TEMPLATES.length)];
  return { ...tpl, uid: `card-${cardUidCounter++}` };
}

function applyCardEffect(
  card: BattleCard,
  multiplier: number,
  attacker: { hp: number; shield: number },
  defender: { hp: number; shield: number }
): {
  nextAttacker: { hp: number; shield: number };
  nextDefender: { hp: number; shield: number };
  log: string;
} {
  const scaledPower = Math.round(card.power * multiplier);
  const scaledSecondary = Math.round((card.secondary ?? 0) * multiplier);

  const nextAttacker = { ...attacker };
  const nextDefender = { ...defender };
  let log = '';

  if (card.kind === 'shield') {
    nextAttacker.shield = Math.min(50, nextAttacker.shield + scaledPower);
    nextAttacker.hp = Math.min(MAX_HP, nextAttacker.hp + scaledSecondary);
    log = `${card.title}: +${scaledPower} درع و +${scaledSecondary} صحة`;
  } else if (card.kind === 'drain') {
    const blocked = Math.min(nextDefender.shield, scaledPower);
    nextDefender.shield -= blocked;
    const hpDamage = scaledPower - blocked;
    nextDefender.hp = Math.max(0, nextDefender.hp - hpDamage);
    nextAttacker.hp = Math.min(MAX_HP, nextAttacker.hp + scaledSecondary);
    log = `${card.title}: ${hpDamage} ضرر مباشر وشفاء +${scaledSecondary}`;
  } else if (card.kind === 'shatter') {
    const shattered = nextDefender.shield;
    nextDefender.shield = 0;
    nextDefender.hp = Math.max(0, nextDefender.hp - scaledPower);
    log =
      shattered > 0
        ? `${card.title}: حطّم ${shattered} درع وسبّب ${scaledPower} ضرراً!`
        : `${card.title}: ضربة مباشرة بقوة ${scaledPower}`;
  } else {
    const blocked = Math.min(nextDefender.shield, scaledPower);
    nextDefender.shield -= blocked;
    const hpDamage = scaledPower - blocked;
    nextDefender.hp = Math.max(0, nextDefender.hp - hpDamage);
    log =
      blocked > 0
        ? `${card.title}: امتص الدرع ${blocked} ونقصت الصحة ${hpDamage}`
        : `${card.title}: ضربة مباشرة بقوة ${hpDamage}!`;
  }

  return { nextAttacker, nextDefender, log };
}

function CardIcon({ kind }: { kind: CardEffectKind }) {
  if (kind === 'shield') return <Shield className="w-4 h-4 text-sky-400" />;
  if (kind === 'drain') return <Heart className="w-4 h-4 text-emerald-400" />;
  if (kind === 'shatter') return <Zap className="w-4 h-4 text-purple-400" />;
  if (kind === 'heavy') return <Flame className="w-4 h-4 text-amber-400" />;
  return <Swords className="w-4 h-4 text-rose-400" />;
}

export const CardBattleGame: React.FC<CardBattleGameProps> = ({ lesson, onStatsChange }) => {
  const questionBank = useMemo(() => buildLessonQuestionBank(lesson), [lesson]);

  const [mode, setMode] = useState<DuelMode>('ai');
  const [phase, setPhase] = useState<DuelPhase>('CHOOSE_CARD');
  const [turn, setTurn] = useState<1 | 2>(1);

  const [p1Stats, setP1Stats] = useState({ hp: MAX_HP, shield: 10 });
  const [p2Stats, setP2Stats] = useState({ hp: MAX_HP, shield: 10 });
  const [p1Hand, setP1Hand] = useState<BattleCard[]>(() => drawHand(4));
  const [p2Hand, setP2Hand] = useState<BattleCard[]>(() => drawHand(4));

  const [selectedCard, setSelectedCard] = useState<BattleCard | null>(null);
  const [activeQuestion, setActiveQuestion] = useState<GameLessonQuestion | null>(null);
  const [chosenIdx, setChosenIdx] = useState<number | null>(null);
  const [winner, setWinner] = useState<1 | 2 | null>(null);
  const [arenaNote, setArenaNote] = useState<string>(
    'اختر بطاقة استراتيجية من يدك ثم أجب عن سؤال الدرس لإطلاق طاقتها الكاملة!'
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

  const finishDuel = useCallback(
    (winningSide: 1 | 2) => {
      setPhase('GAME_OVER');
      setWinner(winningSide);
      if (recordedRef.current) return;
      recordedRef.current = true;

      if (winningSide === 1) {
        gameAudio.win();
        saveGameStats((prev) => ({
          ...prev,
          cardBattleWins: prev.cardBattleWins + 1,
        }));
        onStatsChange?.();
      } else {
        gameAudio.lose();
      }
    },
    [onStatsChange]
  );

  const resetDuel = (nextMode: DuelMode = mode) => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    usedIdsRef.current.clear();
    recordedRef.current = false;
    setMode(nextMode);
    setPhase('CHOOSE_CARD');
    setTurn(1);
    setP1Stats({ hp: MAX_HP, shield: 10 });
    setP2Stats({ hp: MAX_HP, shield: 10 });
    setP1Hand(drawHand(4));
    setP2Hand(drawHand(4));
    setSelectedCard(null);
    setActiveQuestion(null);
    setChosenIdx(null);
    setWinner(null);
    setArenaNote('اختر بطاقة استراتيجية من يدك ثم أجب عن سؤال الدرس لإطلاق طاقتها الكاملة!');
  };

  const runAiTurn = useCallback(
    (curP1: { hp: number; shield: number }, curP2: { hp: number; shield: number }, aiHand: BattleCard[]) => {
      setPhase('AI_TURN');
      setTurn(2);
      setArenaNote('الذكاء الاصطناعي يدرس أوراقه ويستعد للعب بطاقته...');

      timerRef.current = window.setTimeout(() => {
        // Smart AI card selection
        let chosen = aiHand[0];
        if (curP2.hp < 45) {
          chosen =
            aiHand.find((c) => c.kind === 'shield' || c.kind === 'drain') ?? aiHand[0];
        } else if (curP1.shield >= 18) {
          chosen =
            aiHand.find((c) => c.kind === 'shatter') ??
            aiHand.find((c) => c.kind === 'heavy') ??
            aiHand[0];
        } else {
          chosen =
            aiHand.find((c) => c.kind === 'heavy' || c.kind === 'attack') ?? aiHand[0];
        }

        const aiCorrect = Math.random() < 0.7;
        const mult = aiCorrect ? 1.0 : 0.55;
        const { nextAttacker, nextDefender, log } = applyCardEffect(
          chosen,
          mult,
          curP2,
          curP1
        );

        setP2Stats(nextAttacker);
        setP1Stats(nextDefender);
        setP2Hand((prev) =>
          prev.map((c) => (c.uid === chosen.uid ? drawReplacementCard() : c))
        );
        setArenaNote(`بطاقة الخصم (${aiCorrect ? 'إجابة دقيقة' : 'شحنة جزئية'}) — ${log}`);

        if (nextDefender.hp <= 0) {
          finishDuel(2);
          return;
        }

        setTurn(1);
        setPhase('CHOOSE_CARD');
      }, 900);
    },
    [finishDuel]
  );

  const handleSelectCard = (card: BattleCard) => {
    if (phase !== 'CHOOSE_CARD') return;
    gameAudio.move();
    setSelectedCard(card);
    setActiveQuestion(drawQuestion());
    setChosenIdx(null);
    setPhase('QUIZ_POWER');
  };

  const handleAnswerQuiz = (optionIdx: number) => {
    if (phase !== 'QUIZ_POWER' || !activeQuestion || !selectedCard || chosenIdx !== null) return;
    setChosenIdx(optionIdx);
    const isCorrect = optionIdx === activeQuestion.correctIndex;
    const mult = isCorrect ? 1.25 : 0.5;

    if (isCorrect) {
      gameAudio.match();
    } else {
      gameAudio.lose();
    }

    const attacker = turn === 1 ? p1Stats : p2Stats;
    const defender = turn === 1 ? p2Stats : p1Stats;
    const { nextAttacker, nextDefender, log } = applyCardEffect(
      selectedCard,
      mult,
      attacker,
      defender
    );

    const updatedP1 = turn === 1 ? nextAttacker : nextDefender;
    const updatedP2 = turn === 1 ? nextDefender : nextAttacker;

    setP1Stats(updatedP1);
    setP2Stats(updatedP2);

    if (turn === 1) {
      setP1Hand((prev) =>
        prev.map((c) => (c.uid === selectedCard.uid ? drawReplacementCard() : c))
      );
    } else {
      setP2Hand((prev) =>
        prev.map((c) => (c.uid === selectedCard.uid ? drawReplacementCard() : c))
      );
    }

    setArenaNote(
      `${isCorrect ? 'طاقة حاسمة ×1.25!' : 'طاقة ضعيفة ×0.5 —'} ${log}`
    );

    timerRef.current = window.setTimeout(() => {
      setSelectedCard(null);
      setActiveQuestion(null);
      setChosenIdx(null);

      if (updatedP2.hp <= 0) {
        finishDuel(1);
        return;
      }
      if (updatedP1.hp <= 0) {
        finishDuel(2);
        return;
      }

      if (mode === 'ai' && turn === 1) {
        runAiTurn(updatedP1, updatedP2, p2Hand);
      } else {
        const nextTurn = turn === 1 ? 2 : 1;
        setTurn(nextTurn);
        setPhase('CHOOSE_CARD');
      }
    }, 850);
  };

  const currentHand = turn === 1 ? p1Hand : p2Hand;
  const p2Label = mode === 'ai' ? 'الذكاء الاصطناعي' : 'اللاعب الثاني';

  return (
    <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-5 space-y-5">
      {/* Mode & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => resetDuel('ai')}
            className={`h-9 px-3.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              mode === 'ai'
                ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                : 'bg-[#070B14] border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Bot className="w-4 h-4" />
            <span>ضد الذكاء الاصطناعي</span>
          </button>

          <button
            type="button"
            onClick={() => resetDuel('pvp')}
            className={`h-9 px-3.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              mode === 'pvp'
                ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                : 'bg-[#070B14] border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>مبارزة لاعبين</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => resetDuel(mode)}
          className="h-9 px-3.5 rounded-xl bg-[#070B14] border border-slate-800 hover:border-sky-400 text-xs font-medium text-slate-300 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>مبارزة جديدة</span>
        </button>
      </div>

      {/* Combatants Health & Shield Bars */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Player 1 */}
        <div
          className={`p-4 rounded-2xl border transition-colors space-y-2.5 ${
            turn === 1 && phase !== 'GAME_OVER'
              ? 'bg-[#0E1A30] border-sky-400/70'
              : 'bg-[#070B14] border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-sky-300">اللاعب الأول (أنت)</span>
            <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
              <span className="text-cyan-300 inline-flex items-center gap-1">
                <Shield className="w-3.5 h-3.5" />
                {p1Stats.shield}
              </span>
              <span className="text-emerald-400 font-bold inline-flex items-center gap-1">
                <Heart className="w-3.5 h-3.5" />
                {p1Stats.hp}/{MAX_HP}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-10 gap-1">
            {Array.from({ length: 10 }, (_, idx) => {
              const filled = p1Stats.hp >= (idx + 1) * 10;
              const partial = !filled && p1Stats.hp > idx * 10;
              return (
                <div
                  key={idx}
                  className={`h-2 rounded-sm border ${
                    filled
                      ? 'bg-emerald-400 border-emerald-300'
                      : partial
                      ? 'bg-emerald-400/50 border-emerald-400/60'
                      : 'bg-slate-900 border-slate-800'
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Player 2 / AI */}
        <div
          className={`p-4 rounded-2xl border transition-colors space-y-2.5 ${
            turn === 2 && phase !== 'GAME_OVER'
              ? 'bg-[#221324] border-rose-400/70'
              : 'bg-[#070B14] border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-rose-300">{p2Label}</span>
            <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
              <span className="text-cyan-300 inline-flex items-center gap-1">
                <Shield className="w-3.5 h-3.5" />
                {p2Stats.shield}
              </span>
              <span className="text-rose-400 font-bold inline-flex items-center gap-1">
                <Heart className="w-3.5 h-3.5" />
                {p2Stats.hp}/{MAX_HP}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-10 gap-1">
            {Array.from({ length: 10 }, (_, idx) => {
              const filled = p2Stats.hp >= (idx + 1) * 10;
              const partial = !filled && p2Stats.hp > idx * 10;
              return (
                <div
                  key={idx}
                  className={`h-2 rounded-sm border ${
                    filled
                      ? 'bg-rose-400 border-rose-300'
                      : partial
                      ? 'bg-rose-400/50 border-rose-400/60'
                      : 'bg-slate-900 border-slate-800'
                  }`}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* Battle Arena Log */}
      <div className="bg-[#070B14] border border-slate-800 rounded-xl px-4 py-3 flex items-center gap-2.5">
        <Swords className="w-4 h-4 text-amber-400 shrink-0" />
        <p className="text-xs font-medium text-slate-200">{arenaNote}</p>
      </div>

      {/* Main Play Zone */}
      {phase === 'GAME_OVER' ? (
        <div className="bg-[#070B14] border border-slate-700 rounded-2xl p-6 text-center space-y-4">
          <div
            className={`w-14 h-14 rounded-2xl mx-auto flex items-center justify-center border ${
              winner === 1
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                : 'bg-rose-500/20 border-rose-400 text-rose-300'
            }`}
          >
            <Trophy className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <h3 className="text-lg font-bold text-slate-50">
              {winner === 1
                ? 'انتصر اللاعب الأول في المبارزة!'
                : `فاز ${p2Label} في المبارزة!`}
            </h3>
            <p className="text-xs text-slate-400 font-mono tabular-nums">
              نقاط صحتك المتبقية: {p1Stats.hp} · صحة الخصم: {p2Stats.hp}
            </p>
          </div>
          <button
            type="button"
            onClick={() => resetDuel(mode)}
            className="h-10 px-6 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold cursor-pointer transition-colors"
          >
            ابدأ مبارزة بطاقات جديدة
          </button>
        </div>
      ) : phase === 'QUIZ_POWER' && activeQuestion && selectedCard ? (
        <div className="bg-[#070B14] border border-sky-400/60 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <CardIcon kind={selectedCard.kind} />
              <span className="text-xs font-bold text-sky-300">
                تفعيل بطاقة: {selectedCard.title}
              </span>
            </div>
            <span className="text-[11px] font-medium text-amber-300 inline-flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" />
              الإجابة الصحيحة تضاعف القوة ×1.25!
            </span>
          </div>

          <h3 className="text-sm font-bold text-slate-100 leading-relaxed">
            {activeQuestion.question}
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {activeQuestion.options.map((opt, idx) => {
              const isPicked = chosenIdx === idx;
              const isRight = idx === activeQuestion.correctIndex;
              let style = 'bg-[#0B1120] border-slate-800 hover:border-sky-400 text-slate-200';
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
                  onClick={() => handleAnswerQuiz(idx)}
                  className={`text-right px-4 py-3 rounded-xl border text-xs font-medium transition-colors flex items-center justify-between gap-2 cursor-pointer ${style}`}
                >
                  <span>{opt}</span>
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
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-xs font-bold text-slate-300">
              {phase === 'AI_TURN'
                ? 'ينفذ الذكاء الاصطناعي دوره الآن...'
                : `دور ${turn === 1 ? 'اللاعب الأول' : p2Label} — اختر بطاقتك:`}
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {currentHand.map((card) => (
              <button
                key={card.uid}
                type="button"
                disabled={phase !== 'CHOOSE_CARD'}
                onClick={() => handleSelectCard(card)}
                className="text-right p-4 rounded-2xl bg-[#070B14] border border-slate-800 hover:border-sky-400 hover:-translate-y-0.5 disabled:opacity-50 transition-all cursor-pointer disabled:cursor-not-allowed flex flex-col justify-between gap-3 min-h-[124px]"
              >
                <div className="flex items-center justify-between">
                  <div className="w-8 h-8 rounded-lg bg-[#0B1120] border border-slate-800 flex items-center justify-center">
                    <CardIcon kind={card.kind} />
                  </div>
                  <span className="text-xs font-mono font-bold tabular-nums text-sky-400">
                    +{card.power}
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-bold text-slate-100">{card.title}</div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">{card.summary}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
