import React, { useState, useRef, useEffect } from 'react';
import { Send, Bot, User, ExternalLink, Loader2, X, Sparkles } from 'lucide-react';
import type { AssistantMessage, LessonPackage } from '../types/lesson';
import { getUiText, type UiLanguage } from '../utils/i18n';
import { parseApiJson } from '../utils/apiResponse';

interface GeminiAssistantPanelProps {
  lesson: LessonPackage | null;
  isOpen: boolean;
  onClose?: () => void;
  uiLang?: UiLanguage;
}

const SUGGESTED_PROMPTS_BY_LANG: Record<UiLanguage, string[]> = {
  ar: [
    'اشرح لي فكرة الدرس بأسلوب مبسط جداً',
    'ما أهم الأسئلة المتوقعة في الامتحان؟',
    'اختبرني بسؤال سريع حول هذا الدرس',
  ],
  en: [
    'Explain the lesson simply with an example',
    'What are the most likely exam questions?',
    'Quiz me with a quick question on this lesson',
  ],
  fr: [
    'Explique-moi ce cours simplement',
    'Quelles sont les questions d’examen probables ?',
    'Pose-moi une question rapide sur ce cours',
  ],
  es: [
    'Explícame esta lección de forma sencilla',
    '¿Cuáles son las preguntas más probables del examen?',
    'Hazme una pregunta rápida sobre este tema',
  ],
  de: [
    'Erkläre mir diese Lektion ganz einfach',
    'Welche Prüfungsfragen sind am wahrscheinlichsten?',
    'Stell mir eine schnelle Quizfrage zu dieser Lektion',
  ],
  it: [
    'Spiegami questa lezione in modo semplice',
    'Quali sono le domande d’esame più probabili?',
    'Fammi una domanda rapida su questa lezione',
  ],
  tr: [
    'Bu dersi çok basit bir şekilde açıkla',
    'Sınavda çıkması en muhtemel sorular neler?',
    'Bu dersle ilgili bana hızlı bir soru sor',
  ],
  pt: [
    'Explique esta lição de forma bem simples',
    'Quais são as perguntas mais prováveis na prova?',
    'Faça uma pergunta rápida sobre esta aula',
  ],
  ru: [
    'Объясни этот урок простыми словами',
    'Какие вопросы с наибольшей вероятностью будут на экзамене?',
    'Задай мне быстрый вопрос по этому уроку',
  ],
  zh: [
    '用非常简单的方式为我讲解这节课',
    '考试中最可能考到哪些问题？',
    '出一道关于本课的快速测试题考考我',
  ],
  ja: [
    'この単元をとても分かりやすく説明してください',
    'テストに出そうな重要な問題は何ですか？',
    'このレッスンについて簡単なクイズを出してください',
  ],
  ko: [
    '이 수업 내용을 아주 쉽게 설명해 주세요',
    '시험에 가장 잘 나올 만한 예상 문제는 무엇인가요?',
    '이 수업과 관련된 간단한 퀴즈를 내주세요',
  ],
  hi: [
    'इस पाठ को बहुत ही आसान भाषा में समझाएँ',
    'परीक्षा में सबसे संभावित प्रश्न कौन से हैं?',
    'इस पाठ पर मुझसे एक त्वरित प्रश्न पूछें',
  ],
  ur: [
    'اس سبق کو بہت آسان الفاظ میں سمجھائیں',
    'امتحان میں سب سے زیادہ متوقع سوالات کون سے ہیں؟',
    'اس سبق کے بارے میں مجھ سے ایک فوری سوال پوچھیں',
  ],
  fa: [
    'این درس را خیلی ساده برایم توضیح بده',
    'محتمل‌ترین سؤالات امتحان کدام‌ها هستند؟',
    'یک سؤال سریع از این درس از من بپرس',
  ],
  id: [
    'Jelaskan pelajaran ini dengan sangat sederhana',
    'Apa saja pertanyaan yang paling mungkin keluar di ujian?',
    'Beri saya satu pertanyaan cepat tentang pelajaran ini',
  ],
  ms: [
    'Terangkan pelajaran ini dengan cara yang sangat mudah',
    'Apakah soalan yang paling berkemungkinan keluar dalam peperiksaan?',
    'Uji saya dengan satu soalan pantas tentang pelajaran ini',
  ],
  nl: [
    'Leg deze les heel eenvoudig uit met een voorbeeld',
    'Wat zijn de meest waarschijnlijke examenvragen?',
    'Stel me een snelle vraag over deze les',
  ],
  pl: [
    'Wyjaśnij tę lekcję bardzo prosto na przykładzie',
    'Jakie pytania najprawdopodobniej pojawią się na sprawdzianie?',
    'Zadaj mi szybkie pytanie z tej lekcji',
  ],
  el: [
    'Εξήγησέ μου αυτό το μάθημα πολύ απλά',
    'Ποιες είναι οι πιο πιθανές ερωτήσεις στις εξετάσεις;',
    'Κάνε μου μια γρήγορη ερώτηση πάνω στο μάθημα',
  ],
};

export const GeminiAssistantPanel: React.FC<GeminiAssistantPanelProps> = ({
  lesson,
  isOpen,
  onClose,
  uiLang = 'ar',
}) => {
  const t = getUiText(uiLang);
  const [messages, setMessages] = useState<AssistantMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: t.assistantWelcome,
      timestamp: new Date().toISOString(),
    },
  ]);
  const [input, setInput] = useState<string>('');
  const [isSending, setIsSending] = useState<boolean>(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMessages((prev) =>
      prev.length === 1 && prev[0].id === 'welcome'
        ? [{ ...prev[0], content: t.assistantWelcome }]
        : prev
    );
  }, [t.assistantWelcome]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isOpen]);

  const sendMessage = async (textToSend: string) => {
    const clean = textToSend.trim();
    if (!clean || isSending) return;

    const userMsg: AssistantMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: clean,
      timestamp: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setIsSending(true);

    try {
      const res = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          history: nextHistory.slice(1).map((m) => ({
            role: m.role,
            content: m.content,
          })),
          uiLanguage: uiLang,
          lessonContext: lesson
            ? {
                title: lesson.title,
                country: lesson.country,
                language: lesson.language,
                stage: lesson.stage,
                grade: lesson.grade,
                term: lesson.term,
                subject: lesson.subject,
                overview: lesson.overview,
              }
            : null,
        }),
      });

      const data = await parseApiJson<{
        reply?: string;
        sources?: AssistantMessage['sources'];
        error?: string;
      }>(res, 'تعذر الاتصال بمساعد جيميناي.');

      const assistantMsg: AssistantMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: data.reply || 'عذراً، لم أتمكن من توليد إجابة في هذه اللحظة.',
        timestamp: new Date().toISOString(),
        sources: Array.isArray(data.sources) ? data.sources : undefined,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: err instanceof Error ? err.message : 'حدث خطأ غير متوقع.',
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  if (!isOpen) return null;

  return (
    <aside
      aria-label={t.assistantTitle}
      className="fixed inset-y-0 end-0 z-50 w-full max-w-md bg-[#0B1120] border-s border-slate-800 shadow-2xl flex flex-col"
    >
      {/* Assistant Header */}
      <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-50">{t.assistantTitle}</h2>
            <p className="text-xs text-slate-400 truncate max-w-[230px]" dir="auto">
              {lesson ? lesson.title : t.assistantDefaultSub}
            </p>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق المساعد الذكي"
            className="w-9 h-9 rounded-lg bg-[#070B14] border border-slate-800 text-slate-400 hover:text-slate-100 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div
              key={msg.id}
              className={`flex items-start gap-2.5 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
            >
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                  isUser
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-[#070B14] border border-slate-800 text-sky-400'
                }`}
              >
                {isUser ? <User className="w-3.5 h-3.5" /> : <Bot className="w-3.5 h-3.5" />}
              </div>

              <div
                className={`max-w-[82%] rounded-2xl px-4 py-3 text-xs md:text-sm leading-relaxed space-y-2 ${
                  isUser
                    ? 'bg-sky-500/15 border border-sky-500/30 text-slate-100'
                    : 'bg-[#070B14] border border-slate-800 text-slate-200'
                }`}
              >
                <div className="whitespace-pre-wrap">{msg.content}</div>

                {msg.sources && msg.sources.length > 0 && (
                  <div className="pt-2 border-t border-slate-800 space-y-1.5">
                    <span className="block text-[11px] text-slate-400">{t.googleSourcesInline}</span>
                    <div className="flex flex-col gap-1">
                      {msg.sources.map((s, sIdx) => (
                        <a
                          key={`msrc-${sIdx}`}
                          href={s.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] text-sky-400 hover:text-sky-300 inline-flex items-center gap-1 truncate"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate">{s.title}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {isSending && (
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
            <span>{t.assistantThinking}</span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Quick Prompts & Input */}
      <div className="p-4 border-t border-slate-800 bg-[#070B14] space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTED_PROMPTS_BY_LANG[uiLang].map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={isSending}
              onClick={() => sendMessage(prompt)}
              className="px-2.5 py-1.5 rounded-lg bg-[#0B1120] border border-slate-800 hover:border-sky-500/40 text-[11px] text-slate-300 hover:text-sky-200 transition-colors cursor-pointer"
            >
              {prompt}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={isSending}
            placeholder={t.assistantPlaceholder}
            className="flex-1 h-11 px-3.5 rounded-xl bg-[#0B1120] border border-slate-800 text-xs md:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
          />
          <button
            type="submit"
            disabled={isSending || !input.trim()}
            aria-label="إرسال السؤال"
            className="w-11 h-11 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </aside>
  );
};
