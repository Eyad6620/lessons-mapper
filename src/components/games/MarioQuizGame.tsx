import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Bot,
  CheckCircle2,
  Coins,
  Flag,
  Heart,
  RotateCcw,
  Trophy,
  User,
  Users,
  XCircle,
} from 'lucide-react';
import type { LessonPackage } from '../../types/lesson';
import { gameAudio } from '../../utils/gameAudio';
import { saveGameStats } from '../../utils/gameStats';
import {
  buildLessonQuestionBank,
  pickNextLessonQuestion,
  type GameLessonQuestion,
} from '../../utils/lessonQuestionBank';

type PlayMode = 'solo' | 'ai' | 'pvp';
type Difficulty = 'easy' | 'medium' | 'hard';
type ObstacleKind = 'pipe' | 'brick';

interface MarioQuizGameProps {
  lesson: LessonPackage | null;
  onStatsChange?: () => void;
}

interface RunnerAnim {
  visualStep: number;
  jumpOffsetY: number;
  bumpOffsetX: number;
  scaleX: number;
  scaleY: number;
  tiltRad: number;
  animType: 'idle' | 'run' | 'jump' | 'bump';
  fromStep: number;
  toStep: number;
  startTime: number;
  duration: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  lane: 1 | 2;
  gravity: number;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  lane: 1 | 2;
}

const TOTAL_STEPS = 10;

function generateObstacles(): Map<number, ObstacleKind> {
  const presets = [
    [2, 4, 6, 8, 9],
    [2, 3, 5, 7, 9],
    [1, 3, 5, 7, 8],
    [2, 4, 5, 7, 9],
  ];
  const chosen = presets[Math.floor(Math.random() * presets.length)];
  const map = new Map<number, ObstacleKind>();
  chosen.forEach((step, idx) => {
    map.set(step, idx % 2 === 0 ? 'pipe' : 'brick');
  });
  return map;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function drawMarioCharacter(
  ctx: CanvasRenderingContext2D,
  x: number,
  groundY: number,
  anim: RunnerAnim,
  capColor: string,
  overallColor: string,
  hasObstacleAhead: boolean,
  isWinner: boolean,
  timeMs: number
) {
  const isMoving = anim.animType === 'run';
  const isJumping = anim.animType === 'jump';
  const isBumping = anim.animType === 'bump';

  // Idle breathing / victory bounce
  const idleBob =
    anim.animType === 'idle'
      ? isWinner
        ? Math.abs(Math.sin(timeMs * 0.009)) * 14
        : Math.sin(timeMs * 0.0055) * (hasObstacleAhead ? 2.6 : 1.5)
      : 0;

  const y = groundY - anim.jumpOffsetY - idleBob;
  const stride = isMoving ? Math.sin(timeMs * 0.032) * 5.5 : 0;
  const isBlinking = Math.floor(timeMs / 160) % 22 === 0;
  const capeWave = Math.sin(timeMs * (isMoving || isJumping ? 0.025 : 0.008)) * 4;

  ctx.save();
  ctx.translate(x, y);

  // Ground shadow (scales dynamically with height above ground)
  const totalAirHeight = anim.jumpOffsetY + idleBob;
  const shadowScale = Math.max(0.32, 1 - totalAirHeight / 115);
  ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
  ctx.beginPath();
  ctx.ellipse(0, totalAirHeight + 2, 14 * shadowScale, 4.5 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Apply squash & stretch + slight forward/backward tilt
  ctx.rotate(anim.tiltRad);
  ctx.scale(anim.scaleX, anim.scaleY);

  // Flowing Hero Scarf / Cape behind Mario
  ctx.fillStyle = capColor;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.moveTo(-7, -21);
  ctx.quadraticCurveTo(-18 - Math.abs(stride), -16 + capeWave, -21 - Math.abs(stride), -8 + capeWave * 1.2);
  ctx.lineTo(-10, -10);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  // Boots
  ctx.fillStyle = '#78350F';
  ctx.fillRect(-9 + stride * 0.7, -7, 8, 7);
  ctx.fillRect(1 - stride * 0.7, -7, 8, 7);

  // Overalls / Torso
  ctx.fillStyle = overallColor;
  ctx.fillRect(-9, -22, 18, 16);

  // Shirt sleeves
  ctx.fillStyle = capColor;
  ctx.fillRect(-13, -21 - (isMoving ? stride * 0.25 : 0), 5, 9);
  if (isJumping || isWinner) {
    ctx.fillRect(8, -33, 5, 14);
  } else {
    ctx.fillRect(8, -21 + (isMoving ? stride * 0.25 : 0), 5, 9);
  }

  // Gold overall buttons
  ctx.fillStyle = '#FBBF24';
  ctx.fillRect(-6, -18, 3, 3);
  ctx.fillRect(3, -18, 3, 3);

  // Head
  ctx.fillStyle = '#FDBA74';
  ctx.fillRect(-9, -35, 18, 14);

  // Blinking eye & Mustache
  ctx.fillStyle = '#0F172A';
  if (isBlinking) {
    ctx.fillRect(1, -29, 4, 1.5);
  } else {
    ctx.fillRect(2, -31, 3, 4);
  }
  ctx.fillStyle = '#451A03';
  ctx.fillRect(0, -25, 9, 3);

  // Cap
  ctx.fillStyle = capColor;
  ctx.fillRect(-10, -41, 20, 7);
  ctx.fillRect(-6, -37, 20, 3);

  // White cap emblem
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(-2, -40, 5, 4);

  // Dizzy stars when bumped into obstacle
  if (isBumping) {
    for (let i = 0; i < 3; i++) {
      const a = timeMs * 0.015 + (i * Math.PI * 2) / 3;
      const sx = Math.cos(a) * 14;
      const sy = -47 + Math.sin(a) * 4;
      ctx.fillStyle = '#FBBF24';
      ctx.beginPath();
      ctx.arc(sx, sy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawObstacle(
  ctx: CanvasRenderingContext2D,
  x: number,
  groundY: number,
  kind: ObstacleKind,
  cleared: boolean,
  isNextObstacle: boolean,
  timeMs: number
) {
  ctx.save();
  if (kind === 'pipe') {
    const w = 28;
    const h = 40;
    ctx.fillStyle = cleared ? '#065F46' : '#10B981';
    ctx.fillRect(x - w / 2, groundY - h, w, h);
    ctx.fillStyle = cleared ? '#047857' : '#34D399';
    ctx.fillRect(x - w / 2 + 4, groundY - h, 5, h);
    ctx.fillStyle = cleared ? '#047857' : '#059669';
    ctx.fillRect(x - w / 2 - 3, groundY - h - 8, w + 6, 9);
    ctx.strokeStyle = '#022C22';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x - w / 2 - 3, groundY - h - 8, w + 6, 9);
  } else {
    const w = 28;
    const h = 36;
    ctx.fillStyle = cleared ? '#78350F' : '#D97706';
    ctx.fillRect(x - w / 2, groundY - h, w, h);
    ctx.strokeStyle = '#451A03';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x - w / 2, groundY - h, w, h);
    ctx.beginPath();
    ctx.moveTo(x - w / 2, groundY - h / 2);
    ctx.lineTo(x + w / 2, groundY - h / 2);
    ctx.moveTo(x, groundY - h);
    ctx.lineTo(x, groundY - h / 2);
    ctx.stroke();

    ctx.fillStyle = '#FEF3C7';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('!', x, groundY - 6);
  }

  // Animated jump indicator chevron above the immediate upcoming obstacle
  if (isNextObstacle && !cleared) {
    const bob = Math.sin(timeMs * 0.01) * 4;
    const ay = groundY - 58 + bob;
    ctx.fillStyle = '#FBBF24';
    ctx.beginPath();
    ctx.moveTo(x, ay - 7);
    ctx.lineTo(x + 7, ay);
    ctx.lineTo(x + 2.5, ay);
    ctx.lineTo(x + 2.5, ay + 6);
    ctx.lineTo(x - 2.5, ay + 6);
    ctx.lineTo(x - 2.5, ay);
    ctx.lineTo(x - 7, ay);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export const MarioQuizGame: React.FC<MarioQuizGameProps> = ({ lesson, onStatsChange }) => {
  const questionBank = useMemo(() => buildLessonQuestionBank(lesson), [lesson]);

  const [playMode, setPlayMode] = useState<PlayMode>('solo');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [obstacles, setObstacles] = useState<Map<number, ObstacleKind>>(() => generateObstacles());

  const [p1Step, setP1Step] = useState(0);
  const [p2Step, setP2Step] = useState(0);
  const [hearts, setHearts] = useState(3);
  const [coins, setCoins] = useState({ p1: 0, p2: 0 });
  const [turn, setTurn] = useState<1 | 2>(1);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [isAnimating, setIsAnimating] = useState(false);
  const [isBotThinking, setIsBotThinking] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const usedIdsRef = useRef<Set<string>>(new Set());
  const [currentQuestion, setCurrentQuestion] = useState<GameLessonQuestion>(() => {
    const q = pickNextLessonQuestion(questionBank, usedIdsRef.current);
    usedIdsRef.current.add(q.id);
    return q;
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const timersRef = useRef<number[]>([]);
  const resultRecordedRef = useRef(false);

  const p1AnimRef = useRef<RunnerAnim>({
    visualStep: 0,
    jumpOffsetY: 0,
    bumpOffsetX: 0,
    scaleX: 1,
    scaleY: 1,
    tiltRad: 0,
    animType: 'idle',
    fromStep: 0,
    toStep: 0,
    startTime: 0,
    duration: 0,
  });
  const p2AnimRef = useRef<RunnerAnim>({
    visualStep: 0,
    jumpOffsetY: 0,
    bumpOffsetX: 0,
    scaleX: 1,
    scaleY: 1,
    tiltRad: 0,
    animType: 'idle',
    fromStep: 0,
    toStep: 0,
    startTime: 0,
    duration: 0,
  });
  const particlesRef = useRef<Particle[]>([]);
  const floatingTextsRef = useRef<FloatingText[]>([]);
  const shakeEndRef = useRef<number>(0);
  const lastDustTimeRef = useRef<number>(0);
  const lastFireworkRef = useRef<number>(0);
  const obstaclesRef = useRef(obstacles);
  obstaclesRef.current = obstacles;

  const isSolo = playMode === 'solo';
  const winnerSide: 1 | 2 | 'lost' | null =
    p1Step >= TOTAL_STEPS
      ? 1
      : !isSolo && p2Step >= TOTAL_STEPS
        ? 2
        : isSolo && hearts <= 0
          ? 'lost'
          : null;

  const clearAllTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => {
    return () => clearAllTimers();
  }, []);

  useEffect(() => {
    usedIdsRef.current.clear();
  }, [lesson?.id]);

  const drawNextQuestion = useCallback(() => {
    const q = pickNextLessonQuestion(questionBank, usedIdsRef.current);
    usedIdsRef.current.add(q.id);
    if (usedIdsRef.current.size >= questionBank.length) {
      usedIdsRef.current.clear();
    }
    setCurrentQuestion(q);
    setSelectedIdx(null);
  }, [questionBank]);

  const resetGame = useCallback(
    (nextMode: PlayMode = playMode) => {
      clearAllTimers();
      resultRecordedRef.current = false;
      const freshObstacles = generateObstacles();
      setPlayMode(nextMode);
      setObstacles(freshObstacles);
      setP1Step(0);
      setP2Step(0);
      setHearts(3);
      setCoins({ p1: 0, p2: 0 });
      setTurn(1);
      setIsAnimating(false);
      setIsBotThinking(false);
      setStatusBanner(null);
      particlesRef.current = [];
      floatingTextsRef.current = [];
      shakeEndRef.current = 0;

      p1AnimRef.current = {
        visualStep: 0,
        jumpOffsetY: 0,
        bumpOffsetX: 0,
        scaleX: 1,
        scaleY: 1,
        tiltRad: 0,
        animType: 'idle',
        fromStep: 0,
        toStep: 0,
        startTime: 0,
        duration: 0,
      };
      p2AnimRef.current = {
        visualStep: 0,
        jumpOffsetY: 0,
        bumpOffsetX: 0,
        scaleX: 1,
        scaleY: 1,
        tiltRad: 0,
        animType: 'idle',
        fromStep: 0,
        toStep: 0,
        startTime: 0,
        duration: 0,
      };

      drawNextQuestion();
    },
    [drawNextQuestion, playMode]
  );

  // Record win/loss when finished
  useEffect(() => {
    if (winnerSide === null || resultRecordedRef.current) return;
    resultRecordedRef.current = true;

    if (winnerSide === 1) {
      gameAudio.win();
      saveGameStats((prev) => ({
        ...prev,
        marioWins: prev.marioWins + 1,
        marioBestCoins: Math.max(prev.marioBestCoins, coins.p1),
      }));
      onStatsChange?.();
    } else if (winnerSide === 2) {
      if (playMode === 'ai') gameAudio.lose();
      else gameAudio.win();
    } else {
      gameAudio.lose();
    }
  }, [winnerSide, coins.p1, playMode, onStatsChange]);

  const spawnBurst = (
    stepX: number,
    yOffset: number,
    color: string,
    lane: 1 | 2,
    count = 12,
    gravity = 0.12
  ) => {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.35;
      const speed = 1.3 + Math.random() * 2.6;
      particlesRef.current.push({
        x: stepX,
        y: yOffset,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.5,
        life: 0,
        maxLife: 440 + Math.random() * 240,
        color,
        size: 3 + Math.random() * 2.8,
        lane,
        gravity,
      });
    }
  };

  const spawnFloatingText = (stepX: number, yOffset: number, text: string, color: string, lane: 1 | 2) => {
    floatingTextsRef.current.push({
      x: stepX,
      y: yOffset,
      text,
      color,
      life: 0,
      maxLife: 920,
      lane,
    });
  };

  // Trigger movement or obstacle jump animation
  const triggerRunnerMove = useCallback(
    (side: 1 | 2, currentStep: number, isCorrect: boolean) => {
      const animRef = side === 1 ? p1AnimRef : p2AnimRef;
      const nextStep = currentStep + 1;
      const hasObstacle = obstaclesRef.current.has(nextStep);
      const now = performance.now();

      setIsAnimating(true);

      if (isCorrect) {
        if (hasObstacle) {
          gameAudio.jump();
          const coinTimer = window.setTimeout(() => gameAudio.coin(), 240);
          timersRef.current.push(coinTimer);
          animRef.current = {
            visualStep: currentStep,
            jumpOffsetY: 0,
            bumpOffsetX: 0,
            scaleX: 0.88,
            scaleY: 1.14,
            tiltRad: -0.1,
            animType: 'jump',
            fromStep: currentStep,
            toStep: nextStep,
            startTime: now,
            duration: 680,
          };
          spawnBurst(currentStep + 0.55, 84, '#FBBF24', side, 16, 0.14);
          spawnFloatingText(currentStep + 0.65, 92, '+20 قفزة!', '#FBBF24', side);
          setStatusBanner(
            `${side === 1 ? 'قفز ماريو الأحمر' : 'قفز ماريو الأزرق'} بنجاح فوق العقبة! (+20 نقطة)`
          );
        } else {
          gameAudio.coin();
          animRef.current = {
            visualStep: currentStep,
            jumpOffsetY: 0,
            bumpOffsetX: 0,
            scaleX: 1.05,
            scaleY: 0.96,
            tiltRad: 0.06,
            animType: 'run',
            fromStep: currentStep,
            toStep: nextStep,
            startTime: now,
            duration: 500,
          };
          spawnBurst(nextStep, 32, '#38BDF8', side, 10, 0.08);
          spawnFloatingText(nextStep, 48, '+10', '#38BDF8', side);
          setStatusBanner(
            `${side === 1 ? 'تحرك ماريو الأحمر' : 'تحرك ماريو الأزرق'} خطوة للأمام! (+10 نقاط)`
          );
        }

        const gainedCoins = hasObstacle ? 20 : 10;
        if (side === 1) {
          setP1Step(nextStep);
          setCoins((prev) => ({ ...prev, p1: prev.p1 + gainedCoins }));
        } else {
          setP2Step(nextStep);
          setCoins((prev) => ({ ...prev, p2: prev.p2 + gainedCoins }));
        }
      } else {
        gameAudio.lose();
        shakeEndRef.current = now + 260;
        animRef.current = {
          visualStep: currentStep,
          jumpOffsetY: 0,
          bumpOffsetX: 0,
          scaleX: 1.12,
          scaleY: 0.88,
          tiltRad: -0.08,
          animType: 'bump',
          fromStep: currentStep,
          toStep: currentStep,
          startTime: now,
          duration: 520,
        };
        if (hasObstacle) {
          spawnBurst(currentStep + 0.35, 34, '#FB7185', side, 12, 0.14);
          spawnFloatingText(currentStep + 0.2, 52, 'اصطدام!', '#FB7185', side);
          setStatusBanner('اصطدم ماريو بالعقبة! راجع الإجابة الصحيحة وحاول مجدداً.');
        } else {
          setStatusBanner('إجابة غير صحيحة — بقي ماريو في مكانه.');
        }

        if (isSolo) {
          setHearts((prev) => Math.max(0, prev - 1));
        }
      }

      const finishTimer = window.setTimeout(() => {
        setIsAnimating(false);
        const reachedEnd =
          (isCorrect && nextStep >= TOTAL_STEPS) || (isSolo && !isCorrect && hearts - 1 <= 0);
        if (!reachedEnd) {
          if (!isSolo) {
            setTurn((prev) => (prev === 1 ? 2 : 1));
          }
          drawNextQuestion();
        }
      }, 950);

      timersRef.current.push(finishTimer);
    },
    [drawNextQuestion, hearts, isSolo]
  );

  // AI Turn in 'ai' mode
  useEffect(() => {
    if (
      playMode !== 'ai' ||
      turn !== 2 ||
      winnerSide !== null ||
      isAnimating ||
      selectedIdx !== null
    ) {
      return;
    }

    setIsBotThinking(true);
    const thinkTimer = window.setTimeout(() => {
      const accuracy = difficulty === 'easy' ? 0.55 : difficulty === 'medium' ? 0.72 : 0.88;
      const willAnswerRight = Math.random() < accuracy;
      let chosen = currentQuestion.correctIndex;
      if (!willAnswerRight && currentQuestion.options.length > 1) {
        const wrong = currentQuestion.options
          .map((_, i) => i)
          .filter((i) => i !== currentQuestion.correctIndex);
        chosen = wrong[Math.floor(Math.random() * wrong.length)];
      }
      setSelectedIdx(chosen);
      setIsBotThinking(false);
      triggerRunnerMove(2, p2Step, chosen === currentQuestion.correctIndex);
    }, 850);

    timersRef.current.push(thinkTimer);
    return () => {
      window.clearTimeout(thinkTimer);
      setIsBotThinking(false);
    };
  }, [
    playMode,
    turn,
    winnerSide,
    isAnimating,
    selectedIdx,
    difficulty,
    currentQuestion,
    p2Step,
    triggerRunnerMove,
  ]);

  const handleSelectOption = (idx: number) => {
    if (winnerSide !== null || isAnimating || isBotThinking || selectedIdx !== null) return;
    if (playMode === 'ai' && turn === 2) return;

    setSelectedIdx(idx);
    const isCorrect = idx === currentQuestion.correctIndex;
    const activeStep = turn === 1 ? p1Step : p2Step;
    triggerRunnerMove(turn, activeStep, isCorrect);
  };

  // High-DPI 60fps Canvas Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let rafId = 0;

    const updateRunnerPhysics = (anim: RunnerAnim, lane: 1 | 2, now: number) => {
      if (anim.animType === 'idle') {
        anim.scaleX = 1;
        anim.scaleY = 1;
        anim.tiltRad = 0;
        return;
      }
      const elapsed = now - anim.startTime;
      const t = Math.min(1, elapsed / Math.max(1, anim.duration));

      if (anim.animType === 'run') {
        const eased = easeOutCubic(t);
        anim.visualStep = anim.fromStep + (anim.toStep - anim.fromStep) * eased;
        anim.jumpOffsetY = Math.abs(Math.sin(t * Math.PI * 3)) * 7;
        anim.bumpOffsetX = 0;
        anim.scaleX = 1 + Math.sin(t * Math.PI * 4) * 0.05;
        anim.scaleY = 1 - Math.sin(t * Math.PI * 4) * 0.04;
        anim.tiltRad = 0.05;

        if (now - lastDustTimeRef.current > 90) {
          lastDustTimeRef.current = now;
          particlesRef.current.push({
            x: anim.visualStep - 0.15,
            y: 4,
            vx: -0.9 - Math.random() * 0.8,
            vy: 0.4 + Math.random() * 0.7,
            life: 0,
            maxLife: 260,
            color: 'rgba(226, 232, 240, 0.75)',
            size: 2.8,
            lane,
            gravity: -0.02,
          });
        }
      } else if (anim.animType === 'jump') {
        anim.visualStep = anim.fromStep + (anim.toStep - anim.fromStep) * t;
        anim.jumpOffsetY = 4 * 86 * t * (1 - t);
        anim.bumpOffsetX = 0;

        if (t < 0.25) {
          // Takeoff stretch
          anim.scaleX = 0.88;
          anim.scaleY = 1.15;
          anim.tiltRad = -0.14;
        } else if (t > 0.86) {
          // Landing squash
          anim.scaleX = 1.18;
          anim.scaleY = 0.82;
          anim.tiltRad = 0.05;
        } else {
          anim.scaleX = 0.96;
          anim.scaleY = 1.05;
          anim.tiltRad = (t - 0.5) * 0.28;
        }
      } else if (anim.animType === 'bump') {
        anim.visualStep = anim.fromStep;
        anim.jumpOffsetY = 0;
        anim.bumpOffsetX = Math.sin(t * Math.PI * 3) * 11 * (1 - t);
        anim.scaleX = 1.12;
        anim.scaleY = 0.88;
        anim.tiltRad = -0.1 * (1 - t);
      }

      if (t >= 1) {
        anim.visualStep = anim.toStep;
        anim.jumpOffsetY = 0;
        anim.bumpOffsetX = 0;
        anim.scaleX = 1;
        anim.scaleY = 1;
        anim.tiltRad = 0;
        anim.animType = 'idle';
      }
    };

    const drawTrackLane = (
      ctx: CanvasRenderingContext2D,
      width: number,
      groundY: number,
      anim: RunnerAnim,
      capColor: string,
      overallColor: string,
      label: string,
      now: number,
      cameraStep: number,
      stepPx: number,
      leftPad: number
    ) => {
      const toScreenX = (step: number) => leftPad + (step - cameraStep) * stepPx;

      // Distant animated hills (parallax)
      ctx.fillStyle = 'rgba(16, 185, 129, 0.12)';
      for (let h = 0; h < 6; h++) {
        const hx = ((h * 180 - cameraStep * stepPx * 0.3) % (width + 200) + (width + 200)) % (width + 200) - 90;
        ctx.beginPath();
        ctx.arc(hx, groundY, 55 + (h % 2) * 18, Math.PI, 0);
        ctx.fill();
      }

      // Grass & Brick Ground
      ctx.fillStyle = '#16A34A';
      ctx.fillRect(0, groundY, width, 6);
      ctx.fillStyle = '#451A03';
      ctx.fillRect(0, groundY + 6, width, 28);

      // Brick pattern
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 1;
      const scrollOffset = ((cameraStep * stepPx) % 32 + 32) % 32;
      for (let bx = -scrollOffset; bx < width + 32; bx += 32) {
        ctx.strokeRect(bx, groundY + 6, 32, 14);
        ctx.strokeRect(bx + 16, groundY + 20, 32, 14);
      }

      const currentFloorStep = Math.floor(anim.visualStep + 0.05);

      // Draw step markers, 3D spinning coins, and animated obstacles
      for (let s = 1; s <= TOTAL_STEPS; s++) {
        const sx = toScreenX(s);

        ctx.fillStyle = 'rgba(226, 232, 240, 0.35)';
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(String(s), sx, groundY + 21);

        const obsKind = obstaclesRef.current.get(s);
        if (obsKind) {
          const obsX = toScreenX(s - 0.45);
          const cleared = anim.visualStep >= s - 0.2;
          const isNextObstacle = s === currentFloorStep + 1;
          drawObstacle(ctx, obsX, groundY, obsKind, cleared, isNextObstacle, now);

          // Floating "?" bonus block over un-cleared obstacle
          if (!cleared) {
            const blockBob = Math.sin(now * 0.005 + s) * 2.5;
            const bx = obsX;
            const by = groundY - 88 + blockBob;
            ctx.fillStyle = '#F59E0B';
            ctx.fillRect(bx - 9, by - 9, 18, 18);
            ctx.strokeStyle = '#78350F';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(bx - 9, by - 9, 18, 18);
            ctx.fillStyle = '#FEF3C7';
            ctx.font = 'bold 12px monospace';
            ctx.textAlign = 'center';
            ctx.fillText('?', bx, by + 4);
          }
        }

        // 3D spinning gold coin above unreached steps
        if (s < TOTAL_STEPS && anim.visualStep < s - 0.25) {
          const bob = Math.sin(now * 0.006 + s) * 4;
          const spinWidth = Math.max(2.2, Math.abs(Math.cos(now * 0.0055 + s)) * 7.5);
          const coinY = obsKind ? groundY - 62 + bob : groundY - 26 + bob;

          ctx.fillStyle = '#FBBF24';
          ctx.beginPath();
          ctx.ellipse(sx, coinY, spinWidth, 7.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#FEF3C7';
          ctx.lineWidth = 1.3;
          ctx.stroke();

          if (spinWidth > 4) {
            ctx.fillStyle = '#FEF3C7';
            ctx.fillRect(sx - 0.8, coinY - 3.5, 1.6, 7);
          }
        }
      }

      // Finish Flagpole & Castle at TOTAL_STEPS
      const goalX = toScreenX(TOTAL_STEPS);
      ctx.fillStyle = '#E2E8F0';
      ctx.fillRect(goalX - 2, groundY - 84, 4, 84);
      ctx.fillStyle = '#FBBF24';
      ctx.beginPath();
      ctx.arc(goalX, groundY - 86, 5.5, 0, Math.PI * 2);
      ctx.fill();

      const flagWave = Math.sin(now * 0.008) * 2.5;
      const reachedGoal = anim.visualStep >= TOTAL_STEPS - 0.05;
      ctx.fillStyle = reachedGoal ? '#10B981' : '#EF4444';
      ctx.beginPath();
      ctx.moveTo(goalX + 2, groundY - 82);
      ctx.lineTo(goalX + 32, groundY - 72 + flagWave);
      ctx.lineTo(goalX + 2, groundY - 62);
      ctx.closePath();
      ctx.fill();

      // Castle behind pole
      ctx.fillStyle = '#334155';
      ctx.fillRect(goalX + 18, groundY - 46, 36, 46);
      ctx.fillStyle = '#475569';
      ctx.fillRect(goalX + 24, groundY - 60, 24, 14);
      ctx.fillStyle = reachedGoal ? '#FBBF24' : '#0F172A';
      ctx.beginPath();
      ctx.arc(goalX + 36, groundY - 12, 8, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(goalX + 28, groundY - 12, 16, 12);

      // Lane label badge
      ctx.fillStyle = 'rgba(7, 11, 20, 0.78)';
      ctx.fillRect(10, groundY - 98, 118, 22);
      ctx.fillStyle = capColor;
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(label, 120, groundY - 83);

      // Mario Character
      const marioX = toScreenX(anim.visualStep) + anim.bumpOffsetX;
      const hasObsAhead = obstaclesRef.current.has(currentFloorStep + 1);
      drawMarioCharacter(
        ctx,
        marioX,
        groundY,
        anim,
        capColor,
        overallColor,
        hasObsAhead,
        reachedGoal,
        now
      );
    };

    const renderFrame = (now: number) => {
      const dpr = window.devicePixelRatio || 1;
      const width = container.clientWidth;
      const height = isSolo ? 215 : 290;
      if (width <= 0) {
        rafId = window.requestAnimationFrame(renderFrame);
        return;
      }

      if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);

      // Subtle camera shake when bumping an obstacle
      if (now < shakeEndRef.current) {
        const mag = ((shakeEndRef.current - now) / 260) * 5;
        ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag);
      }

      updateRunnerPhysics(p1AnimRef.current, 1, now);
      updateRunnerPhysics(p2AnimRef.current, 2, now);

      // Periodic victory fireworks when someone reaches the castle!
      const p1Won = p1AnimRef.current.visualStep >= TOTAL_STEPS - 0.05;
      const p2Won = !isSolo && p2AnimRef.current.visualStep >= TOTAL_STEPS - 0.05;
      if ((p1Won || p2Won) && now - lastFireworkRef.current > 650) {
        lastFireworkRef.current = now;
        const colors = ['#FBBF24', '#38BDF8', '#FB7185', '#34D399'];
        const col = colors[Math.floor(Math.random() * colors.length)];
        spawnBurst(
          TOTAL_STEPS - 0.4 + Math.random() * 1.1,
          55 + Math.random() * 35,
          col,
          p1Won ? 1 : 2,
          16,
          0.08
        );
      }

      // Sky background
      const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
      skyGrad.addColorStop(0, '#061228');
      skyGrad.addColorStop(1, '#102A54');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, height);

      // Twinkling stars
      for (let st = 0; st < 18; st++) {
        const sx = ((st * 97 + 23) % Math.max(100, width));
        const sy = 14 + ((st * 41) % 62);
        const alpha = 0.25 + 0.55 * Math.abs(Math.sin(now * 0.002 + st * 1.7));
        ctx.fillStyle = `rgba(248, 250, 252, ${alpha.toFixed(2)})`;
        ctx.fillRect(sx, sy, 2, 2);
      }

      // Soft scrolling clouds
      ctx.fillStyle = 'rgba(226, 232, 240, 0.13)';
      for (let c = 0; c < 4; c++) {
        const cx = ((c * 210 - now * 0.014) % (width + 140) + (width + 140)) % (width + 140) - 70;
        const cy = 28 + (c % 2) * 26;
        ctx.beginPath();
        ctx.arc(cx, cy, 16, 0, Math.PI * 2);
        ctx.arc(cx + 16, cy - 4, 20, 0, Math.PI * 2);
        ctx.arc(cx + 34, cy, 15, 0, Math.PI * 2);
        ctx.fill();
      }

      // Smooth camera tracking
      const stepPx = Math.max(66, Math.min(92, width / 7.5));
      const leftPad = 60;
      const leadStep = isSolo
        ? p1AnimRef.current.visualStep
        : Math.max(p1AnimRef.current.visualStep, p2AnimRef.current.visualStep);
      const visibleSteps = (width - leftPad - 70) / stepPx;
      const maxCamera = Math.max(0, TOTAL_STEPS - visibleSteps + 0.8);
      const cameraStep = Math.max(0, Math.min(maxCamera, leadStep - visibleSteps * 0.4));

      if (isSolo) {
        drawTrackLane(
          ctx,
          width,
          height - 34,
          p1AnimRef.current,
          '#EF4444',
          '#2563EB',
          'ماريو (الفريق الأحمر)',
          now,
          cameraStep,
          stepPx,
          leftPad
        );
      } else {
        drawTrackLane(
          ctx,
          width,
          114,
          p1AnimRef.current,
          '#EF4444',
          '#1D4ED8',
          'الفريق الأحمر',
          now,
          cameraStep,
          stepPx,
          leftPad
        );
        drawTrackLane(
          ctx,
          width,
          height - 34,
          p2AnimRef.current,
          '#38BDF8',
          '#0369A1',
          playMode === 'ai' ? 'الفريق الأزرق (ذكاء)' : 'الفريق الأزرق',
          now,
          cameraStep,
          stepPx,
          leftPad
        );
      }

      // Sparkle & dust particles
      particlesRef.current = particlesRef.current.filter((p) => {
        p.life += 16;
        if (p.life >= p.maxLife) return false;
        p.x += p.vx * 0.015;
        p.y += p.vy;
        p.vy += p.gravity;
        const alpha = 1 - p.life / p.maxLife;
        const laneGroundY = isSolo ? height - 34 : p.lane === 1 ? 114 : height - 34;
        const px = leftPad + (p.x - cameraStep) * stepPx;
        const py = laneGroundY - p.y;
        ctx.fillStyle = p.color;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(px, py, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        return true;
      });

      // Floating +10 / +20 score popups
      floatingTextsRef.current = floatingTextsRef.current.filter((ft) => {
        ft.life += 16;
        if (ft.life >= ft.maxLife) return false;
        const progress = ft.life / ft.maxLife;
        const alpha = progress < 0.2 ? progress * 5 : 1 - (progress - 0.2) / 0.8;
        const laneGroundY = isSolo ? height - 34 : ft.lane === 1 ? 114 : height - 34;
        const fx = leftPad + (ft.x - cameraStep) * stepPx;
        const fy = laneGroundY - ft.y - progress * 26;
        ctx.save();
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.fillStyle = ft.color;
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(ft.text, fx, fy);
        ctx.restore();
        return true;
      });

      ctx.restore();
      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, [isSolo, playMode]);

  const activeRunnerStep = turn === 1 ? p1Step : p2Step;
  const upcomingObstacle = obstacles.get(activeRunnerStep + 1);
  const isAnswered = selectedIdx !== null;

  return (
    <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-xl bg-[#070B14] border border-slate-800">
            <button
              type="button"
              onClick={() => resetGame('solo')}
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
              onClick={() => resetGame('ai')}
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
              onClick={() => resetGame('pvp')}
              className={`h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                playMode === 'pvp'
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-slate-100'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>فريقان</span>
            </button>
          </div>

          {playMode === 'ai' && (
            <div className="inline-flex p-1 rounded-xl bg-[#070B14] border border-slate-800">
              {(['easy', 'medium', 'hard'] as Difficulty[]).map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => {
                    setDifficulty(level);
                    resetGame('ai');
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
          onClick={() => resetGame(playMode)}
          className="h-9 px-3.5 rounded-xl bg-[#070B14] border border-slate-700 hover:border-sky-400 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
          <span>مغامرة جديدة</span>
        </button>
      </div>

      {/* Lesson Info Strip */}
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[#070B14] border border-slate-800 text-xs">
        <div className="flex items-center gap-2 text-slate-300 min-w-0">
          <BookOpen className="w-4 h-4 text-sky-400 shrink-0" />
          <span className="truncate">
            كل إجابة صحيحة تحرّك ماريو خطوة، وعند وجود عقبة يقفز فوقها ({lesson ? lesson.title : 'أسئلة عامة'})
          </span>
        </div>
        <span className="font-mono tabular-nums text-sky-300 shrink-0">
          المسافة: {TOTAL_STEPS} خطوات
        </span>
      </div>

      {/* HUD Stats */}
      {isSolo ? (
        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
            <div className="text-[11px] text-rose-300 font-semibold">تقدم ماريو</div>
            <div className="text-xl font-bold text-rose-400 font-mono tabular-nums mt-0.5">
              {p1Step} / {TOTAL_STEPS}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
            <div className="text-[11px] text-amber-300 font-semibold">العملات الذهبية</div>
            <div className="text-xl font-bold text-amber-400 font-mono tabular-nums mt-0.5 inline-flex items-center justify-center gap-1.5">
              <Coins className="w-4 h-4" />
              <span>{coins.p1}</span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
            <div className="text-[11px] text-slate-400">المحاولات (القلوب)</div>
            <div className="mt-1.5 flex items-center justify-center gap-1.5">
              {[0, 1, 2].map((i) => (
                <Heart
                  key={i}
                  className={`w-5 h-5 ${
                    i < hearts ? 'text-rose-500 fill-rose-500' : 'text-slate-700'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
            <div className="text-[11px] text-rose-300 font-semibold">الفريق الأحمر</div>
            <div className="text-xl font-bold text-rose-400 font-mono tabular-nums mt-0.5">
              {p1Step} / {TOTAL_STEPS}
            </div>
            <div className="text-[11px] text-slate-500 font-mono tabular-nums">
              نقاط: {coins.p1}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
            <div className="text-[11px] text-slate-400">الدور الآن</div>
            <div
              className={`text-sm font-bold mt-2 ${
                turn === 1 ? 'text-rose-400' : 'text-sky-400'
              }`}
            >
              {turn === 1 ? 'الفريق الأحمر' : playMode === 'ai' ? 'الفريق الأزرق (الذكاء)' : 'الفريق الأزرق'}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
            <div className="text-[11px] text-sky-300 font-semibold">
              {playMode === 'ai' ? 'الفريق الأزرق (الذكاء)' : 'الفريق الأزرق'}
            </div>
            <div className="text-xl font-bold text-sky-400 font-mono tabular-nums mt-0.5">
              {p2Step} / {TOTAL_STEPS}
            </div>
            <div className="text-[11px] text-slate-500 font-mono tabular-nums">
              نقاط: {coins.p2}
            </div>
          </div>
        </div>
      )}

      {/* Mario Side-Scrolling 2D Track Canvas */}
      <div
        ref={containerRef}
        dir="ltr"
        className="w-full rounded-2xl overflow-hidden border border-slate-800 bg-[#07142B]"
      >
        <canvas ref={canvasRef} className="block w-full" />
      </div>

      {/* Obstacle / Action Cue */}
      {winnerSide === null ? (
        <div className="space-y-4">
          <div
            className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex flex-wrap items-center justify-between gap-2 ${
              upcomingObstacle
                ? 'bg-amber-950/35 border-amber-500/40 text-amber-200'
                : 'bg-[#070B14] border-slate-800 text-sky-300'
            }`}
          >
            <div className="flex items-center gap-2">
              {upcomingObstacle ? (
                <>
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    عقبة أمام {turn === 1 ? 'الفريق الأحمر' : 'الفريق الأزرق'}! أجب صح ليقفز ماريو فوقها (+20 نقطة)
                  </span>
                </>
              ) : (
                <>
                  <Flag className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>
                    الطريق مفتوح — أجب صح ليتقدم {turn === 1 ? 'الفريق الأحمر' : 'الفريق الأزرق'} نحو القلعة (+10 نقاط)
                  </span>
                </>
              )}
            </div>
            {statusBanner && (
              <span className="text-slate-300 font-normal">{statusBanner}</span>
            )}
          </div>

          {/* Active Question Card */}
          <div className="p-5 rounded-2xl bg-[#070B14] border border-slate-800 space-y-4">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>{currentQuestion.sourceLabel}</span>
              <span>
                {isBotThinking
                  ? 'الفريق الأزرق (الذكاء) يفكر في الإجابة...'
                  : 'اختر الإجابة الصحيحة لتحريك ماريو'}
              </span>
            </div>

            <h3 className="text-base font-bold text-slate-50 leading-relaxed">
              {currentQuestion.question}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {currentQuestion.options.map((opt, idx) => {
                const isSelected = selectedIdx === idx;
                const isRight = idx === currentQuestion.correctIndex;

                let btnClass =
                  'bg-[#0B1120] border-slate-800 hover:border-sky-400 text-slate-100';
                if (isAnswered) {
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
                    disabled={isAnswered || isAnimating || isBotThinking}
                    onClick={() => handleSelectOption(idx)}
                    className={`w-full text-right p-3.5 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-3 transition-all duration-150 active:scale-[0.98] cursor-pointer disabled:cursor-default ${btnClass}`}
                  >
                    <span className="leading-relaxed">{opt}</span>
                    {isAnswered && isRight && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    )}
                    {isAnswered && isSelected && !isRight && (
                      <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>

            {isAnswered && (
              <p className="text-xs text-slate-300 bg-[#0B1120] border border-slate-800 rounded-xl px-3.5 py-2.5 leading-relaxed">
                {currentQuestion.explanation}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="p-6 rounded-2xl bg-[#070B14] border border-slate-800 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-400 flex items-center justify-center">
            <Trophy className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <h3 className="text-xl font-bold text-slate-50">
              {winnerSide === 1
                ? isSolo
                  ? 'ممتاز! وصل ماريو إلى القلعة بنجاح!'
                  : 'فاز الفريق الأحمر بالسباق إلى القلعة!'
                : winnerSide === 2
                  ? playMode === 'ai'
                    ? 'وصل الفريق الأزرق (الذكاء) إلى القلعة أولاً!'
                    : 'فاز الفريق الأزرق بالسباق إلى القلعة!'
                  : 'انتهت محاولات ماريو قبل الوصول للقلعة!'}
            </h3>
            <p className="text-xs text-slate-400 font-mono tabular-nums">
              {isSolo
                ? `العملات المجمعة: ${coins.p1} · الخطوات المقطوعة: ${p1Step}/${TOTAL_STEPS}`
                : `الفريق الأحمر: ${coins.p1} نقطة · الفريق الأزرق: ${coins.p2} نقطة`}
            </p>
          </div>

          <button
            type="button"
            onClick={() => resetGame(playMode)}
            className="h-10 px-6 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>العب مغامرة جديدة</span>
          </button>
        </div>
      )}
    </div>
  );
};
