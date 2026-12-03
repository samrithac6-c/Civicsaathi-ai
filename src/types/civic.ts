export type UserRole =
  | 'citizen'
  | 'community_member'
  | 'organisation'
  | 'department_officer'
  | 'admin';

export type ComplaintStatus =
  | 'Submitted'
  | 'Under Review'
  | 'Acknowledged'
  | 'Assigned to Department'
  | 'In Progress'
  | 'Resolution Evidence Uploaded'
  | 'Citizen Verification'
  | 'Resolved'
  | 'Reopened';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  locality: string;
  ward: string;
  preferred_lang: 'en' | 'ta';
  role: UserRole;
  department_id: string | null;
  department_name?: string | null;
  department_name_ta?: string | null;
  organisation_id: string | null;
  organisation_name?: string | null;
  organisation_verified_status?: string | null;
  is_demo: number;
  volunteer_hours: number;
  bio: string;
}

export interface Department {
  id: string;
  code: string;
  name: string;
  name_ta: string;
  description: string;
  sla_hours: number;
  head_officer_name: string;
}

export interface Complaint {
  id: string;
  reference_id: string;
  client_draft_id: string | null;
  citizen_id: string;
  citizen_name?: string;
  title: string;
  description: string;
  original_language: 'en' | 'ta';
  category: string;
  locality: string;
  ward: string;
  latitude: number | null;
  longitude: number | null;
  status: ComplaintStatus;
  urgency: 'Low' | 'Medium' | 'High' | 'Critical';
  safety_concern: string;
  department_id: string | null;
  department_name?: string | null;
  assigned_officer_id: string | null;
  assigned_officer_name?: string | null;
  community_issue_id: string | null;
  ai_summary: string;
  ai_explanation: string;
  ai_confidence: number;
  ai_suggested_department_id: string | null;
  ai_suggested_department_name?: string | null;
  ai_suggested_groups: string;
  resolution_notes: string;
  citizen_feedback: string;
  citizen_rating: number | null;
  community_support_count?: number;
  primary_image_url?: string | null;
  is_demo: number;
  created_at: string;
  updated_at: string;
}

export interface ComplaintHistoryItem {
  id: string;
  complaint_id: string;
  status: ComplaintStatus;
  actor_id: string | null;
  actor_role: string;
  actor_name: string;
  note: string;
  admin_only: number;
  created_at: string;
}

export interface ComplaintEvidence {
  id: string;
  complaint_id: string;
  uploader_id: string | null;
  evidence_type: 'citizen_photo' | 'citizen_video' | 'resolution_proof' | 'activity_photo';
  file_url: string;
  file_hash: string;
  original_name: string;
  mime_type: string;
  file_size: number;
  ai_authenticity_label: 'No obvious issue detected' | 'Needs further review' | 'Potentially suspicious evidence';
  ai_suspicion_indicators: string;
  ai_confidence: number;
  ai_explanation: string;
  duplicate_hash_match_id: string | null;
  admin_reviewed: number;
  admin_review_note: string;
  created_at: string;
}

export interface CommunityIssue {
  id: string;
  title: string;
  title_ta: string;
  category: string;
  locality: string;
  latitude: number;
  longitude: number;
  status: string;
  priority: string;
  affected_estimate: string;
  department_id: string | null;
  department_name?: string;
  first_reported_at: string;
  ai_impact_summary: string;
  related_complaint_count: number;
  support_count: number;
  user_supported: number | boolean;
  is_demo: number;
}

export interface CommunityGroup {
  id: string;
  name: string;
  name_ta: string;
  category: string;
  locality: string;
  description: string;
  organisation_id: string | null;
  organisation_name?: string | null;
  member_count: number;
  is_member?: number | boolean;
  is_demo: number;
}

export interface DiscussionThread {
  id: string;
  title: string;
  body: string;
  locality: string;
  category: string;
  community_issue_id: string | null;
  group_id: string | null;
  group_name?: string | null;
  author_id: string;
  author_name: string;
  author_role: string;
  is_announcement: number;
  is_pinned: number;
  is_demo: number;
  created_at: string;
  comments: Array<{
    id: string;
    author_name: string;
    author_role: string;
    body: string;
    created_at: string;
  }>;
}

export interface PollItem {
  id: string;
  question: string;
  locality: string;
  closes_at: string;
  options: Array<{
    id: string;
    label: string;
    vote_count: number;
  }>;
  userVotedOptionId: string | null;
}

export interface Organisation {
  id: string;
  name: string;
  type: 'NGO' | 'RWA' | 'College Club' | 'Volunteer Group' | 'Local Community Organisation';
  registration_no: string;
  locality: string;
  description: string;
  contact_email: string;
  verified_status: 'pending' | 'verified' | 'rejected';
  admin_notes: string;
  activity_count: number;
  group_count: number;
  is_demo: number;
}

export interface VolunteerActivity {
  id: string;
  organisation_id: string;
  organisation_name: string;
  organisation_verified?: string;
  title: string;
  description: string;
  category: string;
  activity_date: string;
  location: string;
  locality: string;
  capacity: number;
  registration_deadline: string;
  safety_instructions: string;
  status: 'open' | 'ongoing' | 'completed' | 'cancelled';
  completion_evidence_url: string;
  approved_count: number;
  total_applicants: number;
  my_application_status: string | null;
  is_demo: number;
}

export interface AccessibilityNode {
  id: string;
  code: string;
  name: string;
  locality: string;
  latitude: number;
  longitude: number;
  node_type: string;
}

export interface AccessibilityEdge {
  id: string;
  from_node_id: string;
  to_node_id: string;
  from_name: string;
  from_lat: number;
  from_lng: number;
  to_name: string;
  to_lat: number;
  to_lng: number;
  distance_m: number;
  accessibility_status: 'accessible' | 'caution' | 'blocked';
  barrier_id: string | null;
  barrier_title: string | null;
  barrier_type: string | null;
  surface_note: string;
  last_verified_at: string;
}

export interface AccessibilityBarrier {
  id: string;
  title: string;
  barrier_type: string;
  severity: 'Low' | 'Medium' | 'High';
  locality: string;
  latitude: number;
  longitude: number;
  description: string;
  status: 'reported' | 'verified' | 'cleared';
  last_verified_at: string | null;
  reporter_name?: string;
  is_demo: number;
  created_at: string;
}

export interface TrafficHotspot {
  key: string;
  locality: string;
  intersection: string;
  latitude: number;
  longitude: number;
  reportCount: number;
  maxSeverity: 'Low' | 'Medium' | 'High' | 'Critical';
  types: string[];
  peakTimes: string[];
  priorityRecommendation: string;
}

export interface TrafficReport {
  id: string;
  complaint_ref?: string | null;
  reporter_name?: string;
  report_type: string;
  locality: string;
  intersection_name: string;
  latitude: number;
  longitude: number;
  severity: string;
  description: string;
  time_of_day: string;
  data_source: string;
  status: string;
  is_demo: number;
  created_at: string;
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  link_tab: string;
  reference_id: string;
  is_read: number;
  created_at: string;
}

export interface OfflineComplaintDraft {
  clientDraftId: string;
  title: string;
  description: string;
  category: string;
  locality: string;
  ward: string;
  latitude: number | null;
  longitude: number | null;
  originalLanguage: 'en' | 'ta';
  attachmentName?: string;
  attachmentType?: string;
  attachmentBlob?: Blob;
  syncStatus: 'pending' | 'syncing' | 'failed';
  lastError?: string;
  createdAt: string;
}
