import {FileText, Mic, Send, Sparkles} from 'lucide-react';
import React, {useState} from 'react';
import {DICTIONARY} from '../i18n/translations';
import type {Complaint} from '../types/civic';
import {apiFetch} from '../utils/api';

interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  engine?: string;
}

export const CivicAssistant: React.FC<{
  lang: 'en' | 'ta';
  complaints: Complaint[];
}> = ({lang, complaints}) => {
  const t = DICTIONARY[lang];
  const [mode, setMode] = useState<'chat' | 'draft_letter' | 'explain_status' | 'summarize_community'>('chat');
  const [input, setInput] = useState('');
  const [selectedComplaintId, setSelectedComplaintId] = useState(complaints[0]?.id || '');
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text:
        lang === 'ta'
          ? 'வணக்கம்! நான் CivicSaathi AI உதவியாளர். தமிழ் அல்லது ஆங்கிலத்தில் புகார் கடிதம் எழுத, நிலை விளக்கம் பெற, அல்லது பாதுகாப்பான அடுத்த படிகளை அறிய கேட்கலாம்.'
          : 'Hello! I am the CivicSaathi AI Assistant. Ask me in English or Tamil to draft a formal municipal complaint letter, explain a complaint status, or guide safe civic next steps.',
    },
  ]);
  const [sending, setSending] = useState(false);

  const handleVoice = (speechLang: 'en-IN' | 'ta-IN') => {
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        start: () => void;
        onresult: ((e: {results: ArrayLike<ArrayLike<{transcript: string}>>}) => void) | null;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        start: () => void;
        onresult: ((e: {results: ArrayLike<ArrayLike<{transcript: string}>>}) => void) | null;
      };
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) return;
    const rec = new SR();
    rec.lang = speechLang;
    rec.onresult = (e) => {
      const txt = e.results?.[0]?.[0]?.transcript || '';
      if (txt) setInput(txt);
    };
    rec.start();
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() && mode !== 'explain_status') return;

    const chosen = complaints.find((c) => c.id === selectedComplaintId);
    const context = chosen
      ? `Complaint ${chosen.reference_id} (${chosen.title}), Status: ${chosen.status}, Department: ${chosen.department_name || 'Unassigned'}, Note: ${chosen.resolution_notes || chosen.ai_summary}`
      : '';

    const userText =
      input.trim() ||
      (mode === 'explain_status' && chosen
        ? `Explain current status "${chosen.status}" for ${chosen.reference_id}`
        : 'Help me with civic reporting');

    setMessages((prev) => [...prev, {id: `u-${Date.now()}`, role: 'user', text: userText}]);
    setInput('');
    setSending(true);

    try {
      const res = await apiFetch<{reply: string; engine: string}>('/api/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({
          message: userText,
          lang,
          mode,
          complaintContext: context,
        }),
      });
      setMessages((prev) => [
        ...prev,
        {id: `a-${Date.now()}`, role: 'assistant', text: res.reply, engine: res.engine},
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text: err instanceof Error ? err.message : 'Assistant request failed.',
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-5">
      <div className="border-b border-slate-200 pb-4">
        <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-teal-700" />
          {t.nav.assistant}
        </h2>
        <p className="text-sm text-slate-600 mt-1">
          Bilingual Tamil &amp; English civic guidance, formal letter drafting, status explanations, and safe next-step support.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {[
          {id: 'chat', label: 'Civic Q&A'},
          {id: 'draft_letter', label: 'Formal Letter Generator'},
          {id: 'explain_status', label: 'Explain Complaint Status'},
          {id: 'summarize_community', label: 'Community Guidance'},
        ].map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMode(m.id as typeof mode)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium ${
              mode === m.id ? 'bg-white text-[#0F2744] shadow-sm' : 'text-slate-600'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {mode === 'explain_status' && complaints.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 flex flex-wrap items-center gap-3 text-xs">
          <FileText className="h-4 w-4 text-teal-700" />
          <span className="font-medium text-slate-700">Select Complaint:</span>
          <select
            value={selectedComplaintId}
            onChange={(e) => setSelectedComplaintId(e.target.value)}
            className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 bg-white"
          >
            {complaints.map((c) => (
              <option key={c.id} value={c.id}>
                {c.reference_id} — {c.title} ({c.status})
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="h-80 overflow-y-auto p-5 space-y-3 bg-slate-50">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`max-w-[85%] rounded-xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                m.role === 'user'
                  ? 'ml-auto bg-[#0F2744] text-white'
                  : 'bg-white border border-slate-200 text-slate-800'
              }`}
            >
              <div>{m.text}</div>
              {m.engine && (
                <div className="mt-1.5 font-mono text-[10px] text-slate-400">
                  Source: {m.engine === 'rule-based-fallback' ? 'Rule-based fallback' : 'Gemini AI'}
                </div>
              )}
            </div>
          ))}
        </div>

        <form onSubmit={handleSend} className="p-3.5 border-t border-slate-200 bg-white flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleVoice(lang === 'ta' ? 'ta-IN' : 'en-IN')}
            className="rounded-lg border border-slate-300 p-2 text-slate-700 hover:bg-slate-50"
            title="Voice input"
          >
            <Mic className="h-4 w-4 text-teal-700" />
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              mode === 'draft_letter'
                ? 'Describe the issue to format a formal municipal letter...'
                : lang === 'ta'
                  ? 'தமிழ் அல்லது ஆங்கிலத்தில் கேள்வி கேட்கவும்...'
                  : 'Ask in English or Tamil...'
            }
            className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2 text-xs focus:border-teal-600 focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D9488] px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {sending ? 'Thinking...' : 'Send'}
          </button>
        </form>
      </div>
    </div>
  );
};
