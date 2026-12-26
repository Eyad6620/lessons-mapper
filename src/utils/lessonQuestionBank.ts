import type { LessonPackage } from '../types/lesson';

export interface GameLessonQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  sourceLabel: string;
}

export const STARTER_FALLBACK_QUESTIONS: GameLessonQuestion[] = [
  {
    id: 'starter-1',
    question: 'ما هو الغاز الأكثر وفرة في الغلاف الجوي للأرض؟',
    options: ['النيتروجين', 'الأكسجين', 'ثاني أكسيد الكربون', 'الهيدروجين'],
    correctIndex: 0,
    explanation: 'يشكل النيتروجين نحو 78% من الغلاف الجوي للأرض.',
    sourceLabel: 'معلومات عامة',
  },
  {
    id: 'starter-2',
    question: 'إذا كان محيط مربع يساوي 24 سم، فما طول ضلعه؟',
    options: ['4 سم', '8 سم', '6 سم', '12 سم'],
    correctIndex: 2,
    explanation: 'طول ضلع المربع = المحيط ÷ 4 = 24 ÷ 4 = 6 سم.',
    sourceLabel: 'رياضيات',
  },
  {
    id: 'starter-3',
    question: 'أيٌّ مما يلي يُعدّ مصدراً متجدداً للطاقة؟',
    options: ['الفحم الحجري', 'البترول', 'الغاز الطبيعي', 'الطاقة الشمسية'],
    correctIndex: 3,
    explanation: 'الطاقة الشمسية مصدر متجدد ونظيف لا ينضب.',
    sourceLabel: 'علوم',
  },
  {
    id: 'starter-4',
    question: 'الفاعل في الجملة الفعلية يكون دائماً:',
    options: ['منصوباً', 'مرفوعاً', 'مجروراً', 'مجزوماً'],
    correctIndex: 1,
    explanation: 'الفاعل اسم مرفوع يدل على من قام بالفعل.',
    sourceLabel: 'لغة عربية',
  },
  {
    id: 'starter-5',
    question: 'العدد الأولي الزوجي الوحيد هو:',
    options: ['2', '0', '4', '6'],
    correctIndex: 0,
    explanation: 'العدد 2 يقبل القسمة على 1 وعلى نفسه فقط وهو العدد الأولي الزوجي الوحيد.',
    sourceLabel: 'رياضيات',
  },
  {
    id: 'starter-6',
    question: 'العضو المسؤول عن ضخ الدم إلى جميع أنحاء الجسم هو:',
    options: ['الرئتان', 'الكبد', 'القلب', 'المعدة'],
    correctIndex: 2,
    explanation: 'يعمل القلب كمضخة عضلية توصل الدم المحمّل بالأكسجين والغذاء إلى الجسم.',
    sourceLabel: 'أحياء',
  },
  {
    id: 'starter-7',
    question: 'حاصل ضرب 12 × 11 يساوي:',
    options: ['121', '122', '142', '132'],
    correctIndex: 3,
    explanation: '12 × 10 = 120، ثم نضيف 12 ليصبح الناتج 132.',
    sourceLabel: 'رياضيات',
  },
  {
    id: 'starter-8',
    question: 'تتحول المادة من الحالة السائلة إلى الحالة الغازية في عملية تُسمى:',
    options: ['التجمد', 'التبخر', 'التكثف', 'الانصهار'],
    correctIndex: 1,
    explanation: 'التبخر هو تحول السائل إلى غاز عند اكتساب الحرارة.',
    sourceLabel: 'علوم',
  },
];

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function distributeQuestionOptions<
  T extends { options: string[]; correctIndex: number; type?: string }
>(questions: T[]): T[] {
  let targetPool = shuffleArray([0, 1, 2, 3]);
  let cursor = 0;

  return questions.map((q) => {
    if (q.type === 'tf' || q.options.length < 3) {
      return q;
    }

    const hasPositionalOption = q.options.some((opt) =>
      /جميع ما سبق|كل ما سبق|لا شيء مما سبق|كلاهما|أ\s*و\s*ب/.test(opt)
    );
    if (hasPositionalOption) {
      return q;
    }

    const safeCorrectIdx =
      q.correctIndex >= 0 && q.correctIndex < q.options.length ? q.correctIndex : 0;
    const correctOption = q.options[safeCorrectIdx];
    const wrongOptions = shuffleArray(q.options.filter((_, idx) => idx !== safeCorrectIdx));

    if (cursor >= targetPool.length) {
      targetPool = shuffleArray([0, 1, 2, 3]);
      cursor = 0;
    }

    const targetIdx = targetPool[cursor++] % q.options.length;
    const nextOptions = [...wrongOptions];
    nextOptions.splice(targetIdx, 0, correctOption);

    return {
      ...q,
      options: nextOptions,
      correctIndex: targetIdx,
    };
  });
}

export function buildLessonQuestionBank(lesson: LessonPackage | null): GameLessonQuestion[] {
  if (!lesson) {
    return distributeQuestionOptions(shuffleArray(STARTER_FALLBACK_QUESTIONS));
  }

  const bank: GameLessonQuestion[] = [];

  // 1. Direct quiz questions from the lesson
  (lesson.quiz || []).forEach((q, idx) => {
    if (q.question && Array.isArray(q.options) && q.options.length >= 2) {
      bank.push({
        id: `quiz-${q.id || idx}-${bank.length}`,
        question: q.question,
        options: q.options,
        correctIndex: Math.min(Math.max(0, q.correctIndex), q.options.length - 1),
        explanation: q.explanation || 'إجابة مستخلصة من ملخص الدرس.',
        sourceLabel: lesson.title,
      });
    }
  });

  // 2. Synthesize definition questions from lesson.keyTerms
  const terms = (lesson.keyTerms || []).filter((t) => t.term && t.definition);
  if (terms.length >= 3) {
    for (let i = 0; i < terms.length; i++) {
      const target = terms[i];
      const distractors = shuffleArray(terms.filter((_, idx) => idx !== i))
        .slice(0, 3)
        .map((d) => d.definition);

      if (distractors.length >= 2) {
        const rawOptions = shuffleArray([
          { text: target.definition, correct: true },
          ...distractors.map((d) => ({ text: d, correct: false })),
        ]);
        const correctIndex = rawOptions.findIndex((o) => o.correct);

        bank.push({
          id: `term-${i}-${target.term.slice(0, 12)}`,
          question: `ما التعريف الصحيح لمفهوم «${target.term}» في درس ${lesson.title}؟`,
          options: rawOptions.map((o) => o.text),
          correctIndex,
          explanation: `${target.term}: ${target.definition}`,
          sourceLabel: 'مصطلحات الدرس',
        });
      }
    }
  }

  // 3. Synthesize balanced True/False questions from commonMistakes
  for (let i = 0; i < (lesson.commonMistakes || []).length; i++) {
    const mistake = lesson.commonMistakes![i];
    if (mistake && mistake.length > 8) {
      if (i % 2 === 0) {
        bank.push({
          id: `mistake-${i}`,
          question: `صح أم خطأ: من الأخطاء الشائعة التي يجب تجنبها في الدرس — «${mistake}»؟`,
          options: ['صحيح، هذا خطأ شائع يجب تجنبه', 'خطأ، هذا أسلوب صحيح تماماً'],
          correctIndex: 0,
          explanation: `نعم، يُنصح بالانتباه وتجنب: ${mistake}`,
          sourceLabel: 'تنبيهات الدرس',
        });
      } else {
        bank.push({
          id: `mistake-${i}`,
          question: `صح أم خطأ: تُعد العبارة التالية أسلوباً صحيحاً يُنصح باتباعه في الدرس — «${mistake}»؟`,
          options: ['صحيح، أسلوب سليم', 'خطأ، هذا من الأخطاء الشائعة التي يجب تجنبها'],
          correctIndex: 1,
          explanation: `لا، هذه العبارة من الأخطاء الشائعة التي يجب تجنبها: ${mistake}`,
          sourceLabel: 'تنبيهات الدرس',
        });
      }
    }
  }

  if (bank.length === 0) {
    return distributeQuestionOptions(shuffleArray(STARTER_FALLBACK_QUESTIONS));
  }

  return distributeQuestionOptions(shuffleArray(bank));
}

export function pickNextLessonQuestion(
  bank: GameLessonQuestion[],
  usedIds: Set<string>
): GameLessonQuestion {
  const unused = bank.filter((q) => !usedIds.has(q.id));
  if (unused.length > 0) {
    return unused[Math.floor(Math.random() * unused.length)];
  }
  return bank[Math.floor(Math.random() * bank.length)];
}
