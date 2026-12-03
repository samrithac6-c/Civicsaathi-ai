import {Building2, ShieldCheck, UserCheck, Users, Wrench, X} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {LOCALITIES} from '../i18n/translations';
import type {UserProfile, UserRole} from '../types/civic';
import {apiFetch, setAuthToken} from '../utils/api';

interface DemoAccount {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  locality: string;
  department_name?: string | null;
  organisation_name?: string | null;
}

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (user: UserProfile) => void;
  lang: 'en' | 'ta';
}

const ROLE_TABS: Array<{role: UserRole; label: string; labelTa: string; icon: React.ReactNode; canRegister: boolean}> = [
  {role: 'citizen', label: 'Citizen', labelTa: 'குடிமகன்', icon: <UserCheck className="h-4 w-4" />, canRegister: true},
  {role: 'community_member', label: 'Community', labelTa: 'சமூகம்', icon: <Users className="h-4 w-4" />, canRegister: true},
  {role: 'organisation', label: 'Organisation', labelTa: 'நிறுவனம்', icon: <Building2 className="h-4 w-4" />, canRegister: true},
  {role: 'department_officer', label: 'Dept Officer', labelTa: 'துறை அதிகாரி', icon: <Wrench className="h-4 w-4" />, canRegister: false},
  {role: 'admin', label: 'Central Admin', labelTa: 'மைய நிர்வாகம்', icon: <ShieldCheck className="h-4 w-4" />, canRegister: false},
];

export const AuthModal: React.FC<AuthModalProps> = ({open, onClose, onAuthenticated, lang}) => {
  const [selectedRole, setSelectedRole] = useState<UserRole>('citizen');
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [locality, setLocality] = useState('Adyar');
  const [orgName, setOrgName] = useState('');
  const [orgType, setOrgType] = useState<'NGO' | 'RWA' | 'College Club' | 'Volunteer Group' | 'Local Community Organisation'>('RWA');
  const [orgRegNo, setOrgRegNo] = useState('');
  const [orgDescription, setOrgDescription] = useState('');
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    apiFetch<{accounts: DemoAccount[]}>('/api/demo-accounts')
      .then((res) => setDemoAccounts(res.accounts || []))
      .catch(() => setDemoAccounts([]));
  }, [open]);

  if (!open) return null;

  const activeTab = ROLE_TABS.find((t) => t.role === selectedRole) || ROLE_TABS[0];
  const filteredDemos = demoAccounts.filter((d) => d.role === selectedRole);

  const handleRoleChange = (r: UserRole) => {
    setSelectedRole(r);
    setError('');
    const tab = ROLE_TABS.find((t) => t.role === r);
    if (tab && !tab.canRegister) setMode('login');
  };

  const handleDemoFill = async (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword('CivicDemo@2026');
    setMode('login');
    setError('');
    setSubmitting(true);
    try {
      const data = await apiFetch<{token: string; user: UserProfile}>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({email: demoEmail, password: 'CivicDemo@2026', expectedRole: selectedRole}),
      });
      setAuthToken(data.token);
      onAuthenticated(data.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (mode === 'register') {
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
        setError('Password must be at least 8 characters with at least one letter and one number.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const data = await apiFetch<{token: string; user: UserProfile}>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({email, password, expectedRole: selectedRole}),
        });
        setAuthToken(data.token);
        onAuthenticated(data.user);
        onClose();
      } else {
        const data = await apiFetch<{token: string; user: UserProfile}>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            email,
            password,
            fullName,
            phone,
            locality,
            preferredLang: lang,
            role: selectedRole,
            orgName,
            orgType,
            orgRegNo,
            orgDescription,
          }),
        });
        setAuthToken(data.token);
        onAuthenticated(data.user);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden my-6">
        <div className="flex items-center justify-between px-6 py-4 bg-[#0F2744] text-white">
          <div>
            <h2 className="text-base font-semibold">
              {lang === 'ta' ? 'CivicSaathi AI உள்நுழைவு மற்றும் பதிவு' : 'CivicSaathi AI Role-Based Portal Access'}
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              {lang === 'ta'
                ? '5 பங்குகளுக்கான பாதுகாப்பான அணுகல் · முன்மாதிரி தளக் கணக்குகள்'
                : 'Select your role portal · Public registration never grants Officer or Admin privileges'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-200 hover:bg-white/10"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* 5 Role Tabs */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 p-1 bg-slate-100 rounded-lg">
            {ROLE_TABS.map((tab) => {
              const active = tab.role === selectedRole;
              return (
                <button
                  key={tab.role}
                  type="button"
                  onClick={() => handleRoleChange(tab.role)}
                  className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    active ? 'bg-white text-[#0F2744] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.icon}
                  <span>{lang === 'ta' ? tab.labelTa : tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Login / Register Switch */}
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                  mode === 'login' ? 'bg-[#0F2744] text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {lang === 'ta' ? 'உள்நுழைக' : 'Sign In'}
              </button>
              {activeTab.canRegister && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError('');
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                    mode === 'register' ? 'bg-[#0D9488] text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {lang === 'ta' ? 'புதிய பதிவு' : 'Create Account'}
                </button>
              )}
            </div>
            {!activeTab.canRegister && (
              <span className="text-xs text-amber-800 bg-amber-50 px-2.5 py-1 rounded border border-amber-200">
                {selectedRole === 'admin'
                  ? 'Central Admin accounts cannot be self-registered'
                  : 'Department Officer accounts are provisioned by Central Admin'}
              </span>
            )}
          </div>

          {/* Demo Quick Sign-In Panel */}
          {filteredDemos.length > 0 && mode === 'login' && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800">
                  {lang === 'ta' ? 'சோதனை கணக்குகள் [DEMO]' : 'Prototype Test Accounts [DEMO]'}
                </span>
                <span className="font-mono text-[11px] text-slate-500">Demo Password: CivicDemo@2026</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {filteredDemos.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    disabled={submitting}
                    onClick={() => handleDemoFill(d.email)}
                    className="text-left rounded-lg border border-slate-200 bg-white px-3 py-2 hover:border-teal-600 hover:bg-teal-50/40 transition-colors"
                  >
                    <div className="text-xs font-semibold text-slate-900 truncate">{d.full_name}</div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {d.department_name || d.organisation_name || d.locality} · {d.email}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'register' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Divya Sundaram"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Locality</label>
                  <select
                    value={locality}
                    onChange={(e) => setLocality(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none bg-white"
                  >
                    {LOCALITIES.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Phone (Optional)</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98XXX XXXXX"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {mode === 'register' && selectedRole === 'organisation' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Organisation Name</label>
                  <input
                    type="text"
                    required
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    placeholder="e.g. Mylapore Civic Collective"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Organisation Type</label>
                  <select
                    value={orgType}
                    onChange={(e) => setOrgType(e.target.value as typeof orgType)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="RWA">Resident Welfare Association (RWA)</option>
                    <option value="NGO">NGO</option>
                    <option value="College Club">College Club</option>
                    <option value="Volunteer Group">Volunteer Group</option>
                    <option value="Local Community Organisation">Local Community Organisation</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Registration Number (Optional)</label>
                  <input
                    type="text"
                    value={orgRegNo}
                    onChange={(e) => setOrgRegNo(e.target.value)}
                    placeholder="e.g. TN-SOC-2026-102"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Focus Area</label>
                  <input
                    type="text"
                    value={orgDescription}
                    onChange={(e) => setOrgDescription(e.target.value)}
                    placeholder="Cleanliness, tree planting, accessibility"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.org"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Password {mode === 'register' && <span className="text-slate-400">(8+ chars, letter &amp; number)</span>}
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
              >
                {lang === 'ta' ? 'ரத்து' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 rounded-lg bg-[#0F2744] text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {submitting
                  ? 'Please wait...'
                  : mode === 'login'
                    ? `Sign In as ${activeTab.label}`
                    : `Register as ${activeTab.label}`}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
