import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BatteryCharging,
  CheckCircle2,
  Crosshair,
  Play,
  RotateCcw,
  Shield,
  Snowflake,
  Sparkles,
  Trophy,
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

interface SpaceDefenseGameProps {
  lesson: LessonPackage | null;
  onStatsChange?: () => void;
}

type DefensePhase = 'TITLE_MENU' | 'PLAYING' | 'GAME_OVER';
type Difficulty = 'normal' | 'hard';

interface EnemyUnit {
  id: number;
  x: number;
  y: number;
  baseY: number;
  speed: number;
  hp: number;
  maxHp: number;
  radius: number;
  phaseOffset: number;
  kind: 'drone' | 'meteor' | 'cruiser';
}

interface LaserBeam {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  ttl: number;
  color: string;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ttl: number;
  color: string;
}

const LOGICAL_W = 640;
const LOGICAL_H = 340;
const TURRET_X = 588;
const TURRET_Y = LOGICAL_H / 2;
const SHIELD_LINE_X = 548;
const MAX_ENERGY = 6;
const TOTAL_WAVES = 3;

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export const SpaceDefenseGame: React.FC<SpaceDefenseGameProps> = ({
  lesson,
  onStatsChange,
}) => {
  const questionBank = useMemo(() => buildLessonQuestionBank(lesson), [lesson]);

  const [phase, setPhase] = useState<DefensePhase>('TITLE_MENU');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [score, setScore] = useState<number>(0);
  const [shieldHp, setShieldHp] = useState<number>(100);
  const [energy, setEnergy] = useState<number>(MAX_ENERGY);
  const [freezeCharges, setFreezeCharges] = useState<number>(1);
  const [wave, setWave] = useState<number>(1);
  const [won, setWon] = useState<boolean>(false);
  const [activeQuestion, setActiveQuestion] = useState<GameLessonQuestion | null>(null);
  const [chosenIdx, setChosenIdx] = useState<number | null>(null);
  const [statusNote, setStatusNote] = useState<string>(
    'انقر على المركبات الفضائية لتدميرها بالليزر، وأجب عن الأسئلة لإعادة شحن الطاقة'
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const questionTimerRef = useRef<number | null>(null);
  const usedIdsRef = useRef<Set<string>>(new Set());
  const recordedRef = useRef<boolean>(false);

  // Mutable simulation state inside RAF
  const simRef = useRef({
    enemies: [] as EnemyUnit[],
    beams: [] as LaserBeam[],
    particles: [] as BurstParticle[],
    stars: Array.from({ length: 42 }, () => ({
      x: Math.random() * LOGICAL_W,
      y: Math.random() * LOGICAL_H,
      size: 1 + Math.random() * 1.8,
      speed: 12 + Math.random() * 24,
    })),
    nextId: 1,
    spawnedInWave: 0,
    killedInWave: 0,
    waveTarget: 6,
    spawnTimer: 0.4,
    freezeRemaining: 0,
    turretAngle: Math.PI,
    shieldHp: 100,
    energy: MAX_ENERGY,
    wave: 1,
    score: 0,
    lastTs: 0,
  });

  const drawQuestion = useCallback((): GameLessonQuestion => {
    if (usedIdsRef.current.size >= questionBank.length) {
      usedIdsRef.current.clear();
    }
    const q = pickNextLessonQuestion(questionBank, usedIdsRef.current);
    usedIdsRef.current.add(q.id);
    return q;
  }, [questionBank]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (questionTimerRef.current !== null) window.clearTimeout(questionTimerRef.current);
    };
  }, []);

  const endDefense = useCallback(
    (didWin: boolean, finalScore: number) => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      setPhase('GAME_OVER');
      setWon(didWin);

      if (recordedRef.current) return;
      recordedRef.current = true;

      if (didWin) {
        gameAudio.win();
      } else {
        gameAudio.lose();
      }

      saveGameStats((prev) => ({
        ...prev,
        defenseWins: didWin ? prev.defenseWins + 1 : prev.defenseWins,
        defenseBestScore: Math.max(prev.defenseBestScore, finalScore),
      }));
      onStatsChange?.();
    },
    [onStatsChange]
  );

  const startDefense = useCallback(
    (selectedDifficulty: Difficulty = difficulty) => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (questionTimerRef.current !== null) window.clearTimeout(questionTimerRef.current);
      usedIdsRef.current.clear();
      recordedRef.current = false;

      simRef.current = {
        ...simRef.current,
        enemies: [],
        beams: [],
        particles: [],
        nextId: 1,
        spawnedInWave: 0,
        killedInWave: 0,
        waveTarget: 6,
        spawnTimer: 0.35,
        freezeRemaining: 0,
        turretAngle: Math.PI,
        shieldHp: 100,
        energy: MAX_ENERGY,
        wave: 1,
        score: 0,
        lastTs: performance.now(),
      };

      setDifficulty(selectedDifficulty);
      setScore(0);
      setShieldHp(100);
      setEnergy(MAX_ENERGY);
      setFreezeCharges(1);
      setWave(1);
      setWon(false);
      setActiveQuestion(drawQuestion());
      setChosenIdx(null);
      setPhase('PLAYING');
      setStatusNote('انقر على الأجسام المقتربة لتوجيه مدفع الليزر نحوها!');
    },
    [difficulty, drawQuestion]
  );

  // Main Animation & Simulation Loop
  useEffect(() => {
    if (phase !== 'PLAYING') {
      // Draw static backdrop on TITLE_MENU or GAME_OVER
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
        const grad = ctx.createLinearGradient(0, 0, LOGICAL_W, 0);
        grad.addColorStop(0, '#050914');
        grad.addColorStop(1, '#0D1B36');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
      }
      return;
    }

    const step = (ts: number) => {
      const sim = simRef.current;
      const dt = Math.min(0.05, Math.max(0.008, (ts - sim.lastTs) / 1000));
      sim.lastTs = ts;

      const speedMult = (difficulty === 'hard' ? 1.25 : 1) * (1 + (sim.wave - 1) * 0.18);
      if (sim.freezeRemaining > 0) {
        sim.freezeRemaining = Math.max(0, sim.freezeRemaining - dt);
      }

      // Spawn wave enemies
      sim.spawnTimer -= dt;
      if (sim.spawnedInWave < sim.waveTarget && sim.spawnTimer <= 0) {
        const yLane = 44 + Math.random() * (LOGICAL_H - 88);
        const roll = Math.random();
        const kind: EnemyUnit['kind'] =
          sim.wave >= 2 && roll > 0.72 ? 'cruiser' : roll > 0.4 ? 'meteor' : 'drone';
        const hp = kind === 'cruiser' ? 2 : 1;
        sim.enemies.push({
          id: sim.nextId++,
          x: -24,
          y: yLane,
          baseY: yLane,
          speed: (kind === 'cruiser' ? 36 : kind === 'meteor' ? 54 : 46) * speedMult,
          hp,
          maxHp: hp,
          radius: kind === 'cruiser' ? 22 : kind === 'meteor' ? 18 : 16,
          phaseOffset: Math.random() * Math.PI * 2,
          kind,
        });
        sim.spawnedInWave += 1;
        sim.spawnTimer = Math.max(0.95, 1.85 - sim.wave * 0.2);
      }

      // Update enemies
      const motionScale = sim.freezeRemaining > 0 ? 0.28 : 1;
      for (let i = sim.enemies.length - 1; i >= 0; i--) {
        const e = sim.enemies[i];
        e.x += e.speed * motionScale * dt;
        e.y = e.baseY + Math.sin(ts * 0.003 + e.phaseOffset) * 14;

        if (e.x >= SHIELD_LINE_X - e.radius) {
          // Impact shield base
          sim.enemies.splice(i, 1);
          sim.killedInWave += 1;
          sim.shieldHp = Math.max(0, sim.shieldHp - (e.kind === 'cruiser' ? 28 : 20));
          setShieldHp(sim.shieldHp);
          gameAudio.lose();

          for (let p = 0; p < 12; p++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 40 + Math.random() * 90;
            sim.particles.push({
              x: SHIELD_LINE_X,
              y: e.y,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              ttl: 0.45,
              color: '#fb7185',
            });
          }

          if (sim.shieldHp <= 0) {
            endDefense(false, sim.score);
            return;
          }
        }
      }

      // Check wave advance
      if (sim.killedInWave >= sim.waveTarget && sim.enemies.length === 0) {
        if (sim.wave >= TOTAL_WAVES) {
          const finalScore = sim.score + sim.shieldHp;
          sim.score = finalScore;
          setScore(finalScore);
          endDefense(true, finalScore);
          return;
        }
        sim.wave += 1;
        sim.spawnedInWave = 0;
        sim.killedInWave = 0;
        sim.waveTarget = 6 + sim.wave * 2;
        sim.spawnTimer = 1.0;
        sim.energy = Math.min(MAX_ENERGY, sim.energy + 2);
        setWave(sim.wave);
        setEnergy(sim.energy);
        setStatusNote(`بدأت الموجة ${sim.wave}! استعد لصد المركبات الأسرع`);
      }

      // Update beams & particles & stars
      for (const s of sim.stars) {
        s.x += s.speed * dt;
        if (s.x > LOGICAL_W) s.x = 0;
      }
      for (let i = sim.beams.length - 1; i >= 0; i--) {
        sim.beams[i].ttl -= dt;
        if (sim.beams[i].ttl <= 0) sim.beams.splice(i, 1);
      }
      for (let i = sim.particles.length - 1; i >= 0; i--) {
        const p = sim.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.ttl -= dt;
        if (p.ttl <= 0) sim.particles.splice(i, 1);
      }

      // Render
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        const bgGrad = ctx.createLinearGradient(0, 0, LOGICAL_W, 0);
        bgGrad.addColorStop(0, '#040814');
        bgGrad.addColorStop(1, '#0F1C3A');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

        // Stars
        for (const s of sim.stars) {
          ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
          ctx.fillRect(s.x, s.y, s.size, s.size);
        }

        // Freeze overlay tint
        if (sim.freezeRemaining > 0) {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
          ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
        }

        // Shield Energy Barrier Arc
        ctx.strokeStyle =
          sim.shieldHp > 40 ? 'rgba(56, 189, 248, 0.75)' : 'rgba(251, 113, 133, 0.85)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(LOGICAL_W + 40, TURRET_Y, 132, Math.PI * 0.68, Math.PI * 1.32);
        ctx.stroke();

        // Defense Base & Rotating Laser Turret
        ctx.save();
        ctx.translate(TURRET_X, TURRET_Y);
        ctx.fillStyle = '#0B1120';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.rotate(sim.turretAngle);
        ctx.fillStyle = '#38bdf8';
        drawRoundedRectPath(ctx, 4, -5, 24, 10, 4);
        ctx.fill();
        ctx.restore();

        // Laser beams
        for (const b of sim.beams) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, b.ttl * 4);
          ctx.strokeStyle = b.color;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(b.x1, b.y1);
          ctx.lineTo(b.x2, b.y2);
          ctx.stroke();
          ctx.restore();
        }

        // Enemy units
        for (const e of sim.enemies) {
          ctx.save();
          ctx.translate(e.x, e.y);

          if (e.kind === 'cruiser') {
            ctx.fillStyle = '#f59e0b';
            ctx.strokeStyle = '#fef3c7';
            ctx.lineWidth = 2;
            drawRoundedRectPath(ctx, -20, -14, 40, 28, 8);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#0f172a';
            ctx.font = 'bold 11px monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(`HP ${e.hp}`, 0, 1);
          } else if (e.kind === 'meteor') {
            ctx.fillStyle = '#a855f7';
            ctx.strokeStyle = '#e9d5ff';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(0, 0, e.radius, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          } else {
            ctx.fillStyle = '#fb7185';
            ctx.strokeStyle = '#ffe4e6';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(e.radius, 0);
            ctx.lineTo(-e.radius, -12);
            ctx.lineTo(-e.radius * 0.55, 0);
            ctx.lineTo(-e.radius, 12);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }

          ctx.restore();
        }

        // Explosion particles
        for (const p of sim.particles) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.ttl * 2);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [difficulty, endDefense, phase]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (phase !== 'PLAYING') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const clickX = ((e.clientX - rect.left) / rect.width) * LOGICAL_W;
    const clickY = ((e.clientY - rect.top) / rect.height) * LOGICAL_H;

    const sim = simRef.current;
    if (sim.energy <= 0) {
      gameAudio.lose();
      setStatusNote('نفدت طاقة المدفع! أجب عن السؤال بالأسفل لشحن الليزر فوراً');
      return;
    }

    // Find closest enemy within generous touch radius (44px)
    let hitIndex = -1;
    let bestDist = 48;
    sim.enemies.forEach((enemy, idx) => {
      const dist = Math.hypot(enemy.x - clickX, enemy.y - clickY);
      if (dist < bestDist) {
        bestDist = dist;
        hitIndex = idx;
      }
    });

    sim.energy -= 1;
    setEnergy(sim.energy);

    const targetX = hitIndex >= 0 ? sim.enemies[hitIndex].x : clickX;
    const targetY = hitIndex >= 0 ? sim.enemies[hitIndex].y : clickY;
    sim.turretAngle = Math.atan2(targetY - TURRET_Y, targetX - TURRET_X);
    sim.beams.push({
      x1: TURRET_X,
      y1: TURRET_Y,
      x2: targetX,
      y2: targetY,
      ttl: 0.22,
      color: hitIndex >= 0 ? '#38bdf8' : '#64748b',
    });

    if (hitIndex >= 0) {
      const target = sim.enemies[hitIndex];
      target.hp -= 1;
      gameAudio.move();

      for (let p = 0; p < 8; p++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 30 + Math.random() * 80;
        sim.particles.push({
          x: target.x,
          y: target.y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          ttl: 0.35,
          color: '#38bdf8',
        });
      }

      if (target.hp <= 0) {
        sim.enemies.splice(hitIndex, 1);
        sim.killedInWave += 1;
        const pts = target.kind === 'cruiser' ? 30 : 15;
        sim.score += pts;
        setScore(sim.score);
        gameAudio.match();
      }
    }
  };

  const handleFreezePulse = () => {
    if (phase !== 'PLAYING' || freezeCharges <= 0) return;
    simRef.current.freezeRemaining = 4.5;
    setFreezeCharges((c) => c - 1);
    gameAudio.coin();
    setStatusNote('تم تفعيل نبضة التجميد! تباطأت جميع التهديدات لـ 4.5 ثوانٍ');
  };

  const handleQuizAnswer = (idx: number) => {
    if (phase !== 'PLAYING' || !activeQuestion || chosenIdx !== null) return;
    setChosenIdx(idx);
    const isCorrect = idx === activeQuestion.correctIndex;

    if (isCorrect) {
      gameAudio.match();
      const sim = simRef.current;
      sim.energy = MAX_ENERGY;
      sim.shieldHp = Math.min(100, sim.shieldHp + 15);
      sim.score += 20;
      setEnergy(MAX_ENERGY);
      setShieldHp(sim.shieldHp);
      setScore(sim.score);
      setFreezeCharges((c) => Math.min(2, c + 1));
      setStatusNote('طاقة كاملة! تم شحن المدفع + تقوية الدرع + شحنة تجميد');
    } else {
      gameAudio.lose();
      const sim = simRef.current;
      sim.energy = Math.min(MAX_ENERGY, sim.energy + 2);
      setEnergy(sim.energy);
      setStatusNote('شحن طوارئ (+2 طاقة). ركز في السؤال التالي للشحن الكامل!');
    }

    questionTimerRef.current = window.setTimeout(() => {
      setChosenIdx(null);
      setActiveQuestion(drawQuestion());
    }, 750);
  };

  return (
    <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-5 space-y-4">
      {/* Top Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => startDefense('normal')}
            className={`h-9 px-3.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
              difficulty === 'normal'
                ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                : 'bg-[#070B14] border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            دفاع عادي
          </button>
          <button
            type="button"
            onClick={() => startDefense('hard')}
            className={`h-9 px-3.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
              difficulty === 'hard'
                ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                : 'bg-[#070B14] border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            دفاع متقدم
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={phase !== 'PLAYING' || freezeCharges <= 0}
            onClick={handleFreezePulse}
            className="h-9 px-3.5 rounded-xl bg-[#070B14] border border-cyan-500/40 hover:border-cyan-400 disabled:opacity-40 text-xs font-medium text-cyan-300 inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
          >
            <Snowflake className="w-4 h-4" />
            <span>تجميد ({freezeCharges})</span>
          </button>

          <button
            type="button"
            onClick={() => startDefense(difficulty)}
            className="h-9 px-3.5 rounded-xl bg-[#070B14] border border-slate-800 hover:border-sky-400 text-xs font-medium text-slate-300 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>إعادة الدفاع</span>
          </button>
        </div>
      </div>

      {/* HUD */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="bg-[#070B14] border border-slate-800 rounded-xl p-3 flex items-center justify-between">
          <span className="text-xs text-slate-400">درع القاعدة</span>
          <span
            className={`text-sm font-bold font-mono tabular-nums inline-flex items-center gap-1 ${
              shieldHp <= 30 ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            <Shield className="w-4 h-4" />
            {shieldHp}%
          </span>
        </div>

        <div className="bg-[#070B14] border border-slate-800 rounded-xl p-3 flex items-center justify-between">
          <span className="text-xs text-slate-400">طاقة الليزر</span>
          <span
            className={`text-sm font-bold font-mono tabular-nums inline-flex items-center gap-1 ${
              energy === 0 ? 'text-amber-400 animate-pulse' : 'text-sky-400'
            }`}
          >
            <Zap className="w-4 h-4" />
            {energy}/{MAX_ENERGY}
          </span>
        </div>

        <div className="bg-[#070B14] border border-slate-800 rounded-xl p-3 flex items-center justify-between">
          <span className="text-xs text-slate-400">الموجة</span>
          <span className="text-sm font-bold font-mono tabular-nums text-slate-200 inline-flex items-center gap-1">
            <Crosshair className="w-4 h-4 text-sky-400" />
            {wave}/{TOTAL_WAVES}
          </span>
        </div>

        <div className="bg-[#070B14] border border-slate-800 rounded-xl p-3 flex items-center justify-between">
          <span className="text-xs text-slate-400">النقاط</span>
          <span className="text-sm font-bold font-mono tabular-nums text-amber-400 inline-flex items-center gap-1">
            <Trophy className="w-4 h-4" />
            {score}
          </span>
        </div>
      </div>

      {/* Canvas Arena */}
      <div className="relative rounded-2xl overflow-hidden border border-slate-800 bg-[#040814]">
        <canvas
          ref={canvasRef}
          width={LOGICAL_W}
          height={LOGICAL_H}
          onPointerDown={handleCanvasPointerDown}
          className="w-full aspect-[640/340] block cursor-crosshair touch-none"
        />

        {phase === 'TITLE_MENU' && (
          <div className="absolute inset-0 bg-[#050914]/85 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-sky-500/20 border border-sky-400 text-sky-300 flex items-center justify-center">
              <Shield className="w-7 h-7" />
            </div>
            <div className="space-y-1 max-w-md">
              <h3 className="text-lg font-bold text-slate-50">حماية القاعدة الفضائية</h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                اضغط مباشرة على المركبات والنيازك لتطلق عليها أشعة الليزر، وأجب عن أسئلة الدرس بالأسفل
                لإعادة شحن الطاقة وتقوية الدرع!
              </p>
            </div>
            <button
              type="button"
              onClick={() => startDefense(difficulty)}
              className="h-11 px-6 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>ابدأ الدفاع الآن</span>
            </button>
          </div>
        )}

        {phase === 'GAME_OVER' && (
          <div className="absolute inset-0 bg-[#050914]/88 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center space-y-4">
            <div
              className={`w-14 h-14 rounded-2xl border flex items-center justify-center ${
                won
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                  : 'bg-rose-500/20 border-rose-400 text-rose-300'
              }`}
            >
              <Trophy className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-slate-50">
                {won ? 'تمت حماية القاعدة بنجاح!' : 'تحطم الدرع الواقي للقاعدة'}
              </h3>
              <p className="text-xs text-slate-300 font-mono tabular-nums">
                النقاط النهائية: {score} · وصلت إلى الموجة {wave}
              </p>
            </div>
            <button
              type="button"
              onClick={() => startDefense(difficulty)}
              className="h-10 px-6 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>دفاع جديد</span>
            </button>
          </div>
        )}
      </div>

      {/* Live Energy Recharge Quiz Panel */}
      <div className="bg-[#070B14] border border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-sky-400 inline-flex items-center gap-1.5">
            <BatteryCharging className="w-4 h-4" />
            شحن الطاقة والدرع بالإجابة عن السؤال
          </span>
          <span className="text-xs text-slate-400">{statusNote}</span>
        </div>

        {phase === 'PLAYING' && activeQuestion ? (
          <>
            <p className="text-sm font-bold text-slate-100">{activeQuestion.question}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {activeQuestion.options.map((opt, idx) => {
                const isPicked = chosenIdx === idx;
                const isRight = idx === activeQuestion.correctIndex;
                let style =
                  'bg-[#0B1120] border-slate-800 hover:border-sky-400 text-slate-200';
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
                    onClick={() => handleQuizAnswer(idx)}
                    className={`text-right px-3.5 py-2.5 rounded-xl border text-xs font-medium transition-colors flex items-center justify-between gap-2 cursor-pointer ${style}`}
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
          </>
        ) : (
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Sparkles className="w-4 h-4 text-sky-400" />
            <span>ستظهر هنا أسئلة الشحن السريع أثناء تشغيل الدفاعات الفضائية.</span>
          </div>
        )}
      </div>
    </div>
  );
};
