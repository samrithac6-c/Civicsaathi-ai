import {AlertTriangle, CheckCircle2, FileUp, MapPin, Mic, MicOff, Save, Send, Sparkles, WifiOff} from 'lucide-react';
import React, {useState} from 'react';
import {CATEGORIES, DICTIONARY, LOCALITIES} from '../i18n/translations';
import type {Complaint, UserProfile} from '../types/civic';
import {apiFetch} from '../utils/api';
import {saveOfflineDraft, useOnlineStatus} from '../utils/offlineDb';

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: {results: ArrayLike<ArrayLike<{transcript: string}>>}) => void) | null;
  onerror: ((e: {error: string}) => void) | null;
  onend: (() => void) | null;
}

interface AIAnalysisPreview {
  category: string;
  departmentId: string;
  urgency: string;
  safetyConcern: string;
  aiSummary: string;
  aiExplanation: string;
  confidence: number;
  suggestedGroups: string[];
  engine?: string;
  duplicateCandidates: Array<{
    complaintId: string;
    referenceId: string;
    title: string;
    similarityScore: number;
    reason: string;
  }>;
}

interface ComplaintFormProps {
  user: UserProfile | null;
  lang: 'en' | 'ta';
  onRequireAuth: () => void;
  onCreated: (complaint: Complaint) => void;
  onDraftSaved: () => void;
  onOpenComplaint: (id: string) => void;
}

export const ComplaintForm: React.FC<ComplaintFormProps> = ({
  user,
  lang,
  onRequireAuth,
  onCreated,
  onDraftSaved,
  onOpenComplaint,
}) => {
  const t = DICTIONARY[lang];
  const isOnline = useOnlineStatus();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Auto');
  const [locality, setLocality] = useState(user?.locality || 'Adyar');
  const [ward, setWard] = useState(user?.ward || 'Ward 174');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [gpsStatus, setGpsStatus] = useState('');
  const [file, setFile] = useState<File | null>(null);

  const [listeningLang, setListeningLang] = useState<'en-IN' | 'ta-IN' | null>(null);
  const [voiceError, setVoiceError] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<AIAnalysisPreview | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{type: 'success' | 'error'; msg: string} | null>(null);

  const startVoiceInput = (speechLang: 'en-IN' | 'ta-IN') => {
    setVoiceError('');
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceError(
        lang === 'ta'
          ? 'இந்த உலாவியில் குரல் உள்ளீடு ஆதரிக்கப்படவில்லை. தயவுசெய்து தட்டச்சு செய்யவும்.'
          : 'Browser speech recognition is unavailable here. Please type manually.'
      );
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = speechLang;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      setListeningLang(speechLang);

      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
          setDescription((prev) => (prev ? `${prev} ${transcript}` : transcript));
          if (!title) {
            setTitle(transcript.slice(0, 68));
          }
        }
      };
      rec.onerror = (ev) => {
        setVoiceError(`Voice capture error: ${ev.error}`);
        setListeningLang(null);
      };
      rec.onend = () => setListeningLang(null);
      rec.start();
    } catch {
      setVoiceError('Microphone permission unavailable.');
      setListeningLang(null);
    }
  };

  const captureGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Geolocation unavailable on this device (optional).');
      return;
    }
    setGpsStatus('Capturing location...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(Number(pos.coords.latitude.toFixed(6)));
        setLongitude(Number(pos.coords.longitude.toFixed(6)));
        setGpsStatus(`Attached (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`);
      },
      () => {
        setGpsStatus('Location permission declined — continuing without GPS (optional).');
      },
      {timeout: 6000}
    );
  };

  const handleAnalyze = async () => {
    if (!title.trim() || !description.trim()) {
      setFeedback({type: 'error', msg: 'Please enter both title and description before AI preview.'});
      return;
    }
    setFeedback(null);
    setAnalyzing(true);
    try {
      const res = await apiFetch<{analysis: AIAnalysisPreview}>('/api/complaints/analyze', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          category: category === 'Auto' ? undefined : category,
          locality,
          latitude,
          longitude,
        }),
      });
      setAnalysis(res.analysis);
    } catch (err) {
      setFeedback({type: 'error', msg: err instanceof Error ? err.message : 'Analysis failed'});
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSaveOffline = async () => {
    if (!title.trim() || !description.trim()) {
      setFeedback({type: 'error', msg: 'Title and description are required to save an offline draft.'});
      return;
    }
    const draftId = `draft-${crypto.randomUUID()}`;
    await saveOfflineDraft({
      clientDraftId: draftId,
      title: title.trim(),
      description: description.trim(),
      category,
      locality,
      ward,
      latitude,
      longitude,
      originalLanguage: /[\u0B80-\u0BFF]/.test(`${title} ${description}`) ? 'ta' : lang,
      attachmentName: file?.name,
      attachmentType: file?.type,
      attachmentBlob: file || undefined,
      syncStatus: 'pending',
      createdAt: new Date().toISOString(),
    });
    setTitle('');
    setDescription('');
    setFile(null);
    setAnalysis(null);
    onDraftSaved();
    setFeedback({
      type: 'success',
      msg:
        lang === 'ta'
          ? 'புகார் வரைவு IndexedDB-இல் பாதுகாப்பாக சேமிக்கப்பட்டது. இணையம் வந்ததும் தானாக அனுப்பப்படும்.'
          : 'Draft saved safely in IndexedDB. It will sync automatically once online.',
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!isOnline) {
      await handleSaveOffline();
      return;
    }

    if (!user) {
      onRequireAuth();
      return;
    }

    if (title.trim().length < 3 || description.trim().length < 8) {
      setFeedback({type: 'error', msg: 'Please enter a descriptive title and details (at least 8 characters).'});
      return;
    }

    setSubmitting(true);
    try {
      const clientDraftId = `online-${crypto.randomUUID()}`;
      const res = await apiFetch<{complaint: Complaint; aiAnalysis: AIAnalysisPreview}>('/api/complaints', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          category,
          locality,
          ward,
          latitude,
          longitude,
          originalLanguage: /[\u0B80-\u0BFF]/.test(`${title} ${description}`) ? 'ta' : lang,
          clientDraftId,
        }),
      });

      if (file) {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('evidenceType', file.type.startsWith('video/') ? 'citizen_video' : 'citizen_photo');
        await apiFetch(`/api/complaints/${res.complaint.id}/evidence`, {
          method: 'POST',
          body: fd,
        });
      }

      setTitle('');
      setDescription('');
      setFile(null);
      setAnalysis(null);
      setGpsStatus('');
      setFeedback({
        type: 'success',
        msg: `Complaint ${res.complaint.reference_id} submitted and routed to ${res.complaint.category}.`,
      });
      onCreated(res.complaint);
    } catch (err) {
      setFeedback({type: 'error', msg: err instanceof Error ? err.message : 'Submission failed'});
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{t.nav.submit}</h2>
          <p className="text-sm text-slate-600 mt-1">{t.form.noForceNote}</p>
        </div>
        {!isOnline && (
          <div className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900">
            <WifiOff className="h-4 w-4" />
            <span>{t.offline.offlineLabel}</span>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`flex items-start gap-2.5 rounded-xl border p-4 text-sm ${
            feedback.type === 'success'
              ? 'border-teal-200 bg-teal-50 text-teal-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="h-5 w-5 text-teal-700 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="h-5 w-5 text-red-700 shrink-0 mt-0.5" />
          )}
          <span>{feedback.msg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t.form.title}</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                lang === 'ta'
                  ? 'எ.கா: அடையாறு பேருந்து நிலையம் அருகே சாலைப் பள்ளம்'
                  : 'e.g. Waterlogged pothole near Adyar Bus Depot'
              }
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label className="text-xs font-semibold text-slate-700">{t.form.description}</label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => startVoiceInput('en-IN')}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                    listeningLang === 'en-IN'
                      ? 'border-teal-600 bg-teal-50 text-teal-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {listeningLang === 'en-IN' ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5 text-teal-700" />}
                  {listeningLang === 'en-IN' ? t.form.listening : t.form.voiceEn}
                </button>
                <button
                  type="button"
                  onClick={() => startVoiceInput('ta-IN')}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                    listeningLang === 'ta-IN'
                      ? 'border-teal-600 bg-teal-50 text-teal-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {listeningLang === 'ta-IN' ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5 text-teal-700" />}
                  {listeningLang === 'ta-IN' ? t.form.listening : t.form.voiceTa}
                </button>
              </div>
            </div>
            <textarea
              required
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                lang === 'ta'
                  ? 'தமிழ் அல்லது ஆங்கிலத்தில் பிரச்சனையின் விவரம், அடையாளம் மற்றும் பாதுகாப்பு சிக்கல்களை விளக்கவும்...'
                  : 'Describe the exact landmark, severity, and safety impact in English or Tamil...'
              }
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
            />
            {voiceError && <p className="mt-1 text-xs text-amber-700">{voiceError}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t.form.category}</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm bg-white focus:border-teal-600 focus:outline-none"
            >
              <option value="Auto">Auto-detect via AI Triage</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t.form.locality}</label>
              <select
                value={locality}
                onChange={(e) => setLocality(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm bg-white focus:border-teal-600 focus:outline-none"
              >
                {LOCALITIES.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t.form.ward}</label>
              <input
                type="text"
                value={ward}
                onChange={(e) => setWard(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t.form.gpsOptional}</label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={captureGps}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100"
              >
                <MapPin className="h-4 w-4 text-teal-700" />
                {gpsStatus ? 'Refresh GPS' : 'Capture Coordinates'}
              </button>
              {gpsStatus && <span className="text-xs text-slate-600 truncate">{gpsStatus}</span>}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t.form.mediaOptional}</label>
            <label className="flex items-center gap-2.5 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3.5 py-2 text-xs text-slate-700 cursor-pointer hover:border-teal-600">
              <FileUp className="h-4 w-4 text-teal-700 shrink-0" />
              <span className="truncate">{file ? `${file.name} (${Math.round(file.size / 1024)} KB)` : 'Choose photo or short video (optional)'}</span>
              <input
                type="file"
                accept="image/*,video/mp4,video/webm"
                className="hidden"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
            </label>
          </div>
        </div>

        {/* AI Triage Preview Panel */}
        {analysis && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#0F2744] flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-teal-700" />
                Explainable AI Pre-Submission Analysis
              </div>
              <span className="font-mono text-xs text-slate-600 tabular-nums">
                Confidence: {Math.round(analysis.confidence * 100)}% · {analysis.engine === 'rule-based-fallback' ? 'Rule-based fallback' : 'Gemini AI'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="rounded-lg bg-white border border-slate-200 p-3">
                <div className="text-slate-500">Recommended Department</div>
                <div className="font-semibold text-slate-900 mt-0.5">{analysis.category}</div>
              </div>
              <div className="rounded-lg bg-white border border-slate-200 p-3">
                <div className="text-slate-500">Detected Urgency</div>
                <div className="font-semibold text-slate-900 mt-0.5">{analysis.urgency}</div>
              </div>
              <div className="rounded-lg bg-white border border-slate-200 p-3">
                <div className="text-slate-500">Suggested Community Group</div>
                <div className="font-semibold text-slate-900 mt-0.5">{analysis.suggestedGroups[0] || 'Local Civic Group'}</div>
              </div>
            </div>

            <div className="text-xs text-slate-700 space-y-1">
              <p>
                <strong>AI Summary:</strong> {analysis.aiSummary}
              </p>
              <p>
                <strong>Safety Check:</strong> {analysis.safetyConcern}
              </p>
              <p className="text-slate-600">
                <strong>Why recommended:</strong> {analysis.aiExplanation}
              </p>
            </div>

            {analysis.duplicateCandidates.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-2">
                <div className="text-xs font-semibold text-amber-900">
                  Possible Similar / Duplicate Complaints Found ({analysis.duplicateCandidates.length})
                </div>
                <div className="space-y-1.5">
                  {analysis.duplicateCandidates.map((dup) => (
                    <div key={dup.complaintId} className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
                      <span>
                        <span className="font-mono font-semibold">{dup.referenceId}</span> · {dup.title} ({Math.round(dup.similarityScore * 100)}% match — {dup.reason})
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenComplaint(dup.complaintId)}
                        className="underline font-semibold text-teal-800 hover:text-teal-950"
                      >
                        View Existing
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <button
            type="button"
            disabled={analyzing || !isOnline}
            onClick={handleAnalyze}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4 text-teal-700" />
            {analyzing ? 'Analyzing...' : t.form.analyzeBtn}
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleSaveOffline}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              <Save className="h-4 w-4 text-slate-700" />
              {t.form.saveOfflineBtn}
            </button>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F2744] px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              {submitting ? 'Submitting...' : isOnline ? t.form.submitBtn : t.form.saveOfflineBtn}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
