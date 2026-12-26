import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Layers,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  Shuffle,
  RotateCcw,
  Plus,
  Trash2,
  CheckCircle2,
  Clock,
  AlertCircle,
  Volume2,
  VolumeX,
  LayoutGrid,
  SquareStack,
  X,
  Award,
} from 'lucide-react';
import type { LessonPackage } from '../types/lesson';
import type { UiLanguage } from '../utils/i18n';

export type FlashcardCategory = 'term' | 'concept' | 'mistake' | 'quiz' | 'custom';
export type MasteryLevel = 'new' | 'hard' | 'review' | 'mastered';

interface FlashcardItem {
  id: string;
  category: FlashcardCategory;
  front: string;
  back: string;
  hint?: string;
  isCustom?: boolean;
}

interface StoredFlashcardState {
  mastery: Record<string, MasteryLevel>;
  customCards: FlashcardItem[];
}

export interface FlashcardsCopy {
  navLabel: string;
  title: string;
  subtitle: string;
  studyMode: string;
  browseMode: string;
  frontLabel: string;
  backLabel: string;
  tapToFlip: string;
  flipBtn: string;
  prevBtn: string;
  nextBtn: string;
  speakBtn: string;
  stopSpeakBtn: string;
  shuffleBtn: string;
  resetBtn: string;
  addCardBtn: string;
  saveCardBtn: string;
  cancelBtn: string;
  frontPlaceholder: string;
  backPlaceholder: string;
  frontInputLabel: string;
  backInputLabel: string;
  customSectionTitle: string;
  deleteCardAria: string;
  filterAll: string;
  filterTerm: string;
  filterConcept: string;
  filterMistake: string;
  filterQuiz: string;
  filterCustom: string;
  stateAll: string;
  stateUnmastered: string;
  stateHard: string;
  ratePrompt: string;
  rateHard: string;
  rateReview: string;
  rateMastered: string;
  progressTitle: string;
  masteredWord: string;
  reviewWord: string;
  hardWord: string;
  newWord: string;
  categoryLabel: string;
  statusFilterLabel: string;
  cardOf: string;
  emptyDeckTitle: string;
  emptyDeckBody: string;
  showAllCards: string;
  allMasteredTitle: string;
  allMasteredBody: string;
  studyAgainBtn: string;
  shortcutsHint: string;
  mistakePromptPrefix: string;
  hintPrefix: string;
  openInStudy: string;
}

const AR_COPY: FlashcardsCopy = {
  navLabel: 'البطاقات الذكية',
  title: 'استوديو البطاقات الذكية للمراجعة النشطة',
  subtitle: 'بطاقات تفاعلية تُبنى تلقائياً من ملخص الدرس ومصطلحاته واختباره — جاهزة فوراً حتى دون إنترنت.',
  studyMode: 'وضع المذاكرة',
  browseMode: 'كل البطاقات',
  frontLabel: 'السؤال / المصطلح',
  backLabel: 'الإجابة / الشرح',
  tapToFlip: 'اضغط على البطاقة أو Space لقلبها',
  flipBtn: 'اقلب البطاقة',
  prevBtn: 'السابقة',
  nextBtn: 'التالية',
  speakBtn: 'استماع',
  stopSpeakBtn: 'إيقاف الصوت',
  shuffleBtn: 'خلط البطاقات',
  resetBtn: 'إعادة التقييم',
  addCardBtn: 'إضافة بطاقة',
  saveCardBtn: 'حفظ البطاقة',
  cancelBtn: 'إلغاء',
  frontPlaceholder: 'اكتب السؤال أو المصطلح أو القانون...',
  backPlaceholder: 'اكتب الإجابة أو التعريف أو الحل...',
  frontInputLabel: 'الوجه الأمامي',
  backInputLabel: 'الوجه الخلفي',
  customSectionTitle: 'بطاقة جديدة خاصة بك',
  deleteCardAria: 'حذف البطاقة',
  filterAll: 'الكل',
  filterTerm: 'المصطلحات',
  filterConcept: 'القوانين والمفاهيم',
  filterMistake: 'أخطاء شائعة',
  filterQuiz: 'سؤال وجواب',
  filterCustom: 'بطاقاتي',
  stateAll: 'جميع الحالات',
  stateUnmastered: 'غير متقَنة',
  stateHard: 'الصعبة فقط',
  ratePrompt: 'قيّم مدى حفظك لهذه البطاقة:',
  rateHard: 'صعبة',
  rateReview: 'أحتاج مراجعة',
  rateMastered: 'أتقنتها',
  progressTitle: 'تقدم الإتقان في الدرس',
  masteredWord: 'متقَنة',
  reviewWord: 'مراجعة',
  hardWord: 'صعبة',
  newWord: 'جديدة',
  categoryLabel: 'نوع البطاقات',
  statusFilterLabel: 'حالة الحفظ',
  cardOf: 'من',
  emptyDeckTitle: 'لا توجد بطاقات مطابقة لهذا الفلتر',
  emptyDeckBody: 'جرّب اختيار جميع الحالات أو فئة أخرى لعرض المزيد من البطاقات.',
  showAllCards: 'عرض كل البطاقات',
  allMasteredTitle: 'ممتاز! أتقنت جميع بطاقات هذا الدرس',
  allMasteredBody: 'يمكنك إعادة التقييم لجولة مراجعة سريعة أو إضافة بطاقاتك الخاصة للنقاط الصعبة.',
  studyAgainBtn: 'مراجعة من جديد',
  shortcutsHint: 'اختصارات: Space للقلب · الأسهم للتنقل · 1 صعبة · 2 مراجعة · 3 أتقنتها',
  mistakePromptPrefix: 'ما الخطأ الشائع الذي يجب تجنبه حول:',
  hintPrefix: 'تلميح:',
  openInStudy: 'فتح في وضع المذاكرة',
};

const EN_COPY: FlashcardsCopy = {
  navLabel: 'Flashcards',
  title: 'Smart Flashcards Study Studio',
  subtitle: 'Active-recall cards built automatically from your lesson summary, key terms, and quiz — ready instantly offline.',
  studyMode: 'Study Mode',
  browseMode: 'All Cards',
  frontLabel: 'Prompt / Term',
  backLabel: 'Answer / Explanation',
  tapToFlip: 'Click the card or press Space to flip',
  flipBtn: 'Flip Card',
  prevBtn: 'Previous',
  nextBtn: 'Next',
  speakBtn: 'Listen',
  stopSpeakBtn: 'Stop Audio',
  shuffleBtn: 'Shuffle',
  resetBtn: 'Reset Progress',
  addCardBtn: 'Add Card',
  saveCardBtn: 'Save Card',
  cancelBtn: 'Cancel',
  frontPlaceholder: 'Write a question, term, or formula...',
  backPlaceholder: 'Write the answer, definition, or solution...',
  frontInputLabel: 'Front side',
  backInputLabel: 'Back side',
  customSectionTitle: 'Create your own card',
  deleteCardAria: 'Delete card',
  filterAll: 'All',
  filterTerm: 'Key Terms',
  filterConcept: 'Rules & Concepts',
  filterMistake: 'Common Mistakes',
  filterQuiz: 'Q&A',
  filterCustom: 'My Cards',
  stateAll: 'All States',
  stateUnmastered: 'To Learn',
  stateHard: 'Hard Only',
  ratePrompt: 'Rate how well you recall this card:',
  rateHard: 'Hard',
  rateReview: 'Review',
  rateMastered: 'Mastered',
  progressTitle: 'Lesson Mastery',
  masteredWord: 'Mastered',
  reviewWord: 'Review',
  hardWord: 'Hard',
  newWord: 'New',
  categoryLabel: 'Deck Filter',
  statusFilterLabel: 'Recall State',
  cardOf: 'of',
  emptyDeckTitle: 'No cards match this filter',
  emptyDeckBody: 'Switch back to all states or another deck category to continue reviewing.',
  showAllCards: 'Show All Cards',
  allMasteredTitle: 'Well done — every card in this deck is mastered',
  allMasteredBody: 'Reset progress for another quick pass or add custom cards for tricky points.',
  studyAgainBtn: 'Review Again',
  shortcutsHint: 'Keys: Space to flip · Arrows to step · 1 Hard · 2 Review · 3 Mastered',
  mistakePromptPrefix: 'What common mistake should you avoid regarding:',
  hintPrefix: 'Hint:',
  openInStudy: 'Open in Study Mode',
};

const FR_COPY: Partial<FlashcardsCopy> = {
  navLabel: 'Cartes mémoire',
  title: 'Studio de cartes mémoire interactives',
  studyMode: 'Mode étude',
  browseMode: 'Toutes les cartes',
  flipBtn: 'Retourner',
  prevBtn: 'Précédente',
  nextBtn: 'Suivante',
  shuffleBtn: 'Mélanger',
  resetBtn: 'Réinitialiser',
  addCardBtn: 'Ajouter',
  rateHard: 'Difficile',
  rateReview: 'À revoir',
  rateMastered: 'Maîtrisée',
};

const ES_COPY: Partial<FlashcardsCopy> = {
  navLabel: 'Tarjetas',
  title: 'Estudio de tarjetas inteligentes',
  studyMode: 'Modo estudio',
  browseMode: 'Todas',
  flipBtn: 'Voltear',
  prevBtn: 'Anterior',
  nextBtn: 'Siguiente',
  shuffleBtn: 'Mezclar',
  resetBtn: 'Reiniciar',
  addCardBtn: 'Añadir',
  rateHard: 'Difícil',
  rateReview: 'Repasar',
  rateMastered: 'Dominada',
};

const DE_COPY: Partial<FlashcardsCopy> = {
  navLabel: 'Lernkarten',
  title: 'Smart-Lernkarten-Studio',
  studyMode: 'Lernmodus',
  browseMode: 'Alle Karten',
  flipBtn: 'Umdrehen',
  prevBtn: 'Zurück',
  nextBtn: 'Weiter',
  shuffleBtn: 'Mischen',
  resetBtn: 'Zurücksetzen',
  addCardBtn: 'Hinzufügen',
  rateHard: 'Schwer',
  rateReview: 'Wiederholen',
  rateMastered: 'Gekonnt',
};

const TR_COPY: Partial<FlashcardsCopy> = {
  navLabel: 'Bilgi Kartları',
  title: 'Akıllı Bilgi Kartları Stüdyosu',
  studyMode: 'Çalışma Modu',
  browseMode: 'Tüm Kartlar',
  flipBtn: 'Çevir',
  prevBtn: 'Önceki',
  nextBtn: 'Sonraki',
  shuffleBtn: 'Karıştır',
  resetBtn: 'Sıfırla',
  addCardBtn: 'Kart Ekle',
  rateHard: 'Zor',
  rateReview: 'Tekrar',
  rateMastered: 'Öğrenildi',
};

export function getFlashcardsCopy(uiLang: UiLanguage): FlashcardsCopy {
  if (uiLang === 'ar') return AR_COPY;
  if (uiLang === 'fr') return { ...EN_COPY, ...FR_COPY };
  if (uiLang === 'es') return { ...EN_COPY, ...ES_COPY };
  if (uiLang === 'de') return { ...EN_COPY, ...DE_COPY };
  if (uiLang === 'tr') return { ...EN_COPY, ...TR_COPY };
  return EN_COPY;
}

function getStorageKey(lessonId: string): string {
  return `lessons_mapper_flashcards_v1_${lessonId}`;
}

function loadStoredState(lessonId: string): StoredFlashcardState {
  try {
    const raw = localStorage.getItem(getStorageKey(lessonId));
    if (!raw) return { mastery: {}, customCards: [] };
    const parsed = JSON.parse(raw) as Partial<StoredFlashcardState>;
    return {
      mastery: parsed.mastery && typeof parsed.mastery === 'object' ? parsed.mastery : {},
      customCards: Array.isArray(parsed.customCards) ? parsed.customCards : [],
    };
  } catch {
    return { mastery: {}, customCards: [] };
  }
}

function buildLessonFlashcards(lesson: LessonPackage, copy: FlashcardsCopy): FlashcardItem[] {
  const cards: FlashcardItem[] = [];

  lesson.keyTerms.forEach((item, idx) => {
    const term = item.term?.trim();
    const definition = item.definition?.trim();
    if (term && definition) {
      cards.push({
        id: `term-${idx}`,
        category: 'term',
        front: term,
        back: definition,
      });
    }
  });

  lesson.summarySections.forEach((sec, idx) => {
    const heading = sec.heading?.trim();
    const formula = sec.formulaOrRule?.trim();
    if (heading && formula) {
      cards.push({
        id: `rule-${idx}`,
        category: 'concept',
        front: heading,
        back: formula,
        hint: sec.keyPoints?.[0]?.trim(),
      });
    } else if (heading && sec.keyPoints && sec.keyPoints.length > 0) {
      cards.push({
        id: `sec-${idx}`,
        category: 'concept',
        front: heading,
        back: sec.keyPoints.slice(0, 4).join('\n• ').replace(/^/, '• '),
      });
    }
  });

  (lesson.commonMistakes ?? []).forEach((mistake, idx) => {
    const text = mistake?.trim();
    if (!text) return;
    const topicHint = lesson.title?.trim() || lesson.subject?.trim() || '';
    cards.push({
      id: `mistake-${idx}`,
      category: 'mistake',
      front: topicHint ? `${copy.mistakePromptPrefix} ${topicHint}` : copy.filterMistake,
      back: text,
    });
  });

  lesson.quiz.forEach((q, idx) => {
    const question = q.question?.trim();
    const answer = q.options?.[q.correctIndex]?.trim();
    if (!question || !answer) return;
    const explanation = q.explanation?.trim();
    cards.push({
      id: `quiz-${q.id || idx}`,
      category: 'quiz',
      front: question,
      back: explanation ? `${answer}\n\n${explanation}` : answer,
    });
  });

  return cards;
}

function detectSpeechLang(text: string, lessonLang?: string): string {
  if (/[\u0600-\u06FF]/.test(text)) return 'ar-SA';
  const normalized = (lessonLang || '').toLowerCase();
  if (normalized.includes('fr')) return 'fr-FR';
  if (normalized.includes('es')) return 'es-ES';
  if (normalized.includes('de')) return 'de-DE';
  if (normalized.includes('tr')) return 'tr-TR';
  if (normalized.includes('it')) return 'it-IT';
  return 'en-US';
}

interface FlashcardsViewProps {
  lesson: LessonPackage;
  uiLang?: UiLanguage;
}

export const FlashcardsView: React.FC<FlashcardsViewProps> = ({ lesson, uiLang = 'ar' }) => {
  const copy = useMemo(() => getFlashcardsCopy(uiLang), [uiLang]);
  const isRtl = uiLang === 'ar' || uiLang === 'ur' || uiLang === 'fa';

  const [storedState, setStoredState] = useState<StoredFlashcardState>(() =>
    loadStoredState(lesson.id)
  );
  const [viewMode, setViewMode] = useState<'study' | 'browse'>('study');
  const [categoryFilter, setCategoryFilter] = useState<'all' | FlashcardCategory>('all');
  const [stateFilter, setStateFilter] = useState<'all' | 'unmastered' | 'hard'>('all');
  const [shuffledIds, setShuffledIds] = useState<string[] | null>(null);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [isFlipped, setIsFlipped] = useState<boolean>(false);
  const [flipPhase, setFlipPhase] = useState<'idle' | 'to-back' | 'to-front'>('idle');
  const [flipCount, setFlipCount] = useState<number>(0);
  const [dealDir, setDealDir] = useState<'none' | 'next' | 'prev'>('none');
  const [dealCount, setDealCount] = useState<number>(0);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [isAddOpen, setIsAddOpen] = useState<boolean>(false);
  const [newFront, setNewFront] = useState<string>('');
  const [newBack, setNewBack] = useState<string>('');
  const [speechSupported] = useState<boolean>(
    () => typeof window !== 'undefined' && 'speechSynthesis' in window
  );

  const flipButtonRef = useRef<HTMLDivElement | null>(null);
  const tiltWrapRef = useRef<HTMLDivElement | null>(null);

  const resetTilt = useCallback(() => {
    const el = tiltWrapRef.current;
    if (!el) return;
    el.style.setProperty('--fc-tilt-x', '0deg');
    el.style.setProperty('--fc-tilt-y', '0deg');
  }, []);

  const handleCardPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const el = tiltWrapRef.current;
    const stage = flipButtonRef.current;
    if (!el || !stage) return;
    const rect = stage.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    const tiltY = (nx * 9).toFixed(2);
    const tiltX = (-ny * 7).toFixed(2);
    el.style.setProperty('--fc-tilt-x', `${tiltX}deg`);
    el.style.setProperty('--fc-tilt-y', `${tiltY}deg`);
  }, []);

  const toggleFlip = useCallback(() => {
    resetTilt();
    const next = !isFlipped;
    setIsFlipped(next);
    setFlipPhase(next ? 'to-back' : 'to-front');
    setFlipCount((c) => c + 1);
  }, [isFlipped, resetTilt]);

  useEffect(() => {
    setStoredState(loadStoredState(lesson.id));
    setShuffledIds(null);
    setCurrentIndex(0);
    setIsFlipped(false);
    setFlipPhase('idle');
    setDealDir('none');
    setCategoryFilter('all');
    setStateFilter('all');
  }, [lesson.id]);

  useEffect(() => {
    try {
      localStorage.setItem(getStorageKey(lesson.id), JSON.stringify(storedState));
    } catch {
      // Ignore storage quota errors
    }
  }, [lesson.id, storedState]);

  const stopSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  useEffect(() => {
    return () => stopSpeech();
  }, [stopSpeech]);

  const allCards = useMemo(() => {
    const generated = buildLessonFlashcards(lesson, copy);
    return [...storedState.customCards, ...generated];
  }, [lesson, copy, storedState.customCards]);

  const getMastery = useCallback(
    (cardId: string): MasteryLevel => storedState.mastery[cardId] ?? 'new',
    [storedState.mastery]
  );

  const stats = useMemo(() => {
    let mastered = 0;
    let review = 0;
    let hard = 0;
    let fresh = 0;
    for (const c of allCards) {
      const m = getMastery(c.id);
      if (m === 'mastered') mastered += 1;
      else if (m === 'review') review += 1;
      else if (m === 'hard') hard += 1;
      else fresh += 1;
    }
    const pct = allCards.length > 0 ? Math.round((mastered / allCards.length) * 100) : 0;
    return { total: allCards.length, mastered, review, hard, fresh, pct };
  }, [allCards, getMastery]);

  const categoryCounts = useMemo(() => {
    const counts: Record<FlashcardCategory, number> = {
      term: 0,
      concept: 0,
      mistake: 0,
      quiz: 0,
      custom: 0,
    };
    for (const c of allCards) counts[c.category] += 1;
    return counts;
  }, [allCards]);

  const filteredCards = useMemo(() => {
    let list = allCards;
    if (categoryFilter !== 'all') {
      list = list.filter((c) => c.category === categoryFilter);
    }
    if (stateFilter === 'unmastered') {
      list = list.filter((c) => getMastery(c.id) !== 'mastered');
    } else if (stateFilter === 'hard') {
      list = list.filter((c) => getMastery(c.id) === 'hard');
    }
    if (shuffledIds) {
      const orderMap = new Map(shuffledIds.map((id, i) => [id, i]));
      list = [...list].sort(
        (a, b) => (orderMap.get(a.id) ?? 9999) - (orderMap.get(b.id) ?? 9999)
      );
    }
    return list;
  }, [allCards, categoryFilter, stateFilter, shuffledIds, getMastery]);

  const safeIndex =
    filteredCards.length === 0 ? 0 : Math.min(currentIndex, filteredCards.length - 1);
  const activeCard = filteredCards[safeIndex] ?? null;

  useEffect(() => {
    stopSpeech();
  }, [safeIndex, isFlipped, viewMode, stopSpeech]);

  const getCategoryLabel = useCallback(
    (category: FlashcardCategory): string => {
      switch (category) {
        case 'term':
          return copy.filterTerm;
        case 'concept':
          return copy.filterConcept;
        case 'mistake':
          return copy.filterMistake;
        case 'quiz':
          return copy.filterQuiz;
        case 'custom':
          return copy.filterCustom;
      }
    },
    [copy]
  );

  const stepCard = useCallback(
    (delta: number) => {
      if (filteredCards.length === 0) return;
      resetTilt();
      setFlipPhase('idle');
      setIsFlipped(false);
      setDealDir(delta >= 0 ? 'next' : 'prev');
      setDealCount((c) => c + 1);
      setCurrentIndex((prev) => (prev + delta + filteredCards.length) % filteredCards.length);
    },
    [filteredCards.length, resetTilt]
  );

  const rateActiveCard = useCallback(
    (level: MasteryLevel) => {
      if (!activeCard) return;
      setStoredState((prev) => ({
        ...prev,
        mastery: { ...prev.mastery, [activeCard.id]: level },
      }));
      if (filteredCards.length > 1) {
        resetTilt();
        setFlipPhase('idle');
        setIsFlipped(false);
        setDealDir('next');
        setDealCount((c) => c + 1);
        setCurrentIndex((prev) => (prev + 1) % filteredCards.length);
      }
    },
    [activeCard, filteredCards.length, resetTilt]
  );

  const handleShuffle = () => {
    const ids = allCards.map((c) => c.id);
    for (let i = ids.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = ids[i];
      ids[i] = ids[j];
      ids[j] = tmp;
    }
    setShuffledIds(ids);
    setCurrentIndex(0);
    setIsFlipped(false);
    setFlipPhase('idle');
    setDealDir('next');
    setDealCount((c) => c + 1);
  };

  const handleResetMastery = () => {
    setStoredState((prev) => ({ ...prev, mastery: {} }));
    setCurrentIndex(0);
    setIsFlipped(false);
    setFlipPhase('idle');
    setDealDir('prev');
    setDealCount((c) => c + 1);
  };

  const handleSpeakActive = () => {
    if (!speechSupported || !activeCard) return;
    if (isSpeaking) {
      stopSpeech();
      return;
    }
    const text = isFlipped ? activeCard.back : activeCard.front;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = detectSpeechLang(text, lesson.language);
    utterance.rate = 0.96;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    window.speechSynthesis.cancel();
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const handleAddCustomCard = (e: React.FormEvent) => {
    e.preventDefault();
    const front = newFront.trim();
    const back = newBack.trim();
    if (!front || !back) return;
    const card: FlashcardItem = {
      id: `custom-${Date.now()}`,
      category: 'custom',
      front,
      back,
      isCustom: true,
    };
    setStoredState((prev) => ({
      ...prev,
      customCards: [card, ...prev.customCards],
    }));
    setNewFront('');
    setNewBack('');
    setIsAddOpen(false);
    setCategoryFilter('all');
    setStateFilter('all');
    setShuffledIds(null);
    setCurrentIndex(0);
    setIsFlipped(false);
    setViewMode('study');
  };

  const handleDeleteCustomCard = (cardId: string) => {
    setStoredState((prev) => {
      const nextMastery = { ...prev.mastery };
      delete nextMastery[cardId];
      return {
        mastery: nextMastery,
        customCards: prev.customCards.filter((c) => c.id !== cardId),
      };
    });
    setCurrentIndex(0);
    setIsFlipped(false);
  };

  useEffect(() => {
    if (viewMode !== 'study') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        toggleFlip();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepCard(isRtl ? -1 : 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepCard(isRtl ? 1 : -1);
      } else if (e.key === '1') {
        rateActiveCard('hard');
      } else if (e.key === '2') {
        rateActiveCard('review');
      } else if (e.key === '3') {
        rateActiveCard('mastered');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewMode, isRtl, stepCard, rateActiveCard, toggleFlip]);

  const activeMastery = activeCard ? getMastery(activeCard.id) : 'new';

  const renderMasteryMeta = (level: MasteryLevel) => {
    if (level === 'mastered') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{copy.masteredWord}</span>
        </span>
      );
    }
    if (level === 'review') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>{copy.reviewWord}</span>
        </span>
      );
    }
    if (level === 'hard') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{copy.hardWord}</span>
        </span>
      );
    }
    return <span className="text-xs font-medium text-slate-400">{copy.newWord}</span>;
  };

  const allCategoryButtons: Array<{ id: 'all' | FlashcardCategory; label: string; count: number }> = [
    { id: 'all', label: copy.filterAll, count: allCards.length },
    { id: 'term', label: copy.filterTerm, count: categoryCounts.term },
    { id: 'concept', label: copy.filterConcept, count: categoryCounts.concept },
    { id: 'mistake', label: copy.filterMistake, count: categoryCounts.mistake },
    { id: 'quiz', label: copy.filterQuiz, count: categoryCounts.quiz },
    { id: 'custom', label: copy.filterCustom, count: categoryCounts.custom },
  ];
  const categoryButtons = allCategoryButtons.filter(
    (b) => b.id === 'all' || b.id === 'custom' || b.count > 0
  );

  return (
    <div className="space-y-6">
      {/* Studio Header */}
      <section className="bg-[#0B1120] border border-slate-800 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2 text-xs text-sky-400 font-medium">
            <Layers className="w-4 h-4 shrink-0" />
            <span>{copy.navLabel}</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="font-mono-tabular text-slate-400">
              {stats.mastered}/{stats.total} {copy.masteredWord}
            </span>
          </div>
          <h2 className="text-xl md:text-2xl font-bold text-slate-50 leading-snug">
            {copy.title}
          </h2>
          <p className="text-xs md:text-sm text-slate-400 leading-relaxed">
            {copy.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#070B14] border border-slate-800">
            <button
              type="button"
              onClick={() => setViewMode('study')}
              aria-pressed={viewMode === 'study'}
              className={`h-9 px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                viewMode === 'study'
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-slate-100'
              }`}
            >
              <SquareStack className="w-3.5 h-3.5" />
              <span>{copy.studyMode}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('browse')}
              aria-pressed={viewMode === 'browse'}
              className={`h-9 px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                viewMode === 'browse'
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-slate-100'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{copy.browseMode}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsAddOpen((prev) => !prev)}
            className="h-10 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isAddOpen ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{isAddOpen ? copy.cancelBtn : copy.addCardBtn}</span>
          </button>
        </div>
      </section>

      {/* Collapsible Add Custom Card Form */}
      {isAddOpen && (
        <form
          onSubmit={handleAddCustomCard}
          className="bg-[#0B1120] border border-sky-500/35 rounded-2xl p-6 space-y-4"
        >
          <h3 className="text-sm font-bold text-slate-100">{copy.customSectionTitle}</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-slate-300">{copy.frontInputLabel}</span>
              <textarea
                rows={3}
                value={newFront}
                onChange={(e) => setNewFront(e.target.value)}
                placeholder={copy.frontPlaceholder}
                dir="auto"
                className="w-full rounded-xl bg-[#070B14] border border-slate-800 focus:border-sky-500 focus:outline-none p-3 text-sm text-slate-100 placeholder:text-slate-500 resize-none"
              />
            </label>
            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-slate-300">{copy.backInputLabel}</span>
              <textarea
                rows={3}
                value={newBack}
                onChange={(e) => setNewBack(e.target.value)}
                placeholder={copy.backPlaceholder}
                dir="auto"
                className="w-full rounded-xl bg-[#070B14] border border-slate-800 focus:border-sky-500 focus:outline-none p-3 text-sm text-slate-100 placeholder:text-slate-500 resize-none"
              />
            </label>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setIsAddOpen(false);
                setNewFront('');
                setNewBack('');
              }}
              className="h-10 px-4 rounded-xl bg-[#070B14] border border-slate-800 hover:border-slate-700 text-xs font-medium text-slate-300 cursor-pointer whitespace-nowrap shrink-0"
            >
              {copy.cancelBtn}
            </button>
            <button
              type="submit"
              disabled={!newFront.trim() || !newBack.trim()}
              className="h-10 px-5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-semibold text-xs cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              {copy.saveCardBtn}
            </button>
          </div>
        </form>
      )}

      {/* All Mastered Calm Banner */}
      {stats.total > 0 && stats.mastered === stats.total && (
        <div className="bg-[#0B1120] border border-emerald-500/35 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Award className="w-6 h-6 text-emerald-400 shrink-0" />
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-slate-100">{copy.allMasteredTitle}</p>
              <p className="text-xs text-slate-400">{copy.allMasteredBody}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleResetMastery}
            className="h-10 px-4 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-xs font-semibold text-emerald-300 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{copy.studyAgainBtn}</span>
          </button>
        </div>
      )}

      {/* Two-Zone Sandbox Layout: Interactive Stage + Control Deck */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Primary Interactive Stage */}
        <div className="lg:col-span-8 space-y-5">
          {filteredCards.length === 0 ? (
            <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-10 text-center space-y-4">
              <Layers className="w-8 h-8 text-slate-500 mx-auto" />
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-200">{copy.emptyDeckTitle}</h3>
                <p className="text-xs text-slate-400 max-w-md mx-auto">{copy.emptyDeckBody}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter('all');
                  setStateFilter('all');
                  setCurrentIndex(0);
                }}
                className="h-10 px-5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs cursor-pointer whitespace-nowrap"
              >
                {copy.showAllCards}
              </button>
            </div>
          ) : viewMode === 'study' && activeCard ? (
            <>
              {/* Hairline Progress Bar & Card Index */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular text-slate-100 font-semibold">
                      {String(safeIndex + 1).padStart(2, '0')}
                    </span>
                    <span>{copy.cardOf}</span>
                    <span className="font-mono-tabular">
                      {String(filteredCards.length).padStart(2, '0')}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span>{getCategoryLabel(activeCard.category)}</span>
                  </div>
                  {renderMasteryMeta(activeMastery)}
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-sky-500 transition-transform duration-300 rtl:origin-right ltr:origin-left"
                    style={{
                      transform: `scaleX(${(safeIndex + 1) / filteredCards.length})`,
                    }}
                  />
                </div>
              </div>

              {/* 3D Flippable Card Stage with Stacked Deck & Dynamic Shadow */}
              <div className="relative pt-1 pb-5">
                {filteredCards.length > 2 && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-6 top-5 bottom-1 rounded-2xl bg-[#070D1B] border border-slate-800/70 opacity-60"
                  />
                )}
                {filteredCards.length > 1 && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-3 top-3 bottom-3 rounded-2xl bg-[#091224] border border-slate-800/90 opacity-85"
                  />
                )}

                <div
                  key={`shadow-${flipCount}`}
                  aria-hidden="true"
                  className={`flashcard-edge-shadow ${flipPhase !== 'idle' ? 'is-pulsing' : ''}`}
                />

                <div
                  ref={flipButtonRef}
                  role="button"
                  tabIndex={0}
                  aria-label={copy.flipBtn}
                  onClick={toggleFlip}
                  onPointerMove={handleCardPointerMove}
                  onPointerLeave={resetTilt}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleFlip();
                    }
                  }}
                  className="flashcard-scene relative z-10 h-[340px] sm:h-[380px] w-full cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-2xl"
                >
                  <div
                    key={`deal-${dealCount}`}
                    className={`w-full h-full ${
                      dealDir === 'next'
                        ? 'flashcard-deal-next'
                        : dealDir === 'prev'
                          ? 'flashcard-deal-prev'
                          : ''
                    }`}
                  >
                    <div ref={tiltWrapRef} className="flashcard-tilt-wrap">
                      <div
                        className={`flashcard-inner ${
                          isFlipped ? 'is-flipped' : ''
                        } ${
                          flipPhase === 'to-back'
                            ? 'anim-to-back'
                            : flipPhase === 'to-front'
                              ? 'anim-to-front'
                              : ''
                        }`}
                      >
                        {/* Front Face */}
                        <div className="flashcard-face bg-[#0B1120] border border-slate-700/80 hover:border-sky-500/60 transition-colors rounded-2xl p-6 sm:p-8 flex flex-col justify-between shadow-2xl shadow-black/50">
                          <div
                            key={`sheen-f-${flipCount}`}
                            aria-hidden="true"
                            className={`flashcard-sheen ${flipPhase === 'to-front' ? 'is-sweeping' : ''}`}
                          />
                          <div className="relative flex items-center justify-between gap-2 text-xs text-slate-400">
                            <span className="font-medium text-sky-400">{copy.frontLabel}</span>
                            <div className="flex items-center gap-2">
                              <span>{getCategoryLabel(activeCard.category)}</span>
                              {activeCard.isCustom && (
                                <button
                                  type="button"
                                  aria-label={copy.deleteCardAria}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteCustomCard(activeCard.id);
                                  }}
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="relative my-auto py-4 text-center space-y-3 overflow-y-auto max-h-[220px]">
                            <p
                              dir="auto"
                              className="text-xl sm:text-2xl font-bold text-slate-50 leading-relaxed whitespace-pre-line"
                              style={{ textWrap: 'balance' }}
                            >
                              {activeCard.front}
                            </p>
                            {activeCard.hint && (
                              <p dir="auto" className="text-xs text-slate-400 max-w-lg mx-auto">
                                {copy.hintPrefix} {activeCard.hint}
                              </p>
                            )}
                          </div>

                          <div className="relative flex items-center justify-center gap-2 text-xs text-slate-500">
                            <RotateCw className="w-3.5 h-3.5 transition-transform duration-300" />
                            <span>{copy.tapToFlip}</span>
                          </div>
                        </div>

                        {/* Back Face */}
                        <div className="flashcard-face flashcard-back bg-[#071022] border border-sky-500/50 rounded-2xl p-6 sm:p-8 flex flex-col justify-between shadow-2xl shadow-black/60">
                          <div
                            key={`sheen-b-${flipCount}`}
                            aria-hidden="true"
                            className={`flashcard-sheen ${flipPhase === 'to-back' ? 'is-sweeping' : ''}`}
                          />
                          <div className="relative flex items-center justify-between gap-2 text-xs text-slate-400">
                            <span className="font-medium text-emerald-400">{copy.backLabel}</span>
                            <span>{getCategoryLabel(activeCard.category)}</span>
                          </div>

                          <div className="relative my-auto py-4 text-center overflow-y-auto max-h-[230px]">
                            <p
                              dir="auto"
                              className="text-base sm:text-lg text-slate-100 leading-relaxed whitespace-pre-line max-w-2xl mx-auto"
                            >
                              {activeCard.back}
                            </p>
                          </div>

                          <div className="relative flex items-center justify-center gap-2 text-xs text-slate-500">
                            <RotateCw className="w-3.5 h-3.5 transition-transform duration-300 rotate-180" />
                            <span>{copy.tapToFlip}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Navigation & Audio Action Row */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => stepCard(-1)}
                    className="h-10 px-4 rounded-xl bg-[#0B1120] border border-slate-800 hover:border-sky-500/50 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                  >
                    {isRtl ? (
                      <ChevronRight className="w-4 h-4 text-sky-400" />
                    ) : (
                      <ChevronLeft className="w-4 h-4 text-sky-400" />
                    )}
                    <span>{copy.prevBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={toggleFlip}
                    className="h-10 px-5 rounded-xl bg-[#0B1120] border border-sky-500/40 hover:border-sky-400 text-xs font-semibold text-sky-300 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                  >
                    <RotateCw
                      className={`w-3.5 h-3.5 transition-transform duration-500 ${
                        isFlipped ? 'rotate-180' : ''
                      }`}
                    />
                    <span>{copy.flipBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => stepCard(1)}
                    className="h-10 px-4 rounded-xl bg-[#0B1120] border border-slate-800 hover:border-sky-500/50 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                  >
                    <span>{copy.nextBtn}</span>
                    {isRtl ? (
                      <ChevronLeft className="w-4 h-4 text-sky-400" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-sky-400" />
                    )}
                  </button>
                </div>

                {speechSupported && (
                  <button
                    type="button"
                    onClick={handleSpeakActive}
                    className={`h-10 px-4 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                      isSpeaking
                        ? 'bg-sky-500/15 border-sky-400/60 text-sky-300'
                        : 'bg-[#0B1120] border-slate-800 hover:border-sky-500/50 text-slate-200'
                    }`}
                  >
                    {isSpeaking ? (
                      <VolumeX className="w-4 h-4" />
                    ) : (
                      <Volume2 className="w-4 h-4 text-sky-400" />
                    )}
                    <span>{isSpeaking ? copy.stopSpeakBtn : copy.speakBtn}</span>
                  </button>
                )}
              </div>

              {/* Recall Rating Bar */}
              <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-5 space-y-3">
                <p className="text-xs font-medium text-slate-400">{copy.ratePrompt}</p>
                <div className="grid grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => rateActiveCard('hard')}
                    className={`h-11 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                      activeMastery === 'hard'
                        ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                        : 'bg-[#070B14] border-slate-800 hover:border-rose-500/50 text-rose-300'
                    }`}
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{copy.rateHard}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => rateActiveCard('review')}
                    className={`h-11 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                      activeMastery === 'review'
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-[#070B14] border-slate-800 hover:border-amber-500/50 text-amber-300'
                    }`}
                  >
                    <Clock className="w-4 h-4 shrink-0" />
                    <span>{copy.rateReview}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => rateActiveCard('mastered')}
                    className={`h-11 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                      activeMastery === 'mastered'
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                        : 'bg-[#070B14] border-slate-800 hover:border-emerald-500/50 text-emerald-300'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{copy.rateMastered}</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 pt-1">{copy.shortcutsHint}</p>
              </div>
            </>
          ) : (
            /* Browse All Cards Grid */
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {filteredCards.map((card, idx) => {
                const level = getMastery(card.id);
                return (
                  <div
                    key={card.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setCurrentIndex(idx);
                      setIsFlipped(false);
                      setViewMode('study');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setCurrentIndex(idx);
                        setIsFlipped(false);
                        setViewMode('study');
                      }
                    }}
                    className="p-5 rounded-2xl bg-[#0B1120] border border-slate-800 hover:border-sky-500/50 transition-colors cursor-pointer flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                        <span>{getCategoryLabel(card.category)}</span>
                        <div className="flex items-center gap-2">
                          {renderMasteryMeta(level)}
                          {card.isCustom && (
                            <button
                              type="button"
                              aria-label={copy.deleteCardAria}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteCustomCard(card.id);
                              }}
                              className="p-1 rounded-lg text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <h4 dir="auto" className="text-sm font-bold text-slate-100 leading-snug">
                        {card.front}
                      </h4>
                      <p
                        dir="auto"
                        className="text-xs text-slate-400 leading-relaxed line-clamp-3 whitespace-pre-line"
                      >
                        {card.back}
                      </p>
                    </div>
                    <div className="pt-2 border-t border-slate-800/80 text-[11px] font-medium text-sky-400">
                      {copy.openInStudy}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Control & Concept Deck */}
        <aside className="lg:col-span-4 bg-[#0B1120] border border-slate-800 rounded-2xl p-6 space-y-6">
          {/* Mastery Summary */}
          <div className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h3 className="text-sm font-bold text-slate-100">{copy.progressTitle}</h3>
              <span className="font-mono-tabular text-lg font-bold text-sky-400">
                {stats.pct}%
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-transform duration-300 rtl:origin-right ltr:origin-left"
                style={{ transform: `scaleX(${stats.pct / 100})` }}
              />
            </div>
            <dl className="grid grid-cols-2 gap-3 pt-1 text-xs">
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <dt className="inline-flex items-center gap-1.5 text-slate-400">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{copy.masteredWord}</span>
                </dt>
                <dd className="font-mono-tabular font-semibold text-slate-100">
                  {stats.mastered}
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <dt className="inline-flex items-center gap-1.5 text-slate-400">
                  <Clock className="w-3.5 h-3.5 text-amber-400" />
                  <span>{copy.reviewWord}</span>
                </dt>
                <dd className="font-mono-tabular font-semibold text-slate-100">
                  {stats.review}
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <dt className="inline-flex items-center gap-1.5 text-slate-400">
                  <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
                  <span>{copy.hardWord}</span>
                </dt>
                <dd className="font-mono-tabular font-semibold text-slate-100">
                  {stats.hard}
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <dt className="text-slate-400">{copy.newWord}</dt>
                <dd className="font-mono-tabular font-semibold text-slate-100">
                  {stats.fresh}
                </dd>
              </div>
            </dl>
          </div>

          {/* Deck Category Filter */}
          <div className="space-y-2.5 border-t border-slate-800/80 pt-5">
            <p className="text-xs font-semibold text-slate-300">{copy.categoryLabel}</p>
            <div className="flex flex-wrap gap-1.5">
              {categoryButtons.map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  aria-pressed={categoryFilter === btn.id}
                  onClick={() => {
                    setCategoryFilter(btn.id);
                    setCurrentIndex(0);
                    setIsFlipped(false);
                  }}
                  className={`h-9 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    categoryFilter === btn.id
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'bg-[#070B14] border border-slate-800 text-slate-300 hover:border-sky-500/40'
                  }`}
                >
                  <span>{btn.label}</span>
                  <span
                    className={`font-mono-tabular text-[11px] ${
                      categoryFilter === btn.id ? 'text-slate-900/80' : 'text-slate-500'
                    }`}
                  >
                    {btn.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Recall Status Filter */}
          <div className="space-y-2.5 border-t border-slate-800/80 pt-5">
            <p className="text-xs font-semibold text-slate-300">{copy.statusFilterLabel}</p>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#070B14] border border-slate-800">
              {(
                [
                  { id: 'all', label: copy.stateAll },
                  { id: 'unmastered', label: copy.stateUnmastered },
                  { id: 'hard', label: copy.stateHard },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={stateFilter === opt.id}
                  onClick={() => {
                    setStateFilter(opt.id);
                    setCurrentIndex(0);
                    setIsFlipped(false);
                  }}
                  className={`h-9 px-2 rounded-lg text-[11px] font-medium transition-colors cursor-pointer truncate ${
                    stateFilter === opt.id
                      ? 'bg-slate-800 text-slate-50 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Utility Actions */}
          <div className="flex items-center gap-2 border-t border-slate-800/80 pt-5">
            <button
              type="button"
              onClick={handleShuffle}
              disabled={filteredCards.length < 2}
              className="flex-1 h-10 px-3 rounded-xl bg-[#070B14] border border-slate-800 hover:border-sky-500/50 disabled:opacity-50 text-xs font-medium text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Shuffle className="w-3.5 h-3.5 text-sky-400" />
              <span>{copy.shuffleBtn}</span>
            </button>
            <button
              type="button"
              onClick={handleResetMastery}
              className="flex-1 h-10 px-3 rounded-xl bg-[#070B14] border border-slate-800 hover:border-slate-700 text-xs font-medium text-slate-300 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
              <span>{copy.resetBtn}</span>
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};
