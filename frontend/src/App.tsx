import {
  Accessibility,
  Bell,
  Building2,
  Download,
  FileText,
  Globe,
  HardDrive,
  HeartHandshake,
  Home,
  LogOut,
  Menu,
  PlusCircle,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  TrafficCone,
  TrendingUp,
  Users,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import React, {useCallback, useEffect, useState} from 'react';
import {AccessibilityMapper} from './components/AccessibilityMapper';
import {AdminDashboard} from './components/AdminDashboard';
import {AuthModal} from './components/AuthModal';
import {CitizenDashboard} from './components/CitizenDashboard';
import {CivicAssistant} from './components/CivicAssistant';
import {CommunityHub} from './components/CommunityHub';
import {ComplaintDetailModal} from './components/ComplaintDetailModal';
import {ComplaintForm} from './components/ComplaintForm';
import {GlobalSearchModal} from './components/GlobalSearchModal';
import {OfficerWorkspace} from './components/OfficerWorkspace';
import {OfflineDraftsView} from './components/OfflineDraftsView';
import {OrganisationWorkspace} from './components/OrganisationWorkspace';
import {PWAInstallButton} from './components/PWAInstallButton';
import {PredictiveAnalytics} from './components/PredictiveAnalytics';
import {ProfileSettings} from './components/ProfileSettings';
import {TrafficDashboard} from './components/TrafficDashboard';
import {VolunteerHub} from './components/VolunteerHub';
import {type ActiveLang, DICTIONARY} from './i18n/translations';
import type {
  AppNotification,
  CommunityIssue,
  Complaint,
  Department,
  OfflineComplaintDraft,
  UserProfile,
} from './types/civic';
import {apiFetch, formatDateTime, setAuthToken} from './utils/api';
import {deleteOfflineDraft, getAllOfflineDrafts, useOnlineStatus} from './utils/offlineDb';

export default function App() {
  const [lang, setLang] = useState<ActiveLang>(() => {
    try {
      return localStorage.getItem('civicsaathi_lang') === 'ta' ? 'ta' : 'en';
    } catch {
      return 'en';
    }
  });
  const t = DICTIONARY[lang];
  const isOnline = useOnlineStatus();

  const [user, setUser] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [departments, setDepartments] = useState<Department[]>([]);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [communityIssues, setCommunityIssues] = useState<CommunityIssue[]>([]);
  const [offlineDrafts, setOfflineDrafts] = useState<OfflineComplaintDraft[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [selectedComplaintId, setSelectedComplaintId] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState('');
  const [downloadingZip, setDownloadingZip] = useState(false);

  const handleDownloadZip = async () => {
    setDownloadingZip(true);
    try {
      const res = await fetch('/api/source-code.zip');
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'civicsaathi-ai-entire-project.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setSyncNotice('Unable to download ZIP right now. Please try /api/source-code.zip directly.');
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleLangChange = (next: ActiveLang) => {
    setLang(next);
    try {
      localStorage.setItem('civicsaathi_lang', next);
    } catch {
      // ignore storage restrictions
    }
  };

  const loadCoreData = useCallback(async () => {
    try {
      const [deptRes, cmpRes, issRes] = await Promise.all([
        apiFetch<{departments: Department[]}>('/api/departments'),
        apiFetch<{complaints: Complaint[]}>('/api/complaints'),
        apiFetch<{issues: CommunityIssue[]}>('/api/community/issues'),
      ]);
      setDepartments(deptRes.departments || []);
      setComplaints(cmpRes.complaints || []);
      setCommunityIssues(issRes.issues || []);
    } catch {
      // When offline, keep currently loaded memory state
    }
  }, []);

  const loadOfflineDrafts = useCallback(async () => {
    const drafts = await getAllOfflineDrafts();
    setOfflineDrafts(drafts);
  }, []);

  const loadNotifications = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      return;
    }
    try {
      const res = await apiFetch<{notifications: AppNotification[]}>('/api/notifications');
      setNotifications(res.notifications || []);
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    loadCoreData();
    loadOfflineDrafts();
  }, [loadCoreData, loadOfflineDrafts]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  // Automatic Background Sync Attempt when connectivity returns (Module 8)
  useEffect(() => {
    if (!isOnline || !user || offlineDrafts.length === 0) return;
    let cancelled = false;
    (async () => {
      let syncedCount = 0;
      for (const draft of offlineDrafts) {
        if (cancelled) break;
        try {
          const res = await apiFetch<{complaint: Complaint}>('/api/complaints', {
            method: 'POST',
            body: JSON.stringify({
              title: draft.title,
              description: draft.description,
              category: draft.category,
              locality: draft.locality,
              ward: draft.ward,
              latitude: draft.latitude,
              longitude: draft.longitude,
              originalLanguage: draft.originalLanguage,
              clientDraftId: draft.clientDraftId,
            }),
          });
          if (draft.attachmentBlob) {
            const fd = new FormData();
            fd.append('file', draft.attachmentBlob, draft.attachmentName || 'offline-attachment.jpg');
            fd.append('evidenceType', draft.attachmentType?.startsWith('video/') ? 'citizen_video' : 'citizen_photo');
            await apiFetch(`/api/complaints/${res.complaint.id}/evidence`, {method: 'POST', body: fd});
          }
          await deleteOfflineDraft(draft.clientDraftId);
          syncedCount++;
        } catch {
          // Leave draft safely in IndexedDB for manual retry
        }
      }
      if (syncedCount > 0 && !cancelled) {
        setSyncNotice(`Auto-synced ${syncedCount} offline complaint draft(s) cleanly without duplicates.`);
        await loadOfflineDrafts();
        await loadCoreData();
        await loadNotifications();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOnline, user?.id, offlineDrafts.length]);

  const handleAuthenticated = (loggedUser: UserProfile) => {
    setUser(loggedUser);
    if (loggedUser.preferred_lang === 'ta' || loggedUser.preferred_lang === 'en') {
      handleLangChange(loggedUser.preferred_lang);
    }
    if (loggedUser.role === 'admin') setActiveTab('admin');
    else if (loggedUser.role === 'department_officer') setActiveTab('officer');
    else if (loggedUser.role === 'organisation') setActiveTab('organisation');
    else setActiveTab('overview');
  };

  const handleSignOut = () => {
    setAuthToken(null);
    setUser(null);
    setNotifications([]);
    setActiveTab('overview');
  };

  const markAllRead = async () => {
    await apiFetch('/api/notifications/read-all', {method: 'POST'});
    setNotifications((prev) => prev.map((n) => ({...n, is_read: 1})));
  };

  const unreadCount = notifications.filter((n) => n.is_read === 0).length;

  const navItems = [
    {id: 'overview', label: t.nav.overview, icon: <Home className="h-4 w-4" />},
    {id: 'submit', label: t.nav.submit, icon: <PlusCircle className="h-4 w-4" />},
    {id: 'community', label: t.nav.community, icon: <Users className="h-4 w-4" />},
    {id: 'traffic', label: t.nav.traffic, icon: <TrafficCone className="h-4 w-4" />},
    {id: 'accessibility', label: t.nav.accessibility, icon: <Accessibility className="h-4 w-4" />},
    {id: 'predictive', label: t.nav.predictive, icon: <TrendingUp className="h-4 w-4" />},
    {id: 'offline', label: `${t.nav.offline}${offlineDrafts.length ? ` (${offlineDrafts.length})` : ''}`, icon: <HardDrive className="h-4 w-4" />},
    {id: 'volunteers', label: t.nav.volunteers, icon: <HeartHandshake className="h-4 w-4" />},
    {id: 'assistant', label: t.nav.assistant, icon: <Sparkles className="h-4 w-4" />},
    ...(user?.role === 'organisation' || user?.role === 'admin'
      ? [{id: 'organisation', label: t.nav.organisation, icon: <Building2 className="h-4 w-4" />}]
      : []),
    ...(user?.role === 'department_officer'
      ? [{id: 'officer', label: t.nav.officer, icon: <Wrench className="h-4 w-4" />}]
      : []),
    ...(user?.role === 'admin'
      ? [{id: 'admin', label: t.nav.admin, icon: <ShieldCheck className="h-4 w-4" />}]
      : []),
    {id: 'profile', label: t.nav.profile, icon: <Settings className="h-4 w-4" />},
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar (3-Zone Contract) */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 lg:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden rounded-lg p-1.5 text-slate-700 hover:bg-slate-100"
            aria-label="Toggle navigation"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="text-lg font-extrabold tracking-tight text-[#0F2744] whitespace-nowrap shrink-0"
          >
            {t.brandName}
          </button>
        </div>

        {/* Zone 2: Concise Single-Line Navigation + Global Search */}
        <div className="hidden md:flex items-center gap-6 flex-1 max-w-2xl">
          <nav className="hidden xl:flex items-center gap-5 text-xs font-medium text-slate-600">
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className={`hover:text-[#0F2744] whitespace-nowrap shrink-0 ${activeTab === 'overview' ? 'text-[#0F2744] font-semibold underline underline-offset-8' : ''}`}
            >
              {t.nav.overview}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('community')}
              className={`hover:text-[#0F2744] whitespace-nowrap shrink-0 ${activeTab === 'community' ? 'text-[#0F2744] font-semibold underline underline-offset-8' : ''}`}
            >
              {t.nav.community}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('traffic')}
              className={`hover:text-[#0F2744] whitespace-nowrap shrink-0 ${activeTab === 'traffic' ? 'text-[#0F2744] font-semibold underline underline-offset-8' : ''}`}
            >
              {t.nav.traffic}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('accessibility')}
              className={`hover:text-[#0F2744] whitespace-nowrap shrink-0 ${activeTab === 'accessibility' ? 'text-[#0F2744] font-semibold underline underline-offset-8' : ''}`}
            >
              {t.nav.accessibility}
            </button>
          </nav>

          <button
            type="button"
            onClick={() => setSearchModalOpen(true)}
            className="flex-1 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-500 hover:border-slate-300 text-left min-w-[200px]"
          >
            <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            <span className="truncate">{t.searchPlaceholder}</span>
          </button>
        </div>

        {/* Zone 3: Language Switcher + Notifications + Auth */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setSearchModalOpen(true)}
            className="md:hidden rounded-lg p-2 text-slate-700 hover:bg-slate-100"
            aria-label="Search"
          >
            <Search className="h-4 w-4" />
          </button>

          <PWAInstallButton lang={lang} />

          <button
            type="button"
            onClick={() => handleLangChange(lang === 'en' ? 'ta' : 'en')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
            title="Switch English / Tamil"
          >
            <Globe className="h-3.5 w-3.5 text-teal-700" />
            <span>{lang === 'en' ? 'தமிழ்' : 'EN'}</span>
          </button>

          {user && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen(!notifOpen)}
                className="relative rounded-lg border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-50"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 rounded-full bg-[#0D9488] px-1.5 text-[10px] font-mono font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white shadow-xl z-40 overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 bg-slate-50">
                    <span className="text-xs font-semibold text-slate-900">Notifications</span>
                    <button type="button" onClick={markAllRead} className="text-[11px] font-medium text-teal-800 hover:underline">
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-xs text-slate-500 text-center">No notifications yet.</p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/notifications/${n.id}/read`, {method: 'PATCH'});
                            setNotifOpen(false);
                            loadNotifications();
                            if (n.reference_id.startsWith('cmp-')) {
                              setSelectedComplaintId(n.reference_id);
                            } else if (n.link_tab) {
                              setActiveTab(n.link_tab);
                            }
                          }}
                          className={`w-full text-left px-4 py-3 text-xs hover:bg-slate-50 ${n.is_read === 0 ? 'bg-teal-50/40' : ''}`}
                        >
                          <div className="font-semibold text-slate-900">{n.title}</div>
                          <div className="text-slate-600 mt-0.5">{n.message}</div>
                          <div className="text-[10px] font-mono text-slate-400 mt-1">{formatDateTime(n.created_at, lang)}</div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {user ? (
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2744] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.signOut}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="rounded-lg bg-[#0F2744] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              {t.signIn}
            </button>
          )}
        </div>
      </header>

      {/* Main Workspace Canvas (Sidebar + Content) */}
      <div className="flex-1 flex">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white p-4 justify-between">
          <div className="space-y-1">
            {user && (
              <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="font-bold text-slate-900 truncate">{user.full_name}</div>
                <div className="text-teal-800 font-medium mt-0.5">{t.roles[user.role]}</div>
                <div className="text-slate-500 truncate mt-0.5">
                  {user.department_name || user.organisation_name || `${user.locality} · ${user.ward}`}
                </div>
              </div>
            )}

            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    active ? 'bg-[#0F2744] text-white' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="pt-4 border-t border-slate-200 text-[11px] text-slate-500 space-y-2.5">
            <button
              type="button"
              disabled={downloadingZip}
              onClick={handleDownloadZip}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-teal-700" />
              {downloadingZip ? 'Preparing ZIP...' : lang === 'ta' ? 'முழு Project (.zip) பதிவிறக்கு' : 'Download Project (.zip)'}
            </button>
            <div>{t.prototypeNotice}</div>
          </div>
        </aside>

        {/* Mobile Slide-over Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 lg:hidden flex">
            <div className="w-72 bg-white border-r border-slate-200 p-4 space-y-1.5 overflow-y-auto">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-2">
                <span className="font-bold text-[#0F2744]">{t.brandName}</span>
                <button type="button" onClick={() => setMobileMenuOpen(false)}>
                  <X className="h-5 w-5 text-slate-600" />
                </button>
              </div>
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs font-medium ${
                    activeTab === item.id ? 'bg-[#0F2744] text-white' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
            <div className="flex-1 bg-slate-900/40" onClick={() => setMobileMenuOpen(false)} />
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full space-y-5">
          {!isOnline && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
              <span className="inline-flex items-center gap-2 font-medium">
                <WifiOff className="h-4 w-4" />
                {t.offline.offlineLabel}
              </span>
              <button
                type="button"
                onClick={() => setActiveTab('offline')}
                className="font-semibold underline"
              >
                View Drafts ({offlineDrafts.length})
              </button>
            </div>
          )}

          {syncNotice && (
            <div className="flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-medium text-teal-900">
              <span>{syncNotice}</span>
              <button type="button" onClick={() => setSyncNotice('')} className="text-teal-800 font-bold">
                ×
              </button>
            </div>
          )}

          {activeTab === 'overview' && (
            <CitizenDashboard
              user={user}
              lang={lang}
              complaints={complaints}
              communityIssues={communityIssues}
              offlineDrafts={offlineDrafts}
              onNavigate={setActiveTab}
              onOpenComplaint={setSelectedComplaintId}
            />
          )}

          {activeTab === 'submit' && (
            <ComplaintForm
              user={user}
              lang={lang}
              onRequireAuth={() => setAuthModalOpen(true)}
              onCreated={() => {
                loadCoreData();
                loadNotifications();
              }}
              onDraftSaved={loadOfflineDrafts}
              onOpenComplaint={setSelectedComplaintId}
            />
          )}

          {activeTab === 'community' && (
            <CommunityHub user={user} lang={lang} onRequireAuth={() => setAuthModalOpen(true)} />
          )}

          {activeTab === 'traffic' && (
            <TrafficDashboard user={user} lang={lang} onRequireAuth={() => setAuthModalOpen(true)} />
          )}

          {activeTab === 'accessibility' && (
            <AccessibilityMapper user={user} lang={lang} onRequireAuth={() => setAuthModalOpen(true)} />
          )}

          {activeTab === 'predictive' && <PredictiveAnalytics lang={lang} />}

          {activeTab === 'offline' && (
            <OfflineDraftsView
              drafts={offlineDrafts}
              user={user}
              lang={lang}
              onRefreshDrafts={loadOfflineDrafts}
              onSyncedComplaint={() => {
                loadCoreData();
                loadNotifications();
              }}
              onRequireAuth={() => setAuthModalOpen(true)}
            />
          )}

          {activeTab === 'volunteers' && (
            <VolunteerHub user={user} lang={lang} onRequireAuth={() => setAuthModalOpen(true)} />
          )}

          {activeTab === 'organisation' && user && <OrganisationWorkspace user={user} lang={lang} />}

          {activeTab === 'officer' && user && (
            <OfficerWorkspace user={user} lang={lang} onOpenComplaint={setSelectedComplaintId} />
          )}

          {activeTab === 'admin' && user?.role === 'admin' && (
            <AdminDashboard
              user={user}
              departments={departments}
              complaints={complaints}
              lang={lang}
              onOpenComplaint={setSelectedComplaintId}
              onRefresh={loadCoreData}
            />
          )}

          {activeTab === 'assistant' && <CivicAssistant lang={lang} complaints={complaints} />}

          {activeTab === 'profile' && (
            <ProfileSettings
              user={user}
              lang={lang}
              onChangeLang={handleLangChange}
              onUpdatedUser={setUser}
              onRequireAuth={() => setAuthModalOpen(true)}
            />
          )}

          {/* Clean Quiet Footer */}
          <footer className="pt-8 mt-8 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
            <div>
              CivicSaathi AI · {t.tagline} · Problem Statement N-SG-12
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <span>{t.prototypeNotice}</span>
              <button
                type="button"
                disabled={downloadingZip}
                onClick={handleDownloadZip}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5 text-teal-700" />
                {downloadingZip ? 'Preparing ZIP...' : lang === 'ta' ? 'Source Code (.zip) பதிவிறக்கு' : 'Download Project (.zip)'}
              </button>
            </div>
          </footer>
        </main>
      </div>

      {/* Modals */}
      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
        lang={lang}
      />

      <ComplaintDetailModal
        complaintId={selectedComplaintId}
        user={user}
        departments={departments}
        lang={lang}
        onClose={() => setSelectedComplaintId(null)}
        onUpdated={() => {
          loadCoreData();
          loadNotifications();
        }}
      />

      <GlobalSearchModal
        open={searchModalOpen}
        initialQuery={searchInput}
        onClose={() => {
          setSearchModalOpen(false);
          setSearchInput('');
        }}
        onSelectComplaint={(id) => setSelectedComplaintId(id)}
        onNavigate={setActiveTab}
      />
    </div>
  );
}
