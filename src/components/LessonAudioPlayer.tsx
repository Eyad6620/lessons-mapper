import React, { useEffect, useRef, useState } from 'react';
import {
  Volume2,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  FileText,
  ChevronDown,
  ChevronUp,
  AlertCircle,
} from 'lucide-react';
import type { LessonPackage } from '../types/lesson';
import { getUiText, type UiLanguage } from '../utils/i18n';
import { parseApiJson } from '../utils/apiResponse';

interface ScriptTurn {
  speaker: 'Narrator';
  label?: string;
  text: string;
  startRatio?: number;
  endRatio?: number;
}

interface GeneratedAudioData {
  url: string;
  scriptTitle: string;
  scriptTurns: ScriptTurn[];
}

interface LessonAudioPlayerProps {
  lesson: LessonPackage;
  uiLang: UiLanguage;
}

const SPEED_STEPS = [0.9, 1, 1.25, 1.5] as const;

function base64ToBlobUrl(base64: string, mimeType = 'audio/wav'): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const LessonAudioPlayer: React.FC<LessonAudioPlayerProps> = ({ lesson, uiLang }) => {
  const t = getUiText(uiLang);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [audioData, setAudioData] = useState<GeneratedAudioData | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speedIndex, setSpeedIndex] = useState<number>(1);
  const [showScript, setShowScript] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const cacheRef = useRef<Map<string, GeneratedAudioData>>(new Map());
  const objectUrlsRef = useRef<string[]>([]);

  const cacheKey = `${lesson.id}::${lesson.language || ''}`;

  // Sync audio element when lesson or language changes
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

    const cached = cacheRef.current.get(cacheKey) ?? null;
    setAudioData(cached);
  }, [cacheKey]);

  // Revoke object URLs on unmount
  useEffect(() => {
    return () => {
      objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      objectUrlsRef.current = [];
    };
  }, []);

  // Keep playbackRate synced
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = SPEED_STEPS[speedIndex];
    }
  }, [speedIndex, audioData]);

  const generateAudio = async (forceRegenerate = false) => {
    if (!forceRegenerate) {
      const cached = cacheRef.current.get(cacheKey);
      if (cached) {
        setAudioData(cached);
        setTimeout(() => {
          audioRef.current?.play().catch(() => {});
        }, 40);
        return;
      }
    }

    if (isLoading) return;
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/lessons/audio-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lesson,
          uiLanguage: uiLang,
        }),
      });

      const payload = await parseApiJson<{
        audioBase64?: string;
        mimeType?: string;
        scriptTitle?: string;
        scriptTurns?: Array<{ speaker?: string; text?: string }>;
        error?: string;
      }>(response, t.audioErrorFallback);

      if (!payload.audioBase64) {
        throw new Error(payload.error || t.audioErrorFallback);
      }

      const blobUrl = base64ToBlobUrl(payload.audioBase64, payload.mimeType || 'audio/wav');
      objectUrlsRef.current.push(blobUrl);

      const generated: GeneratedAudioData = {
        url: blobUrl,
        scriptTitle: payload.scriptTitle || lesson.title,
        scriptTurns: Array.isArray(payload.scriptTurns)
          ? payload.scriptTurns
              .map((turn: { label?: string; text?: string; startRatio?: number; endRatio?: number }) => ({
                speaker: 'Narrator' as const,
                label: typeof turn?.label === 'string' ? turn.label : undefined,
                text: String(turn?.text || '').trim(),
                startRatio: typeof turn?.startRatio === 'number' ? turn.startRatio : undefined,
                endRatio: typeof turn?.endRatio === 'number' ? turn.endRatio : undefined,
              }))
              .filter((turn) => turn.text.length > 0)
          : [],
      };

      cacheRef.current.set(cacheKey, generated);
      setAudioData(generated);
      setCurrentTime(0);

      setTimeout(() => {
        if (audioRef.current) {
          audioRef.current.playbackRate = SPEED_STEPS[speedIndex];
          audioRef.current.play().catch(() => {});
        }
      }, 60);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t.audioErrorFallback);
    } finally {
      setIsLoading(false);
    }
  };

  const handleTogglePlay = async () => {
    if (!audioData) {
      await generateAudio(false);
      return;
    }

    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      try {
        await el.play();
      } catch {
        setError(t.audioErrorFallback);
      }
    } else {
      el.pause();
    }
  };

  const handleRestart = () => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = 0;
    setCurrentTime(0);
    el.play().catch(() => {});
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextTime = Number(e.target.value);
    if (audioRef.current && Number.isFinite(nextTime)) {
      audioRef.current.currentTime = nextTime;
      setCurrentTime(nextTime);
    }
  };

  const handleCycleSpeed = () => {
    setSpeedIndex((prev) => (prev + 1) % SPEED_STEPS.length);
  };

  const progressRatio = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

  const activeTurnIndex = (() => {
    if (!audioData || audioData.scriptTurns.length === 0) return -1;
    const turns = audioData.scriptTurns;
    const hasTimings = turns.some(
      (turn) => typeof turn.startRatio === 'number' && typeof turn.endRatio === 'number'
    );
    if (!hasTimings) return -1;

    const matched = turns.findIndex(
      (turn) =>
        typeof turn.startRatio === 'number' &&
        typeof turn.endRatio === 'number' &&
        progressRatio >= turn.startRatio &&
        progressRatio <= turn.endRatio
    );
    if (matched !== -1) return matched;

    const lastTurn = turns[turns.length - 1];
    if (
      progressRatio >= 1 ||
      (typeof lastTurn.endRatio === 'number' && progressRatio > lastTurn.endRatio)
    ) {
      return turns.length - 1;
    }
    return 0;
  })();

  const jumpToTurn = (turn: ScriptTurn) => {
    const el = audioRef.current;
    if (!el || typeof turn.startRatio !== 'number') return;
    const dur = el.duration || duration;
    if (!Number.isFinite(dur) || dur <= 0) return;
    const target = turn.startRatio * dur + 0.05;
    el.currentTime = target;
    setCurrentTime(target);
    if (el.paused) {
      el.play().catch(() => {});
    }
  };

  return (
    <div className="bg-[#070B14] border border-sky-500/25 rounded-2xl p-4 md:p-5 space-y-4">
      <audio
        ref={audioRef}
        src={audioData?.url}
        preload="metadata"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
      />

      {/* Header: AI Direct Summary Reader */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center shrink-0">
            <Volume2 className="w-5 h-5" />
          </div>
          <div className="space-y-0.5">
            <h3 className="text-sm md:text-base font-bold text-slate-100">
              {t.audioExplainerTitle}
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              {t.audioExplainerSubtitle}
            </p>
          </div>
        </div>

        {!audioData && (
          <button
            type="button"
            onClick={() => generateAudio(false)}
            disabled={isLoading}
            className="h-10 px-5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-400 text-xs font-semibold text-slate-950 flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isLoading ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <Play className="w-4 h-4 shrink-0 fill-current" />
            )}
            <span>{isLoading ? t.generatingAudio : t.listenFunSummary}</span>
          </button>
        )}
      </div>

      {/* Audio Controls Bar */}
      {audioData && (
        <div className="bg-[#0B1120] border border-slate-800 rounded-xl p-3 md:p-3.5 space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleTogglePlay}
              disabled={isLoading}
              className="h-9 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 text-xs font-semibold text-slate-950 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5 fill-current shrink-0" />
                  <span>{t.audioPauseBtn}</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                  <span>{t.audioPlayBtn}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleRestart}
              aria-label="Restart audio"
              className="w-9 h-9 rounded-lg bg-[#070B14] border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-slate-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            {/* Scrubber & Time */}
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
                onChange={handleSeek}
                className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-sky-400"
              />
              <span className="font-mono-tabular text-[11px] text-slate-400 w-9 shrink-0">
                {formatSeconds(duration)}
              </span>
            </div>

            <button
              type="button"
              onClick={handleCycleSpeed}
              className="h-9 px-2.5 rounded-lg bg-[#070B14] border border-slate-800 hover:border-sky-500/40 font-mono-tabular text-xs font-semibold text-slate-200 transition-colors cursor-pointer shrink-0"
            >
              {SPEED_STEPS[speedIndex]}x
            </button>

            <button
              type="button"
              onClick={() => generateAudio(true)}
              disabled={isLoading}
              className="h-9 px-3 rounded-lg bg-[#070B14] border border-slate-800 hover:border-sky-500/40 text-xs font-medium text-slate-300 hover:text-slate-100 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {isLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{t.audioRegenerateBtn}</span>
            </button>

            {audioData.scriptTurns.length > 0 && (
              <button
                type="button"
                onClick={() => setShowScript((v) => !v)}
                className="h-9 px-3 rounded-lg bg-[#070B14] border border-slate-800 hover:border-sky-500/40 text-xs font-medium text-sky-300 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span>{showScript ? t.hideAudioScript : t.showAudioScript}</span>
                {showScript ? (
                  <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                )}
              </button>
            )}
          </div>

          {/* Interactive Verbatim Read-Along Sections */}
          {showScript && audioData.scriptTurns.length > 0 && (
            <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
              {audioData.scriptTitle && (
                <p className="text-xs font-semibold text-sky-300" dir="auto">
                  {audioData.scriptTitle}
                </p>
              )}
              <div className="max-h-72 overflow-y-auto space-y-2 pe-1">
                {audioData.scriptTurns.map((turn, idx) => {
                  const isActive = idx === activeTurnIndex && (isPlaying || currentTime > 0);
                  const canJump = typeof turn.startRatio === 'number' && duration > 0;
                  return (
                    <button
                      key={`turn-${idx}`}
                      type="button"
                      onClick={() => canJump && jumpToTurn(turn)}
                      className={`w-full text-start p-3 rounded-xl border transition-colors text-xs md:text-sm leading-relaxed ${
                        canJump ? 'cursor-pointer' : 'cursor-default'
                      } ${
                        isActive
                          ? 'bg-sky-500/12 border-sky-500/50 text-slate-100'
                          : 'bg-[#070B14] border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                      dir="auto"
                    >
                      {turn.label && (
                        <span className="block text-[11px] font-semibold text-sky-400 mb-1">
                          {turn.label}
                        </span>
                      )}
                      <span>{turn.text}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
};
