import React, { useState } from 'react';
import {
  Play,
  Plus,
  ExternalLink,
  Youtube,
  Globe,
  Loader2,
  Search,
} from 'lucide-react';
import type { GoogleSource, LessonPackage, YouTubeVideoItem } from '../types/lesson';
import { getUiText, type UiLanguage } from '../utils/i18n';
import { parseApiJson } from '../utils/apiResponse';
import { AiLessonVideoPlayer } from './AiLessonVideoPlayer';

interface VideosAndSourcesViewProps {
  lesson?: LessonPackage;
  videos: YouTubeVideoItem[];
  googleSources: GoogleSource[];
  onAddVideo: (video: YouTubeVideoItem) => void;
  uiLang?: UiLanguage;
}

export const VideosAndSourcesView: React.FC<VideosAndSourcesViewProps> = ({
  lesson,
  videos,
  googleSources,
  onAddVideo,
  uiLang = 'ar',
}) => {
  const t = getUiText(uiLang);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [customUrl, setCustomUrl] = useState<string>('');
  const [isAdding, setIsAdding] = useState<boolean>(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [failedThumbIds, setFailedThumbIds] = useState<Record<string, boolean>>({});

  const activeVideo = videos[activeIndex] ?? videos[0];

  const handleAddCustomVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customUrl.trim() || isAdding) return;

    setIsAdding(true);
    setAddError(null);

    try {
      const res = await fetch('/api/youtube/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: customUrl.trim() }),
      });
      const data = await parseApiJson<YouTubeVideoItem>(res, 'رابط غير صالح');
      onAddVideo(data);
      setCustomUrl('');
      setActiveIndex(videos.length);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'تعذر إضافة الفيديو.');
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* AI Animated Comedy Episode */}
      {lesson && <AiLessonVideoPlayer lesson={lesson} uiLang={uiLang} />}

      {/* YouTube 5 Auto Videos + Custom Video Addition */}
      <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-medium text-sky-400">
              <Youtube className="w-4 h-4 shrink-0" />
              <span>{t.videosBadge}</span>
            </div>
            <h2 className="text-lg md:text-xl font-bold text-slate-50">
              {t.videosTitle} ({videos.length})
            </h2>
          </div>

          {/* Add Custom YouTube Video Form */}
          <form onSubmit={handleAddCustomVideo} className="flex items-center gap-2 w-full sm:w-auto">
            <input
              type="url"
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              placeholder={t.addYoutubePlaceholder}
              className="h-10 px-3.5 rounded-xl bg-[#070B14] border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500 w-full sm:w-72"
              dir="ltr"
            />
            <button
              type="submit"
              disabled={isAdding || !customUrl.trim()}
              className="h-10 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {isAdding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{t.addVideoBtn}</span>
            </button>
          </form>
        </div>

        {addError && (
          <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">
            {addError}
          </div>
        )}

        {/* Two-Zone Video Stage & 5-Video Playlist */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Main Player Stage */}
          <div className="lg:col-span-7 space-y-3">
            {activeVideo ? (
              <>
                <div className="aspect-video w-full rounded-xl overflow-hidden bg-[#070B14] border border-slate-800 flex items-center justify-center">
                  {activeVideo.videoId ? (
                    <iframe
                      key={activeVideo.videoId}
                      src={`https://www.youtube.com/embed/${activeVideo.videoId}?rel=0`}
                      title={activeVideo.title}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="w-full h-full border-0"
                    />
                  ) : (
                    <div className="p-8 text-center space-y-4 max-w-md">
                      <div className="w-12 h-12 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center mx-auto text-sky-400">
                        <Search className="w-6 h-6" />
                      </div>
                      <div className="space-y-1.5">
                        <h3 className="text-base font-bold text-slate-100">{activeVideo.title}</h3>
                        <p className="text-xs text-slate-400 leading-relaxed">
                          افتح نتائج البحث المخصصة لهذا الشرح على يوتيوب مباشرة، أو الصق رابط أي فيديو في الخانة بالأعلى لتشغيله هنا.
                        </p>
                      </div>
                      <a
                        href={activeVideo.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-10 px-5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-2 transition-colors"
                      >
                        <span>{t.watchOnYoutube}</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  )}
                </div>

                <div className="flex items-start justify-between gap-4 pt-1">
                  <div className="space-y-1">
                    <h3 className="text-base font-bold text-slate-100 leading-snug" dir="auto">
                      {activeVideo.title}
                    </h3>
                    <p className="text-xs text-slate-400">
                      {activeVideo.channel}
                    </p>
                  </div>
                  <a
                    href={activeVideo.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9 px-3 rounded-lg bg-[#070B14] border border-slate-800 hover:border-sky-500/50 text-xs text-slate-300 hover:text-sky-300 inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                  >
                    <span>{t.openInYoutube}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </>
            ) : (
              <div className="aspect-video rounded-xl bg-[#070B14] border border-slate-800 flex items-center justify-center text-sm text-slate-400">
                —
              </div>
            )}
          </div>

          {/* 5 Videos Playlist Selector */}
          <div className="lg:col-span-5 space-y-2.5">
            <span className="block text-xs font-medium text-slate-400">
              {t.playlistLabel} ({videos.length})
            </span>
            <div className="space-y-2.5 max-h-[420px] overflow-y-auto ps-1">
              {videos.map((vid, idx) => {
                const isActive = idx === activeIndex;
                const thumbFailed = failedThumbIds[vid.id];
                const thumbUrl = vid.videoId
                  ? `https://i.ytimg.com/vi/${vid.videoId}/hqdefault.jpg`
                  : null;

                return (
                  <button
                    key={vid.id}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    className={`w-full text-start p-2.5 rounded-xl border flex items-center gap-3 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-slate-800/80 border-sky-500/70'
                        : 'bg-[#070B14] border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="w-24 h-14 rounded-lg overflow-hidden bg-slate-900 border border-slate-800 shrink-0 relative flex items-center justify-center">
                      {thumbUrl && !thumbFailed ? (
                        <img
                          src={thumbUrl}
                          alt={vid.title}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedThumbIds((prev) => ({ ...prev, [vid.id]: true }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-slate-800 to-slate-950 flex items-center justify-center text-sky-400">
                          <Play className="w-5 h-5" />
                        </div>
                      )}
                      <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/75 font-mono-tabular text-[10px] text-slate-100">
                        0{idx + 1}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs font-semibold text-slate-100 line-clamp-2 leading-snug" dir="auto">
                        {vid.title}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">{vid.channel}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Google Search Grounding Results */}
      <div className="bg-[#0B1120] border border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="flex items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-medium text-sky-400">
              <Globe className="w-4 h-4 shrink-0" />
              <span>{t.googleBadge}</span>
            </div>
            <h3 className="text-lg font-bold text-slate-50">
              {t.googleSourcesTitle} ({googleSources.length})
            </h3>
          </div>
        </div>

        {googleSources.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {googleSources.map((src, idx) => (
              <a
                key={`gsrc-${idx}`}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="p-4 rounded-xl bg-[#070B14] border border-slate-800 hover:border-sky-500/50 flex items-center justify-between gap-3 transition-colors group"
              >
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold text-slate-100 group-hover:text-sky-300 truncate transition-colors">
                    {src.title}
                  </p>
                  <p className="text-xs text-slate-400 truncate font-mono-tabular" dir="ltr">
                    {src.domain}
                  </p>
                </div>
                <ExternalLink className="w-4 h-4 text-slate-500 group-hover:text-sky-400 shrink-0 transition-colors" />
              </a>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-400">
            تم استخدام بحث جوجل في التحقق من المعلومات وبناء هذا الملخص.
          </p>
        )}
      </div>
    </div>
  );
};
