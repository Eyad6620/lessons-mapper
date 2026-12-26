import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Network,
  CheckSquare,
  Youtube,
  Sparkles,
  PlusCircle,
  Clock,
  Trash2,
  AlertCircle,
  FileDown,
  Loader2,
  LogIn,
  LogOut,
  User as UserIcon,
  Gamepad2,
  Languages,
  Layers,
} from 'lucide-react';
import { onAuthStateChanged, sendEmailVerification, signOut, type User } from 'firebase/auth';
import { auth } from './firebase';
import {
  deleteUserLessonFromFirestore,
  loadUserLessonsFromFirestore,
  resolveAccountName,
  saveUserLessonToFirestore,
  syncUserProfileToFirestore,
  updateUserLessonInFirestore,
} from './services/userLessonsService';
import { AuthModal } from './components/AuthModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { LessonsMapperLogo } from './components/LessonsMapperLogo';
import { LessonInputForm, type LessonRequestPayload } from './components/LessonInputForm';
import { LessonSummaryView } from './components/LessonSummaryView';
import { MindMapCanvas } from './components/MindMapCanvas';
import { QuizView } from './components/QuizView';
import { VideosAndSourcesView } from './components/VideosAndSourcesView';
import { GeminiAssistantPanel } from './components/GeminiAssistantPanel';
import { GamesHub } from './components/GamesHub';
import { FlashcardsView, getFlashcardsCopy } from './components/FlashcardsView';
import heroFuturisticStudy from './assets/images/hero_futuristic_study_1797010759411.jpg';
import {
  isGamesEligibleStage,
  type EducationStage,
  type LessonPackage,
  type QuizQuestion,
  type YouTubeVideoItem,
} from './types/lesson';
import type { LayoutMode, NodeShape } from './utils/mindMapLayout';
import { exportFullLessonPdf } from './utils/pdfExport';
import { parseApiJson } from './utils/apiResponse';
import {
  getLessonLanguageLabel,
  getUiText,
  LESSON_LANGUAGES,
  translateStageLabel,
  translateTermLabel,
  UI_LANGUAGE_META,
  UI_LANGUAGE_STORAGE_KEY,
  type UiLanguage,
} from './utils/i18n';

type WorkspaceTab = 'summary' | 'mindmap' | 'flashcards' | 'quiz' | 'videos';

const STORAGE_KEY = 'lessons_mapper_saved_v1';

export default function App() {
  const [uiLang, setUiLang] = useState<UiLanguage>(() => {
    try {
      const saved = localStorage.getItem(UI_LANGUAGE_STORAGE_KEY);
      if (saved && saved in UI_LANGUAGE_META) {
        return saved as UiLanguage;
      }
    } catch {
      // Ignore storage access errors
    }
    return 'ar';
  });
  const t = getUiText(uiLang);
  const flashcardsLabel = getFlashcardsCopy(uiLang).navLabel;

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authRefreshTick, setAuthRefreshTick] = useState<number>(0);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [avatarFailed, setAvatarFailed] = useState<boolean>(false);
  const [verificationBusy, setVerificationBusy] = useState<boolean>(false);
  const [verificationSent, setVerificationSent] = useState<boolean>(false);

  const [savedLessons, setSavedLessons] = useState<LessonPackage[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as LessonPackage[]) : [];
    } catch {
      return [];
    }
  });

  const [activeLesson, setActiveLesson] = useState<LessonPackage | null>(null);
  const [selectedStage, setSelectedStage] = useState<EducationStage>('المرحلة الثانوية');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('summary');
  const [isGamesOpen, setIsGamesOpen] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isTranslatingLesson, setIsTranslatingLesson] = useState<boolean>(false);
  const [translateTargetLang, setTranslateTargetLang] = useState<string>('English');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isAssistantOpen, setIsAssistantOpen] = useState<boolean>(false);
  const [heroImageFailed, setHeroImageFailed] = useState<boolean>(false);
  const [isExportingFullPdf, setIsExportingFullPdf] = useState<boolean>(false);
  const [mindMapConfig, setMindMapConfig] = useState<{
    layoutMode: LayoutMode;
    nodeShape: NodeShape;
    showInlineSummary: boolean;
  }>({
    layoutMode: 'horizontal',
    nodeShape: 'rounded',
    showInlineSummary: false,
  });

  useEffect(() => {
    try {
      localStorage.setItem(UI_LANGUAGE_STORAGE_KEY, uiLang);
    } catch {
      // Ignore storage quota errors
    }
    const meta = UI_LANGUAGE_META[uiLang];
    document.documentElement.dir = meta.dir;
    document.documentElement.lang = meta.code;
  }, [uiLang]);

  useEffect(() => {
    if (!activeLesson) return;
    const currentLang = activeLesson.language || 'العربية';
    const preferred = UI_LANGUAGE_META[uiLang].defaultLessonLang;
    if (preferred !== currentLang) {
      setTranslateTargetLang(preferred);
    } else {
      const fallback = LESSON_LANGUAGES.find((l) => l.value !== currentLang)?.value ?? 'English';
      setTranslateTargetLang(fallback);
    }
  }, [activeLesson?.id, activeLesson?.language, uiLang]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      if (user) {
        setIsAuthModalOpen(false);
      }
      setAvatarFailed(false);
      setVerificationSent(false);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady) return;
    const uid = currentUser?.uid;
    const storageKey = uid ? `${STORAGE_KEY}_${uid}` : STORAGE_KEY;

    let cancelled = false;

    const loadLessons = async () => {
      let localList: LessonPackage[] = [];
      try {
        const raw = localStorage.getItem(storageKey);
        localList = raw ? (JSON.parse(raw) as LessonPackage[]) : [];
      } catch {
        localList = [];
      }

      if (currentUser && currentUser.emailVerified) {
        try {
          await syncUserProfileToFirestore(currentUser);
          const cloudLessons = await loadUserLessonsFromFirestore(currentUser.uid);
          if (!cancelled) {
            const merged = [...cloudLessons];
            for (const loc of localList) {
              if (!merged.some((item) => item.id === loc.id)) {
                merged.push(loc);
              }
            }
            setSavedLessons(merged.slice(0, 20));
          }
          return;
        } catch (err) {
          console.error('Failed loading Firestore lessons:', err);
        }
      }

      if (!cancelled) {
        setSavedLessons(localList);
      }
    };

    void loadLessons();
    return () => {
      cancelled = true;
    };
  }, [authReady, currentUser, authRefreshTick]);

  useEffect(() => {
    const storageKey = currentUser?.uid ? `${STORAGE_KEY}_${currentUser.uid}` : STORAGE_KEY;
    try {
      localStorage.setItem(storageKey, JSON.stringify(savedLessons.slice(0, 12)));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedLessons, currentUser?.uid]);

  const handleGenerateLesson = async (payload: LessonRequestPayload) => {
    setIsGenerating(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/lessons/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const generated = await parseApiJson<LessonPackage>(
        res,
        'تعذر إنشاء ملخص الدرس. يرجى المحاولة مجدداً.'
      );
      setActiveLesson(generated);
      setSelectedStage(generated.stage);
      setSavedLessons((prev) => [generated, ...prev.filter((l) => l.id !== generated.id)]);
      setActiveTab('summary');
      if (currentUser && currentUser.emailVerified) {
        saveUserLessonToFirestore(currentUser, generated).catch((err) => {
          console.error('Could not sync generated lesson to Firestore:', err);
        });
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'حدث خطأ غير متوقع أثناء الاتصال بالخادم.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDeleteSaved = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSavedLessons((prev) => prev.filter((item) => item.id !== id));
    if (activeLesson?.id === id) {
      setActiveLesson(null);
    }
    if (currentUser && currentUser.emailVerified) {
      deleteUserLessonFromFirestore(currentUser, id).catch((err) => {
        console.error('Could not delete lesson from Firestore:', err);
      });
    }
  };

  const handleAddVideo = (video: YouTubeVideoItem) => {
    if (!activeLesson) return;
    const updatedLesson: LessonPackage = {
      ...activeLesson,
      videos: [...activeLesson.videos, video],
    };
    setActiveLesson(updatedLesson);
    setSavedLessons((list) =>
      list.map((item) => (item.id === updatedLesson.id ? updatedLesson : item))
    );
    if (currentUser && currentUser.emailVerified) {
      updateUserLessonInFirestore(
        currentUser,
        updatedLesson.id,
        { videos: updatedLesson.videos },
        updatedLesson
      ).catch((err) => {
        console.error('Could not sync added video to Firestore:', err);
      });
    }
  };

  const handleUpdateQuiz = (newQuiz: QuizQuestion[]) => {
    if (!activeLesson) return;
    const updatedLesson: LessonPackage = {
      ...activeLesson,
      quiz: newQuiz,
    };
    setActiveLesson(updatedLesson);
    setSavedLessons((list) =>
      list.map((item) => (item.id === updatedLesson.id ? updatedLesson : item))
    );
    if (currentUser && currentUser.emailVerified) {
      updateUserLessonInFirestore(
        currentUser,
        updatedLesson.id,
        { quiz: updatedLesson.quiz },
        updatedLesson
      ).catch((err) => {
        console.error('Could not sync quiz to Firestore:', err);
      });
    }
  };

  const handleTranslateActiveLesson = async () => {
    if (!activeLesson || isTranslatingLesson || !translateTargetLang.trim()) return;
    setIsTranslatingLesson(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/lessons/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lesson: activeLesson,
          targetLanguage: translateTargetLang,
        }),
      });
      const translated = await parseApiJson<LessonPackage>(
        res,
        'تعذر ترجمة الدرس. يرجى المحاولة مجدداً.'
      );
      setActiveLesson(translated);
      setSavedLessons((prev) => [translated, ...prev.filter((l) => l.id !== translated.id)]);
      if (currentUser && currentUser.emailVerified) {
        saveUserLessonToFirestore(currentUser, translated).catch((err) => {
          console.error('Could not sync translated lesson to Firestore:', err);
        });
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'حدث خطأ غير متوقع أثناء ترجمة الدرس.'
      );
    } finally {
      setIsTranslatingLesson(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      console.error('Sign out error:', err);
    }
  };

  const handleResendOrRefreshVerification = async () => {
    if (!currentUser || verificationBusy) return;
    setVerificationBusy(true);
    try {
      if (verificationSent) {
        await currentUser.reload();
        if (auth.currentUser?.emailVerified) {
          setCurrentUser(auth.currentUser);
          setAuthRefreshTick((t) => t + 1);
          setVerificationSent(false);
        }
      } else {
        await sendEmailVerification(currentUser);
        setVerificationSent(true);
      }
    } catch (err) {
      console.error('Verification action error:', err);
    } finally {
      setVerificationBusy(false);
    }
  };

  const navigateTab = (tab: WorkspaceTab) => {
    setIsGamesOpen(false);
    if (!activeLesson && savedLessons.length > 0) {
      setActiveLesson(savedLessons[0]);
    }
    setActiveTab(tab);
  };

  const currentStage: EducationStage = activeLesson ? activeLesson.stage : selectedStage;
  const showInteractiveGames = isGamesEligibleStage(currentStage);

  useEffect(() => {
    if (!showInteractiveGames && isGamesOpen) {
      setIsGamesOpen(false);
    }
  }, [showInteractiveGames, isGamesOpen]);

  const accountName = resolveAccountName(currentUser);

  return (
    <div className="min-h-screen bg-[#060913] text-slate-100 flex flex-col">
      {/* Top-of-screen Greeting Bar */}
      {currentUser && (
        <div className="bg-[#091124] border-b border-sky-500/20">
          <div className="max-w-[1440px] mx-auto px-6 h-10 flex items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              {currentUser.photoURL && !avatarFailed ? (
                <img
                  src={currentUser.photoURL}
                  alt={accountName}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="w-6 h-6 rounded-full object-cover border border-sky-400/40 shrink-0"
                />
              ) : (
                <div className="w-6 h-6 rounded-full bg-sky-500/20 border border-sky-400/40 text-sky-300 flex items-center justify-center shrink-0">
                  <UserIcon className="w-3.5 h-3.5" />
                </div>
              )}
              <p className="font-semibold text-slate-100 truncate">
                {t.welcomePrefix} <span className="text-sky-300">{accountName}</span>
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {!currentUser.emailVerified && currentUser.email && (
                <button
                  type="button"
                  onClick={handleResendOrRefreshVerification}
                  disabled={verificationBusy}
                  className="text-[11px] text-amber-300 hover:text-amber-200 underline underline-offset-4 cursor-pointer whitespace-nowrap"
                >
                  {verificationSent ? t.verificationSentRefresh : t.verifyEmailToSync}
                </button>
              )}
              <button
                type="button"
                onClick={handleSignOut}
                className="text-[11px] text-slate-400 hover:text-rose-300 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t.signOut}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-[#060913]/90 backdrop-blur-md border-b border-slate-800/80">
        <div className="max-w-[1440px] mx-auto px-6 h-[84px] flex items-center justify-between gap-6">
          {/* Zone 1: Brand Book/Pen Logo with embedded Lessons Mapper text */}
          <button
            type="button"
            onClick={() => {
              setIsGamesOpen(false);
              setActiveLesson(null);
              setErrorMsg(null);
            }}
            aria-label="Lessons Mapper"
            className="cursor-pointer focus:outline-none whitespace-nowrap shrink-0"
          >
            <LessonsMapperLogo />
          </button>

          {/* Zone 2: Concise Single-Line Navigation Links */}
          <nav className="hidden lg:flex items-center gap-5 xl:gap-6 text-sm font-medium text-slate-300">
            <button
              type="button"
              onClick={() => navigateTab('summary')}
              className={`hover:text-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
                !isGamesOpen && activeLesson && activeTab === 'summary'
                  ? 'text-sky-400 border-b border-sky-400'
                  : ''
              }`}
            >
              {t.navSummary}
            </button>
            <button
              type="button"
              onClick={() => navigateTab('mindmap')}
              className={`hover:text-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
                !isGamesOpen && activeLesson && activeTab === 'mindmap'
                  ? 'text-sky-400 border-b border-sky-400'
                  : ''
              }`}
            >
              {t.navMindMap}
            </button>
            <button
              type="button"
              onClick={() => navigateTab('flashcards')}
              className={`hover:text-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
                !isGamesOpen && activeLesson && activeTab === 'flashcards'
                  ? 'text-sky-400 border-b border-sky-400'
                  : ''
              }`}
            >
              {flashcardsLabel}
            </button>
            <button
              type="button"
              onClick={() => navigateTab('quiz')}
              className={`hover:text-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
                !isGamesOpen && activeLesson && activeTab === 'quiz'
                  ? 'text-sky-400 border-b border-sky-400'
                  : ''
              }`}
            >
              {t.navQuiz}
            </button>
            <button
              type="button"
              onClick={() => navigateTab('videos')}
              className={`hover:text-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
                !isGamesOpen && activeLesson && activeTab === 'videos'
                  ? 'text-sky-400 border-b border-sky-400'
                  : ''
              }`}
            >
              {t.navVideos}
            </button>
            {showInteractiveGames && (
              <button
                type="button"
                onClick={() => setIsGamesOpen(true)}
                className={`hover:text-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
                  isGamesOpen ? 'text-sky-400 border-b border-sky-400' : ''
                }`}
              >
                {t.navGames}
              </button>
            )}
          </nav>

          {/* Zone 3: Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="h-10 px-2.5 rounded-xl bg-[#0B1120] border border-slate-700 hover:border-sky-400/70 inline-flex items-center gap-1.5 text-slate-200 transition-colors shrink-0">
              <Languages className="w-4 h-4 text-sky-400 shrink-0" />
              <select
                value={uiLang}
                onChange={(e) => setUiLang(e.target.value as UiLanguage)}
                aria-label={t.uiLanguageLabel}
                className="bg-transparent text-xs font-semibold text-slate-100 focus:outline-none cursor-pointer"
              >
                {Object.values(UI_LANGUAGE_META).map((meta) => (
                  <option
                    key={meta.code}
                    value={meta.code}
                    className="bg-[#0B1120] text-slate-100"
                  >
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>

            {authReady && !currentUser && (
              <button
                type="button"
                onClick={() => setIsAuthModalOpen(true)}
                className="h-10 px-4 rounded-xl bg-[#0B1120] border border-slate-700 hover:border-sky-400/70 text-slate-100 font-semibold text-xs inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogIn className="w-4 h-4 text-sky-400 shrink-0" />
                <span>{t.signIn}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsAssistantOpen((prev) => !prev)}
              className="h-10 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">{t.geminiAssistant}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-8 space-y-8">
        {errorMsg && (
          <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-500/40 flex items-center gap-3 text-sm text-rose-200">
            <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {isGamesOpen && showInteractiveGames ? (
          <GamesHub
            activeLesson={activeLesson}
            savedLessons={savedLessons}
            onSelectLesson={(lesson) => setActiveLesson(lesson)}
            onBackToLessons={() => setIsGamesOpen(false)}
            onCreateNewLesson={() => {
              setIsGamesOpen(false);
              setActiveLesson(null);
            }}
          />
        ) : !activeLesson ? (
          /* Creation / Landing Workspace */
          <div className="space-y-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-6 flex flex-col">
                <LessonInputForm
                  onGenerate={handleGenerateLesson}
                  isLoading={isGenerating}
                  stage={selectedStage}
                  onStageChange={setSelectedStage}
                  uiLang={uiLang}
                />
              </div>

              <div className="lg:col-span-6 bg-[#0B1120] border border-slate-800 rounded-2xl overflow-hidden flex flex-col">
                <div className="relative flex-1 min-h-[280px] lg:min-h-[360px] bg-slate-900">
                  {!heroImageFailed ? (
                    <img
                      src={heroFuturisticStudy}
                      alt="Lessons Mapper"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImageFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-[#0B152B] via-[#070B14] to-[#0D1F3C] flex items-center justify-center p-8">
                      <LessonsMapperLogo />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#060913] via-[#060913]/45 to-transparent" />
                  <div className="absolute bottom-0 inset-x-0 p-6 md:p-8 space-y-2">
                    <span className="text-xs font-medium text-sky-400">
                      {t.heroBadge}
                    </span>
                    <h2
                      className="text-xl md:text-2xl font-bold text-slate-50 leading-snug"
                      style={{ textWrap: 'balance' }}
                    >
                      {t.heroHeadline}
                    </h2>
                  </div>
                </div>

                <div className="p-6 grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-slate-800 bg-[#0B1120]">
                  <div className="space-y-1">
                    <BookOpen className="w-4 h-4 text-sky-400" />
                    <p className="text-xs font-semibold text-slate-100">{t.featSummary}</p>
                    <p className="text-[11px] text-slate-400">{t.featSummarySub}</p>
                  </div>
                  <div className="space-y-1">
                    <Network className="w-4 h-4 text-sky-400" />
                    <p className="text-xs font-semibold text-slate-100">{t.featMindMap}</p>
                    <p className="text-[11px] text-slate-400">{t.featMindMapSub}</p>
                  </div>
                  <div className="space-y-1">
                    <Youtube className="w-4 h-4 text-sky-400" />
                    <p className="text-xs font-semibold text-slate-100">{t.featVideos}</p>
                    <p className="text-[11px] text-slate-400">{t.featVideosSub}</p>
                  </div>
                  <div className="space-y-1">
                    <CheckSquare className="w-4 h-4 text-sky-400" />
                    <p className="text-xs font-semibold text-slate-100">{t.featQuiz}</p>
                    <p className="text-[11px] text-slate-400">{t.featQuizSub}</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Interactive Games Arcade Strip (Primary & Preparatory Only) */}
            {showInteractiveGames && (
              <section className="bg-[#0B1120] border border-slate-800 rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start sm:items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-sky-500/15 border border-sky-400/35 text-sky-400 flex items-center justify-center shrink-0">
                    <Gamepad2 className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-base md:text-lg font-bold text-slate-50">
                      {t.gamesStripTitle}
                    </h2>
                    <p className="text-xs text-slate-400">
                      {t.gamesStripSubtitle}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setIsGamesOpen(true)}
                  className="h-10 px-5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Gamepad2 className="w-4 h-4" />
                  <span>{t.openGamesNow}</span>
                </button>
              </section>
            )}

            {/* Saved Lessons History */}
            {savedLessons.length > 0 && (
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                    <Clock className="w-4 h-4 text-sky-400" />
                    <span>{t.savedLessonsTitle} ({savedLessons.length})</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {savedLessons.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => {
                        setActiveLesson(item);
                        setActiveTab('summary');
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          setActiveLesson(item);
                          setActiveTab('summary');
                        }
                      }}
                      className="p-5 rounded-2xl bg-[#0B1120] border border-slate-800 hover:border-sky-500/50 transition-colors cursor-pointer flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                          <span className="truncate">
                            {item.language ? `${getLessonLanguageLabel(item.language, uiLang)} · ` : ''}
                            {item.country ? `${item.country} · ` : ''}
                            {translateStageLabel(item.stage, uiLang)} · {item.grade} · {translateTermLabel(item.term, uiLang)}
                          </span>
                          <button
                            type="button"
                            aria-label={t.deleteLessonAria}
                            onClick={(e) => handleDeleteSaved(item.id, e)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-950/30 transition-colors shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <h3 className="text-base font-bold text-slate-100 line-clamp-1" dir="auto">
                          {item.title}
                        </h3>
                        <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed" dir="auto">
                          {item.overview}
                        </p>
                      </div>

                      <div className="text-xs text-sky-400 font-medium flex items-center gap-2 pt-2 border-t border-slate-800/80">
                        <span dir="auto">{item.subject}</span>
                        <span aria-hidden="true" className="text-slate-600">·</span>
                        <span>{item.videos.length} {t.videosCountLabel}</span>
                        <span aria-hidden="true" className="text-slate-600">·</span>
                        <span>{item.quiz.length} {t.questionsCountLabel}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        ) : (
          /* Active Lesson Study Workspace */
          <div className="space-y-6">
            {/* Lesson Context Toolbar */}
            <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="text-sky-400 font-medium" dir="auto">{activeLesson.subject}</span>
                  {activeLesson.language && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{getLessonLanguageLabel(activeLesson.language, uiLang)}</span>
                    </>
                  )}
                  {activeLesson.country && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span dir="auto">{activeLesson.country}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>{translateStageLabel(activeLesson.stage, uiLang)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeLesson.grade}</span>
                  <span aria-hidden="true">·</span>
                  <span>{translateTermLabel(activeLesson.term, uiLang)}</span>
                </div>
                <h1 className="text-xl md:text-2xl font-bold text-slate-50" dir="auto">
                  {activeLesson.title}
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Workspace Segmented Controls */}
                <div className="flex items-center gap-1 p-1 rounded-xl bg-[#070B14] border border-slate-800 overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => setActiveTab('summary')}
                    className={`h-9 px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      activeTab === 'summary'
                        ? 'bg-sky-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-slate-100'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>{t.navSummary}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('mindmap')}
                    className={`h-9 px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      activeTab === 'mindmap'
                        ? 'bg-sky-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-slate-100'
                    }`}
                  >
                    <Network className="w-3.5 h-3.5" />
                    <span>{t.navMindMap}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('flashcards')}
                    className={`h-9 px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      activeTab === 'flashcards'
                        ? 'bg-sky-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-slate-100'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>{flashcardsLabel}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('quiz')}
                    className={`h-9 px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      activeTab === 'quiz'
                        ? 'bg-sky-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-slate-100'
                    }`}
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                    <span>{t.navQuiz} ({activeLesson.quiz.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('videos')}
                    className={`h-9 px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      activeTab === 'videos'
                        ? 'bg-sky-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-slate-100'
                    }`}
                  >
                    <Youtube className="w-3.5 h-3.5" />
                    <span>{t.navVideos} ({activeLesson.videos.length})</span>
                  </button>
                </div>

                {/* Translate Active Lesson Control */}
                <div className="h-10 rounded-xl bg-[#070B14] border border-slate-800 inline-flex items-center overflow-hidden shrink-0">
                  <select
                    value={translateTargetLang}
                    onChange={(e) => setTranslateTargetLang(e.target.value)}
                    disabled={isTranslatingLesson}
                    aria-label={t.translateLessonLabel}
                    className="h-full px-2.5 bg-transparent text-xs text-slate-200 focus:outline-none cursor-pointer"
                  >
                    {LESSON_LANGUAGES.map((opt) => (
                      <option key={opt.value} value={opt.value} className="bg-[#0B1120] text-slate-100">
                        {getLessonLanguageLabel(opt.value, uiLang)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleTranslateActiveLesson}
                    disabled={isTranslatingLesson}
                    className="h-full px-3 border-s border-slate-800 bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-60 text-xs font-semibold text-sky-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {isTranslatingLesson ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Languages className="w-3.5 h-3.5" />
                    )}
                    <span>{isTranslatingLesson ? t.translatingLesson : t.translateLessonLabel}</span>
                  </button>
                </div>

                <button
                  type="button"
                  disabled={isExportingFullPdf}
                  onClick={async () => {
                    if (isExportingFullPdf) return;
                    setIsExportingFullPdf(true);
                    try {
                      await exportFullLessonPdf(activeLesson, mindMapConfig);
                    } finally {
                      setIsExportingFullPdf(false);
                    }
                  }}
                  className="h-10 px-3.5 rounded-xl bg-[#070B14] border border-sky-500/40 hover:border-sky-400 text-xs font-medium text-sky-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isExportingFullPdf ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileDown className="w-4 h-4" />
                  )}
                  <span>{isExportingFullPdf ? t.exportingPdf : t.fullPdf}</span>
                </button>

                {showInteractiveGames && (
                  <button
                    type="button"
                    onClick={() => setIsGamesOpen(true)}
                    className="h-10 px-3.5 rounded-xl bg-[#070B14] border border-sky-500/40 hover:border-sky-400 text-xs font-medium text-sky-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Gamepad2 className="w-4 h-4" />
                    <span>{t.lessonGamesBtn}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setActiveLesson(null);
                    setErrorMsg(null);
                  }}
                  className="h-10 px-3.5 rounded-xl bg-[#070B14] border border-slate-800 hover:border-sky-500/50 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <PlusCircle className="w-4 h-4 text-sky-400" />
                  <span>{t.newLessonBtn}</span>
                </button>
              </div>
            </div>

            {/* Active Workspace View */}
            {activeTab === 'summary' && (
              <LessonSummaryView key={activeLesson.id} lesson={activeLesson} uiLang={uiLang} />
            )}
            {activeTab === 'mindmap' && (
              <MindMapCanvas
                key={activeLesson.id}
                mindMap={activeLesson.mindMap}
                lessonTitle={activeLesson.title}
                layoutMode={mindMapConfig.layoutMode}
                nodeShape={mindMapConfig.nodeShape}
                showInlineSummary={mindMapConfig.showInlineSummary}
                onConfigChange={setMindMapConfig}
                uiLang={uiLang}
              />
            )}
            {activeTab === 'flashcards' && (
              <FlashcardsView key={activeLesson.id} lesson={activeLesson} uiLang={uiLang} />
            )}
            {activeTab === 'quiz' && (
              <QuizView
                key={activeLesson.id}
                lesson={activeLesson}
                onUpdateQuiz={handleUpdateQuiz}
                uiLang={uiLang}
              />
            )}
            {activeTab === 'videos' && (
              <VideosAndSourcesView
                key={activeLesson.id}
                lesson={activeLesson}
                videos={activeLesson.videos}
                googleSources={activeLesson.googleSources}
                onAddVideo={handleAddVideo}
                uiLang={uiLang}
              />
            )}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800/80 py-5 px-6">
        <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>{t.footerTagline}</span>
          <div className="flex items-center gap-3 flex-wrap justify-center">
            {showInteractiveGames && (
              <button
                type="button"
                onClick={() => {
                  setIsGamesOpen(true);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="text-slate-300 hover:text-sky-300 underline underline-offset-4 cursor-pointer"
              >
                {t.navGames}
              </button>
            )}
            <a
              href={typeof window !== 'undefined' ? window.location.origin : '/'}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sky-400 hover:text-sky-300 underline underline-offset-4"
            >
              {t.directSiteLink}
            </a>
          </div>
        </div>
      </footer>

      {/* Offline Connectivity Banner */}
      <OfflineIndicator />

      {/* Gemini Smart Assistant Slide-over Drawer */}
      <GeminiAssistantPanel
        lesson={activeLesson}
        isOpen={isAssistantOpen}
        onClose={() => setIsAssistantOpen(false)}
        uiLang={uiLang}
      />

      {/* Email / Google / Facebook Authentication Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onAuthSuccess={() => {
          setCurrentUser(auth.currentUser);
          setAuthRefreshTick((t) => t + 1);
        }}
      />
    </div>
  );
}
