import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_GEMINI_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

let cachedAudioAi: GoogleGenAI | null = null;

function getAudioAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_GEMINI_API_KEY');
  }
  if (!cachedAudioAi) {
    // Audio transcription and TTS require v1beta (SDK 3.0+ defaults to v1).
    cachedAudioAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAudioAi;
}

let hydrogenCooldownUntil = 0;
const HYDROGEN_COOLDOWN_MS = 5 * 60 * 1000;

function isTransientUpstreamError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('429') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('high demand') ||
    msg.includes('INTERNAL') ||
    msg.includes('DEADLINE_EXCEEDED') ||
    msg.includes('TIMEOUT')
  );
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`TIMEOUT:${label}`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function stripJsonFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
}

async function generateModelsWithFallback(
  ai: GoogleGenAI,
  params: {
    contents: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'];
    config?: Record<string, unknown>;
    hydrogenTimeoutMs?: number;
    skipRetryOnQuota?: boolean;
  }
) {
  const { contents, config = {}, hydrogenTimeoutMs = 9000, skipRetryOnQuota = false } = params;
  const fallbackConfig = { ...config };
  delete fallbackConfig.thinkingConfig;

  const callFallback = async () => {
    const delays = [650, 1400];
    let lastErr: unknown;
    for (let attempt = 0; attempt <= delays.length; attempt++) {
      try {
        return await ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents,
          config: fallbackConfig,
        });
      } catch (err) {
        lastErr = err;
        if (skipRetryOnQuota && isQuotaExhaustedError(err)) {
          throw err;
        }
        if (attempt < delays.length && isTransientUpstreamError(err)) {
          await new Promise((r) => setTimeout(r, delays[attempt]));
          continue;
        }
        throw err;
      }
    }
    throw lastErr;
  };

  if (Date.now() < hydrogenCooldownUntil) {
    return callFallback();
  }

  try {
    return await withTimeout(
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config,
      }),
      hydrogenTimeoutMs,
      'gemini-4-hydrogen'
    );
  } catch (err) {
    if (skipRetryOnQuota && isQuotaExhaustedError(err)) {
      throw err;
    }
    if (isTransientUpstreamError(err)) {
      hydrogenCooldownUntil = Date.now() + HYDROGEN_COOLDOWN_MS;
      return callFallback();
    }
    throw err;
  }
}

async function createJsonInteractionWithFallback(
  ai: GoogleGenAI,
  params: {
    input: string;
    systemInstruction: string;
    schema: Record<string, unknown>;
    thinkingLevel?: 'low' | 'medium';
    hydrogenTimeoutMs?: number;
  }
): Promise<string> {
  const {
    input,
    systemInstruction,
    schema,
    thinkingLevel = 'low',
    hydrogenTimeoutMs = 9000,
  } = params;

  const callModel = async (model: 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite') => {
    const interaction = await ai.interactions.create({
      model,
      input,
      system_instruction: systemInstruction,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
      ...(model === 'gemini-4-hydrogen'
        ? { generation_config: { thinking_level: thinkingLevel } }
        : {}),
      store: false,
    });
    return interaction.output_text ?? '{}';
  };

  if (Date.now() >= hydrogenCooldownUntil) {
    try {
      return await withTimeout(callModel('gemini-4-hydrogen'), hydrogenTimeoutMs, 'hydrogen-json');
    } catch (err) {
      if (!isTransientUpstreamError(err)) {
        throw err;
      }
      hydrogenCooldownUntil = Date.now() + HYDROGEN_COOLDOWN_MS;
    }
  }

  const delays = [700, 1500];
  let lastErr: unknown;
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      return await callModel('gemini-3.5-flash-lite');
    } catch (fallbackErr) {
      lastErr = fallbackErr;
      if (attempt < delays.length && isTransientUpstreamError(fallbackErr)) {
        await new Promise((r) => setTimeout(r, delays[attempt]));
        continue;
      }
      throw fallbackErr;
    }
  }
  throw lastErr;
}

async function synthesizeSingleSpeakerAudio(
  audioAi: GoogleGenAI,
  text: string,
  style: string,
  voice = 'Puck'
): Promise<string> {
  const runTts = async (model: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts') => {
    const interaction = await audioAi.interactions.create({
      model,
      input: [
        {
          type: 'text',
          text,
          annotations: [
            {
              type: 'speech_metadata',
              style,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [{ voice }],
      },
      store: false,
    });
    return interaction.output_audio?.data;
  };

  let audioData: string | undefined;
  try {
    audioData = await runTts('gemini-3.8-flash-lite-tts');
  } catch (firstErr) {
    if (!isTransientUpstreamError(firstErr)) {
      audioData = await runTts('gemini-3.8-flash-tts');
    } else {
      await new Promise((r) => setTimeout(r, 850));
      try {
        audioData = await runTts('gemini-3.8-flash-lite-tts');
      } catch {
        audioData = await runTts('gemini-3.8-flash-tts');
      }
    }
  }

  if (!audioData) {
    throw new Error('NO_AUDIO_DATA_RETURNED');
  }
  return audioData;
}

function ensureWavBuffer(base64Data: string): Buffer {
  const rawBuf = Buffer.from(base64Data, 'base64');
  if (rawBuf.length >= 12 && rawBuf.subarray(0, 4).toString('ascii') === 'RIFF') {
    return rawBuf;
  }
  // Fallback if raw 24kHz mono 16-bit PCM is ever returned without RIFF header
  const header = Buffer.alloc(44);
  const byteRate = 24000 * 1 * 2;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + rawBuf.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(24000, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(rawBuf.length, 40);
  return Buffer.concat([header, rawBuf]);
}

function extractYouTubeId(url: string): string | null {
  if (!url) return null;
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
    /[?&]v=([a-zA-Z0-9_-]{11})/,
  ];
  for (const regex of patterns) {
    const match = url.match(regex);
    if (match && match[1]) {
      return match[1];
    }
  }
  return null;
}

function getDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'google.com';
  }
}

function shuffleInPlace<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function balanceQuizAnswerPositions<
  T extends { type: string; options: string[]; correctIndex: number }
>(quiz: T[]): T[] {
  const targetPool = shuffleInPlace([0, 1, 2, 3]);
  let poolCursor = 0;

  return quiz.map((q) => {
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
    const wrongOptions = shuffleInPlace(q.options.filter((_, idx) => idx !== safeCorrectIdx));

    if (poolCursor >= targetPool.length) {
      shuffleInPlace(targetPool);
      poolCursor = 0;
    }
    const targetIdx = targetPool[poolCursor++] % q.options.length;
    const reordered = [...wrongOptions];
    reordered.splice(targetIdx, 0, correctOption);

    return {
      ...q,
      options: reordered,
      correctIndex: targetIdx,
    };
  });
}

async function resolveRedirectUrl(rawUrl: string): Promise<string> {
  if (!rawUrl.includes('vertexaisearch.cloud.google.com')) {
    return rawUrl;
  }
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(rawUrl, {
      method: 'HEAD',
      redirect: 'follow',
      signal: controller.signal,
    });
    clearTimeout(timeout);
    return res.url || rawUrl;
  } catch {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2500);
      const res = await fetch(rawUrl, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
      });
      clearTimeout(timeout);
      return res.url || rawUrl;
    } catch {
      return rawUrl;
    }
  }
}

async function fetchYouTubeOEmbed(url: string): Promise<{ title?: string; author_name?: string } | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`,
      { signal: controller.signal }
    );
    clearTimeout(timeout);
    if (!res.ok) return null;
    return (await res.json()) as { title?: string; author_name?: string };
  } catch {
    return null;
  }
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('MISSING_GEMINI_API_KEY')) {
    return {
      status: 500,
      message: 'مفتاح Gemini API غير متوفر في إعدادات الخادم (Settings > Secrets).',
    };
  }
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'مفتاح Gemini API غير صالح أو لا يملك الصلاحية. يرجى التحقق منه في Settings > Secrets.',
    };
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'تم تجاوز حد الاستخدام المؤقت لخدمة الذكاء الاصطناعي. يرجى المحاولة بعد قليل.',
    };
  }
  if (msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('high demand') || msg.includes('TIMEOUT')) {
    return {
      status: 503,
      message: 'تشهد خدمة الذكاء الاصطناعي ضغطاً مؤقتاً الآن. يرجى المحاولة مرة أخرى خلال لحظات.',
    };
  }
  return {
    status: 500,
    message: `تعذر إتمام الطلب عبر الذكاء الاصطناعي: ${msg}`,
  };
}

async function fetchYouTubeVideosDirectly(
  query: string,
  maxCount = 5
): Promise<
  Array<{
    id: string;
    videoId: string | null;
    title: string;
    channel: string;
    url: string;
    searchQuery?: string;
  }>
> {
  const results: Array<{
    id: string;
    videoId: string | null;
    title: string;
    channel: string;
    url: string;
    searchQuery?: string;
  }> = [];

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept-Language': 'ar,en;q=0.9',
        },
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);

    if (res.ok) {
      const html = await res.text();
      const uniqueIds = [
        ...new Set(
          [...html.matchAll(/"videoId":"([a-zA-Z0-9_-]{11})"/g)].map((m) => m[1])
        ),
      ].slice(0, maxCount);

      const enriched = await Promise.all(
        uniqueIds.map(async (vid) => {
          const watchUrl = `https://www.youtube.com/watch?v=${vid}`;
          const meta = await fetchYouTubeOEmbed(watchUrl);
          return {
            id: `yt-${vid}`,
            videoId: vid,
            title: meta?.title || query,
            channel: meta?.author_name || 'YouTube',
            url: watchUrl,
          };
        })
      );
      results.push(...enriched);
    }
  } catch {
    // Direct YouTube search fallback handled below
  }

  return results;
}

function resolveWikipediaLang(language?: string): string {
  const raw = (language || '').trim().toLowerCase();
  if (!raw || raw.includes('arab') || raw.includes('العرب')) return 'ar';
  if (raw.includes('english') || raw === 'en') return 'en';
  if (raw.includes('fran') || raw.includes('french') || raw === 'fr') return 'fr';
  if (raw.includes('espa') || raw.includes('span') || raw === 'es') return 'es';
  if (raw.includes('deut') || raw.includes('germ') || raw === 'de') return 'de';
  if (raw.includes('ital') || raw === 'it') return 'it';
  if (raw.includes('türk') || raw.includes('turk') || raw === 'tr') return 'tr';
  if (raw.includes('port') || raw === 'pt') return 'pt';
  if (raw.includes('рус') || raw.includes('russ') || raw === 'ru') return 'ru';
  if (raw.includes('中文') || raw.includes('chin') || raw === 'zh') return 'zh';
  if (raw.includes('日本') || raw.includes('japan') || raw === 'ja') return 'ja';
  if (raw.includes('한국') || raw.includes('korean') || raw === 'ko') return 'ko';
  if (raw.includes('हिन्') || raw.includes('hindi') || raw === 'hi') return 'hi';
  if (raw.includes('اردو') || raw.includes('urdu') || raw === 'ur') return 'ur';
  if (raw.includes('فارس') || raw.includes('pers') || raw.includes('farsi') || raw === 'fa') return 'fa';
  if (raw.includes('indones') || raw === 'id') return 'id';
  if (raw.includes('melayu') || raw.includes('malay') || raw === 'ms') return 'ms';
  if (raw.includes('neder') || raw.includes('dutch') || raw === 'nl') return 'nl';
  if (raw.includes('polsk') || raw.includes('polish') || raw === 'pl') return 'pl';
  if (raw.includes('ελλην') || raw.includes('greek') || raw === 'el') return 'el';
  return 'en';
}

function scoreEducationalDomain(domain: string): number {
  const d = domain.toLowerCase();
  if (
    d.endsWith('.edu') ||
    d.includes('.edu.') ||
    d.endsWith('.gov') ||
    d.includes('.gov.') ||
    d.includes('ekb.eg') ||
    d.includes('moe.gov') ||
    d.includes('khanacademy.org') ||
    d.includes('britannica.com') ||
    d.includes('openstax.org') ||
    d.includes('mit.edu') ||
    d.includes('nasa.gov') ||
    d.includes('hyperphysics') ||
    d.includes('physicsclassroom.com') ||
    d.includes('libretexts.org')
  ) {
    return 100;
  }
  if (
    d.includes('wikipedia.org') ||
    d.includes('bbc.co.uk') ||
    d.includes('sciencedirect.com') ||
    d.includes('nature.com') ||
    d.includes('coursera.org') ||
    d.includes('byjus.com') ||
    d.includes('mathsisfun.com') ||
    d.includes('mawdoo3.com') ||
    d.includes('almerja.com') ||
    d.includes('schoolarabia.net') ||
    d.includes('aljazeera.net')
  ) {
    return 80;
  }
  if (d === 'google.com' || d === 'www.google.com') return 10;
  if (d.includes('youtube.com') || d.includes('youtu.be')) return 30;
  return 50;
}

function normalizeMatchText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const TOPIC_STOPWORDS = new Set([
  'قانون',
  'قوانين',
  'درس',
  'شرح',
  'مفهوم',
  'مقدمه',
  'نظريه',
  'مبدا',
  'قاعده',
  'معادله',
  'معادلات',
  'تعريف',
  'بحث',
  'ملخص',
  'في',
  'من',
  'علي',
  'عن',
  'الي',
  'مع',
  'و',
  'the',
  'of',
  'in',
  'on',
  'and',
  'for',
  'to',
  'a',
  'an',
  'law',
  'laws',
  'lesson',
  'theory',
  'rule',
  'intro',
  'introduction',
]);

function extractCoreTopicTokens(topic: string): string[] {
  const norm = normalizeMatchText(topic);
  const rawTokens = norm.split(' ').filter((w) => w.length >= 2);
  const stripped = rawTokens.map((w) => (w.startsWith('ال') && w.length >= 4 ? w.slice(2) : w));
  const distinctive = stripped.filter((w) => !TOPIC_STOPWORDS.has(w) && w.length >= 2);
  return Array.from(new Set(distinctive.length > 0 ? distinctive : stripped));
}

async function fetchWikipediaSourcesAndExtracts(
  topic: string,
  subject: string,
  language: string
): Promise<{
  sources: Array<{ title: string; url: string; domain: string }>;
  extractText: string;
}> {
  const langCode = resolveWikipediaLang(language);
  const wikiDomain = `${langCode}.wikipedia.org`;
  const wikiLabel = langCode === 'ar' ? 'ويكيبيديا' : 'Wikipedia';
  const coreTokens = extractCoreTopicTokens(topic);
  const normalizedTopic = normalizeMatchText(topic);

  const queryWikipedia = async (q: string) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3800);
    try {
      const apiUrl =
        `https://${wikiDomain}/w/api.php?action=query&generator=search` +
        `&gsrsearch=${encodeURIComponent(q)}&gsrlimit=6&gsrnamespace=0` +
        `&prop=extracts|info&exintro=1&explaintext=1&exchars=2600&inprop=url&format=json`;
      const res = await fetch(apiUrl, {
        headers: { 'User-Agent': 'LessonsMapper/1.0' },
        signal: controller.signal,
      });
      if (!res.ok) return [] as Array<{ title: string; url: string; extract: string; index: number }>;
      const data = (await res.json()) as {
        query?: {
          pages?: Record<
            string,
            { title?: string; fullurl?: string; extract?: string; index?: number }
          >;
        };
      };
      const pages = Object.values(data.query?.pages ?? {});
      return pages
        .filter((p) => p.title && p.fullurl && p.fullurl.startsWith('http'))
        .sort((a, b) => (a.index ?? 99) - (b.index ?? 99))
        .map((p) => ({
          title: p.title!,
          url: p.fullurl!,
          extract: (p.extract || '').trim(),
          index: p.index ?? 99,
        }));
    } catch {
      return [];
    } finally {
      clearTimeout(timeout);
    }
  };

  // Query exact lesson topic first so unrelated subject hits don't crowd out the exact page
  let pages = await queryWikipedia(topic.trim());
  if (pages.length === 0 && subject) {
    pages = await queryWikipedia(`${topic} ${subject}`.trim());
  }

  // Score and keep only strictly relevant pages matching the core topic tokens
  const scoredPages = pages
    .map((p) => {
      const normTitle = normalizeMatchText(p.title);
      const normExtract = normalizeMatchText(p.extract);
      const exactTitle = normTitle === normalizedTopic;
      const containsFullTopic = normalizedTopic.length >= 3 && normTitle.includes(normalizedTopic);
      const titleHits = coreTokens.filter((tok) => normTitle.includes(tok)).length;
      const extractHits = coreTokens.filter((tok) => normExtract.includes(tok)).length;
      const allCoreInExtract = coreTokens.length > 0 && extractHits === coreTokens.length;
      const score =
        (exactTitle ? 1000 : 0) +
        (containsFullTopic ? 500 : 0) +
        titleHits * 120 +
        (allCoreInExtract ? 80 : 0) -
        p.index * 5;
      const isRelevant = exactTitle || containsFullTopic || titleHits > 0 || allCoreInExtract;
      return { ...p, score, isRelevant };
    })
    .filter((p) => p.isRelevant)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  const sources = scoredPages.map((p) => ({
    title: `${p.title} — ${wikiLabel}`,
    url: p.url,
    domain: wikiDomain,
  }));

  const extractParts = scoredPages
    .filter((p) => p.extract.length > 60)
    .slice(0, 2)
    .map((p, i) => `[W${i + 1}] ${p.title} (${wikiDomain}):\n${p.extract}`);

  return {
    sources,
    extractText: extractParts.join('\n\n').slice(0, 4800),
  };
}

let searchGroundingCooldownUntil = 0;
const SEARCH_GROUNDING_COOLDOWN_MS = 5 * 60 * 1000;

function isQuotaExhaustedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED');
}

interface RawSearchCitation {
  title: string;
  url: string;
}

async function createSearchInteractionWithFallback(
  ai: GoogleGenAI,
  params: {
    input: string;
    systemInstruction: string;
    hydrogenTimeoutMs?: number;
  }
): Promise<{ text: string; citations: RawSearchCitation[] }> {
  const { input, systemInstruction, hydrogenTimeoutMs = 14000 } = params;

  const extractFromInteraction = (interaction: {
    output_text?: string;
    steps?: Array<Record<string, unknown>>;
  }): { text: string; citations: RawSearchCitation[] } => {
    const citations: RawSearchCitation[] = [];
    const seen = new Set<string>();
    const steps = Array.isArray(interaction.steps) ? interaction.steps : [];
    for (const step of steps) {
      if (step?.type !== 'model_output') continue;
      const content = Array.isArray(step.content) ? step.content : [];
      for (const block of content) {
        if (!block || (block as Record<string, unknown>).type !== 'text') continue;
        const anns = Array.isArray((block as Record<string, unknown>).annotations)
          ? ((block as Record<string, unknown>).annotations as Array<Record<string, unknown>>)
          : [];
        for (const ann of anns) {
          if (ann?.type === 'url_citation' && typeof ann.url === 'string' && ann.url.startsWith('http')) {
            if (!seen.has(ann.url)) {
              seen.add(ann.url);
              citations.push({
                url: ann.url,
                title: typeof ann.title === 'string' && ann.title.trim() ? ann.title.trim() : getDomain(ann.url),
              });
            }
          }
        }
      }
    }
    return { text: (interaction.output_text ?? '').trim(), citations };
  };

  const runInteraction = async (model: 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite') => {
    const interaction = await ai.interactions.create(
      {
        model,
        input,
        system_instruction: systemInstruction,
        tools: [{ type: 'google_search' }],
        ...(model === 'gemini-4-hydrogen' ? { generation_config: { thinking_level: 'low' } } : {}),
        store: false,
      },
      { maxRetries: 0, timeout: hydrogenTimeoutMs }
    );
    return extractFromInteraction(
      interaction as unknown as { output_text?: string; steps?: Array<Record<string, unknown>> }
    );
  };

  if (Date.now() < hydrogenCooldownUntil) {
    return runInteraction('gemini-3.5-flash-lite');
  }

  try {
    return await withTimeout(runInteraction('gemini-4-hydrogen'), hydrogenTimeoutMs, 'hydrogen-search');
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      throw err;
    }
    if (isTransientUpstreamError(err)) {
      hydrogenCooldownUntil = Date.now() + HYDROGEN_COOLDOWN_MS;
      return withTimeout(runInteraction('gemini-3.5-flash-lite'), 9000, 'flash-lite-search');
    }
    // Fallback to models.generateContent grounding if Interactions google_search returns unsupported shape
    const researchRes = await generateModelsWithFallback(ai, {
      contents: `${systemInstruction}\n\n${input}`,
      config: {
        tools: [{ googleSearch: {} }],
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
      hydrogenTimeoutMs: 9000,
      skipRetryOnQuota: true,
    });
    const rawChunks = researchRes.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const citations: RawSearchCitation[] = [];
    const seen = new Set<string>();
    for (const chunk of rawChunks) {
      const uri = chunk?.web?.uri;
      if (uri && uri.startsWith('http') && !seen.has(uri)) {
        seen.add(uri);
        citations.push({ url: uri, title: chunk?.web?.title || getDomain(uri) });
      }
    }
    return { text: (researchRes.text ?? '').trim(), citations };
  }
}

async function searchGoogleForLessonAndVideos(
  ai: GoogleGenAI,
  params: {
    topic: string;
    subject: string;
    country: string;
    language: string;
    stage: string;
    grade: string;
    term: string;
  }
) {
  const { topic, subject, country, language, stage, grade, term } = params;
  const countryPhrase = country ? ` وفق المنهج الدراسي المعتمد في ${country}` : '';
  const langPhrase = language ? ` بلغة "${language}"` : ' باللغة العربية';
  const isArabicLesson = !language || language === 'العربية' || language.toLowerCase() === 'arabic';

  const searchSystemInstruction =
    'أنت باحث تعليمي وأكاديمي دقيق. اعتمد على نتائج بحث جوجل فقط لتقديم حقائق علمية ومنهجية موثقة 100%، دون اختراع أي قوانين أو تواريخ أو أرقام غير مؤكدة.';

  const researchPrompt = `ابحث في جوجل${langPhrase} بدقة عالية عن الدرس التالي لبناء ملخص شامل وخريطة ذهنية دقيقة:
- عنوان الدرس: "${topic}"
- المادة: "${subject || 'عام'}"
- المرحلة والصف والترم: "${stage} - ${grade} (${term})"${countryPhrase}

قدّم تقريراً بحثياً منظماً ومكثفاً يحتوي على الأقسام الستة التالية فقط (بدون مقدمات أو البحث عن روابط يوتيوب):
1. التعريف الرسمي والمفهوم الجوهري للدرس كما يرد في المراجع المعتمدة والمناهج.
2. الحقائق والقوانين والصيغ الرياضية والرموز والوحدات والتواريخ أو الأسماء المؤكدة (بدقة حرفية).
3. المحاور الرئيسية (5 إلى 6 محاور) والنقاط الفرعية الدقيقة تحت كل محور لتكوين خريطة ذهنية موثقة.
4. مثالان تطبيقيان أو مسألتان محلولتان خطوة بخطوة بأرقام صحيحة متحقَّق منها.
5. أهم 6 إلى 8 مصطلحات علمية وتعريفاتها الدقيقة.
6. أبرز الأخطاء الشائعة ونقاط التركيز في الامتحانات الخاصة بهذا الدرس.`;

  const ytQuery = isArabicLesson
    ? `شرح درس ${topic} ${subject ? subject : ''} ${grade} ${stage} ${term} ${country ? `منهج ${country}` : ''}`.trim()
    : `${topic} ${subject ? subject : ''} ${language} explanation lesson`.trim();

  // Run Google Search grounding, matching-language Wikipedia extracts, and YouTube discovery in parallel
  const [searchOutcome, wikiOutcome, directVideos] = await Promise.all([
    (async () => {
      if (Date.now() < searchGroundingCooldownUntil) {
        return { text: '', citations: [] as RawSearchCitation[], fallback: true };
      }
      try {
        const result = await createSearchInteractionWithFallback(ai, {
          input: researchPrompt,
          systemInstruction: searchSystemInstruction,
          hydrogenTimeoutMs: 9000,
        });
        return { text: result.text, citations: result.citations, fallback: result.text.length < 40 };
      } catch (err) {
        if (isQuotaExhaustedError(err) || String(err).includes('TIMEOUT')) {
          searchGroundingCooldownUntil = Date.now() + SEARCH_GROUNDING_COOLDOWN_MS;
          console.info('Google Search grounding unavailable/quota reached; using strict Wikipedia extracts and direct YouTube.');
        } else {
          console.info('Google Search grounding skipped; switching to strict Wikipedia extracts and direct YouTube fallback.');
        }
        return { text: '', citations: [] as RawSearchCitation[], fallback: true };
      }
    })(),
    fetchWikipediaSourcesAndExtracts(topic, subject, language),
    fetchYouTubeVideosDirectly(ytQuery, 12),
  ]);

  const researchText = searchOutcome.text;
  const usedSearchFallback = searchOutcome.fallback;
  const rawCitations = searchOutcome.citations.slice(0, 14);

  const resolvedChunks = await Promise.all(
    rawCitations.map(async (c) => {
      const resolvedUrl = await resolveRedirectUrl(c.url);
      return {
        title: c.title || getDomain(resolvedUrl),
        url: resolvedUrl,
        domain: getDomain(resolvedUrl),
      };
    })
  );

  // Deduplicate and rank authoritative educational domains first
  const seenUrls = new Set<string>();
  const googleSources: Array<{ title: string; url: string; domain: string }> = [];
  for (const item of resolvedChunks) {
    if (!seenUrls.has(item.url) && item.url.startsWith('http')) {
      seenUrls.add(item.url);
      googleSources.push(item);
    }
  }
  googleSources.sort((a, b) => scoreEducationalDomain(b.domain) - scoreEducationalDomain(a.domain));

  const foundVideos: Array<{
    id: string;
    videoId: string | null;
    title: string;
    channel: string;
    url: string;
    searchQuery?: string;
  }> = [];
  const seenVideoIds = new Set<string>();

  // Harvest any YouTube videos that surfaced in Google Search citations first
  for (const src of googleSources) {
    const vid = extractYouTubeId(src.url);
    if (vid && !seenVideoIds.has(vid) && foundVideos.length < 4) {
      seenVideoIds.add(vid);
      const watchUrl = `https://www.youtube.com/watch?v=${vid}`;
      const meta = await fetchYouTubeOEmbed(watchUrl);
      foundVideos.push({
        id: `yt-${vid}`,
        videoId: vid,
        title: meta?.title || src.title || `شرح درس ${topic}`,
        channel: meta?.author_name || 'YouTube',
        url: watchUrl,
      });
    }
  }

  // Fill up to 8 real playable YouTube videos from direct server-side YouTube search
  for (const vidItem of directVideos) {
    if (foundVideos.length >= 8) break;
    if (vidItem.videoId && !seenVideoIds.has(vidItem.videoId)) {
      seenVideoIds.add(vidItem.videoId);
      foundVideos.push(vidItem);
    }
  }

  // Guarantee up to 8 items even if offline or blocked
  const searchVariants = isArabicLesson
    ? [
        `شرح درس ${topic} ${grade} ${stage} ${term} ${country}`.trim(),
        `ملخص ومراجعة ${topic} ${subject || ''} ${grade} ${country}`.trim(),
        `حل تدريبات وأسئلة ${topic} ${grade} ${term} ${country}`.trim(),
        `أمثلة وتطبيقات على ${topic} ${stage}`,
        `مراجعة شاملة ${topic} ${grade} ${term}`,
        `أسئلة امتحانات ${topic} ${grade} ${country}`.trim(),
        `أهم قوانين ومفاهيم ${topic} ${subject || ''}`,
        `شرح مبسط ${topic} ${stage}`,
      ]
    : [
        `${topic} ${subject || ''} ${language} lesson explanation`.trim(),
        `${topic} ${subject || ''} summary and examples`,
        `${topic} practice exercises and quiz`,
        `${topic} key concepts tutorial`,
        `${topic} full review ${country}`.trim(),
        `${topic} exam questions`,
        `${topic} formulas and rules`,
        `${topic} simplified explanation`,
      ];

  let variantIdx = 0;
  while (foundVideos.length < 8 && variantIdx < searchVariants.length) {
    const q = searchVariants[variantIdx];
    foundVideos.push({
      id: `yt-search-${variantIdx + 1}`,
      videoId: null,
      title: q,
      channel: 'نتائج بحث يوتيوب',
      url: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
      searchQuery: q,
    });
    variantIdx++;
  }

  // Merge matching-language Wikipedia verified articles
  for (const ws of wikiOutcome.sources) {
    if (!seenUrls.has(ws.url) && googleSources.length < 10) {
      seenUrls.add(ws.url);
      googleSources.push(ws);
    }
  }

  // Only append direct Google search links if fewer than 6 real page sources were found
  if (googleSources.length < 6) {
    const googleQueries = isArabicLesson
      ? [
          {
            title: `بحث جوجل: شرح درس ${topic} (${grade} - ${term}${country ? ` - ${country}` : ''})`,
            q: `شرح درس ${topic} ${subject} ${grade} ${stage} ${term} ${country}`.trim(),
          },
          {
            title: `ملخصات وملفات PDF: ${topic} ${subject}`,
            q: `ملخص درس ${topic} ${subject} ${grade} ${country} pdf`.trim(),
          },
          {
            title: `بنك أسئلة وتدريبات: ${topic} ${grade}`,
            q: `أسئلة وتدريبات محلولة ${topic} ${subject} ${grade} ${term} ${country}`.trim(),
          },
          {
            title: `أمثلة تطبيقية ومسائل: ${topic}`,
            q: `أمثلة ومسائل محلولة ${topic} ${subject} ${stage}`,
          },
        ]
      : [
          {
            title: `Google Search: ${topic} (${grade} · ${term})`,
            q: `${topic} ${subject} ${grade} ${term} ${country} lesson notes`.trim(),
          },
          {
            title: `Summary PDF: ${topic}`,
            q: `${topic} ${subject} summary notes pdf`.trim(),
          },
          {
            title: `Worked Examples: ${topic}`,
            q: `${topic} ${subject} worked examples exercises`.trim(),
          },
        ];
    for (const gq of googleQueries) {
      if (googleSources.length >= 10) break;
      const gUrl = `https://www.google.com/search?q=${encodeURIComponent(gq.q)}`;
      if (!seenUrls.has(gUrl)) {
        seenUrls.add(gUrl);
        googleSources.push({
          title: gq.title,
          url: gUrl,
          domain: 'google.com',
        });
      }
    }
  }

  const realCitedSources = googleSources.filter((s) => s.domain !== 'google.com').slice(0, 8);
  const citedSourcesSummary = realCitedSources
    .map((s, idx) => `[${idx + 1}] ${s.title} (${s.domain})`)
    .join('\n');

  return {
    researchContext: researchText,
    wikipediaContext: wikiOutcome.extractText,
    citedSourcesSummary,
    googleSources: googleSources.slice(0, 10),
    videos: foundVideos.slice(0, 8),
    usedSearchFallback,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  // Generate complete lesson summary, mind map, quiz, 5 YouTube videos, and Google sources
  app.post('/api/lessons/generate', async (req, res) => {
    try {
      const {
        topic,
        subject = '',
        country = '',
        language = 'العربية',
        stage,
        grade,
        term,
        notes = '',
      } = req.body ?? {};
      if (!topic || typeof topic !== 'string' || !topic.trim()) {
        res.status(400).json({ error: 'يرجى إدخال عنوان الدرس أو الموضوع أولاً.' });
        return;
      }

      const ai = getAiClient();
      const cleanTopic = topic.trim();
      const cleanSubject = String(subject || '').trim();
      const cleanCountry = String(country || '').trim().slice(0, 80);
      const cleanLanguage = String(language || 'العربية').trim().slice(0, 60) || 'العربية';
      const cleanStage = String(stage || 'المرحلة الثانوية').trim();
      const cleanGrade = String(grade || 'الصف الأول').trim();
      const cleanTerm = String(term || 'الترم الأول').trim();
      const cleanNotes = String(notes || '').trim();

      // Step 1: Google Search grounding for curriculum content + 5 YouTube explanation videos
      const grounded = await searchGoogleForLessonAndVideos(ai, {
        topic: cleanTopic,
        subject: cleanSubject,
        country: cleanCountry,
        language: cleanLanguage,
        stage: cleanStage,
        grade: cleanGrade,
        term: cleanTerm,
      });

      // Step 2: Structured synthesis in parallel (Summary + Mind Map alongside 10-question Quiz)
      const leafNodeSchema = {
        type: 'object',
        properties: {
          id: { type: 'string' },
          label: { type: 'string' },
          summary: { type: 'string' },
        },
        required: ['id', 'label', 'summary'],
      };

      const branchNodeSchema = {
        type: 'object',
        properties: {
          id: { type: 'string' },
          label: { type: 'string' },
          summary: { type: 'string' },
          children: {
            type: 'array',
            items: leafNodeSchema,
          },
        },
        required: ['id', 'label', 'summary', 'children'],
      };

      const summaryMindMapSchema = {
        type: 'object',
        properties: {
          title: { type: 'string' },
          overview: { type: 'string' },
          learningObjectives: {
            type: 'array',
            items: { type: 'string' },
          },
          summarySections: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                heading: { type: 'string' },
                content: { type: 'string' },
                keyPoints: {
                  type: 'array',
                  items: { type: 'string' },
                },
                formulaOrRule: { type: 'string' },
                solvedExample: { type: 'string' },
              },
              required: ['heading', 'content', 'keyPoints'],
            },
          },
          keyTerms: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                term: { type: 'string' },
                definition: { type: 'string' },
              },
              required: ['term', 'definition'],
            },
          },
          commonMistakes: {
            type: 'array',
            items: { type: 'string' },
          },
          mindMap: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              label: { type: 'string' },
              summary: { type: 'string' },
              children: {
                type: 'array',
                items: branchNodeSchema,
              },
            },
            required: ['id', 'label', 'summary', 'children'],
          },
        },
        required: [
          'title',
          'overview',
          'learningObjectives',
          'summarySections',
          'keyTerms',
          'commonMistakes',
          'mindMap',
        ],
      };

      const quizObjectSchema = {
        type: 'object',
        properties: {
          quiz: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                type: { type: 'string', enum: ['mcq', 'tf'] },
                question: { type: 'string' },
                options: {
                  type: 'array',
                  items: { type: 'string' },
                },
                correctIndex: { type: 'integer' },
                explanation: { type: 'string' },
                difficulty: { type: 'string', enum: ['سهل', 'متوسط', 'متقدم'] },
              },
              required: ['id', 'type', 'question', 'options', 'correctIndex', 'explanation', 'difficulty'],
            },
          },
        },
        required: ['quiz'],
      };

      const groundedReferenceParts: string[] = [];
      if (grounded.researchContext) {
        groundedReferenceParts.push(
          `تقرير بحث جوجل الموثَّق:\n${grounded.researchContext.slice(0, 8000)}`
        );
      }
      if (grounded.citedSourcesSummary) {
        groundedReferenceParts.push(
          `قائمة المصادر المعتمدة من البحث:\n${grounded.citedSourcesSummary}`
        );
      }
      if (grounded.wikipediaContext) {
        groundedReferenceParts.push(
          `مقتطفات موسوعية مرجعية مطابقة للغة الدرس:\n${grounded.wikipediaContext.slice(0, 4500)}`
        );
      }
      const groundedReferenceBlock =
        groundedReferenceParts.length > 0
          ? groundedReferenceParts.join('\n\n---\n\n')
          : 'اعتمد على معرفتك العلمية والمنهجية الدقيقة المناسبة للمرحلة والصف والترم واللغة المحددين دون اختراع أي معلومات غير مؤكدة.';

      const summaryMindMapPrompt = `أنت خبير تعليمي ومصمم مناهج ذكي. قم بتحليل وتلخيص الدرس التالي وبناء خريطته الذهنية بدقة علمية صارمة ومطابقة للمصادر البحثية المرفقة وللمرحلة الدراسية والمنهج واللغة المحددة.

بيانات الدرس:
- عنوان الدرس: ${cleanTopic}
- المادة: ${cleanSubject || 'غير محددة'}
- الدولة / المنهج: ${cleanCountry || 'منهج عام'}
- لغة الشرح والمحتوى المطلوبة: ${cleanLanguage}
- المرحلة الدراسية: ${cleanStage}
- الصف: ${cleanGrade}
- الفصل الدراسي: ${cleanTerm}
${cleanNotes ? `- ملاحظات أو نص إضافي من الطالب (أولوية عليا):\n${cleanNotes}\n` : ''}
${groundedReferenceBlock}

قواعد الدقة العلمية والمطابقة لنتائج البحث (إلزامية):
- ترتيب الأولوية عند وجود تعارض: (1) ملاحظات الطالب، (2) تقرير بحث جوجل الموثّق، (3) المقتطفات الموسوعية المرجعية، (4) معرفتك المنهجية المؤكدة فقط لسد الفراغات دون مخالفة المصادر.
- التزم حرفياً بـ القوانين، الرموز، الوحدات، الأرقام، التواريخ، أسماء العلماء، والتعريفات الواردة في نتائج البحث.
- تحقق من صحة خطوات الحساب والوحدات في كل مثال محلول (solvedExample) قبل كتابته.
- لا تكتب عبارات عامة أو حشواً إنشائياً في الخريطة الذهنية؛ كل فرع رئيسي في mindMap يجب أن يطابق أحد المحاور الفعلية الموثقة في summarySections، وكل نقطة فرعية (leaf) يجب أن تحمل summary علمياً دقيقاً ومباشراً ومستمداً من نفس المصادر.

المطلوب إنتاجه في JSON بالكامل بلغة "${cleanLanguage}":
1. عنوان رسمي للدرس (title) ونظرة عامة مركزة وموسعة (overview) من 3 إلى 4 جمل دقيقة.
2. أهداف التعلم (learningObjectives): 5 إلى 6 أهداف تعليمية دقيقة وقابلة للقياس.
3. أقسام الملخص (summarySections): 6 أقسام شاملة تغطي كل جزئية في الدرس، كل قسم يحتوي على heading و content (شرح مفصل وموثق) و keyPoints (4 إلى 6 نقاط دقيقة) و formulaOrRule (عند انطباق قانون أو قاعدة) و solvedExample (مثال محلول متحقَّق من أرقامه).
4. أهم المصطلحات (keyTerms): 8 مصطلحات أساسية مع تعريف علمي دقيق لكل مصطلح.
5. الأخطاء الشائعة ونصائح الامتحان (commonMistakes): 4 إلى 5 نقاط مهمة ومحددة لهذا الدرس.
6. الخريطة الذهنية (mindMap): الجذر (عنوان الدرس بالضبط) + 5 إلى 6 فروع رئيسية تطابق أقسام الملخص الموثقة دون أي فروع جانبية خارج موضوع الدرس، وبداخل كل فرع بالضبط 3 نقاط فرعية محددة مع summary علمي دقيق لكل عقدة.`;

      const quizReference = [
        grounded.researchContext ? grounded.researchContext.slice(0, 3500) : '',
        grounded.wikipediaContext ? grounded.wikipediaContext.slice(0, 1500) : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const quizPrompt = `أنتج بالضبط 10 أسئلة اختبار تعليمية دقيقة ومفيدة بلغة "${cleanLanguage}" لدرس:
- العنوان: ${cleanTopic}
- المادة: ${cleanSubject || 'غير محددة'}
- المرحلة والصف: ${cleanStage} - ${cleanGrade} (${cleanTerm})
${cleanCountry ? `- الدولة / المنهج: ${cleanCountry}\n` : ''}${cleanNotes ? `- ملاحظات إضافية:\n${cleanNotes.slice(0, 2000)}\n` : ''}${quizReference ? `- مراجع علمية موثقة:\n${quizReference}` : ''}

الشروط:
- أنتج بالضبط 10 أسئلة مرقمة من q-1 إلى q-10.
- نوّع بين 6 أسئلة اختيار من متعدد ("mcq" بـ 4 خيارات) و4 أسئلة صح وخطأ ("tf" بخيارين مناسبين للغة "${cleanLanguage}" مثل ["صحيح", "خطأ"] للعربية أو ["True", "False"] للإنجليزية).
- وزّع correctIndex بالتساوي بين 0 و1 و2 و3، وتجنب "جميع ما سبق".
- اجعل difficulty واحدة من "سهل" أو "متوسط" أو "متقدم" مع تفسير (explanation) علمي واضح مستند إلى المراجع بلغة "${cleanLanguage}".`;

      const sysInst = `أنت معلم خبير متخصص في المناهج الدراسية والتدقيق العلمي. اكتب محتوى تعليمياً دقيقاً وموثوقاً ومطابقاً للمصادر المرفقة والمنهج المحدد، والتزم بكتابة جميع نصوص المحتوى والأسئلة باللغة المطلوبة: "${cleanLanguage}". التزم التزاماً تاماً بالـ JSON Schema.`;

      const [summaryRawText, quizRawText] = await Promise.all([
        createJsonInteractionWithFallback(ai, {
          input: summaryMindMapPrompt,
          systemInstruction: sysInst,
          schema: summaryMindMapSchema,
          thinkingLevel: 'medium',
          hydrogenTimeoutMs: 14000,
        }),
        createJsonInteractionWithFallback(ai, {
          input: quizPrompt,
          systemInstruction: sysInst,
          schema: quizObjectSchema,
          thinkingLevel: 'low',
          hydrogenTimeoutMs: 10000,
        }),
      ]);

      const parsed = JSON.parse(stripJsonFences(summaryRawText));
      const parsedQuizWrap = JSON.parse(stripJsonFences(quizRawText)) as { quiz?: unknown[] };

      const normalizeQuizList = (rawList: unknown[]) =>
        rawList.map((raw, idx) => {
          const q = (raw ?? {}) as Record<string, unknown>;
          const options = Array.isArray(q.options) ? q.options.map(String) : ['صحيح', 'خطأ'];
          const type = q.type === 'tf' || options.length === 2 ? 'tf' : 'mcq';
          const correctIdx =
            typeof q.correctIndex === 'number' &&
            q.correctIndex >= 0 &&
            q.correctIndex < options.length
              ? q.correctIndex
              : 0;
          const diff =
            q.difficulty === 'سهل' || q.difficulty === 'متوسط' || q.difficulty === 'متقدم'
              ? q.difficulty
              : 'متوسط';
          return {
            id: String(q.id || `q-${idx + 1}`),
            type: type as 'mcq' | 'tf',
            question: String(q.question || ''),
            options,
            correctIndex: correctIdx,
            explanation: String(q.explanation || ''),
            difficulty: diff as 'سهل' | 'متوسط' | 'متقدم',
          };
        });

      let normalizedQuiz = normalizeQuizList(
        Array.isArray(parsedQuizWrap.quiz) ? parsedQuizWrap.quiz : []
      );

      if (normalizedQuiz.length < 10) {
        const missing = 10 - normalizedQuiz.length;
        try {
          const topUpRaw = await createJsonInteractionWithFallback(ai, {
            input: `أنتج بالضبط ${missing} أسئلة اختبار إضافية جديدة ومختلفة لدرس "${parsed.title || cleanTopic}" (${cleanStage} - ${cleanGrade} - ${cleanTerm}) بلغة "${cleanLanguage}".`,
            systemInstruction: sysInst,
            schema: quizObjectSchema,
            thinkingLevel: 'low',
            hydrogenTimeoutMs: 8000,
          });
          const extraWrap = JSON.parse(stripJsonFences(topUpRaw)) as { quiz?: unknown[] };
          if (Array.isArray(extraWrap.quiz)) {
            normalizedQuiz = [...normalizedQuiz, ...normalizeQuizList(extraWrap.quiz)].slice(0, 10);
          }
        } catch {
          // Keep available questions if top-up fails
        }
      } else {
        normalizedQuiz = normalizedQuiz.slice(0, 10);
      }

      normalizedQuiz = balanceQuizAnswerPositions(normalizedQuiz);

      const lessonPackage = {
        id: `lesson-${Date.now()}`,
        createdAt: new Date().toISOString(),
        title: parsed.title || cleanTopic,
        subject: cleanSubject || 'مادة دراسية',
        ...(cleanCountry ? { country: cleanCountry } : {}),
        language: cleanLanguage,
        stage: cleanStage,
        grade: cleanGrade,
        term: cleanTerm,
        overview: parsed.overview || '',
        learningObjectives: Array.isArray(parsed.learningObjectives) ? parsed.learningObjectives : [],
        summarySections: Array.isArray(parsed.summarySections) ? parsed.summarySections : [],
        keyTerms: Array.isArray(parsed.keyTerms) ? parsed.keyTerms : [],
        commonMistakes: Array.isArray(parsed.commonMistakes) ? parsed.commonMistakes : [],
        mindMap: parsed.mindMap || {
          id: 'root',
          label: cleanTopic,
          summary: parsed.overview || '',
          children: [],
        },
        quiz: normalizedQuiz,
        videos: grounded.videos,
        googleSources: grounded.googleSources,
        usedSearchFallback: grounded.usedSearchFallback,
      };

      res.json(lessonPackage);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Regenerate new quiz questions for the active lesson
  app.post('/api/lessons/quiz', async (req, res) => {
    try {
      const {
        title,
        country = '',
        language = 'العربية',
        stage,
        grade,
        term,
        overview,
        summarySections,
      } = req.body ?? {};
      if (!title) {
        res.status(400).json({ error: 'بيانات الدرس مطلوبة لتوليد الاختبار.' });
        return;
      }

      const ai = getAiClient();
      const cleanCountry = String(country || '').trim();
      const cleanLanguage = String(language || 'العربية').trim() || 'العربية';
      const contextText = Array.isArray(summarySections)
        ? summarySections
            .map((s: { heading?: string; content?: string }) => `${s.heading}: ${s.content}`)
            .join('\n')
        : overview || '';

      const quizObjectSchema = {
        type: 'object',
        properties: {
          quiz: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                type: { type: 'string', enum: ['mcq', 'tf'] },
                question: { type: 'string' },
                options: {
                  type: 'array',
                  items: { type: 'string' },
                },
                correctIndex: { type: 'integer' },
                explanation: { type: 'string' },
                difficulty: { type: 'string', enum: ['سهل', 'متوسط', 'متقدم'] },
              },
              required: ['id', 'type', 'question', 'options', 'correctIndex', 'explanation', 'difficulty'],
            },
          },
        },
        required: ['quiz'],
      };

      const quizSysInst = `أنت خبير تربوي ومصمم اختبارات تعليمية. التزم بتوليد الأسئلة والخيارات والتفسيرات باللغة المطلوبة "${cleanLanguage}" مع الالتزام بالـ JSON Schema.`;

      const rawQuizText = await createJsonInteractionWithFallback(ai, {
        input: `قم بتوليد بالضبط 10 أسئلة اختبار جديدة ومختلفة ومعمقة لدرس "${title}" (${stage} - ${grade} - ${term}${cleanCountry ? ` - منهج ${cleanCountry}` : ''}) بلغة "${cleanLanguage}" مرقمة من 1 إلى 10 (لا أقل من 10 أسئلة).
استند إلى الملخص التالي:
${contextText.slice(0, 4500)}

نوّع بين 6 أسئلة اختيار من متعدد (mcq بـ 4 خيارات) و4 أسئلة صح وخطأ (tf بخيارين مناسبين للغة "${cleanLanguage}") المتدرجة في الصعوبة مع تفسير علمي مفصل لكل سؤال، اكتب الأسئلة والخيارات والتفسير بلغة "${cleanLanguage}" (مع إبقاء difficulty من القيم "سهل" أو "متوسط" أو "متقدم")، ووزّع مواضع الإجابة الصحيحة بالتساوي بين 0 و1 و2 و3 دون تركيزها في الخيار الثاني وتجنب "جميع ما سبق".`,
        systemInstruction: quizSysInst,
        schema: quizObjectSchema,
        thinkingLevel: 'low',
        hydrogenTimeoutMs: 9000,
      });

      const parsedWrap = JSON.parse(stripJsonFences(rawQuizText)) as { quiz?: Record<string, unknown>[] };
      let quizList = Array.isArray(parsedWrap?.quiz) ? parsedWrap.quiz : [];
      if (quizList.length < 10) {
        const missing = 10 - quizList.length;
        try {
          const extraRaw = await createJsonInteractionWithFallback(ai, {
            input: `أنتج بالضبط ${missing} أسئلة اختبار إضافية مختلفة لدرس "${title}" (${stage} - ${grade}) بلغة "${cleanLanguage}".`,
            systemInstruction: quizSysInst,
            schema: quizObjectSchema,
            thinkingLevel: 'low',
            hydrogenTimeoutMs: 8000,
          });
          const extraWrap = JSON.parse(stripJsonFences(extraRaw)) as { quiz?: Record<string, unknown>[] };
          if (Array.isArray(extraWrap?.quiz)) {
            quizList = [...quizList, ...extraWrap.quiz];
          }
        } catch {
          // Keep generated list
        }
      }

      const normalized = quizList.slice(0, 10).map((q: Record<string, unknown>, idx: number) => {
        const options = Array.isArray(q.options) ? q.options.map(String) : ['صحيح', 'خطأ'];
        const type = q.type === 'tf' || options.length === 2 ? 'tf' : 'mcq';
        const correctIdx =
          typeof q.correctIndex === 'number' &&
          q.correctIndex >= 0 &&
          q.correctIndex < options.length
            ? q.correctIndex
            : 0;
        const diff =
          q.difficulty === 'سهل' || q.difficulty === 'متوسط' || q.difficulty === 'متقدم'
            ? q.difficulty
            : 'متوسط';
        return {
          id: String(q.id || `q-regen-${Date.now()}-${idx + 1}`),
          type,
          question: String(q.question || ''),
          options,
          correctIndex: correctIdx,
          explanation: String(q.explanation || ''),
          difficulty: diff,
        };
      });

      const balanced = balanceQuizAnswerPositions(normalized);
      res.json({ quiz: balanced });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Translate an existing LessonPackage into a target language
  app.post('/api/lessons/translate', async (req, res) => {
    try {
      const { lesson, targetLanguage } = req.body ?? {};
      const cleanTargetLang = String(targetLanguage || '').trim().slice(0, 60);
      if (!lesson || typeof lesson !== 'object' || !lesson.title) {
        res.status(400).json({ error: 'بيانات الدرس مطلوبة للترجمة.' });
        return;
      }
      if (!cleanTargetLang) {
        res.status(400).json({ error: 'يرجى تحديد اللغة المطلوب الترجمة إليها.' });
        return;
      }

      const ai = getAiClient();

      const leafNodeSchema = {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          label: { type: Type.STRING },
          summary: { type: Type.STRING },
        },
        required: ['id', 'label', 'summary'],
      };

      const branchNodeSchema = {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          label: { type: Type.STRING },
          summary: { type: Type.STRING },
          children: {
            type: Type.ARRAY,
            items: leafNodeSchema,
          },
        },
        required: ['id', 'label', 'summary', 'children'],
      };

      const translateSchema = {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          subject: { type: Type.STRING },
          overview: { type: Type.STRING },
          learningObjectives: { type: Type.ARRAY, items: { type: Type.STRING } },
          summarySections: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                heading: { type: Type.STRING },
                content: { type: Type.STRING },
                keyPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
                formulaOrRule: { type: Type.STRING },
                solvedExample: { type: Type.STRING },
              },
              required: ['heading', 'content', 'keyPoints'],
            },
          },
          keyTerms: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                term: { type: Type.STRING },
                definition: { type: Type.STRING },
              },
              required: ['term', 'definition'],
            },
          },
          commonMistakes: { type: Type.ARRAY, items: { type: Type.STRING } },
          mindMap: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              label: { type: Type.STRING },
              summary: { type: Type.STRING },
              children: {
                type: Type.ARRAY,
                items: branchNodeSchema,
              },
            },
            required: ['id', 'label', 'summary', 'children'],
          },
          quiz: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                type: { type: Type.STRING },
                question: { type: Type.STRING },
                options: { type: Type.ARRAY, items: { type: Type.STRING } },
                correctIndex: { type: Type.INTEGER },
                explanation: { type: Type.STRING },
                difficulty: { type: Type.STRING },
              },
              required: ['id', 'type', 'question', 'options', 'correctIndex', 'explanation', 'difficulty'],
            },
          },
        },
        required: [
          'title',
          'subject',
          'overview',
          'learningObjectives',
          'summarySections',
          'keyTerms',
          'commonMistakes',
          'mindMap',
          'quiz',
        ],
      };

      const sourcePayload = {
        title: lesson.title,
        subject: lesson.subject,
        overview: lesson.overview,
        learningObjectives: lesson.learningObjectives ?? [],
        summarySections: lesson.summarySections ?? [],
        keyTerms: lesson.keyTerms ?? [],
        commonMistakes: lesson.commonMistakes ?? [],
        mindMap: lesson.mindMap,
        quiz: lesson.quiz ?? [],
      };

      const prompt = `Translate the following educational lesson package accurately and naturally into "${cleanTargetLang}".
Rules:
1. Translate all human-readable fields: title, subject, overview, learningObjectives, summarySections (heading, content, keyPoints, formulaOrRule, solvedExample), keyTerms (term, definition), commonMistakes, mindMap (label, summary, and recursive children labels/summaries while preserving node IDs), and quiz (question, options, explanation while keeping correctIndex aligned to the translated correct option).
2. Keep mathematical/scientific formulas accurate and localize true/false options appropriately for "${cleanTargetLang}" (e.g., ["True", "False"], ["صحيح", "خطأ"], ["Vrai", "Faux"], etc.).
3. Keep each quiz item's "type" strictly "mcq" or "tf" and "difficulty" strictly one of "سهل", "متوسط", or "متقدم".
4. Preserve all nodes and all quiz questions without omitting items.

Source JSON:
${JSON.stringify(sourcePayload)}`;

      const sysInst = `You are an expert educational translator. Translate the complete lesson JSON faithfully into "${cleanTargetLang}" and adhere strictly to the JSON schema.`;

      const translateRes = await generateModelsWithFallback(ai, {
        contents: prompt,
        config: {
          systemInstruction: sysInst,
          responseMimeType: 'application/json',
          responseSchema: translateSchema,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
        hydrogenTimeoutMs: 20000,
      });

      const rawJson = stripJsonFences(translateRes.text ?? '{}');
      const translated = JSON.parse(rawJson);

      const translatedQuiz = Array.isArray(translated.quiz)
        ? translated.quiz.map((raw: Record<string, unknown>, idx: number) => {
            const options = Array.isArray(raw?.options) ? raw.options.map(String) : ['True', 'False'];
            const type = raw?.type === 'tf' || options.length === 2 ? 'tf' : 'mcq';
            const correctIdx =
              typeof raw?.correctIndex === 'number' &&
              raw.correctIndex >= 0 &&
              raw.correctIndex < options.length
                ? raw.correctIndex
                : 0;
            const diff =
              raw?.difficulty === 'سهل' || raw?.difficulty === 'متوسط' || raw?.difficulty === 'متقدم'
                ? raw.difficulty
                : 'متوسط';
            return {
              id: String(raw?.id || `q-${idx + 1}`),
              type: type as 'mcq' | 'tf',
              question: String(raw?.question || ''),
              options,
              correctIndex: correctIdx,
              explanation: String(raw?.explanation || ''),
              difficulty: diff as 'سهل' | 'متوسط' | 'متقدم',
            };
          })
        : lesson.quiz ?? [];

      const translatedPackage = {
        id: `lesson-${Date.now()}`,
        createdAt: new Date().toISOString(),
        title: translated.title || lesson.title,
        subject: translated.subject || lesson.subject,
        ...(lesson.country ? { country: lesson.country } : {}),
        language: cleanTargetLang,
        stage: lesson.stage,
        grade: lesson.grade,
        term: lesson.term,
        overview: translated.overview || lesson.overview,
        learningObjectives: Array.isArray(translated.learningObjectives)
          ? translated.learningObjectives
          : lesson.learningObjectives,
        summarySections: Array.isArray(translated.summarySections)
          ? translated.summarySections
          : lesson.summarySections,
        keyTerms: Array.isArray(translated.keyTerms) ? translated.keyTerms : lesson.keyTerms,
        commonMistakes: Array.isArray(translated.commonMistakes)
          ? translated.commonMistakes
          : lesson.commonMistakes,
        mindMap: translated.mindMap || lesson.mindMap,
        quiz: balanceQuizAnswerPositions(translatedQuiz),
        videos: Array.isArray(lesson.videos) ? lesson.videos : [],
        googleSources: Array.isArray(lesson.googleSources) ? lesson.googleSources : [],
        usedSearchFallback: Boolean(lesson.usedSearchFallback),
      };

      res.json(translatedPackage);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Resolve a user-pasted YouTube video URL using oEmbed metadata
  app.post('/api/youtube/resolve', async (req, res) => {
    try {
      const { url } = req.body ?? {};
      const videoId = extractYouTubeId(String(url || '').trim());
      if (!videoId) {
        res.status(400).json({ error: 'رابط يوتيوب غير صالح. يرجى لصق رابط فيديو يوتيوب صحيح.' });
        return;
      }
      const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
      const meta = await fetchYouTubeOEmbed(watchUrl);
      res.json({
        id: `yt-custom-${videoId}-${Date.now()}`,
        videoId,
        title: meta?.title || 'فيديو شرح مضاف من الطالب',
        channel: meta?.author_name || 'YouTube',
        url: watchUrl,
        isUserAdded: true,
      });
    } catch (err) {
      res.status(500).json({ error: 'تعذر قراءة بيانات فيديو اليوتيوب.' });
    }
  });

  // Smart Assistant powered by Gemini with lesson context & Google Search grounding
  app.post('/api/assistant/chat', async (req, res) => {
    try {
      const { message, history = [], lessonContext, uiLanguage = 'ar' } = req.body ?? {};
      if (!message || typeof message !== 'string') {
        res.status(400).json({ error: 'يرجى كتابة سؤالك للمساعد الذكي.' });
        return;
      }

      const ai = getAiClient();
      const uiLangMap: Record<string, string> = {
        ar: 'العربية',
        en: 'English',
        fr: 'Français',
        es: 'Español',
        de: 'Deutsch',
        it: 'Italiano',
        tr: 'Türkçe',
        pt: 'Português',
        ru: 'Русский',
        zh: '中文',
        ja: '日本語',
        ko: '한국어',
        hi: 'हिन्दी',
        ur: 'اردو',
        fa: 'فارسی',
        id: 'Bahasa Indonesia',
        ms: 'Bahasa Melayu',
        nl: 'Nederlands',
        pl: 'Polski',
        el: 'Ελληνικά',
      };
      const targetLang = lessonContext?.language || uiLangMap[String(uiLanguage)] || 'العربية';
      const contextInstruction = lessonContext
        ? `أنت "مساعد جيميناي الذكي" داخل منصة Lessons Mapper التعليمية.
سياق الدرس الحالي الذي يدرسه الطالب:
- العنوان: ${lessonContext.title}
${lessonContext.country ? `- الدولة / المنهج: ${lessonContext.country}\n` : ''}${lessonContext.language ? `- لغة الدرس: ${lessonContext.language}\n` : ''}- المرحلة والصف: ${lessonContext.stage} - ${lessonContext.grade} (${lessonContext.term})
- المادة: ${lessonContext.subject}
- الملخص العام: ${lessonContext.overview}

أجب باللغة "${targetLang}" (أو بنفس لغة سؤال الطالب إذا طلب لغة أخرى) بأسلوب تعليمي مشجع وواضح ومباشر، واستخدم أمثلة مبسطة تناسب المرحلة الدراسية. يمكنك الاستعانة ببحث جوجل عند الحاجة لمعلومات إضافية أو أمثلة محدثة.`
        : `أنت "مساعد جيميناي الذكي" داخل منصة Lessons Mapper التعليمية. ساعد الطالب في فهم دروسه وتلخيصها وتبسيط المفاهيم الصعبة بلغة "${targetLang}" (أو بنفس لغة سؤال الطالب) بأسلوب واضح ومنظم.`;

      const contents = [
        ...((Array.isArray(history) ? history : []).slice(-8).map((m: { role: string; content: string }) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: String(m.content || '') }],
        }))),
        {
          role: 'user',
          parts: [{ text: message }],
        },
      ];

      let response;
      if (Date.now() < searchGroundingCooldownUntil) {
        response = await generateModelsWithFallback(ai, {
          contents,
          config: {
            systemInstruction: contextInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
      } else {
        try {
          response = await generateModelsWithFallback(ai, {
            contents,
            config: {
              systemInstruction: contextInstruction,
              tools: [{ googleSearch: {} }],
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          });
        } catch (err) {
          if (isQuotaExhaustedError(err)) {
            searchGroundingCooldownUntil = Date.now() + SEARCH_GROUNDING_COOLDOWN_MS;
          }
          // Fallback smoothly without googleSearch if search quota is exceeded
          response = await generateModelsWithFallback(ai, {
            contents,
            config: {
              systemInstruction: contextInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          });
        }
      }

      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const sources = await Promise.all(
        chunks
          .filter((c) => c?.web?.uri)
          .slice(0, 4)
          .map(async (c) => {
            const url = await resolveRedirectUrl(c.web!.uri!);
            return {
              title: c.web?.title || getDomain(url),
              url,
              domain: getDomain(url),
            };
          })
      );

      res.json({
        reply: response.text ?? 'عذراً، لم أتمكن من توليد إجابة في هذه اللحظة.',
        sources,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Read the actual lesson summary text aloud verbatim via TTS (no AI rewriting, greetings, or added explanation)
  app.post('/api/lessons/audio-summary', async (req, res) => {
    try {
      const { lesson, uiLanguage = 'ar', sectionIndex } = req.body ?? {};
      if (!lesson || typeof lesson !== 'object' || !lesson.title) {
        res.status(400).json({ error: 'بيانات الدرس غير مكتملة لتوليد القراءة الصوتية للملخص.' });
        return;
      }

      const uiLangMap: Record<string, string> = {
        ar: 'العربية',
        en: 'English',
        fr: 'Français',
        es: 'Español',
        de: 'Deutsch',
        it: 'Italiano',
        tr: 'Türkçe',
        pt: 'Português',
        ru: 'Русский',
        zh: '中文',
        ja: '日本語',
        ko: '한국어',
        hi: 'हिन्दी',
        ur: 'اردو',
        fa: 'فارسی',
        id: 'Bahasa Indonesia',
        ms: 'Bahasa Melayu',
        nl: 'Nederlands',
        pl: 'Polski',
        el: 'Ελληνικά',
      };
      const targetLang =
        (typeof lesson.language === 'string' && lesson.language.trim()) ||
        uiLangMap[String(uiLanguage)] ||
        'العربية';

      const isArabic =
        targetLang === 'العربية' ||
        targetLang.toLowerCase().includes('arab') ||
        String(uiLanguage) === 'ar';

      const labels = isArabic
        ? {
            objectives: 'أهداف التعلم',
            rule: 'القاعدة',
            example: 'مثال محلول',
            mistakes: 'أخطاء شائعة',
            terms: 'أهم المصطلحات',
            eq: ' يساوي ',
            mul: ' ضرب ',
            div: ' تقسيم ',
            plus: ' زائد ',
            pct: ' بالمئة ',
          }
        : {
            objectives: 'Learning Objectives',
            rule: 'Rule',
            example: 'Worked Example',
            mistakes: 'Common Mistakes',
            terms: 'Key Terms',
            eq: ' equals ',
            mul: ' times ',
            div: ' divided by ',
            plus: ' plus ',
            pct: ' percent ',
          };

      const normalizeForSpeech = (raw: string) =>
        raw
          .replace(/×/g, labels.mul)
          .replace(/÷/g, labels.div)
          .replace(/=/g, labels.eq)
          .replace(/\+/g, labels.plus)
          .replace(/%/g, labels.pct)
          .replace(/\s{2,}/g, ' ')
          .trim();

      const audioAi = getAudioAiClient();

      const allSections: Array<Record<string, unknown>> = Array.isArray(lesson.summarySections)
        ? lesson.summarySections
        : [];

      const rawSegments: Array<{ label: string; text: string }> = [];

      const pushSegment = (label: string, text: string) => {
        const clean = text
          .replace(/\s{2,}/g, ' ')
          .replace(/(\.\s*){2,}/g, '. ')
          .replace(/\s+\./g, '.')
          .trim();
        if (clean.length > 0) {
          rawSegments.push({ label, text: clean });
        }
      };

      const parsedSectionIdx =
        typeof sectionIndex === 'number' && Number.isInteger(sectionIndex) ? sectionIndex : -1;

      if (parsedSectionIdx >= 0 && parsedSectionIdx < allSections.length) {
        const sec = allSections[parsedSectionIdx];
        const heading = String(sec?.heading || '').trim();
        const parts = [
          heading,
          String(sec?.content || '').trim(),
          ...(Array.isArray(sec?.keyPoints) ? sec.keyPoints.map((p) => String(p || '').trim()) : []),
          sec?.formulaOrRule ? `${labels.rule}: ${String(sec.formulaOrRule).trim()}` : '',
          sec?.solvedExample ? `${labels.example}: ${String(sec.solvedExample).trim()}` : '',
        ].filter(Boolean);
        pushSegment(heading || lesson.title, parts.join('. '));
      } else {
        // Overview
        const overviewParts = [String(lesson.title || '').trim(), String(lesson.overview || '').trim()].filter(
          Boolean
        );
        pushSegment(String(lesson.title || ''), overviewParts.join('. '));

        // Learning Objectives
        const objectives = Array.isArray(lesson.learningObjectives)
          ? lesson.learningObjectives.map((o: unknown) => String(o || '').trim()).filter(Boolean)
          : [];
        if (objectives.length > 0) {
          pushSegment(labels.objectives, `${labels.objectives}: ${objectives.join('. ')}.`);
        }

        // Exact Summary Sections (verbatim from the lesson summary)
        for (const sec of allSections) {
          const heading = String(sec?.heading || '').trim();
          const parts = [
            heading,
            String(sec?.content || '').trim(),
            ...(Array.isArray(sec?.keyPoints)
              ? sec.keyPoints.map((p) => String(p || '').trim())
              : []),
            sec?.formulaOrRule ? `${labels.rule}: ${String(sec.formulaOrRule).trim()}` : '',
            sec?.solvedExample ? `${labels.example}: ${String(sec.solvedExample).trim()}` : '',
          ].filter(Boolean);
          if (parts.length > 0) {
            pushSegment(heading || String(lesson.title || ''), parts.join('. '));
          }
        }

        // Common Mistakes
        const mistakes = Array.isArray(lesson.commonMistakes)
          ? lesson.commonMistakes.map((m: unknown) => String(m || '').trim()).filter(Boolean)
          : [];
        if (mistakes.length > 0) {
          pushSegment(labels.mistakes, `${labels.mistakes}: ${mistakes.join('. ')}.`);
        }

        // Key Terms
        const terms = Array.isArray(lesson.keyTerms)
          ? lesson.keyTerms
              .map((k: Record<string, unknown>) => {
                const term = String(k?.term || '').trim();
                const def = String(k?.definition || '').trim();
                return term && def ? `${term}: ${def}` : term || def;
              })
              .filter(Boolean)
          : [];
        if (terms.length > 0) {
          pushSegment(labels.terms, `${labels.terms}: ${terms.join('. ')}.`);
        }
      }

      if (rawSegments.length === 0) {
        throw new Error('EMPTY_AUDIO_SCRIPT');
      }

      // Guard against oversized payloads while keeping every segment readable
      const MAX_TOTAL_CHARS = 5800;
      const boundedSegments: Array<{ label: string; text: string }> = [];
      let totalLen = 0;
      for (const seg of rawSegments) {
        if (totalLen >= MAX_TOTAL_CHARS) break;
        const remaining = MAX_TOTAL_CHARS - totalLen;
        const nextText = seg.text.length > remaining ? seg.text.slice(0, remaining) : seg.text;
        boundedSegments.push({ label: seg.label, text: nextText });
        totalLen += nextText.length + 2;
      }

      const readingText = boundedSegments.map((s) => normalizeForSpeech(s.text)).join(' ... ');
      const base64Audio = await synthesizeSingleSpeakerAudio(
        audioAi,
        readingText,
        `Clear, neutral, natural reading voice in ${targetLang}. Read the provided summary text aloud verbatim word for word, without adding greetings, introductions, commentary, or extra explanation.`,
        'Puck'
      );

      const wavBuffer = ensureWavBuffer(base64Audio);

      // Compute proportional start/end ratios so the UI can highlight & jump between summary sections
      const weights = boundedSegments.map((s) => Math.max(12, normalizeForSpeech(s.text).length));
      const grandTotal = weights.reduce((acc, w) => acc + w, 0) || 1;
      let cursor = 0;
      const cleanTranscript = boundedSegments.map((seg, idx) => {
        const startRatio = cursor / grandTotal;
        cursor += weights[idx];
        const endRatio = idx === boundedSegments.length - 1 ? 1 : cursor / grandTotal;
        return {
          speaker: 'Narrator' as const,
          label: seg.label,
          text: seg.text,
          startRatio,
          endRatio,
        };
      });

      res.json({
        audioBase64: wavBuffer.toString('base64'),
        mimeType: 'audio/wav',
        style: 'verbatim-summary',
        language: targetLang,
        scriptTitle: lesson.title,
        scriptTurns: cleanTranscript,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Generate an animated anime AI video lesson (podcast dialogue or story mode across 7 scenes)
  app.post('/api/lessons/ai-video-lesson', async (req, res) => {
    try {
      const { lesson, style = 'podcast', uiLanguage = 'ar' } = req.body ?? {};
      if (!lesson || typeof lesson !== 'object' || !lesson.title) {
        res.status(400).json({ error: 'بيانات الدرس غير مكتملة لإنشاء حلقة الفيديو الذكية.' });
        return;
      }

      const normalizedStyle: 'podcast' | 'story' = style === 'story' ? 'story' : 'podcast';

      const uiLangMap: Record<string, string> = {
        ar: 'العربية',
        en: 'English',
        fr: 'Français',
        es: 'Español',
        de: 'Deutsch',
        it: 'Italiano',
        tr: 'Türkçe',
        pt: 'Português',
        ru: 'Русский',
        zh: '中文',
        ja: '日本語',
        ko: '한국어',
        hi: 'हिन्दी',
        ur: 'اردو',
        fa: 'فارسی',
        id: 'Bahasa Indonesia',
        ms: 'Bahasa Melayu',
        nl: 'Nederlands',
        pl: 'Polski',
        el: 'Ελληνικά',
      };
      const targetLang =
        (typeof lesson.language === 'string' && lesson.language.trim()) ||
        uiLangMap[String(uiLanguage)] ||
        'العربية';

      const ai = getAiClient();
      const audioAi = getAudioAiClient();

      const compactSections = Array.isArray(lesson.summarySections)
        ? lesson.summarySections.slice(0, 5).map((sec: Record<string, unknown>) => ({
            heading: String(sec?.heading || ''),
            content: String(sec?.content || '').slice(0, 420),
            formulaOrRule: sec?.formulaOrRule ? String(sec.formulaOrRule).slice(0, 180) : '',
            solvedExample: sec?.solvedExample ? String(sec.solvedExample).slice(0, 260) : '',
          }))
        : [];

      const compactLesson = {
        title: String(lesson.title || ''),
        subject: String(lesson.subject || ''),
        stage: String(lesson.stage || ''),
        grade: String(lesson.grade || ''),
        overview: String(lesson.overview || '').slice(0, 500),
        summarySections: compactSections,
        commonMistakes: Array.isArray(lesson.commonMistakes)
          ? lesson.commonMistakes.slice(0, 3).map(String)
          : [],
      };

      const sceneBaseProperties = {
        sceneNumber: { type: 'integer' },
        sceneTitle: { type: 'string' },
        backdrop: {
          type: 'string',
          enum: ['classroom', 'lab', 'space', 'arcade', 'stage'],
        },
        mentorMood: {
          type: 'string',
          enum: ['excited', 'funny', 'genius', 'shocked'],
        },
        studentMood: {
          type: 'string',
          enum: ['confused', 'laughing', 'amazed', 'facepalm'],
        },
        visualIllustration: {
          type: 'string',
          enum: ['lightbulb', 'balance', 'gear', 'atom', 'graph', 'rocket', 'magnifier', 'trophy'],
        },
        mentorLine: { type: 'string' },
        studentLine: { type: 'string' },
        boardHeadline: { type: 'string' },
        boardKeyPoint: { type: 'string' },
        comedyTag: { type: 'string' },
      };

      const episodeSchema =
        normalizedStyle === 'story'
          ? {
              type: 'object',
              properties: {
                episodeTitle: { type: 'string' },
                scenes: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      ...sceneBaseProperties,
                      eventSteps: {
                        type: 'array',
                        items: { type: 'string' },
                      },
                      challengeQuestion: { type: 'string' },
                      challengeOptions: {
                        type: 'array',
                        items: { type: 'string' },
                      },
                      correctOptionIndex: { type: 'integer' },
                      challengeSuccessFeedback: { type: 'string' },
                    },
                    required: [
                      'sceneNumber',
                      'sceneTitle',
                      'backdrop',
                      'mentorMood',
                      'studentMood',
                      'visualIllustration',
                      'mentorLine',
                      'studentLine',
                      'boardHeadline',
                      'boardKeyPoint',
                      'comedyTag',
                      'eventSteps',
                      'challengeQuestion',
                      'challengeOptions',
                      'correctOptionIndex',
                      'challengeSuccessFeedback',
                    ],
                  },
                },
              },
              required: ['episodeTitle', 'scenes'],
            }
          : {
              type: 'object',
              properties: {
                episodeTitle: { type: 'string' },
                scenes: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: sceneBaseProperties,
                    required: [
                      'sceneNumber',
                      'sceneTitle',
                      'backdrop',
                      'mentorMood',
                      'studentMood',
                      'visualIllustration',
                      'mentorLine',
                      'studentLine',
                      'boardHeadline',
                      'boardKeyPoint',
                      'comedyTag',
                    ],
                  },
                },
              },
              required: ['episodeTitle', 'scenes'],
            };

      const storyboardPrompt =
        normalizedStyle === 'story'
          ? `Create an interactive, thrilling, humorous 7-scene illustrated ANIME FANTASY ADVENTURE story strictly in "${targetLang}" where the Student walks slowly through a magical world and SEES the real events of the lesson unfolding visually right before their eyes (NOT at school, NO classroom, NO teacher):
1. CRITICAL SETTING RULE: The story takes place in epic fantasy realms — enchanted twilight forests, floating sky islands, crystal caverns, starlight observatories, and ancient golden temples. NEVER place the student in a school, classroom, desk, or chalkboard, and NEVER include any teacher or professor character.
2. Write EXACTLY 7 sequential fantasy quest scenes covering:
   - Scene 1: Entering the enchanted realm & witnessing the lesson's opening phenomenon in action
   - Scene 2: Enchanted forest / crystal trial (seeing core concept part 1 happen live)
   - Scene 3: Floating islands riddle & plot twist (seeing core concept part 2 unfold)
   - Scene 4: Arcane sanctuary secret mechanism (watching the deep cause-and-effect process live)
   - Scene 5: Ancient Rune Tablet formula/rule lock (seeing the formula or rule act out visually)
   - Scene 6: Dragon peak / illusion trap hazard (witnessing the common exam mistake happen and dodging it)
   - Scene 7: Golden Temple final boss riddle & heroic treasure triumph
3. In "mentorLine", write 20–28 words of vivid AI Narrator fantasy storytelling in "${targetLang}" describing what the student sees happening right before their eyes on the journey WITHOUT revealing the answer to the challenge. Leave "studentLine" as "".
4. Set "boardHeadline" and "boardKeyPoint" as crisp Ancient Rune Vision clues summarizing that scene's lesson power/formula.
5. In "eventSteps", write EXACTLY 3 ultra-short vivid visual event beats (3–6 words each in "${targetLang}") showing what unfolds step-by-step right before the student's eyes (Beat 1: setup appears -> Beat 2: lesson action/change happens -> Beat 3: visible result emerges).
6. For EVERY scene, create an interactive fantasy challenge for the Student grounded in the lesson:
   - "challengeQuestion": 1 clear, exciting question or fantasy puzzle in "${targetLang}".
   - "challengeOptions": EXACTLY 3 short, distinct answer options in "${targetLang}" (1 clearly right, 2 plausible distractors).
   - "correctOptionIndex": 0, 1, or 2 matching the single right option in "challengeOptions".
   - "challengeSuccessFeedback": 1 celebratory fantasy reward sentence in "${targetLang}" confirming the insight and unlocking the next realm!
7. Spell mathematical symbols out in natural spoken words inside "mentorLine" for smooth TTS pronunciation, while keeping formulas crisp inside "boardKeyPoint" and "challengeOptions".
8. Assign a fitting visualIllustration for each scene from ['lightbulb', 'balance', 'gear', 'atom', 'graph', 'rocket', 'magnifier', 'trophy'].
9. Output ALL text fields strictly in "${targetLang}".

Lesson Data:
${JSON.stringify(compactLesson)}`
          : `Create a hilarious, highly detailed, polished 7-scene animated podcast-style educational comedy episode strictly in "${targetLang}" teaching this lesson:
Characters:
- "Mentor": an ultra-charismatic, witty anime professor standing at a chalkboard who uses hilarious real-world comparisons.
- "Student": a lovable, funny student seated at a desk whose brain lags hilariously before sudden "Aha!" moments.

Requirements:
1. Write EXACTLY 7 scenes covering:
   - Scene 1: Epic hook & real-life mystery
   - Scene 2: Core concept part 1 with a funny visual metaphor
   - Scene 3: Core concept part 2 with interactive Q&A
   - Scene 4: Deep dive / technical breakdown
   - Scene 5: Key formula, rule or worked example on the board
   - Scene 6: Common exam trap warning (with comic relief)
   - Scene 7: Triumphant summary & final joke
2. Keep mentorLine around 16–22 words and studentLine around 10–16 words so each scene plays briskly like a lively podcast dialogue.
3. Spell mathematical symbols out in natural spoken words inside mentorLine & studentLine for smooth TTS pronunciation, while keeping formulas crisp inside boardKeyPoint!
4. Assign a fitting visualIllustration for each scene from ['lightbulb', 'balance', 'gear', 'atom', 'graph', 'rocket', 'magnifier', 'trophy'].
5. Output ALL text fields strictly in "${targetLang}".

Lesson Data:
${JSON.stringify(compactLesson)}`;

      const storyboardRawText = await createJsonInteractionWithFallback(ai, {
        input: storyboardPrompt,
        systemInstruction:
          normalizedStyle === 'story'
            ? `You are an interactive anime fantasy storyteller. Build thrilling 7-scene fantasy adventure quest episodes strictly in "${targetLang}" set in magical realms (never in a school or classroom, and with no teacher), where the AI narrator reads the story and the adventurer student walks and watches the lesson's real events unfold visually before solving a challenge in every scene.`
            : `You are a comedy anime showrunner & podcast educator. Build funny, lively 7-scene dual-speaker educational episodes strictly in "${targetLang}" matching the JSON schema.`,
        schema: episodeSchema,
        thinkingLevel: 'low',
        hydrogenTimeoutMs: 14000,
      });

      const rawEpisode = stripJsonFences(storyboardRawText);
      const parsedEpisode = JSON.parse(rawEpisode) as {
        episodeTitle?: string;
        scenes?: Array<Record<string, unknown>>;
      };

      const validBackdrops = new Set(['classroom', 'lab', 'space', 'arcade', 'stage']);
      const validMentorMoods = new Set(['excited', 'funny', 'genius', 'shocked']);
      const validStudentMoods = new Set(['confused', 'laughing', 'amazed', 'facepalm']);
      const validIllustrations = new Set(['lightbulb', 'balance', 'gear', 'atom', 'graph', 'rocket', 'magnifier', 'trophy']);

      const rawScenes = (Array.isArray(parsedEpisode.scenes) ? parsedEpisode.scenes : [])
        .slice(0, 7)
        .map((s, idx) => {
          const parsedOptions = Array.isArray(s?.challengeOptions)
            ? s.challengeOptions.map((opt) => String(opt || '').trim()).filter(Boolean).slice(0, 3)
            : [];
          const parsedEventSteps = Array.isArray(s?.eventSteps)
            ? s.eventSteps.map((step) => String(step || '').trim()).filter(Boolean).slice(0, 3)
            : [];
          const rawCorrectIdx = Number(s?.correctOptionIndex);
          const safeCorrectIdx =
            Number.isInteger(rawCorrectIdx) && rawCorrectIdx >= 0 && rawCorrectIdx < parsedOptions.length
              ? rawCorrectIdx
              : 0;

          return {
            sceneNumber: idx + 1,
            sceneTitle: String(s?.sceneTitle || `Scene ${idx + 1}`).trim(),
            backdrop: validBackdrops.has(String(s?.backdrop))
              ? (String(s.backdrop) as 'classroom' | 'lab' | 'space' | 'arcade' | 'stage')
              : (['classroom', 'lab', 'space', 'arcade', 'stage'][idx % 5] as
                  | 'classroom'
                  | 'lab'
                  | 'space'
                  | 'arcade'
                  | 'stage'),
            mentorMood: validMentorMoods.has(String(s?.mentorMood))
              ? (String(s.mentorMood) as 'excited' | 'funny' | 'genius' | 'shocked')
              : 'excited',
            studentMood: validStudentMoods.has(String(s?.studentMood))
              ? (String(s.studentMood) as 'confused' | 'laughing' | 'amazed' | 'facepalm')
              : 'confused',
            visualIllustration: validIllustrations.has(String(s?.visualIllustration))
              ? (String(s.visualIllustration) as 'lightbulb' | 'balance' | 'gear' | 'atom' | 'graph' | 'rocket' | 'magnifier' | 'trophy')
              : 'lightbulb',
            mentorLine: String(s?.mentorLine || '').trim(),
            studentLine: normalizedStyle === 'story' ? '' : String(s?.studentLine || '').trim(),
            boardHeadline: String(s?.boardHeadline || lesson.title).trim(),
            boardKeyPoint: String(s?.boardKeyPoint || '').trim(),
            comedyTag: String(s?.comedyTag || '').trim(),
            ...(normalizedStyle === 'story'
              ? {
                  eventSteps: parsedEventSteps,
                  challengeQuestion: String(s?.challengeQuestion || '').trim(),
                  challengeOptions: parsedOptions,
                  correctOptionIndex: safeCorrectIdx,
                  challengeSuccessFeedback: String(s?.challengeSuccessFeedback || '').trim(),
                }
              : {}),
          };
        })
        .filter((s) =>
          normalizedStyle === 'story'
            ? s.mentorLine.length > 0
            : s.mentorLine.length > 0 && s.studentLine.length > 0
        );

      if (rawScenes.length === 0) {
        throw new Error('EMPTY_VIDEO_STORYBOARD');
      }

      const stripVoiceTags = (text: string) =>
        text
          .replace(/<(?:laugh|gasp|breath|sigh|chuckle)>/gi, '')
          .replace(/\|[^|]{1,12}\|/g, '')
          .replace(/\s{2,}/g, ' ')
          .trim();

      let base64Audio: string | undefined;

      if (normalizedStyle === 'story') {
        const storyText = rawScenes.map((s) => stripVoiceTags(s.mentorLine)).join(' ... ');
        base64Audio = await synthesizeSingleSpeakerAudio(
          audioAi,
          storyText,
          'Expressive, thrilling AI adventure narrator reading an interactive quest story clearly and dramatically',
          'Puck'
        );
      } else {
        const ttsInput = rawScenes.flatMap((scene) => [
          {
            type: 'text' as const,
            text: `Mentor: ${scene.mentorLine}`,
            annotations: [
              {
                type: 'speech_metadata' as const,
                speaker: 'Mentor',
                style: 'Witty, energetic animated podcast professor teaching with comedy and charm',
              },
            ],
          },
          {
            type: 'text' as const,
            text: `Student: ${scene.studentLine}`,
            annotations: [
              {
                type: 'speech_metadata' as const,
                speaker: 'Student',
                style: 'Playful, expressive, funny podcast student reacting with comic timing',
              },
            ],
          },
        ]);

        try {
          const podcastInteraction = await audioAi.interactions.create({
            model: 'gemini-3.8-flash-tts',
            input: ttsInput,
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: {
                speakers: [
                  { speaker: 'Mentor', voice: 'Puck' },
                  { speaker: 'Student', voice: 'Kore' },
                ],
              },
            },
            store: false,
          });
          base64Audio = podcastInteraction.output_audio?.data;
        } catch {
          const plainCombined = rawScenes
            .map((s) => `${stripVoiceTags(s.mentorLine)} ${stripVoiceTags(s.studentLine)}`)
            .join(' ... ');
          base64Audio = await synthesizeSingleSpeakerAudio(
            audioAi,
            plainCombined,
            'Comedic, lively animated cartoon narrator explaining joyfully',
            'Puck'
          );
        }
      }

      if (!base64Audio) {
        throw new Error('NO_VIDEO_AUDIO_RETURNED');
      }

      const wavBuffer = ensureWavBuffer(base64Audio);

      // Compute proportional timeline boundaries per scene and turn
      const weights = rawScenes.map((s) => {
        const mLen = Math.max(12, stripVoiceTags(s.mentorLine).length);
        const sLen =
          normalizedStyle === 'story' ? 0 : Math.max(10, stripVoiceTags(s.studentLine).length);
        return { mLen, sLen, total: mLen + sLen };
      });
      const grandTotal = weights.reduce((acc, w) => acc + w.total, 0) || 1;
      let cursor = 0;

      const timedScenes = rawScenes.map((scene, idx) => {
        const w = weights[idx];
        const startRatio = cursor / grandTotal;
        const midRatio =
          normalizedStyle === 'story'
            ? (cursor + w.total) / grandTotal
            : (cursor + w.mLen) / grandTotal;
        cursor += w.total;
        const endRatio = idx === rawScenes.length - 1 ? 1 : cursor / grandTotal;
        return {
          ...scene,
          mentorLine: stripVoiceTags(scene.mentorLine),
          studentLine: stripVoiceTags(scene.studentLine),
          startRatio,
          midRatio,
          endRatio,
        };
      });

      res.json({
        episodeTitle: parsedEpisode.episodeTitle || lesson.title,
        style: normalizedStyle,
        language: targetLang,
        audioBase64: wavBuffer.toString('base64'),
        mimeType: 'audio/wav',
        scenes: timedScenes,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Vite dev middleware or static production build
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Lessons Mapper server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
