import {Check, Flag, Megaphone, MessageSquare, Plus, Sparkles, ThumbsUp, Users, Vote} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {CATEGORIES, DICTIONARY, LOCALITIES} from '../i18n/translations';
import type {CommunityGroup, CommunityIssue, DiscussionThread, PollItem, UserProfile} from '../types/civic';
import {apiFetch, formatDateTime} from '../utils/api';

interface CommunityIntelligenceSummary {
  summary: string;
  commonConcerns: string[];
  recommendedSafeActivities: string[];
  impactSummary: string;
  engine?: string;
}

export const CommunityHub: React.FC<{
  user: UserProfile | null;
  lang: 'en' | 'ta';
  onRequireAuth: () => void;
}> = ({user, lang, onRequireAuth}) => {
  const t = DICTIONARY[lang];
  const [subTab, setSubTab] = useState<'issues' | 'discussions' | 'groups' | 'polls'>('issues');
  const [localityFilter, setLocalityFilter] = useState('All');

  const [issues, setIssues] = useState<CommunityIssue[]>([]);
  const [discussions, setDiscussions] = useState<DiscussionThread[]>([]);
  const [groups, setGroups] = useState<CommunityGroup[]>([]);
  const [polls, setPolls] = useState<PollItem[]>([]);
  const [aiIntel, setAiIntel] = useState<CommunityIntelligenceSummary | null>(null);
  const [loadingIntel, setLoadingIntel] = useState(false);

  // Forms
  const [showNewDisc, setShowNewDisc] = useState(false);
  const [discTitle, setDiscTitle] = useState('');
  const [discBody, setDiscBody] = useState('');
  const [discLocality, setDiscLocality] = useState(user?.locality || 'Adyar');
  const [discCategory, setDiscCategory] = useState(CATEGORIES[0]);
  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});

  const [showNewGroup, setShowNewGroup] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [groupLoc, setGroupLoc] = useState(user?.locality || 'Adyar');

  const [notice, setNotice] = useState('');

  const loadAll = async () => {
    const [issRes, discRes, grpRes, pollRes] = await Promise.all([
      apiFetch<{issues: CommunityIssue[]}>('/api/community/issues'),
      apiFetch<{discussions: DiscussionThread[]}>('/api/community/discussions'),
      apiFetch<{groups: CommunityGroup[]}>('/api/community/groups'),
      apiFetch<{polls: PollItem[]}>('/api/community/polls'),
    ]);
    setIssues(issRes.issues || []);
    setDiscussions(discRes.discussions || []);
    setGroups(grpRes.groups || []);
    setPolls(pollRes.polls || []);
  };

  useEffect(() => {
    loadAll();
  }, [user?.id]);

  const handleSupportIssue = async (issueId: string) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    try {
      await apiFetch(`/api/community/issues/${issueId}/support`, {method: 'POST', body: JSON.stringify({})});
      setNotice('Confirmed! Your support was added to this Community Issue.');
      await loadAll();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to add support');
    }
  };

  const handleAiSummary = async () => {
    setLoadingIntel(true);
    try {
      const res = await apiFetch<{intelligence: CommunityIntelligenceSummary}>('/api/community/ai-summary', {
        method: 'POST',
        body: JSON.stringify({locality: localityFilter, lang}),
      });
      setAiIntel(res.intelligence);
    } finally {
      setLoadingIntel(false);
    }
  };

  const handleCreateDiscussion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    try {
      await apiFetch('/api/community/discussions', {
        method: 'POST',
        body: JSON.stringify({
          title: discTitle,
          body: discBody,
          locality: discLocality,
          category: discCategory,
        }),
      });
      setDiscTitle('');
      setDiscBody('');
      setShowNewDisc(false);
      await loadAll();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to post discussion');
    }
  };

  const handlePostComment = async (discussionId: string) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    const text = (commentInputs[discussionId] || '').trim();
    if (!text) return;
    await apiFetch(`/api/community/discussions/${discussionId}/comments`, {
      method: 'POST',
      body: JSON.stringify({body: text}),
    });
    setCommentInputs((prev) => ({...prev, [discussionId]: ''}));
    await loadAll();
  };

  const handleReportContent = async (targetType: string, targetId: string) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    await apiFetch('/api/moderation/report', {
      method: 'POST',
      body: JSON.stringify({targetType, targetId, reason: 'Flagged by community member for moderator review'}),
    });
    setNotice('Thank you. Content flagged for Central Administrator moderation review.');
  };

  const handleVote = async (pollId: string, optionId: string) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    try {
      await apiFetch(`/api/community/polls/${pollId}/vote`, {
        method: 'POST',
        body: JSON.stringify({optionId}),
      });
      await loadAll();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Vote failed');
    }
  };

  const handleJoinGroup = async (groupId: string) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    await apiFetch(`/api/community/groups/${groupId}/join`, {method: 'POST'});
    await loadAll();
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    await apiFetch('/api/community/groups', {
      method: 'POST',
      body: JSON.stringify({name: groupName, description: groupDesc, locality: groupLoc, category: 'Civic Action'}),
    });
    setGroupName('');
    setGroupDesc('');
    setShowNewGroup(false);
    await loadAll();
  };

  const filteredIssues = localityFilter === 'All' ? issues : issues.filter((i) => i.locality === localityFilter);
  const filteredDiscussions =
    localityFilter === 'All' ? discussions : discussions.filter((d) => d.locality === localityFilter);
  const filteredGroups = localityFilter === 'All' ? groups : groups.filter((g) => g.locality === localityFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{t.nav.community}</h2>
          <p className="text-sm text-slate-600 mt-1">
            Related complaints automatically cluster into Community Issues so neighbours amplify impact without flooding queues.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={localityFilter}
            onChange={(e) => setLocalityFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800"
          >
            <option value="All">All Localities</option>
            {LOCALITIES.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={loadingIntel}
            onClick={handleAiSummary}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D9488] px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {loadingIntel ? 'Summarizing...' : t.community.aiSummaryBtn}
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-medium text-teal-900">
          {notice}
        </div>
      )}

      {/* AI Community Intelligence Panel */}
      {aiIntel && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#0F2744] flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-teal-700" />
              AI Community Intelligence Summary ({localityFilter})
            </span>
            <span className="font-mono text-slate-500">
              {aiIntel.engine === 'rule-based-fallback' ? 'Rule-based fallback' : 'Gemini AI'}
            </span>
          </div>
          <p className="text-sm text-slate-800">{aiIntel.summary}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1 text-xs">
            <div>
              <div className="font-semibold text-slate-700 mb-1">Recurring Local Concerns</div>
              <ul className="list-disc list-inside text-slate-600 space-y-1">
                {aiIntel.commonConcerns.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </div>
            <div>
              <div className="font-semibold text-slate-700 mb-1">Safe Recommended Community Actions</div>
              <ul className="list-disc list-inside text-slate-600 space-y-1">
                {aiIntel.recommendedSafeActivities.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          </div>
          <div className="text-xs font-medium text-teal-800 pt-1 border-t border-slate-100">{aiIntel.impactSummary}</div>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {[
          {id: 'issues', label: `Community Issues (${filteredIssues.length})`},
          {id: 'discussions', label: `Discussions & Announcements (${filteredDiscussions.length})`},
          {id: 'groups', label: `Community Groups (${filteredGroups.length})`},
          {id: 'polls', label: `Polls (${polls.length})`},
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id as typeof subTab)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === tab.id ? 'bg-white text-[#0F2744] shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Community Issues */}
      {subTab === 'issues' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredIssues.map((issue) => (
            <div key={issue.id} className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-[#0F2744]">{issue.locality}</span>
                  <span>·</span>
                  <span>{issue.category}</span>
                  <span>·</span>
                  <span className={issue.priority === 'Critical' || issue.priority === 'High' ? 'text-red-700 font-semibold' : ''}>
                    {issue.priority} Priority
                  </span>
                  {issue.is_demo === 1 && (
                    <>
                      <span>·</span>
                      <span className="font-mono text-[11px]">DEMO</span>
                    </>
                  )}
                </div>
                <h3 className="text-base font-bold text-slate-900 leading-snug">
                  {lang === 'ta' && issue.title_ta ? issue.title_ta : issue.title}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">{issue.ai_impact_summary}</p>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
                  <div>
                    <div className="text-slate-500">Linked Reports</div>
                    <div className="font-mono font-semibold text-slate-900 tabular-nums">{issue.related_complaint_count}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Affected Citizens</div>
                    <div className="font-mono font-semibold text-teal-800 tabular-nums">{issue.support_count}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Dept Status</div>
                    <div className="font-semibold text-slate-900 truncate">{issue.status}</div>
                  </div>
                </div>
                <div className="text-[11px] text-slate-500">
                  Est. population impact: {issue.affected_estimate} · Since {formatDateTime(issue.first_reported_at, lang)}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <span className="text-xs text-slate-600 truncate">{issue.department_name || 'Pending Assignment'}</span>
                <button
                  type="button"
                  disabled={Boolean(issue.user_supported)}
                  onClick={() => handleSupportIssue(issue.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    issue.user_supported
                      ? 'bg-teal-50 text-teal-800 border border-teal-200 cursor-default'
                      : 'bg-[#0F2744] text-white hover:bg-slate-800'
                  }`}
                >
                  {issue.user_supported ? <Check className="h-3.5 w-3.5" /> : <ThumbsUp className="h-3.5 w-3.5" />}
                  {issue.user_supported ? t.community.confirmedAffected : t.community.alsoAffected}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 2: Discussions & Announcements */}
      {subTab === 'discussions' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => (user ? setShowNewDisc(!showNewDisc) : onRequireAuth())}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2744] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              {t.community.newDiscussion}
            </button>
          </div>

          {showNewDisc && (
            <form onSubmit={handleCreateDiscussion} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={discTitle}
                  onChange={(e) => setDiscTitle(e.target.value)}
                  placeholder="Discussion headline..."
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={discLocality}
                    onChange={(e) => setDiscLocality(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  >
                    {LOCALITIES.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                  <select
                    value={discCategory}
                    onChange={(e) => setDiscCategory(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <textarea
                required
                rows={3}
                value={discBody}
                onChange={(e) => setDiscBody(e.target.value)}
                placeholder="Share constructive neighbourhood updates or civic problem-solving ideas..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowNewDisc(false)} className="px-3 py-1.5 text-xs text-slate-600">
                  Cancel
                </button>
                <button type="submit" className="rounded-lg bg-[#0D9488] px-4 py-1.5 text-xs font-semibold text-white">
                  Publish Thread
                </button>
              </div>
            </form>
          )}

          {filteredDiscussions.map((d) => (
            <div key={d.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <div className="flex flex-wrap items-center gap-1.5">
                  {d.is_announcement === 1 && (
                    <span className="inline-flex items-center gap-1 font-semibold text-teal-800">
                      <Megaphone className="h-3.5 w-3.5" /> Announcement ·
                    </span>
                  )}
                  <span className="font-semibold text-slate-800">{d.author_name}</span>
                  <span>·</span>
                  <span>{d.locality}</span>
                  <span>·</span>
                  <span>{d.category}</span>
                  <span>·</span>
                  <span className="font-mono">{formatDateTime(d.created_at, lang)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleReportContent('discussion', d.id)}
                  className="inline-flex items-center gap-1 text-slate-400 hover:text-red-700"
                >
                  <Flag className="h-3 w-3" />
                  <span>{t.community.reportMod}</span>
                </button>
              </div>

              <h3 className="text-base font-bold text-slate-900">{d.title}</h3>
              <p className="text-sm text-slate-700 leading-relaxed">{d.body}</p>

              {/* Comments */}
              <div className="pt-3 border-t border-slate-100 space-y-2">
                {d.comments.map((c) => (
                  <div key={c.id} className="rounded-lg bg-slate-50 px-3.5 py-2 text-xs">
                    <span className="font-semibold text-slate-900">{c.author_name}:</span>{' '}
                    <span className="text-slate-700">{c.body}</span>
                  </div>
                ))}
                <div className="flex items-center gap-2 pt-1">
                  <MessageSquare className="h-4 w-4 text-slate-400 shrink-0" />
                  <input
                    type="text"
                    value={commentInputs[d.id] || ''}
                    onChange={(e) => setCommentInputs((prev) => ({...prev, [d.id]: e.target.value}))}
                    placeholder="Add a constructive reply..."
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => handlePostComment(d.id)}
                    className="rounded-lg bg-[#0F2744] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    Reply
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 3: Community Groups */}
      {subTab === 'groups' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => (user ? setShowNewGroup(!showNewGroup) : onRequireAuth())}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2744] px-4 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Community Group
            </button>
          </div>

          {showNewGroup && (
            <form onSubmit={handleCreateGroup} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Group Name (e.g. Velachery Pedestrian Watch)"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <select
                  value={groupLoc}
                  onChange={(e) => setGroupLoc(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {LOCALITIES.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                required
                rows={2}
                value={groupDesc}
                onChange={(e) => setGroupDesc(e.target.value)}
                placeholder="Describe civic focus & safe neighbourhood goals..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button type="submit" className="rounded-lg bg-[#0D9488] px-4 py-2 text-xs font-semibold text-white">
                Launch Group
              </button>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {filteredGroups.map((g) => (
              <div key={g.id} className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="text-xs text-slate-500">
                    {g.locality} · {g.category}
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {lang === 'ta' && g.name_ta ? g.name_ta : g.name}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{g.description}</p>
                </div>
                <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                  <span className="inline-flex items-center gap-1 text-xs font-mono text-slate-600 tabular-nums">
                    <Users className="h-3.5 w-3.5" /> {g.member_count} members
                  </span>
                  <button
                    type="button"
                    disabled={Boolean(g.is_member)}
                    onClick={() => handleJoinGroup(g.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      g.is_member
                        ? 'bg-teal-50 text-teal-800 border border-teal-200'
                        : 'bg-[#0F2744] text-white hover:bg-slate-800'
                    }`}
                  >
                    {g.is_member ? 'Joined' : 'Join Group'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: Community Polls */}
      {subTab === 'polls' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {polls.map((poll) => {
            const totalVotes = Math.max(
              1,
              poll.options.reduce((sum, o) => sum + o.vote_count, 0)
            );
            return (
              <div key={poll.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                <div className="space-y-1">
                  <div className="text-xs text-slate-500 flex items-center gap-1.5">
                    <Vote className="h-3.5 w-3.5 text-teal-700" />
                    <span>{poll.locality}</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">{totalVotes} votes</span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">{poll.question}</h3>
                </div>
                <div className="space-y-2">
                  {poll.options.map((opt) => {
                    const pct = Math.round((opt.vote_count / totalVotes) * 100);
                    const picked = poll.userVotedOptionId === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={Boolean(poll.userVotedOptionId)}
                        onClick={() => handleVote(poll.id, opt.id)}
                        className={`w-full text-left rounded-lg border p-3 transition-colors relative overflow-hidden ${
                          picked ? 'border-teal-600 bg-teal-50/40' : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs relative z-10">
                          <span className="font-medium text-slate-900">{opt.label}</span>
                          <span className="font-mono tabular-nums text-slate-700">
                            {pct}% ({opt.vote_count})
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full bg-slate-100 rounded">
                          <div className="h-full bg-[#0D9488] rounded" style={{width: `${pct}%`}} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
