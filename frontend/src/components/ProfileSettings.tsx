import {CheckCircle2, Globe, User} from 'lucide-react';
import React, {useState} from 'react';
import {DICTIONARY, LANGUAGE_REGISTRY, LOCALITIES} from '../i18n/translations';
import type {UserProfile} from '../types/civic';
import {apiFetch} from '../utils/api';

export const ProfileSettings: React.FC<{
  user: UserProfile | null;
  lang: 'en' | 'ta';
  onChangeLang: (l: 'en' | 'ta') => void;
  onUpdatedUser: (u: UserProfile) => void;
  onRequireAuth: () => void;
}> = ({user, lang, onChangeLang, onUpdatedUser, onRequireAuth}) => {
  const t = DICTIONARY[lang];
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [locality, setLocality] = useState(user?.locality || 'Adyar');
  const [phone, setPhone] = useState(user?.phone || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [saved, setSaved] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    const res = await apiFetch<{user: UserProfile}>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({
        fullName,
        locality,
        phone,
        preferredLang: lang,
        bio,
      }),
    });
    onUpdatedUser(res.user);
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h2 className="text-xl font-bold text-slate-900">{t.nav.profile}</h2>
        <p className="text-sm text-slate-600 mt-1">
          Manage your multilingual interface preference and neighbourhood profile.
        </p>
      </div>

      {/* Multilingual Language Architecture */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Globe className="h-4 w-4 text-teal-700" />
          Language &amp; Regional Architecture
        </div>
        <p className="text-xs text-slate-600">
          English and Tamil are fully translated across menus, forms, notifications, statuses, and AI responses. Additional Indian language packs are structured in the central dictionary for future rollout.
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
          {LANGUAGE_REGISTRY.map((item) => {
            const active = item.code === lang;
            return (
              <button
                key={item.code}
                type="button"
                disabled={!item.ready}
                onClick={() => {
                  if (item.code === 'en' || item.code === 'ta') onChangeLang(item.code);
                }}
                className={`rounded-lg border px-3 py-2.5 text-left text-xs transition-colors ${
                  active
                    ? 'border-teal-600 bg-teal-50 text-teal-950 font-semibold'
                    : item.ready
                      ? 'border-slate-200 bg-white hover:border-slate-300 text-slate-800'
                      : 'border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed'
                }`}
              >
                <div>{item.native}</div>
                <div className="text-[11px] text-slate-500">{item.label}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Profile Form */}
      {user ? (
        <form onSubmit={handleSave} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <User className="h-4 w-4 text-teal-700" />
              Account Details ({t.roles[user.role]})
            </span>
            {saved && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-700">
                <CheckCircle2 className="h-3.5 w-3.5" /> Saved
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Primary Locality</label>
              <select
                value={locality}
                onChange={(e) => setLocality(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {LOCALITIES.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Volunteer Hours Credited</label>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-mono tabular-nums">
                {user.volunteer_hours || 0} hours
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Civic Bio</label>
              <input
                type="text"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <button type="submit" className="rounded-lg bg-[#0F2744] px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800">
            {t.common.save}
          </button>
        </form>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center space-y-3">
          <p className="text-sm text-slate-700">Sign in to edit your profile, track volunteer hours, and sync complaints.</p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="rounded-lg bg-[#0F2744] px-4 py-2 text-xs font-semibold text-white"
          >
            {t.signIn}
          </button>
        </div>
      )}
    </div>
  );
};
