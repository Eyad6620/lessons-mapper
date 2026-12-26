import React, { useEffect, useState } from 'react';
import { Bot, CheckCircle2, HelpCircle, User, XCircle } from 'lucide-react';
import type { GameLessonQuestion } from '../../utils/lessonQuestionBank';
import { gameAudio } from '../../utils/gameAudio';

export interface DualTurnChallengeProps {
  mode: 'single-turn' | 'dual-round';
  playerOneLabel: string;
  playerTwoLabel: string;
  isPlayerTwoAi: boolean;
  aiAccuracy?: number; // 0..1
  activeTurnSide: 1 | 2;
  questionP1: GameLessonQuestion;
  questionP2?: GameLessonQuestion;
  onComplete: (result: { p1Correct: boolean; p2Correct: boolean }) => void;
}

export const LessonTurnChallenge: React.FC<DualTurnChallengeProps> = ({
  mode,
  playerOneLabel,
  playerTwoLabel,
  isPlayerTwoAi,
  aiAccuracy = 0.75,
  activeTurnSide,
  questionP1,
  questionP2,
  onComplete,
}) => {
  const [stage, setStage] = useState<'p1' | 'p2' | 'done'>(
    mode === 'dual-round' ? 'p1' : activeTurnSide === 1 ? 'p1' : 'p2'
  );
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [p1Correct, setP1Correct] = useState(false);
  const [p2Correct, setP2Correct] = useState(false);

  const currentQuestion = stage === 'p1' ? questionP1 : questionP2 || questionP1;
  const isCurrentAi = stage === 'p2' && isPlayerTwoAi;
  const currentLabel = stage === 'p1' ? playerOneLabel : playerTwoLabel;

  // Auto-resolve AI answer when it's AI's turn in dual-round or single-turn
  useEffect(() => {
    if (!isCurrentAi || selectedIdx !== null) return;

    const timer = window.setTimeout(() => {
      const willAnswerRight = Math.random() < aiAccuracy;
      let chosen = currentQuestion.correctIndex;
      if (!willAnswerRight && currentQuestion.options.length > 1) {
        const wrongIndices = currentQuestion.options
          .map((_, idx) => idx)
          .filter((idx) => idx !== currentQuestion.correctIndex);
        chosen = wrongIndices[Math.floor(Math.random() * wrongIndices.length)];
      }
      setSelectedIdx(chosen);
      const isRight = chosen === currentQuestion.correctIndex;
      setP2Correct(isRight);
      if (isRight) gameAudio.match();
      else gameAudio.secondaryMove();
    }, 650);

    return () => window.clearTimeout(timer);
  }, [isCurrentAi, selectedIdx, aiAccuracy, currentQuestion]);

  const handleSelectOption = (idx: number) => {
    if (selectedIdx !== null || isCurrentAi) return;
    setSelectedIdx(idx);
    const isRight = idx === currentQuestion.correctIndex;

    if (stage === 'p1') setP1Correct(isRight);
    else setP2Correct(isRight);

    if (isRight) gameAudio.match();
    else gameAudio.lose();
  };

  const handleContinue = () => {
    if (mode === 'dual-round' && stage === 'p1') {
      setStage('p2');
      setSelectedIdx(null);
      return;
    }
    onComplete({ p1Correct, p2Correct });
  };

  const isAnswered = selectedIdx !== null;
  const isRightAnswer = selectedIdx === currentQuestion.correctIndex;

  return (
    <div
      dir="rtl"
      className="bg-[#091225] border border-sky-500/40 rounded-2xl p-5 space-y-4 shadow-xl"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <div
            className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${
              stage === 'p1'
                ? 'bg-rose-500/20 border-rose-400/50 text-rose-300'
                : 'bg-sky-500/20 border-sky-400/50 text-sky-300'
            }`}
          >
            {isCurrentAi ? <Bot className="w-4 h-4" /> : <User className="w-4 h-4" />}
          </div>
          <div>
            <p className="text-xs font-bold text-slate-100">
              سؤال الدرس — {currentLabel}
            </p>
            <p className="text-[11px] text-slate-400">
              {currentQuestion.sourceLabel}
              {mode === 'dual-round' ? ` · ${stage === 'p1' ? 'الفريق 1 من 2' : 'الفريق 2 من 2'}` : ''}
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 text-[11px] text-sky-300 font-medium">
          <HelpCircle className="w-3.5 h-3.5" />
          <span>تحدي نهاية الدور</span>
        </div>
      </div>

      {/* Question Text */}
      <p className="text-sm sm:text-base font-bold text-slate-50 leading-relaxed">
        {currentQuestion.question}
      </p>

      {/* AI Thinking state */}
      {isCurrentAi && !isAnswered && (
        <p className="text-xs text-sky-300 py-2">
          يجيب {playerTwoLabel} على سؤال الدرس الآن...
        </p>
      )}

      {/* Options */}
      <div className="grid grid-cols-1 gap-2.5">
        {currentQuestion.options.map((opt, idx) => {
          const isThisSelected = selectedIdx === idx;
          const isThisCorrect = idx === currentQuestion.correctIndex;

          let cardClass =
            'bg-[#070B14] border-slate-800 hover:border-sky-400/70 text-slate-200';
          if (isAnswered) {
            if (isThisCorrect) {
              cardClass = 'bg-emerald-950/50 border-emerald-500 text-emerald-200';
            } else if (isThisSelected && !isThisCorrect) {
              cardClass = 'bg-rose-950/50 border-rose-500 text-rose-200';
            } else {
              cardClass = 'bg-[#070B14] border-slate-800/60 text-slate-500';
            }
          }

          return (
            <button
              key={idx}
              type="button"
              disabled={isAnswered || isCurrentAi}
              onClick={() => handleSelectOption(idx)}
              className={`w-full text-right p-3.5 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-3 transition-colors cursor-pointer disabled:cursor-default ${cardClass}`}
            >
              <span className="leading-relaxed">{opt}</span>
              {isAnswered && isThisCorrect && (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              )}
              {isAnswered && isThisSelected && !isThisCorrect && (
                <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
            </button>
          );
        })}
      </div>

      {/* Explanation & Continue */}
      {isAnswered && (
        <div className="pt-2 space-y-3">
          <div
            className={`p-3 rounded-xl border text-xs leading-relaxed ${
              isRightAnswer
                ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-200'
                : 'bg-amber-950/35 border-amber-500/40 text-amber-200'
            }`}
          >
            <span className="font-bold">
              {isRightAnswer
                ? `إجابة صحيحة (+1 نقطة معرفية لـ ${currentLabel}): `
                : `إجابة غير صحيحة — التوضيح: `}
            </span>
            <span>{currentQuestion.explanation}</span>
          </div>

          <button
            type="button"
            onClick={handleContinue}
            className="w-full h-10 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs transition-colors cursor-pointer"
          >
            {mode === 'dual-round' && stage === 'p1'
              ? `التالي: سؤال ${playerTwoLabel}`
              : 'متابعة اللعب'}
          </button>
        </div>
      )}
    </div>
  );
};
