import React, { useCallback, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Brain,
  Building2,
  CircleDot,
  Compass,
  Crosshair,
  Disc3,
  Flag,
  Grid2X2,
  KeyRound,
  Layers,
  PlusCircle,
  Shield,
  Ship,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { isGamesEligibleStage, type LessonPackage } from '../types/lesson';
import { buildLessonQuestionBank } from '../utils/lessonQuestionBank';
import { gameAudio } from '../utils/gameAudio';
import { loadGameStats, type GameId, type GameStatsMap } from '../utils/gameStats';
import { TicTacToeGame } from './games/TicTacToeGame';
import { ConnectFourGame } from './games/ConnectFourGame';
import { MemoryMatchGame } from './games/MemoryMatchGame';
import { SpeedQuizGame } from './games/SpeedQuizGame';
import { MarioQuizGame } from './games/MarioQuizGame';
import { TargetHuntGame } from './games/TargetHuntGame';
import { SpinWheelGame } from './games/SpinWheelGame';
import { TreasureMazeGame } from './games/TreasureMazeGame';
import { StackTowerGame } from './games/StackTowerGame';
import { PenaltyKickGame } from './games/PenaltyKickGame';
import { BattleshipQuizGame } from './games/BattleshipQuizGame';
import { SafeCrackerGame } from './games/SafeCrackerGame';
import { TugOfWarGame } from './games/TugOfWarGame';
import { SpaceDefenseGame } from './games/SpaceDefenseGame';
import { CardBattleGame } from './games/CardBattleGame';

interface GamesHubProps {
  activeLesson: LessonPackage | null;
  savedLessons: LessonPackage[];
  onSelectLesson: (lesson: LessonPackage) => void;
  onBackToLessons: () => void;
  onCreateNewLesson: () => void;
}

interface GameCatalogItem {
  id: GameId;
  title: string;
  subtitle: string;
  modeLabel: string;
  Icon: React.FC<{ className?: string }>;
  statText: (stats: GameStatsMap) => string;
}

const GAMES_CATALOG: GameCatalogItem[] = [
  {
    id: 'xo',
    title: 'إكس أو (XO)',
    subtitle: '3×3 أو 4×4 ضد الذكاء الاصطناعي أو لاعبين مع أسئلة بعد كل دور',
    modeLabel: 'ذكاء · لاعبان',
    Icon: Grid2X2,
    statText: (s) => `انتصاراتك: ${s.xoWins}`,
  },
  {
    id: 'connect4',
    title: 'أربعة على التوالي',
    subtitle: 'اسبق الخصم بتوصيل 4 أقراص مع جولة أسئلة للطرفين بعد كل دور',
    modeLabel: 'ذكاء · لاعبان',
    Icon: CircleDot,
    statText: (s) => `انتصاراتك: ${s.connect4Wins}`,
  },
  {
    id: 'memory',
    title: 'تحدي الذاكرة',
    subtitle: '8 بطاقات من الدرس: طابق السؤال بالإجابة مع أسئلة للطرفين بعد كل دور',
    modeLabel: 'سؤال وإجابة · 8 بطاقات',
    Icon: Brain,
    statText: (s) => `انتصاراتك: ${s.memoryWins}`,
  },
  {
    id: 'speedquiz',
    title: 'الاختبار السريع',
    subtitle: '10 أسئلة من الدرس بمهلة 5 ثوانٍ فقط للإجابة عن كل سؤال',
    modeLabel: 'سرعة · 5 ثوانٍ للسؤال',
    Icon: Zap,
    statText: (s) => `أفضل: ${s.speedQuizBestScore}/10`,
  },
  {
    id: 'mario',
    title: 'مغامرة ماريو التعليمية',
    subtitle: 'يتحرك ماريو مع كل إجابة صحيحة ويقفز فوق العقبات للوصول للقلعة',
    modeLabel: 'مغامرة · قفز العقبات',
    Icon: Flag,
    statText: (s) => `انتصاراتك: ${s.marioWins}`,
  },
  {
    id: 'whack',
    title: 'اصطياد الإجابة',
    subtitle: 'اقنص بوابة الإجابة الصحيحة قبل اختفائها واجمع نجوم المكافأة',
    modeLabel: 'ذكاء · لاعبان · رد فعل',
    Icon: Crosshair,
    statText: (s) => `أفضل: ${s.whackBestScore} · فوز: ${s.whackWins}`,
  },
  {
    id: 'wheel',
    title: 'عجلة الحظ التعليمية',
    subtitle: 'أدر العجلة واكسب النقاط أو مضاعفة الرصيد عند الإجابة الصحيحة',
    modeLabel: 'ذكاء · لاعبان · حظ وتحدي',
    Icon: Disc3,
    statText: (s) => `أفضل: ${s.wheelBestScore} · فوز: ${s.wheelWins}`,
  },
  {
    id: 'treasure',
    title: 'صائد الكنوز',
    subtitle: 'استكشف خريطة الكنوز واتبع البوصلة لفتح 3 صناديق وتعطيل الفخاخ',
    modeLabel: 'ألغاز · استكشاف الخريطة',
    Icon: Compass,
    statText: (s) => `انتصاراتك: ${s.treasureWins}`,
  },
  {
    id: 'tower',
    title: 'بناء البرج الذكي',
    subtitle: 'تسابَق في تشييد برج من 8 طوابق عبر الإجابة المتتالية عن الأسئلة',
    modeLabel: 'ذكاء · لاعبان · بناء',
    Icon: Building2,
    statText: (s) => `انتصاراتك: ${s.towerWins}`,
  },
  {
    id: 'penalty',
    title: 'ركلات الترجيح الذكية',
    subtitle: 'اختر زاوية المرمى وأجب بدقة لتسجل الأهداف وتتفوق على الحارس',
    modeLabel: 'ذكاء · لاعبان · كرة قدم',
    Icon: Trophy,
    statText: (s) => `انتصاراتك: ${s.penaltyWins}`,
  },
  {
    id: 'battleship',
    title: 'معركة الأساطيل الذكية',
    subtitle: 'حدّد مواقع سفن العدو بالرادار وأجب عن الأسئلة لإعادة شحن الطوربيدات',
    modeLabel: 'استراتيجية · رادار بحري',
    Icon: Ship,
    statText: (s) => `انتصاراتك: ${s.battleshipWins}`,
  },
  {
    id: 'vault',
    title: 'فتح الخزنة السرية',
    subtitle: 'فكّ رموز الأقفال الستة بالأسئلة وأداة حذف الخيارات لفتح الخزنة',
    modeLabel: 'ألغاز · ذكاء وتفكير',
    Icon: KeyRound,
    statText: (s) => `انتصاراتك: ${s.vaultWins}`,
  },
  {
    id: 'tugofwar',
    title: 'شد الحبل المعرفي',
    subtitle: 'أجب بسرعة لتسحب الحبل بقوة مضاعفة وتنتزع الفوز من الخصم',
    modeLabel: 'ذكاء · لاعبان · تحدي',
    Icon: Swords,
    statText: (s) => `انتصاراتك: ${s.tugOfWarWins}`,
  },
  {
    id: 'defense',
    title: 'حماية القاعدة الفضائية',
    subtitle: 'دمّر المركبات بالليزر واشحن طاقة الدرع عبر الإجابة عن أسئلة الدرس',
    modeLabel: 'دفاع تفاعلي · 3 موجات',
    Icon: Shield,
    statText: (s) => `أفضل: ${s.defenseBestScore} · فوز: ${s.defenseWins}`,
  },
  {
    id: 'cardbattle',
    title: 'مبارزة بطاقات الأبطال',
    subtitle: 'اختر بطاقة الهجوم أو الدرع في يدك وأجب عن السؤال لتضاعف قوتها',
    modeLabel: 'بطاقات تكتيكية · ذكاء · لاعبان',
    Icon: Layers,
    statText: (s) => `انتصاراتك: ${s.cardBattleWins}`,
  },
];

export const GamesHub: React.FC<GamesHubProps> = ({
  activeLesson,
  savedLessons,
  onSelectLesson,
  onBackToLessons,
  onCreateNewLesson,
}) => {
  const [activeGame, setActiveGame] = useState<GameId>('xo');
  const [muted, setMuted] = useState<boolean>(gameAudio.muted);
  const [stats, setStats] = useState<GameStatsMap>(() => loadGameStats());

  const eligibleLessons = useMemo(
    () => savedLessons.filter((lesson) => isGamesEligibleStage(lesson.stage)),
    [savedLessons]
  );

  const currentLesson =
    (activeLesson && isGamesEligibleStage(activeLesson.stage) ? activeLesson : null) ||
    eligibleLessons[0] ||
    null;
  const questionCount = useMemo(
    () => buildLessonQuestionBank(currentLesson).length,
    [currentLesson]
  );

  const refreshStats = useCallback(() => {
    setStats(loadGameStats());
  }, []);

  const toggleMute = () => {
    const next = !muted;
    gameAudio.muted = next;
    setMuted(next);
  };

  const currentMeta = GAMES_CATALOG.find((g) => g.id === activeGame) || GAMES_CATALOG[0];
  const lessonKey = currentLesson?.id || 'starter';

  return (
    <div className="space-y-6" dir="rtl">
      {/* Games Hub Header */}
      <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="text-sky-400 font-semibold">ألعاب مبنية على الدرس</span>
            <span aria-hidden="true">·</span>
            <span>للمرحلة الابتدائية والإعدادية</span>
            <span aria-hidden="true">·</span>
            <span>15 لعبة تفاعلية</span>
          </div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-50">
            صالة الألعاب التعليمية التفاعلية
          </h1>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={toggleMute}
            className="h-10 px-3.5 rounded-xl bg-[#070B14] border border-slate-800 hover:border-sky-400 text-xs font-medium text-slate-200 inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-slate-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-sky-400" />
            )}
            <span>{muted ? 'الصوت مكتوم' : 'الصوت مفعّل'}</span>
          </button>

          <button
            type="button"
            onClick={onBackToLessons}
            className="h-10 px-4 rounded-xl bg-[#070B14] border border-slate-800 hover:border-sky-500/50 text-xs font-medium text-slate-200 inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowRight className="w-4 h-4 text-sky-400" />
            <span>العودة للدروس</span>
          </button>
        </div>
      </div>

      {/* Active Lesson Selector & Question Bank Bar */}
      <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-4 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/30 text-sky-400 flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-0.5">
            {currentLesson ? (
              <>
                <p className="text-sm font-bold text-slate-100 truncate">
                  الدرس النشط: {currentLesson.title}
                </p>
                <p className="text-xs text-slate-400 font-mono tabular-nums">
                  {[currentLesson.subject, currentLesson.country, currentLesson.grade]
                    .filter(Boolean)
                    .join(' · ')}{' '}
                  · {questionCount} سؤال متاح بعد الأدوار
                </p>
              </>
            ) : (
              <>
                <p className="text-sm font-bold text-slate-100">
                  أسئلة تمهيدية نشطة (لم يتم اختيار درس بعد)
                </p>
                <p className="text-xs text-slate-400">
                  تعمل الألعاب الآن ببنك أسئلة عام ({questionCount} أسئلة). أنشئ درساً لتتحول الأسئلة إليه تلقائياً.
                </p>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          {eligibleLessons.length > 0 && (
            <select
              aria-label="اختر الدرس المبنية عليه الألعاب"
              value={currentLesson?.id || ''}
              onChange={(e) => {
                const chosen = eligibleLessons.find((l) => l.id === e.target.value);
                if (chosen) onSelectLesson(chosen);
              }}
              className="h-10 px-3 rounded-xl bg-[#070B14] border border-slate-700 hover:border-sky-400/70 text-xs font-medium text-slate-100 focus:outline-none focus:border-sky-400 cursor-pointer max-w-[260px]"
            >
              {eligibleLessons.map((lesson) => (
                <option key={lesson.id} value={lesson.id}>
                  {lesson.title} ({lesson.stage})
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={onCreateNewLesson}
            className="h-10 px-3.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <PlusCircle className="w-4 h-4" />
            <span>{currentLesson ? 'توليد درس آخر' : 'إنشاء درس الآن'}</span>
          </button>
        </div>
      </div>

      {/* Main Split Layout: Game List + Active Arena */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Sidebar Game Picker */}
        <aside className="lg:col-span-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5 lg:max-h-[780px] lg:overflow-y-auto lg:pe-1">
          {GAMES_CATALOG.map((item) => {
            const IconComp = item.Icon;
            const isSelected = activeGame === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveGame(item.id)}
                className={`w-full text-right p-3.5 rounded-2xl border transition-colors cursor-pointer flex items-start gap-3 ${
                  isSelected
                    ? 'bg-[#0F1B33] border-sky-400/70'
                    : 'bg-[#0B1120] border-slate-800 hover:border-slate-700'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                    isSelected
                      ? 'bg-sky-500/20 border-sky-400/50 text-sky-300'
                      : 'bg-[#070B14] border-slate-800 text-slate-400'
                  }`}
                >
                  <IconComp className="w-5 h-5" />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h2
                      className={`text-sm font-bold truncate ${
                        isSelected ? 'text-sky-300' : 'text-slate-100'
                      }`}
                    >
                      {item.title}
                    </h2>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                      {item.statText(stats)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 line-clamp-1">{item.subtitle}</p>
                  <div className="text-[11px] text-slate-500">{item.modeLabel}</div>
                </div>
              </button>
            );
          })}
        </aside>

        {/* Active Game Viewport */}
        <section className="lg:col-span-8 space-y-4">
          <div className="flex items-center justify-between px-1">
            <div>
              <h2 className="text-lg font-bold text-slate-50">{currentMeta.title}</h2>
              <p className="text-xs text-slate-400 mt-0.5">{currentMeta.subtitle}</p>
            </div>
          </div>

          {activeGame === 'xo' && (
            <TicTacToeGame
              key={`xo-${lessonKey}`}
              lesson={currentLesson}
              onStatsChange={refreshStats}
            />
          )}
          {activeGame === 'connect4' && (
            <ConnectFourGame
              key={`connect4-${lessonKey}`}
              lesson={currentLesson}
              onStatsChange={refreshStats}
            />
          )}
          {activeGame === 'memory' && (
            <MemoryMatchGame
              key={`memory-${lessonKey}`}
              lesson={currentLesson}
              onStatsChange={refreshStats}
            />
          )}
          {activeGame === 'speedquiz' && (
            <SpeedQuizGame
              key={`speedquiz-${lessonKey}`}
              lesson={currentLesson}
              onStatsChange={refreshStats}
            />
          )}
          {activeGame === 'mario' && (
            <MarioQuizGame
              key={`mario-${lessonKey}`}
              lesson={currentLesson}
              onStatsChange={refreshStats}
            />
          )}
          {activeGame === 'whack' && (
            <TargetHuntGame
              key={`whack-${lessonKey}`}
              lesson={currentLesson}
              onStatsChange={refreshStats}
            />
          )}
          {activeGame === 'wheel' && (
            <SpinWheelGame
              key={`wheel-${lessonKey}`}
              lesson={currentLesson}
              onStatsChange={refreshStats}
            />
          )}
          {activeGame === 'treasure' && (
            <TreasureMazeGame
              key={`treasure-${lessonKey}`}
              lesson={currentLesson}
              onStatsChange={refreshStats}
            />
          )}
          {activeGame === 'tower' && (
            <StackTowerGame
              key={`tower-${lessonKey}`}
              lesson={currentLesson}
              onStatsChange={refreshStats}
            />
          )}
          {activeGame === 'penalty' && (
            <PenaltyKickGame
              key={`penalty-${lessonKey}`}
              lesson={currentLesson}
              onStatsChange={refreshStats}
            />
          )}
          {activeGame === 'battleship' && (
            <BattleshipQuizGame
              key={`battleship-${lessonKey}`}
              lesson={currentLesson}
              onStatsChange={refreshStats}
            />
          )}
          {activeGame === 'vault' && (
            <SafeCrackerGame
              key={`vault-${lessonKey}`}
              lesson={currentLesson}
              onStatsChange={refreshStats}
            />
          )}
          {activeGame === 'tugofwar' && (
            <TugOfWarGame
              key={`tugofwar-${lessonKey}`}
              lesson={currentLesson}
              onStatsChange={refreshStats}
            />
          )}
          {activeGame === 'defense' && (
            <SpaceDefenseGame
              key={`defense-${lessonKey}`}
              lesson={currentLesson}
              onStatsChange={refreshStats}
            />
          )}
          {activeGame === 'cardbattle' && (
            <CardBattleGame
              key={`cardbattle-${lessonKey}`}
              lesson={currentLesson}
              onStatsChange={refreshStats}
            />
          )}
        </section>
      </div>
    </div>
  );
};
