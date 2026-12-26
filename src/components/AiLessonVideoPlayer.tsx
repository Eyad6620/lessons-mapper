import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clapperboard,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Subtitles,
  AlertCircle,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import type { LessonPackage } from '../types/lesson';
import { getUiText, type UiLanguage } from '../utils/i18n';
import { parseApiJson } from '../utils/apiResponse';

interface VideoScene {
  sceneNumber: number;
  sceneTitle: string;
  backdrop: 'classroom' | 'lab' | 'space' | 'arcade' | 'stage';
  mentorMood: 'excited' | 'funny' | 'genius' | 'shocked';
  studentMood: 'confused' | 'laughing' | 'amazed' | 'facepalm';
  visualIllustration:
    | 'lightbulb'
    | 'balance'
    | 'gear'
    | 'atom'
    | 'graph'
    | 'rocket'
    | 'magnifier'
    | 'trophy';
  mentorLine: string;
  studentLine: string;
  boardHeadline: string;
  boardKeyPoint: string;
  comedyTag: string;
  startRatio: number;
  midRatio: number;
  endRatio: number;
  eventSteps?: string[];
}

interface GeneratedEpisode {
  episodeTitle: string;
  audioUrl: string;
  scenes: VideoScene[];
}

interface AiLessonVideoPlayerProps {
  lesson: LessonPackage;
  uiLang: UiLanguage;
}

const SPEED_STEPS = [0.75, 0.85, 1, 1.25] as const;

function base64ToBlobUrl(base64: string, mimeType = 'audio/wav'): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

interface AnimeThemePalette {
  wallTop: string;
  wallBottom: string;
  wainscot: string;
  windowSkyTop: string;
  windowSkyBottom: string;
  sunBeam: string;
  boardFill: string;
  boardAccent: string;
  floorTop: string;
  floorBottom: string;
}

const ANIME_BACKDROPS: Record<VideoScene['backdrop'], AnimeThemePalette> = {
  classroom: {
    wallTop: '#243146',
    wallBottom: '#182234',
    wainscot: '#3f2c1f',
    windowSkyTop: '#38bdf8',
    windowSkyBottom: '#fde68a',
    sunBeam: 'rgba(254, 240, 138, 0.11)',
    boardFill: '#12372a',
    boardAccent: '#34d399',
    floorTop: '#4a3222',
    floorBottom: '#2d1d13',
  },
  lab: {
    wallTop: '#172a3a',
    wallBottom: '#0f1c28',
    wainscot: '#1e3a4c',
    windowSkyTop: '#06b6d4',
    windowSkyBottom: '#bae6fd',
    sunBeam: 'rgba(103, 232, 249, 0.1)',
    boardFill: '#0e2f38',
    boardAccent: '#22d3ee',
    floorTop: '#283848',
    floorBottom: '#16202b',
  },
  space: {
    wallTop: '#181838',
    wallBottom: '#0c0d22',
    wainscot: '#232046',
    windowSkyTop: '#0f172a',
    windowSkyBottom: '#4c1d95',
    sunBeam: 'rgba(167, 139, 250, 0.1)',
    boardFill: '#141b38',
    boardAccent: '#a5b4fc',
    floorTop: '#2a2442',
    floorBottom: '#151226',
  },
  arcade: {
    wallTop: '#2a183b',
    wallBottom: '#140c24',
    wainscot: '#3b1d4a',
    windowSkyTop: '#ec4899',
    windowSkyBottom: '#fb923c',
    sunBeam: 'rgba(244, 114, 182, 0.1)',
    boardFill: '#1c1836',
    boardAccent: '#f472b6',
    floorTop: '#352242',
    floorBottom: '#1c1126',
  },
  stage: {
    wallTop: '#2c1f1a',
    wallBottom: '#140f0e',
    wainscot: '#452b1f',
    windowSkyTop: '#f59e0b',
    windowSkyBottom: '#fef08a',
    sunBeam: 'rgba(251, 191, 36, 0.12)',
    boardFill: '#182b24',
    boardAccent: '#fbbf24',
    floorTop: '#4c3020',
    floorBottom: '#281810',
  },
};

const ChalkBoardDrawing: React.FC<{
  illustration: VideoScene['visualIllustration'];
  accent: string;
}> = ({ illustration, accent }) => {
  switch (illustration) {
    case 'atom':
      return (
        <g stroke={accent} strokeWidth="2" fill="none" opacity="0.9">
          <ellipse cx="0" cy="0" rx="22" ry="8" transform="rotate(28)" />
          <ellipse cx="0" cy="0" rx="22" ry="8" transform="rotate(-28)" />
          <ellipse cx="0" cy="0" rx="22" ry="8" transform="rotate(90)" />
          <circle cx="0" cy="0" r="4.5" fill="#fde68a" stroke="none" />
          <circle cx="18" cy="4" r="2.2" fill="#38bdf8" stroke="none" />
          <circle cx="-15" cy="-7" r="2.2" fill="#f472b6" stroke="none" />
        </g>
      );
    case 'gear':
      return (
        <g stroke={accent} strokeWidth="2.2" fill="none" opacity="0.9">
          <circle cx="-6" cy="2" r="11" strokeDasharray="4 3" />
          <circle cx="-6" cy="2" r="4.5" />
          <circle cx="13" cy="-8" r="7.5" stroke="#fde68a" strokeDasharray="3 2.5" />
          <circle cx="13" cy="-8" r="2.8" stroke="#fde68a" />
        </g>
      );
    case 'graph':
      return (
        <g stroke={accent} strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M-20 15 L-20 -16 M-22 15 L22 15" stroke="#e2e8f0" opacity="0.8" />
          <path d="M-16 11 L-5 3 L4 6 L17 -12" stroke="#fde68a" strokeWidth="2.6" />
          <path d="M12 -12 L18 -13 L17 -6" stroke="#fde68a" strokeWidth="2.4" />
        </g>
      );
    case 'balance':
      return (
        <g stroke={accent} strokeWidth="2" fill="none" strokeLinecap="round">
          <line x1="0" y1="-15" x2="0" y2="15" />
          <line x1="-10" y1="15" x2="10" y2="15" />
          <line x1="-18" y1="-10" x2="18" y2="-6" stroke="#fde68a" strokeWidth="2.4" />
          <path d="M-22 4 L-18 -10 L-14 4 Z" />
          <path d="M14 8 L18 -6 L22 8 Z" />
        </g>
      );
    case 'rocket':
      return (
        <g stroke={accent} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M0 -18 C8 -10, 9 2, 6 12 L-6 12 C-9 2, -8 -10, 0 -18 Z" fill="rgba(56,189,248,0.16)" />
          <circle cx="0" cy="-3" r="3.5" stroke="#fde68a" />
          <path d="M-7 6 L-13 13 L-6 12 M7 6 L13 13 L6 12" />
          <path d="M-3 14 L0 21 L3 14" stroke="#fb923c" />
        </g>
      );
    case 'magnifier':
      return (
        <g stroke={accent} strokeWidth="2.3" fill="none" strokeLinecap="round">
          <circle cx="-4" cy="-4" r="12" fill="rgba(255,255,255,0.06)" />
          <line x1="5" y1="5" x2="17" y2="17" stroke="#fde68a" strokeWidth="3.2" />
          <path d="M-9 -7 A7 7 0 0 1 -1 -11" stroke="#ffffff" strokeWidth="1.6" />
        </g>
      );
    case 'trophy':
      return (
        <g stroke="#fde68a" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M-11 -14 L11 -14 L9 1 C8 6, 4 9, 0 9 C-4 9, -8 6, -9 1 Z" fill="rgba(251,191,36,0.15)" />
          <path d="M-11 -10 C-17 -10, -17 -2, -10 -1 M11 -10 C17 -10, 17 -2, 10 -1" />
          <line x1="0" y1="9" x2="0" y2="15" />
          <line x1="-8" y1="15" x2="8" y2="15" />
        </g>
      );
    case 'lightbulb':
    default:
      return (
        <g stroke="#fde68a" strokeWidth="2" fill="none" strokeLinecap="round">
          <path d="M0 -13 C-8 -13, -11 -6, -8 0 C-6 3, -5 5, -5 8 L5 8 C5 5, 6 3, 8 0 C11 -6, 8 -13, 0 -13 Z" fill="rgba(253,230,138,0.16)" />
          <line x1="-4" y1="12" x2="4" y2="12" />
          <line x1="-3" y1="15" x2="3" y2="15" />
          <line x1="0" y1="-19" x2="0" y2="-16" />
          <line x1="-15" y1="-6" x2="-12" y2="-5" />
          <line x1="15" y1="-6" x2="12" y2="-5" />
        </g>
      );
  }
};

/**
 * Standing Anime Professor with cel shading, two articulated gesturing hands,
 * blinking eyes, anime glasses glint, and pointer stick near the blackboard.
 */
const AnimeStandingTeacher: React.FC<{
  mood: VideoScene['mentorMood'];
  speaking: boolean;
}> = ({ mood, speaking }) => {
  const [mouthOpen, setMouthOpen] = useState(0);
  const [blinking, setBlinking] = useState(false);

  useEffect(() => {
    if (!speaking) {
      setMouthOpen(0);
      return;
    }
    const id = window.setInterval(() => {
      setMouthOpen((prev) => (prev + 1) % 3);
    }, 150);
    return () => window.clearInterval(id);
  }, [speaking]);

  useEffect(() => {
    let blinkTimeoutId: number | null = null;
    const id = window.setInterval(() => {
      setBlinking(true);
      if (blinkTimeoutId !== null) window.clearTimeout(blinkTimeoutId);
      blinkTimeoutId = window.setTimeout(() => {
        setBlinking(false);
        blinkTimeoutId = null;
      }, 130);
    }, 3600);
    return () => {
      window.clearInterval(id);
      if (blinkTimeoutId !== null) window.clearTimeout(blinkTimeoutId);
    };
  }, []);

  return (
    <g transform="translate(532, 134)">
      {/* Floor contact shadow */}
      <ellipse cx="0" cy="272" rx="34" ry="8" fill="rgba(0,0,0,0.42)" />

      {/* Stick-Figure Standing Legs & Feet */}
      <g strokeLinecap="round" strokeLinejoin="round">
        {/* Outer outline for contrast against any backdrop */}
        <path d="M0 184 L-20 266 M-20 266 L-32 266" fill="none" stroke="#0f172a" strokeWidth="10" />
        <path d="M0 184 L20 266 M20 266 L32 266" fill="none" stroke="#0f172a" strokeWidth="10" />
        {/* Crisp stick legs */}
        <path d="M0 184 L-20 266 M-20 266 L-32 266" fill="none" stroke="#f8fafc" strokeWidth="5.2" />
        <path d="M0 184 L20 266 M20 266 L32 266" fill="none" stroke="#f8fafc" strokeWidth="5.2" />
      </g>

      {/* Breathing / Expressive Stick Upper Body */}
      <motion.g
        animate={
          speaking
            ? { y: [0, -3.5, 0], rotate: [0, -1.2, 1, 0] }
            : { y: [0, -1.5, 0], rotate: 0 }
        }
        transition={{ repeat: Infinity, duration: speaking ? 0.9 : 3.2, ease: 'easeInOut' }}
        style={{ originX: '0px', originY: '184px' }}
      >
        {/* Board-side Stick Arm pointing at chalkboard with pointer */}
        <motion.g
          animate={
            speaking
              ? { rotate: [6, -18, -8, -22, 6] }
              : { rotate: [0, -4, 0] }
          }
          transition={{ repeat: Infinity, duration: speaking ? 1.5 : 3.6, ease: 'easeInOut' }}
          style={{ originX: '0px', originY: '84px' }}
        >
          <path d="M0 84 L-40 100 L-68 76" fill="none" stroke="#0f172a" strokeWidth="9.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M0 84 L-40 100 L-68 76" fill="none" stroke="#f8fafc" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="-68" cy="76" r="5" fill="#f8fafc" stroke="#0f172a" strokeWidth="2" />
          {/* Teacher pointer stick pointing toward chalkboard */}
          <line
            x1="-68"
            y1="75"
            x2="-106"
            y2="28"
            stroke="#d97706"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <circle cx="-107" cy="27" r="3.2" fill="#ef4444" />
        </motion.g>

        {/* Stick Spine Torso */}
        <line x1="0" y1="60" x2="0" y2="184" stroke="#0f172a" strokeWidth="10.5" strokeLinecap="round" />
        <line x1="0" y1="60" x2="0" y2="184" stroke="#f8fafc" strokeWidth="5.6" strokeLinecap="round" />

        {/* Teacher Tie Accent on Stick Torso */}
        <polygon points="-4,70 4,70 6,104 0,113 -6,104" fill="#0284c7" stroke="#0f172a" strokeWidth="1.8" />

        {/* Round Stick-Figure Head with Glasses & Expressive Face */}
        <g>
          <circle cx="0" cy="28" r="30" fill="#fffbeb" stroke="#0f172a" strokeWidth="3.2" />

          {/* Eyes */}
          <g transform={`scale(1, ${blinking ? 0.12 : 1})`} style={{ transformOrigin: '0px 25px' }}>
            <circle cx="-11" cy="25" r="3.5" fill="#0f172a" />
            <circle cx="-12" cy="23.8" r="1.1" fill="#ffffff" />
            <circle cx="11" cy="25" r="3.5" fill="#0f172a" />
            <circle cx="10" cy="23.8" r="1.1" fill="#ffffff" />
          </g>

          {/* Expressive Eyebrows */}
          {mood === 'shocked' ? (
            <>
              <path d="M-17 14 Q-11 9 -5 14" fill="none" stroke="#0f172a" strokeWidth="2.4" strokeLinecap="round" />
              <path d="M5 14 Q11 9 17 14" fill="none" stroke="#0f172a" strokeWidth="2.4" strokeLinecap="round" />
            </>
          ) : mood === 'genius' ? (
            <>
              <path d="M-17 16 L-5 18" fill="none" stroke="#0f172a" strokeWidth="2.4" strokeLinecap="round" />
              <path d="M5 17 Q12 13 18 16" fill="none" stroke="#0f172a" strokeWidth="2.4" strokeLinecap="round" />
            </>
          ) : (
            <>
              <path d="M-17 16 Q-11 13 -5 16" fill="none" stroke="#0f172a" strokeWidth="2.3" strokeLinecap="round" />
              <path d="M5 16 Q11 13 17 16" fill="none" stroke="#0f172a" strokeWidth="2.3" strokeLinecap="round" />
            </>
          )}

          {/* Glasses */}
          <g>
            <rect
              x="-20"
              y="18"
              width="16"
              height="12"
              rx="3"
              fill={mood === 'genius' ? 'rgba(56,189,248,0.45)' : 'rgba(56,189,248,0.16)'}
              stroke="#0f172a"
              strokeWidth="2.2"
            />
            <rect
              x="4"
              y="18"
              width="16"
              height="12"
              rx="3"
              fill={mood === 'genius' ? 'rgba(56,189,248,0.45)' : 'rgba(56,189,248,0.16)'}
              stroke="#0f172a"
              strokeWidth="2.2"
            />
            <line x1="-4" y1="24" x2="4" y2="24" stroke="#0f172a" strokeWidth="2.2" />
            <line x1="-28" y1="22" x2="-20" y2="22" stroke="#0f172a" strokeWidth="2" />
            <line x1="20" y1="22" x2="28" y2="22" stroke="#0f172a" strokeWidth="2" />
          </g>

          {/* Lip-Synced Mouth */}
          {speaking ? (
            mouthOpen === 0 ? (
              <path d="M-8 41 Q0 49 8 41 Z" fill="#9f1239" stroke="#0f172a" strokeWidth="1.8" />
            ) : mouthOpen === 1 ? (
              <ellipse cx="0" cy="43" rx="5.5" ry="4.5" fill="#9f1239" stroke="#0f172a" strokeWidth="1.8" />
            ) : (
              <path d="M-7 42 Q0 47 7 42" fill="none" stroke="#0f172a" strokeWidth="2.4" strokeLinecap="round" />
            )
          ) : mood === 'shocked' ? (
            <ellipse cx="0" cy="43" rx="4.5" ry="5.5" fill="#9f1239" stroke="#0f172a" strokeWidth="1.8" />
          ) : mood === 'funny' || mood === 'excited' ? (
            <path d="M-8 41 Q0 49 8 41" fill="none" stroke="#0f172a" strokeWidth="2.4" strokeLinecap="round" />
          ) : (
            <path d="M-6 43 Q1 45 7 41" fill="none" stroke="#0f172a" strokeWidth="2.2" strokeLinecap="round" />
          )}

          {/* Simple Teacher Hair Tufts */}
          <path d="M-12 -1 Q-4 -10 6 -2 Q12 -9 18 -1" fill="none" stroke="#0f172a" strokeWidth="3" strokeLinecap="round" />
        </g>

        {/* Front-side Stick Arm & Gesturing Hand */}
        <motion.g
          animate={
            speaking
              ? { rotate: [-10, 16, -6, 18, -10], y: [0, -3, 0] }
              : mood === 'genius'
              ? { rotate: -22, y: -4 }
              : { rotate: [0, 4, 0], y: 0 }
          }
          transition={{ repeat: Infinity, duration: speaking ? 1.1 : 3.2, ease: 'easeInOut' }}
          style={{ originX: '0px', originY: '84px' }}
        >
          <path d="M0 84 L38 104 L58 78" fill="none" stroke="#0f172a" strokeWidth="9.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M0 84 L38 104 L58 78" fill="none" stroke="#f8fafc" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="58" cy="78" r="5" fill="#f8fafc" stroke="#0f172a" strokeWidth="2" />
          <line x1="59" y1="73" x2="63" y2="62" stroke="#f8fafc" strokeWidth="3.2" strokeLinecap="round" />
        </motion.g>
      </motion.g>

      {/* Mood FX near Teacher Head */}
      {mood === 'genius' && (
        <g transform="translate(38, -10)">
          <path d="M0 -10 L2.5 -2.5 L10 0 L2.5 2.5 L0 10 L-2.5 2.5 L-10 0 L-2.5 -2.5 Z" fill="#fde047" />
        </g>
      )}
      {mood === 'shocked' && (
        <g transform="translate(36, -8)" stroke="#f87171" strokeWidth="2.6" strokeLinecap="round">
          <line x1="0" y1="0" x2="10" y2="-10" />
          <line x1="4" y1="6" x2="16" y2="2" />
        </g>
      )}
      {mood === 'funny' && (
        <path
          d="M34 4 C38 12, 39 18, 34 20 C29 18, 30 12, 34 4 Z"
          fill="#38bdf8"
          stroke="#0f172a"
          strokeWidth="1.6"
        />
      )}
    </g>
  );
};

/**
 * Stick-Figure Student clearly seated on a classroom chair behind a wooden school desk
 * with open notebook, pen, gesturing stick arms, blinking eyes & mood reactions.
 */
const AnimeSeatedStudent: React.FC<{
  mood: VideoScene['studentMood'];
  speaking: boolean;
  offsetX?: number;
}> = ({ mood, speaking, offsetX = 0 }) => {
  const [mouthOpen, setMouthOpen] = useState(0);
  const [blinking, setBlinking] = useState(false);

  useEffect(() => {
    if (!speaking) {
      setMouthOpen(0);
      return;
    }
    const id = window.setInterval(() => {
      setMouthOpen((prev) => (prev + 1) % 3);
    }, 150);
    return () => window.clearInterval(id);
  }, [speaking]);

  useEffect(() => {
    let blinkTimeoutId: number | null = null;
    const id = window.setInterval(() => {
      setBlinking(true);
      if (blinkTimeoutId !== null) window.clearTimeout(blinkTimeoutId);
      blinkTimeoutId = window.setTimeout(() => {
        setBlinking(false);
        blinkTimeoutId = null;
      }, 130);
    }, 4100);
    return () => {
      window.clearInterval(id);
      if (blinkTimeoutId !== null) window.clearTimeout(blinkTimeoutId);
    };
  }, []);

  return (
    <g transform={`translate(${765 + offsetX}, 224)`}>
      {/* Floor shadows under chair & desk */}
      <ellipse cx="40" cy="186" rx="54" ry="8" fill="rgba(0,0,0,0.42)" />
      <ellipse cx="-26" cy="188" rx="64" ry="9" fill="rgba(0,0,0,0.46)" />

      {/* School Chair (Backrest + Seat + Metal Legs) */}
      <g>
        <line x1="22" y1="112" x2="22" y2="184" stroke="#64748b" strokeWidth="5.5" strokeLinecap="round" />
        <line x1="68" y1="108" x2="68" y2="184" stroke="#475569" strokeWidth="5.5" strokeLinecap="round" />
        <path
          d="M36 44 Q64 42 74 52 L72 90 Q54 88 38 88 Z"
          fill="#b45309"
          stroke="#0f172a"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <path
          d="M-6 108 L66 106 L72 118 L-2 120 Z"
          fill="#92400e"
          stroke="#0f172a"
          strokeWidth="2.2"
        />
      </g>

      {/* Seated Stick-Figure Legs under Desk */}
      <g strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M14 110 L-22 112 L-22 180 L-35 180"
          fill="none"
          stroke="#0f172a"
          strokeWidth="10"
        />
        <path
          d="M14 110 L-22 112 L-22 180 L-35 180"
          fill="none"
          stroke="#e2e8f0"
          strokeWidth="5.2"
        />
      </g>

      {/* Animated Seated Stick Upper Body & Head */}
      <motion.g
        animate={
          speaking
            ? { y: [0, -3, 0], rotate: [-1.5, 1.5, -1.5] }
            : mood === 'laughing'
            ? { y: [0, -4, 0], rotate: [0, 3, 0] }
            : mood === 'amazed'
            ? { x: -4, y: -2, rotate: -3 }
            : { y: [0, -1, 0], rotate: 0 }
        }
        transition={{ repeat: Infinity, duration: speaking || mood === 'laughing' ? 0.85 : 3.2, ease: 'easeInOut' }}
        style={{ originX: '14px', originY: '110px' }}
      >
        {/* Stick Spine Torso */}
        <line x1="10" y1="28" x2="14" y2="110" stroke="#0f172a" strokeWidth="10.5" strokeLinecap="round" />
        <line x1="10" y1="28" x2="14" y2="110" stroke="#e2e8f0" strokeWidth="5.4" strokeLinecap="round" />

        {/* Student Emerald Scarf Accent */}
        <path d="M1 32 Q10 40 20 32 L17 44 L8 39 L-1 48 Z" fill="#10b981" stroke="#0f172a" strokeWidth="1.8" strokeLinejoin="round" />

        {/* Round Stick-Figure Student Head (facing left toward teacher & board) */}
        <g transform="translate(8, -4)">
          <circle cx="0" cy="0" r="28" fill="#fffbeb" stroke="#0f172a" strokeWidth="3" />

          {/* Expressive Eyes */}
          <g transform={`scale(1, ${blinking ? 0.12 : 1})`} style={{ transformOrigin: '-6px 0px' }}>
            <circle cx="-13" cy="0" r="3.4" fill="#0f172a" />
            <circle cx="-14" cy="-1.2" r="1" fill="#ffffff" />
            <circle cx="3" cy="0" r="3.4" fill="#0f172a" />
            <circle cx="2" cy="-1.2" r="1" fill="#ffffff" />
          </g>

          {/* Expressive Eyebrows */}
          {mood === 'confused' || mood === 'facepalm' ? (
            <>
              <path d="M-19 -9 L-9 -7" fill="none" stroke="#0f172a" strokeWidth="2.2" strokeLinecap="round" />
              <path d="M-2 -7 L9 -11" fill="none" stroke="#0f172a" strokeWidth="2.2" strokeLinecap="round" />
            </>
          ) : (
            <>
              <path d="M-19 -10 Q-13 -13 -8 -9" fill="none" stroke="#0f172a" strokeWidth="2.2" strokeLinecap="round" />
              <path d="M-2 -9 Q4 -13 10 -10" fill="none" stroke="#0f172a" strokeWidth="2.2" strokeLinecap="round" />
            </>
          )}

          {/* Mouth */}
          {speaking ? (
            mouthOpen === 0 ? (
              <path d="M-12 12 Q-6 20 1 12 Z" fill="#be123c" stroke="#0f172a" strokeWidth="1.6" />
            ) : mouthOpen === 1 ? (
              <ellipse cx="-6" cy="14" rx="5" ry="3.8" fill="#be123c" stroke="#0f172a" strokeWidth="1.6" />
            ) : (
              <path d="M-11 13 Q-6 17 0 13" fill="none" stroke="#0f172a" strokeWidth="2.2" strokeLinecap="round" />
            )
          ) : mood === 'laughing' ? (
            <path d="M-13 11 Q-6 22 2 11 Z" fill="#be123c" stroke="#0f172a" strokeWidth="1.6" />
          ) : mood === 'confused' ? (
            <path d="M-12 15 Q-8 12 -5 15 Q-2 17 1 14" fill="none" stroke="#0f172a" strokeWidth="2.1" strokeLinecap="round" />
          ) : mood === 'amazed' ? (
            <circle cx="-6" cy="14" r="3.6" fill="#be123c" stroke="#0f172a" strokeWidth="1.6" />
          ) : (
            <path d="M-11 13 Q-5 17 1 13" fill="none" stroke="#0f172a" strokeWidth="2.1" strokeLinecap="round" />
          )}

          {/* Playful Student Hair Tufts */}
          <path d="M-12 -27 L-4 -35 L2 -26 L10 -34 L16 -24" fill="none" stroke="#0f172a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </g>

        {/* Stick Arm resting on desk OR raised to ask a question / facepalm */}
        {speaking ? (
          <motion.g
            animate={{ rotate: [0, -14, 4, -12, 0] }}
            transition={{ repeat: Infinity, duration: 1.1, ease: 'easeInOut' }}
            style={{ originX: '12px', originY: '48px' }}
          >
            <path d="M12 48 L-14 66 L-32 26" fill="none" stroke="#0f172a" strokeWidth="9.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M12 48 L-14 66 L-32 26" fill="none" stroke="#e2e8f0" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="-32" cy="26" r="4.8" fill="#e2e8f0" stroke="#0f172a" strokeWidth="2" />
          </motion.g>
        ) : mood === 'facepalm' ? (
          <g>
            <path d="M12 48 L-8 66 L-8 10" fill="none" stroke="#0f172a" strokeWidth="9.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M12 48 L-8 66 L-8 10" fill="none" stroke="#e2e8f0" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="-8" cy="10" r="4.8" fill="#e2e8f0" stroke="#0f172a" strokeWidth="2" />
          </g>
        ) : (
          <g>
            <path d="M12 48 L-10 78 L-40 80" fill="none" stroke="#0f172a" strokeWidth="9.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M12 48 L-10 78 L-40 80" fill="none" stroke="#e2e8f0" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="-40" cy="80" r="4.5" fill="#e2e8f0" stroke="#0f172a" strokeWidth="2" />
          </g>
        )}
      </motion.g>

      {/* Wooden School Desk in Foreground (Student sits behind/at it) */}
      <g>
        {/* Desk Steel Legs */}
        <line x1="-82" y1="92" x2="-82" y2="186" stroke="#64748b" strokeWidth="6" strokeLinecap="round" />
        <line x1="16" y1="92" x2="16" y2="186" stroke="#475569" strokeWidth="6" strokeLinecap="round" />
        {/* Under-desk book shelf */}
        <polygon
          points="-80,104 16,104 22,114 -74,114"
          fill="#334155"
          stroke="#0f172a"
          strokeWidth="2"
        />
        {/* Wooden Desktop Surface */}
        <polygon
          points="-94,80 18,78 28,94 -84,96"
          fill="#d97706"
          stroke="#0f172a"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <polygon
          points="-84,96 28,94 28,103 -84,105"
          fill="#92400e"
          stroke="#0f172a"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        {/* Open Notebook & Pencil on the Desk */}
        <polygon
          points="-66,81 -30,80 -22,90 -58,91"
          fill="#f8fafc"
          stroke="#0f172a"
          strokeWidth="1.7"
        />
        <line x1="-48" y1="80.5" x2="-40" y2="90.5" stroke="#94a3b8" strokeWidth="1.4" />
        <line x1="-58" y1="84" x2="-48" y2="83.7" stroke="#64748b" strokeWidth="1.2" />
        <line x1="-56" y1="87" x2="-46" y2="86.7" stroke="#64748b" strokeWidth="1.2" />
        {/* Textbook */}
        <polygon
          points="-20,80 6,79 12,88 -14,89"
          fill="#0284c7"
          stroke="#0f172a"
          strokeWidth="1.7"
        />
        {/* Pencil */}
        <line x1="-28" y1="88" x2="-15" y2="83" stroke="#facc15" strokeWidth="2.8" strokeLinecap="round" />
      </g>

      {/* Manga Reaction Floating Marks */}
      {mood === 'confused' && (
        <text
          x="-28"
          y="-46"
          fill="#fde047"
          stroke="#0f172a"
          strokeWidth="1.2"
          fontSize="24"
          fontWeight="900"
        >
          ?!
        </text>
      )}
      {mood === 'amazed' && (
        <g transform="translate(-32, -46)">
          <path d="M0 -9 L2 -2 L9 0 L2 2 L0 9 L-2 2 L-9 0 L-2 -2 Z" fill="#fde047" />
          <path transform="translate(18, -10) scale(0.65)" d="M0 -9 L2 -2 L9 0 L2 2 L0 9 L-2 2 L-9 0 L-2 -2 Z" fill="#38bdf8" />
        </g>
      )}
      {mood === 'laughing' && (
        <g stroke="#34d399" strokeWidth="2.4" fill="none" strokeLinecap="round">
          <path d="M-32 -36 Q-26 -44 -20 -36" />
          <path d="M24 -36 Q30 -44 36 -36" />
        </g>
      )}
      {mood === 'facepalm' && (
        <g transform="translate(-30, -40)" stroke="#94a3b8" strokeWidth="2.2" strokeLinecap="round">
          <line x1="0" y1="0" x2="0" y2="12" />
          <line x1="6" y1="2" x2="6" y2="14" />
          <line x1="12" y1="0" x2="12" y2="12" />
        </g>
      )}
    </g>
  );
};

export const AiLessonVideoPlayer: React.FC<AiLessonVideoPlayerProps> = ({ lesson, uiLang }) => {
  const t = getUiText(uiLang);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [episode, setEpisode] = useState<GeneratedEpisode | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speedIndex, setSpeedIndex] = useState(2);
  const [showSubtitles, setShowSubtitles] = useState(true);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const cacheRef = useRef<Map<string, GeneratedEpisode>>(new Map());
  const urlsRef = useRef<string[]>([]);

  const makeCacheKey = () => `${lesson.id}::${lesson.language || ''}::podcast`;

  useEffect(() => {
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setError(null);
    setSpeedIndex(2);
    const key = makeCacheKey();
    setEpisode(cacheRef.current.get(key) ?? null);
  }, [lesson.id, lesson.language]);

  useEffect(() => {
    return () => {
      urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      urlsRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = SPEED_STEPS[speedIndex];
    }
  }, [speedIndex, episode]);

  const generateEpisode = async (force = false) => {
    const key = makeCacheKey();
    if (!force) {
      const cached = cacheRef.current.get(key);
      if (cached) {
        setEpisode(cached);
        setTimeout(() => audioRef.current?.play().catch(() => {}), 50);
        return;
      }
    }

    if (isLoading) return;
    setIsLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/lessons/ai-video-lesson', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lesson, style: 'podcast', uiLanguage: uiLang }),
      });

      const data = await parseApiJson<{
        episodeTitle?: string;
        audioBase64?: string;
        mimeType?: string;
        scenes?: VideoScene[];
        error?: string;
      }>(res, t.aiVideoErrorFallback);

      if (!data.audioBase64 || !Array.isArray(data.scenes) || data.scenes.length === 0) {
        throw new Error(data.error || t.aiVideoErrorFallback);
      }

      const audioUrl = base64ToBlobUrl(data.audioBase64, data.mimeType || 'audio/wav');
      urlsRef.current.push(audioUrl);

      const built: GeneratedEpisode = {
        episodeTitle: data.episodeTitle || lesson.title,
        audioUrl,
        scenes: data.scenes,
      };
      cacheRef.current.set(key, built);
      setEpisode(built);
      setCurrentTime(0);

      setTimeout(() => {
        if (audioRef.current) {
          audioRef.current.playbackRate = SPEED_STEPS[speedIndex];
          audioRef.current.play().catch(() => {});
        }
      }, 60);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t.aiVideoErrorFallback);
    } finally {
      setIsLoading(false);
    }
  };

  const progressRatio = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

  const { activeScene, activeSceneIndex, activeSpeaker } = useMemo(() => {
    if (!episode || episode.scenes.length === 0) {
      return { activeScene: null, activeSceneIndex: 0, activeSpeaker: 'Mentor' as const };
    }
    let idx = episode.scenes.findIndex(
      (s) => progressRatio >= s.startRatio && progressRatio <= s.endRatio
    );
    if (idx === -1) {
      idx = progressRatio >= 1 ? episode.scenes.length - 1 : 0;
    }
    const sc = episode.scenes[idx];
    const hasStudentLine = Boolean(sc.studentLine && sc.studentLine.trim().length > 0);
    const speaker =
      !hasStudentLine || progressRatio < sc.midRatio
        ? ('Mentor' as const)
        : ('Student' as const);
    return { activeScene: sc, activeSceneIndex: idx, activeSpeaker: speaker };
  }, [episode, progressRatio]);

  const jumpToScene = (sceneIdx: number, autoPlay = true) => {
    if (!episode || !audioRef.current || duration <= 0) return;
    const target = episode.scenes[sceneIdx];
    if (!target) return;
    const nextSec = target.startRatio * duration;
    audioRef.current.currentTime = nextSec;
    setCurrentTime(nextSec);
    if (autoPlay && audioRef.current.paused) {
      audioRef.current.play().catch(() => {});
    }
  };

  const handleTogglePlay = async () => {
    if (!episode) {
      await generateEpisode(false);
      return;
    }
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      await el.play().catch(() => setError(t.aiVideoErrorFallback));
    } else {
      el.pause();
    }
  };

  const handleAudioTimeUpdate = (el: HTMLAudioElement) => {
    setCurrentTime(el.currentTime || 0);
  };

  const handleAudioEnded = () => {
    setIsPlaying(false);
  };

  const palette = activeScene
    ? ANIME_BACKDROPS[activeScene.backdrop] ?? ANIME_BACKDROPS.classroom
    : ANIME_BACKDROPS.classroom;

  // Subtle slow camera glide during playback (compositor-only)
  const cameraTransform = episode && isPlaying
    ? activeSpeaker === 'Student'
      ? { scale: 1.045, x: -16, y: -4 }
      : { scale: 1.03, x: 12, y: 0 }
    : { scale: 1, x: 0, y: 0 };

  const effectiveStudentMood: VideoScene['studentMood'] = activeScene?.studentMood ?? 'amazed';

  return (
    <MotionConfig reducedMotion="user">
      <div className="bg-[#0B1120] border border-sky-500/30 rounded-2xl p-6 space-y-5">
        <audio
          ref={audioRef}
          src={episode?.audioUrl}
          preload="metadata"
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={handleAudioEnded}
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
          onTimeUpdate={(e) => handleAudioTimeUpdate(e.currentTarget)}
        />

        {/* Section Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-medium text-amber-300">
              <Clapperboard className="w-4 h-4 shrink-0" />
              <span>{t.aiVideoBadge}</span>
            </div>
            <h2 className="text-lg md:text-xl font-bold text-slate-50" dir="auto">
              {episode ? episode.episodeTitle : t.aiVideoTitle}
            </h2>
            <p className="text-xs text-slate-400">
              {t.aiVideoSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => generateEpisode(Boolean(episode))}
              disabled={isLoading}
              className="h-10 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:bg-slate-800 disabled:text-slate-400 text-xs font-bold text-slate-950 inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : episode ? (
                <RefreshCw className="w-4 h-4 shrink-0" />
              ) : (
                <Sparkles className="w-4 h-4 shrink-0" />
              )}
              <span>
                {isLoading
                  ? t.aiVideoGenerating
                  : episode
                  ? t.audioRegenerateBtn
                  : t.aiVideoGenerateBtn}
              </span>
            </button>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Unified Anime Classroom Theater Stage (16:9 LTR canvas so spatial character coordinates stay exact in RTL & LTR UI) */}
        <div
          dir="ltr"
          className="relative w-full aspect-video rounded-2xl overflow-hidden border border-slate-700/80 bg-[#080d1a] select-none shadow-2xl"
        >
          {/* Animated Anime Classroom Layer */}
          <motion.div
            animate={cameraTransform}
            transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-0"
          >
            <svg
              viewBox="0 0 960 540"
              preserveAspectRatio="xMidYMid meet"
              className="w-full h-full block"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="animeWallGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={palette.wallTop} />
                  <stop offset="100%" stopColor={palette.wallBottom} />
                </linearGradient>
                <linearGradient id="animeFloorGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={palette.floorTop} />
                  <stop offset="100%" stopColor={palette.floorBottom} />
                </linearGradient>
                <linearGradient id="animeSkyGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={palette.windowSkyTop} />
                  <stop offset="100%" stopColor={palette.windowSkyBottom} />
                </linearGradient>
              </defs>

              {/* Classroom Wall */}
                  <rect x="0" y="0" width="960" height="390" fill="url(#animeWallGrad)" />

                  {/* Tall Anime Classroom Windows on Right Wall */}
                  <g>
                    <rect x="640" y="34" width="128" height="232" rx="4" fill="url(#animeSkyGrad)" stroke="#1e293b" strokeWidth="6" />
                    <rect x="782" y="34" width="128" height="232" rx="4" fill="url(#animeSkyGrad)" stroke="#1e293b" strokeWidth="6" />
                    {/* Window Panes & Clouds */}
                    <ellipse cx="702" cy="110" rx="34" ry="12" fill="rgba(255,255,255,0.4)" />
                    <ellipse cx="842" cy="86" rx="40" ry="14" fill="rgba(255,255,255,0.35)" />
                    <line x1="640" y1="150" x2="768" y2="150" stroke="#1e293b" strokeWidth="5" />
                    <line x1="782" y1="150" x2="910" y2="150" stroke="#1e293b" strokeWidth="5" />
                    <line x1="704" y1="34" x2="704" y2="266" stroke="#1e293b" strokeWidth="4" />
                    <line x1="846" y1="34" x2="846" y2="266" stroke="#1e293b" strokeWidth="4" />
                    {/* Window Sill */}
                    <rect x="630" y="264" width="290" height="12" rx="2" fill="#475569" stroke="#0f172a" strokeWidth="2" />
                  </g>

                  {/* Wainscoting Lower Wall Trim */}
                  <rect x="0" y="310" width="960" height="80" fill={palette.wainscot} opacity="0.82" />
                  <line x1="0" y1="310" x2="960" y2="310" stroke="#0f172a" strokeWidth="3" />

                  {/* Wooden Classroom Floor & Perspective Planks */}
                  <rect x="0" y="390" width="960" height="150" fill="url(#animeFloorGrad)" />
                  <line x1="0" y1="390" x2="960" y2="390" stroke="#0f172a" strokeWidth="3.5" />
                  <g stroke="rgba(0,0,0,0.22)" strokeWidth="2">
                    <line x1="120" y1="390" x2="40" y2="540" />
                    <line x1="280" y1="390" x2="230" y2="540" />
                    <line x1="460" y1="390" x2="460" y2="540" />
                    <line x1="640" y1="390" x2="700" y2="540" />
                    <line x1="820" y1="390" x2="920" y2="540" />
                  </g>

                  {/* Diagonal Anime Sunlight Beams */}
                  <polygon points="640,38 768,38 540,540 310,540" fill={palette.sunBeam} />
                  <polygon points="782,38 910,38 760,540 560,540" fill={palette.sunBeam} />

                  {/* Analog Classroom Wall Clock above Board */}
                  <g transform="translate(550, 44)">
                    <circle cx="0" cy="0" r="22" fill="#f8fafc" stroke="#0f172a" strokeWidth="3.5" />
                    <circle cx="0" cy="0" r="18" fill="none" stroke="#cbd5e1" strokeWidth="1.5" />
                    <line x1="0" y1="0" x2="0" y2="-11" stroke="#0f172a" strokeWidth="2.4" strokeLinecap="round" />
                    <line x1="0" y1="0" x2="8" y2="4" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" />
                    <circle cx="0" cy="0" r="2.2" fill="#0f172a" />
                  </g>

                  {/* Large Wall-Mounted Chalkboard (سبورة) on Left/Center */}
                  <g>
                    {/* Outer Oak Frame */}
                    <rect
                      x="28"
                      y="32"
                      width="460"
                      height="256"
                      rx="8"
                      fill="#78350f"
                      stroke="#0f172a"
                      strokeWidth="3.5"
                    />
                    {/* Chalkboard Green/Dark Slate Surface */}
                    <rect
                      x="42"
                      y="46"
                      width="432"
                      height="224"
                      rx="4"
                      fill={palette.boardFill}
                      stroke="#064e3b"
                      strokeWidth="2"
                    />
                    {/* Subtle Chalk Dust Texture */}
                    <ellipse cx="180" cy="145" rx="110" ry="60" fill="rgba(255,255,255,0.03)" />
                    <ellipse cx="350" cy="175" rx="80" ry="45" fill="rgba(255,255,255,0.025)" />

                    {/* Chalk Drawing Box inside left side of board */}
                    <g transform="translate(92, 122)">
                      <rect
                        x="-34"
                        y="-34"
                        width="68"
                        height="68"
                        rx="8"
                        fill="rgba(255,255,255,0.04)"
                        stroke="rgba(255,255,255,0.22)"
                        strokeDasharray="5 4"
                        strokeWidth="1.6"
                      />
                      <ChalkBoardDrawing
                        illustration={activeScene?.visualIllustration || 'lightbulb'}
                        accent={palette.boardAccent}
                      />
                    </g>

                    {/* Chalk Tray with Colored Chalk & Eraser */}
                    <rect x="24" y="282" width="468" height="12" rx="3" fill="#92400e" stroke="#0f172a" strokeWidth="2.5" />
                    <rect x="74" y="274" width="38" height="9" rx="2" fill="#334155" stroke="#0f172a" strokeWidth="1.8" />
                    <rect x="74" y="279" width="38" height="4" fill="#94a3b8" />
                    <rect x="132" y="278" width="18" height="4.5" rx="1.5" fill="#ffffff" />
                    <rect x="156" y="278" width="18" height="4.5" rx="1.5" fill="#fde047" />
                    <rect x="180" y="278" width="16" height="4.5" rx="1.5" fill="#f9a8d4" />
                  </g>

                  {/* Standing Anime Teacher beside the Chalkboard */}
                  <AnimeStandingTeacher
                    mood={activeScene ? activeScene.mentorMood : 'funny'}
                    speaking={episode ? isPlaying && activeSpeaker === 'Mentor' : isLoading}
                  />

                  {/* Seated Anime Student at his School Desk */}
                  <AnimeSeatedStudent
                    mood={effectiveStudentMood}
                    speaking={Boolean(episode && isPlaying && activeSpeaker === 'Student')}
                  />

              {/* Subtle Anime Speed / Drama Lines on High-Energy Moods */}
              {episode &&
                activeScene &&
                (activeScene.mentorMood === 'shocked' ||
                  activeScene.studentMood === 'amazed' ||
                  activeScene.studentMood === 'laughing') && (
                  <g stroke="rgba(255,255,255,0.14)" strokeWidth="2" strokeLinecap="round">
                    <line x1="15" y1="15" x2="72" y2="54" />
                    <line x1="945" y1="15" x2="885" y2="58" />
                    <line x1="945" y1="440" x2="875" y2="405" />
                    <line x1="15" y1="440" x2="82" y2="405" />
                  </g>
                )}
            </svg>

            {/* Crisp Text Overlay positioned inside Chalkboard */}
            <div
              className="absolute top-[10%] left-[15.5%] w-[32%] h-[38%] flex flex-col justify-center gap-1.5 px-2 pointer-events-none"
              dir="auto"
            >
              <AnimatePresence mode="wait">
                {activeScene ? (
                  <motion.div
                    key={`board-${activeScene.sceneNumber}`}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.25, ease: 'easeOut' }}
                    className="space-y-1.5"
                  >
                    <h3 className="text-[11px] sm:text-sm md:text-base font-extrabold text-amber-200 leading-snug drop-shadow line-clamp-2">
                      {activeScene.boardHeadline}
                    </h3>
                    <p className="text-[10px] sm:text-xs md:text-sm text-slate-100/95 leading-snug font-semibold line-clamp-3">
                      {activeScene.boardKeyPoint}
                    </p>
                  </motion.div>
                ) : (
                  <div className="space-y-1">
                    <h3 className="text-[11px] sm:text-sm md:text-base font-extrabold text-amber-200 leading-snug line-clamp-2">
                      {lesson.title}
                    </h3>
                    <p className="text-[10px] sm:text-xs text-slate-200/85 line-clamp-2">
                      {t.aiVideoSubtitle}
                    </p>
                  </div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>

          {/* Top Clean Unboxed HUD Metadata (Zero-Pill Discipline) */}
          {episode && activeScene && (
            <div
              dir={uiLang === 'ar' || uiLang === 'ur' || uiLang === 'fa' ? 'rtl' : 'ltr'}
              className="absolute top-3 inset-x-4 flex flex-wrap items-center justify-between gap-3 pointer-events-none"
            >
              <div className="px-3 py-1 rounded-lg bg-slate-950/75 backdrop-blur-sm text-xs font-medium text-slate-200 flex items-center gap-2">
                <span className="font-mono-tabular text-sky-400 font-semibold">
                  {t.aiVideoSceneLabel} {activeSceneIndex + 1}/{episode.scenes.length}
                </span>
                <span aria-hidden="true" className="text-slate-500">·</span>
                <span className="text-slate-100 truncate max-w-[200px] sm:max-w-[320px]" dir="auto">
                  {activeScene.sceneTitle}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeScene.comedyTag && (
                  <div
                    className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 text-[11px] font-bold shadow"
                    dir="auto"
                  >
                    {activeScene.comedyTag}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Pre-Generation Play Callout Overlay (leaves anime classroom characters visible) */}
          {!episode && (
            <div
              dir={uiLang === 'ar' || uiLang === 'ur' || uiLang === 'fa' ? 'rtl' : 'ltr'}
              className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent flex flex-col items-center justify-end p-5 md:p-6 text-center gap-3"
            >
              <button
                type="button"
                onClick={() => generateEpisode(false)}
                disabled={isLoading}
                className="h-11 px-6 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-400 text-xs sm:text-sm font-bold text-slate-950 inline-flex items-center gap-2 transition-colors cursor-pointer shadow-lg shadow-sky-500/25 whitespace-nowrap"
              >
                {isLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <Play className="w-4 h-4 fill-current shrink-0" />
                )}
                <span>{isLoading ? t.aiVideoGenerating : t.aiVideoGenerateBtn}</span>
              </button>
            </div>
          )}

          {/* Cinematic Anime Subtitles Scrim Overlay */}
          {episode && showSubtitles && activeScene && (
            <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/95 via-black/75 to-transparent pt-8 pb-3 px-4 md:px-6 pointer-events-none">
              <div
                className="max-w-3xl mx-auto text-center"
                dir="auto"
              >
                <span
                  className={`font-bold text-xs sm:text-sm me-2 inline-flex items-center gap-1 ${
                    activeSpeaker === 'Student' ? 'text-emerald-300' : 'text-sky-300'
                  }`}
                >
                  <span>
                    {activeSpeaker === 'Student'
                      ? t.audioSpeakerStudent
                      : t.audioSpeakerMentor}
                    :
                  </span>
                </span>
                <span className="text-xs sm:text-sm md:text-base font-medium text-white leading-relaxed drop-shadow">
                  {activeSpeaker === 'Student'
                    ? activeScene.studentLine
                    : activeScene.mentorLine}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Playback Controls & Scene Timeline (shown once episode is generated) */}
        {episode && (
          <div className="bg-[#070B14] border border-slate-800 rounded-xl p-3.5 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleTogglePlay}
                className="h-9 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 text-xs font-semibold text-slate-950 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5 fill-current" />
                    <span>{t.audioPauseBtn}</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>{t.audioPlayBtn}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => jumpToScene(Math.max(0, activeSceneIndex - 1))}
                aria-label="Previous scene"
                className="w-9 h-9 rounded-lg bg-[#0B1120] border border-slate-800 hover:border-slate-700 text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() =>
                  jumpToScene(Math.min(episode.scenes.length - 1, activeSceneIndex + 1))
                }
                aria-label="Next scene"
                className="w-9 h-9 rounded-lg bg-[#0B1120] border border-slate-800 hover:border-slate-700 text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => jumpToScene(0)}
                aria-label="Restart episode"
                className="w-9 h-9 rounded-lg bg-[#0B1120] border border-slate-800 hover:border-slate-700 text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              {/* Progress Scrubber */}
              <div className="flex-1 min-w-[160px] flex items-center gap-2.5 px-1" dir="ltr">
                <span className="font-mono-tabular text-[11px] text-slate-400 w-9 text-right shrink-0">
                  {formatSeconds(currentTime)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={duration || 1}
                  step={0.1}
                  value={Math.min(currentTime, duration || 1)}
                  onChange={(e) => {
                    const sec = Number(e.target.value);
                    if (audioRef.current && Number.isFinite(sec)) {
                      audioRef.current.currentTime = sec;
                      setCurrentTime(sec);
                    }
                  }}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-amber-400"
                />
                <span className="font-mono-tabular text-[11px] text-slate-400 w-9 shrink-0">
                  {formatSeconds(duration)}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setSpeedIndex((i) => (i + 1) % SPEED_STEPS.length)}
                className="h-9 px-2.5 rounded-lg bg-[#0B1120] border border-slate-800 hover:border-sky-500/40 font-mono-tabular text-xs font-semibold text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
              >
                {SPEED_STEPS[speedIndex]}x
              </button>

              <button
                type="button"
                onClick={() => setShowSubtitles((v) => !v)}
                className={`h-9 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                  showSubtitles
                    ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                    : 'bg-[#0B1120] border-slate-800 text-slate-400'
                }`}
              >
                <Subtitles className="w-3.5 h-3.5 shrink-0" />
                <span>{showSubtitles ? t.aiVideoSubtitlesOn : t.aiVideoSubtitlesOff}</span>
              </button>
            </div>

            {/* Scene Chapter Jump Bar (7 scenes) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2 pt-1">
              {episode.scenes.map((sc, idx) => {
                const active = idx === activeSceneIndex;
                return (
                  <button
                    key={`chapter-${sc.sceneNumber}`}
                    type="button"
                    onClick={() => jumpToScene(idx)}
                    className={`p-2 rounded-lg border text-start transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-500/15 border-sky-500/60 text-sky-200'
                        : 'bg-[#0B1120] border-slate-800 hover:border-slate-700 text-slate-400'
                    }`}
                  >
                    <span className="flex items-center justify-between gap-1 font-mono-tabular text-[10px] text-amber-300 font-semibold">
                      <span>0{sc.sceneNumber}</span>
                    </span>
                    <span className="block text-[11px] font-medium truncate" dir="auto">
                      {sc.sceneTitle}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </MotionConfig>
  );
};
