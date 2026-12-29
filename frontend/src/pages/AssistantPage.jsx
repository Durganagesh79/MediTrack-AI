import React, { useState } from 'react';
import { Bot, Send, ShieldCheck, Volume2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { analyticsApi } from '../services/api';
import { speakReminder } from '../utils/voice';
import { Badge, Button, Card } from '../components/ui';

const SAMPLE_QUESTIONS = [
  'Which medicines are scheduled today?',
  'Which doses have I confirmed today?',
  'How is my adherence this week?',
  'When is my next scheduled medication?',
  'Do I have any low stock warnings?',
];

export default function AssistantPage() {
  const { user } = useAuth();
  const lang = user?.preferred_language || 'en';
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text:
        lang === 'te'
          ? 'నమస్కారం! మీ మందుల షెడ్యూల్, తీసుకున్న డోసులు మరియు నిల్వ గురించి నన్ను అడగండి.'
          : 'Hello! Ask me about your recorded medication schedule, confirmed doses, weekly adherence, or stock alerts. I answer strictly from your verified MediTrack AI records.',
      mode: 'verified_records',
    },
  ]);

  const sendQuestion = async (qText) => {
    const q = (qText ?? question).trim();
    if (!q || busy) return;
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setQuestion('');
    setBusy(true);
    try {
      const res = await analyticsApi.askAssistant(q, lang);
      setMessages((prev) => [...prev, { role: 'assistant', text: res.data.answer, mode: res.data.mode }]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: err.response?.data?.detail || 'Unable to reach assistant.', mode: 'error' },
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto mt-page-stack w-full">
      <Card>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-[var(--radius-md)] bg-[var(--color-mint)] text-[var(--color-primary)] flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h1 className="section-title">Controlled AI Medication Assistant</h1>
              <p className="meta-label flex items-center gap-1.5 mt-0.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--color-success)]" />
                Grounded in your database records · Never diagnoses or alters dosages
              </p>
            </div>
          </div>
          <Badge tone="mint" showIcon={false}>
            {lang === 'te' ? 'తెలుగు / EN' : 'English'}
          </Badge>
        </div>

        <div className="flex flex-wrap gap-2 mt-4 pt-4 border-t border-[var(--color-border)]">
          {SAMPLE_QUESTIONS.map((sq) => (
            <button
              key={sq}
              onClick={() => sendQuestion(sq)}
              className="px-3 py-1.5 rounded-full bg-[var(--color-surface-subtle)] hover:bg-[var(--color-mint)] hover:text-[var(--color-primary-dark)] border border-[var(--color-border)] text-xs font-medium text-[var(--color-text)] transition"
            >
              {sq}
            </button>
          ))}
        </div>
      </Card>

      <Card className="flex flex-col h-[480px]" padding="p-5">
        <div className="flex-1 overflow-y-auto space-y-3.5 pr-1">
          {messages.map((m, idx) => (
            <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[85%] rounded-[var(--radius-lg)] px-4 py-3 text-sm leading-relaxed break-words ${
                  m.role === 'user'
                    ? 'bg-[var(--color-navy)] text-white'
                    : 'bg-[var(--color-surface-subtle)] border border-[var(--color-border)] text-[var(--color-text)]'
                }`}
              >
                <p className="whitespace-pre-wrap m-0">{m.text}</p>
                {m.role === 'assistant' && (
                  <div className="mt-2 pt-2 border-t border-[var(--color-border)] flex items-center justify-between gap-4 text-[10px] text-[var(--color-muted)]">
                    <span>Mode: {m.mode}</span>
                    <button
                      onClick={() => speakReminder(m.text, lang)}
                      className="inline-flex items-center gap-1 text-[var(--color-primary-dark)] font-semibold hover:underline"
                    >
                      <Volume2 className="w-3 h-3" /> Read Aloud
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion();
          }}
          className="mt-4 pt-3 border-t border-[var(--color-border)] flex gap-2.5"
        >
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={
              lang === 'te' ? 'మీ షెడ్యూల్ గురించి అడగండి...' : 'Ask about today’s schedule, adherence, or stock...'
            }
            className="mt-input flex-1"
          />
          <Button type="submit" variant="primary" icon={Send} loading={busy}>
            Ask
          </Button>
        </form>
      </Card>
    </div>
  );
}
