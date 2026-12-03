import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {hashPassword} from './auth.ts';

const DATA_DIR = process.env.VERCEL
  ? path.join('/tmp', 'civicsaathi-data')
  : path.resolve(import.meta.dirname, '..', 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, {recursive: true});
}

export const db = new Database(path.join(DATA_DIR, 'civicsaathi.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS roles (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS departments (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      name_ta TEXT NOT NULL,
      description TEXT NOT NULL,
      sla_hours INTEGER NOT NULL DEFAULT 72,
      head_officer_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      phone TEXT DEFAULT '',
      locality TEXT NOT NULL DEFAULT 'Adyar',
      ward TEXT NOT NULL DEFAULT 'Ward 174',
      preferred_lang TEXT NOT NULL DEFAULT 'en',
      role TEXT NOT NULL CHECK(role IN ('citizen','community_member','organisation','department_officer','admin')),
      department_id TEXT REFERENCES departments(id),
      organisation_id TEXT,
      password_hash TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      is_verified INTEGER NOT NULL DEFAULT 1,
      volunteer_hours REAL NOT NULL DEFAULT 0,
      bio TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS department_members (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      department_id TEXT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      assigned_at TEXT NOT NULL,
      UNIQUE(user_id, department_id)
    );

    CREATE TABLE IF NOT EXISTS organisations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('NGO','RWA','College Club','Volunteer Group','Local Community Organisation')),
      registration_no TEXT DEFAULT '',
      locality TEXT NOT NULL,
      description TEXT NOT NULL,
      contact_email TEXT NOT NULL,
      verified_status TEXT NOT NULL DEFAULT 'pending' CHECK(verified_status IN ('pending','verified','rejected')),
      admin_notes TEXT DEFAULT '',
      owner_user_id TEXT REFERENCES profiles(id),
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS organisation_members (
      id TEXT PRIMARY KEY,
      organisation_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      role_in_org TEXT NOT NULL DEFAULT 'member',
      joined_at TEXT NOT NULL,
      UNIQUE(organisation_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS community_issues (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      title_ta TEXT DEFAULT '',
      category TEXT NOT NULL,
      locality TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'Open',
      priority TEXT NOT NULL DEFAULT 'Medium',
      affected_estimate TEXT DEFAULT '50-150 households',
      department_id TEXT REFERENCES departments(id),
      first_reported_at TEXT NOT NULL,
      ai_impact_summary TEXT DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS complaints (
      id TEXT PRIMARY KEY,
      reference_id TEXT UNIQUE NOT NULL,
      client_draft_id TEXT UNIQUE,
      citizen_id TEXT NOT NULL REFERENCES profiles(id),
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      original_language TEXT NOT NULL DEFAULT 'en',
      category TEXT NOT NULL,
      locality TEXT NOT NULL,
      ward TEXT NOT NULL DEFAULT 'Ward 174',
      latitude REAL,
      longitude REAL,
      status TEXT NOT NULL DEFAULT 'Submitted' CHECK(status IN (
        'Submitted',
        'Under Review',
        'Acknowledged',
        'Assigned to Department',
        'In Progress',
        'Resolution Evidence Uploaded',
        'Citizen Verification',
        'Resolved',
        'Reopened'
      )),
      urgency TEXT NOT NULL DEFAULT 'Medium' CHECK(urgency IN ('Low','Medium','High','Critical')),
      safety_concern TEXT DEFAULT '',
      department_id TEXT REFERENCES departments(id),
      assigned_officer_id TEXT REFERENCES profiles(id),
      community_issue_id TEXT REFERENCES community_issues(id),
      ai_summary TEXT DEFAULT '',
      ai_explanation TEXT DEFAULT '',
      ai_confidence REAL DEFAULT 0.8,
      ai_suggested_department_id TEXT REFERENCES departments(id),
      ai_suggested_groups TEXT DEFAULT '[]',
      resolution_notes TEXT DEFAULT '',
      citizen_feedback TEXT DEFAULT '',
      citizen_rating INTEGER,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS duplicate_complaint_links (
      id TEXT PRIMARY KEY,
      primary_complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      duplicate_complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      community_issue_id TEXT REFERENCES community_issues(id),
      similarity_score REAL NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'suggested' CHECK(status IN ('suggested','confirmed','rejected')),
      reviewed_by TEXT REFERENCES profiles(id),
      created_at TEXT NOT NULL,
      UNIQUE(primary_complaint_id, duplicate_complaint_id)
    );

    CREATE TABLE IF NOT EXISTS complaint_confirmations (
      id TEXT PRIMARY KEY,
      community_issue_id TEXT NOT NULL REFERENCES community_issues(id) ON DELETE CASCADE,
      complaint_id TEXT REFERENCES complaints(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      note TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE(community_issue_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS complaint_history (
      id TEXT PRIMARY KEY,
      complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      actor_id TEXT REFERENCES profiles(id),
      actor_role TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      note TEXT NOT NULL,
      admin_only INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS complaint_evidence (
      id TEXT PRIMARY KEY,
      complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      uploader_id TEXT REFERENCES profiles(id),
      evidence_type TEXT NOT NULL CHECK(evidence_type IN ('citizen_photo','citizen_video','resolution_proof','activity_photo')),
      file_url TEXT NOT NULL,
      file_hash TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL DEFAULT 0,
      ai_authenticity_label TEXT NOT NULL DEFAULT 'No obvious issue detected' CHECK(ai_authenticity_label IN (
        'No obvious issue detected',
        'Needs further review',
        'Potentially suspicious evidence'
      )),
      ai_suspicion_indicators TEXT DEFAULT '[]',
      ai_confidence REAL NOT NULL DEFAULT 0.72,
      ai_explanation TEXT DEFAULT '',
      duplicate_hash_match_id TEXT,
      admin_reviewed INTEGER NOT NULL DEFAULT 0,
      admin_review_note TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS resolution_verifications (
      id TEXT PRIMARY KEY,
      complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      officer_id TEXT REFERENCES profiles(id),
      citizen_id TEXT REFERENCES profiles(id),
      proof_evidence_id TEXT REFERENCES complaint_evidence(id),
      officer_note TEXT NOT NULL,
      decision TEXT NOT NULL DEFAULT 'pending' CHECK(decision IN ('pending','verified','rejected')),
      citizen_comment TEXT DEFAULT '',
      decided_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS community_groups (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      name_ta TEXT DEFAULT '',
      category TEXT NOT NULL,
      locality TEXT NOT NULL,
      description TEXT NOT NULL,
      organisation_id TEXT REFERENCES organisations(id),
      creator_id TEXT REFERENCES profiles(id),
      member_count INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS group_members (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL REFERENCES community_groups(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'member',
      joined_at TEXT NOT NULL,
      UNIQUE(group_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS discussions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      locality TEXT NOT NULL,
      category TEXT NOT NULL,
      community_issue_id TEXT REFERENCES community_issues(id),
      group_id TEXT REFERENCES community_groups(id),
      author_id TEXT NOT NULL REFERENCES profiles(id),
      is_announcement INTEGER NOT NULL DEFAULT 0,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS comments (
      id TEXT PRIMARY KEY,
      discussion_id TEXT NOT NULL REFERENCES discussions(id) ON DELETE CASCADE,
      parent_comment_id TEXT,
      author_id TEXT NOT NULL REFERENCES profiles(id),
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS polls (
      id TEXT PRIMARY KEY,
      question TEXT NOT NULL,
      locality TEXT NOT NULL,
      discussion_id TEXT REFERENCES discussions(id),
      creator_id TEXT REFERENCES profiles(id),
      closes_at TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS poll_options (
      id TEXT PRIMARY KEY,
      poll_id TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      vote_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS votes (
      id TEXT PRIMARY KEY,
      poll_id TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
      option_id TEXT NOT NULL REFERENCES poll_options(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      UNIQUE(poll_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS volunteer_activities (
      id TEXT PRIMARY KEY,
      organisation_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      activity_date TEXT NOT NULL,
      location TEXT NOT NULL,
      locality TEXT NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 25,
      registration_deadline TEXT NOT NULL,
      safety_instructions TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','ongoing','completed','cancelled')),
      completion_evidence_url TEXT DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS volunteer_applications (
      id TEXT PRIMARY KEY,
      activity_id TEXT NOT NULL REFERENCES volunteer_activities(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      motivation TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','completed')),
      hours_logged REAL NOT NULL DEFAULT 0,
      reviewed_by TEXT REFERENCES profiles(id),
      created_at TEXT NOT NULL,
      UNIQUE(activity_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      link_tab TEXT DEFAULT 'complaints',
      reference_id TEXT DEFAULT '',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS accessibility_barriers (
      id TEXT PRIMARY KEY,
      reporter_id TEXT REFERENCES profiles(id),
      title TEXT NOT NULL,
      barrier_type TEXT NOT NULL CHECK(barrier_type IN (
        'Broken Ramp',
        'Blocked Footpath',
        'Damaged Pathway',
        'Unsafe Crossing',
        'Missing Facility',
        'Obstructed Walkway'
      )),
      severity TEXT NOT NULL DEFAULT 'Medium' CHECK(severity IN ('Low','Medium','High')),
      locality TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'reported' CHECK(status IN ('reported','verified','cleared')),
      verified_by TEXT REFERENCES profiles(id),
      last_verified_at TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS navigation_nodes (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      locality TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      node_type TEXT NOT NULL DEFAULT 'intersection'
    );

    CREATE TABLE IF NOT EXISTS navigation_edges (
      id TEXT PRIMARY KEY,
      from_node_id TEXT NOT NULL REFERENCES navigation_nodes(id) ON DELETE CASCADE,
      to_node_id TEXT NOT NULL REFERENCES navigation_nodes(id) ON DELETE CASCADE,
      distance_m INTEGER NOT NULL,
      accessibility_status TEXT NOT NULL DEFAULT 'accessible' CHECK(accessibility_status IN ('accessible','caution','blocked')),
      barrier_id TEXT REFERENCES accessibility_barriers(id) ON DELETE SET NULL,
      surface_note TEXT NOT NULL,
      last_verified_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS traffic_reports (
      id TEXT PRIMARY KEY,
      complaint_id TEXT REFERENCES complaints(id) ON DELETE SET NULL,
      reporter_id TEXT REFERENCES profiles(id),
      report_type TEXT NOT NULL CHECK(report_type IN (
        'Recurring Congestion',
        'Damaged Traffic Signal',
        'Unsafe Pedestrian Crossing',
        'Road Obstruction'
      )),
      locality TEXT NOT NULL,
      intersection_name TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      severity TEXT NOT NULL DEFAULT 'Medium' CHECK(severity IN ('Low','Medium','High','Critical')),
      description TEXT NOT NULL,
      time_of_day TEXT NOT NULL DEFAULT 'Morning Peak (8-11 AM)',
      data_source TEXT NOT NULL DEFAULT 'Citizen Report',
      status TEXT NOT NULL DEFAULT 'Active',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS predictive_snapshots (
      id TEXT PRIMARY KEY,
      locality TEXT NOT NULL,
      category TEXT NOT NULL,
      risk_level TEXT NOT NULL CHECK(risk_level IN ('Low','Moderate','Elevated','High')),
      predicted_volume_delta TEXT NOT NULL,
      confidence REAL NOT NULL,
      recurrence_count INTEGER NOT NULL,
      avg_resolution_hours REAL NOT NULL,
      rationale TEXT NOT NULL,
      limitations TEXT NOT NULL,
      generated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS moderation_reports (
      id TEXT PRIMARY KEY,
      reporter_id TEXT REFERENCES profiles(id),
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved','dismissed')),
      moderator_id TEXT REFERENCES profiles(id),
      resolution_note TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_complaints_citizen ON complaints(citizen_id);
    CREATE INDEX IF NOT EXISTS idx_complaints_dept ON complaints(department_id);
    CREATE INDEX IF NOT EXISTS idx_complaints_locality ON complaints(locality);
    CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status);
    CREATE INDEX IF NOT EXISTS idx_complaints_issue ON complaints(community_issue_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
    CREATE INDEX IF NOT EXISTS idx_evidence_hash ON complaint_evidence(file_hash);
  `);

  seedDemoDataIfNeeded();
}

function daysAgo(days: number, hoursOffset = 0): string {
  return new Date(Date.now() - days * 86400000 - hoursOffset * 3600000).toISOString();
}

function seedDemoDataIfNeeded() {
  const existingDept = db.prepare('SELECT COUNT(*) as cnt FROM departments').get() as {cnt: number};
  if (existingDept.cnt > 0) return;

  const now = new Date().toISOString();
  const demoPassHash = hashPassword('CivicDemo@2026');

  const tx = db.transaction(() => {
    // 1. Roles
    const insertRole = db.prepare('INSERT INTO roles (code, name, description) VALUES (?, ?, ?)');
    insertRole.run('citizen', 'Citizen', 'Report complaints, track timelines, verify resolutions, join community actions');
    insertRole.run('community_member', 'Community Member', 'Participate in locality discussions, polls, issue confirmations, and volunteering');
    insertRole.run('organisation', 'Community Organisation', 'NGOs, RWAs, and college clubs managing groups and safe volunteer activities');
    insertRole.run('department_officer', 'Department Officer', 'Department-scoped officer resolving assigned civic complaints with proof');
    insertRole.run('admin', 'Central Administrator', 'Platform oversight, department assignment, duplicate/evidence review, and analytics');

    // 2. Departments
    const insertDept = db.prepare(
      'INSERT INTO departments (id, code, name, name_ta, description, sla_hours, head_officer_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    insertDept.run('dept-roads', 'ROADS', 'Roads and Infrastructure', 'சாலைகள் மற்றும் உள்கட்டமைப்பு', 'Potholes, road resurfacing, stormwater drains, and street curbs (Prototype Dept)', 72, 'Er. Senthil Kumar [DEMO]', now);
    insertDept.run('dept-water', 'WATER', 'Water Supply', 'குடிநீர் விநியோகம்', 'Pipeline leaks, low pressure, contamination, and valve maintenance (Prototype Dept)', 48, 'Eng. Priya Raman [DEMO]', now);
    insertDept.run('dept-elec', 'ELEC', 'Electricity', 'மின்சாரம்', 'Streetlights, exposed junction boxes, and power line hazards (Prototype Dept)', 24, 'Er. Karthikeyan V [DEMO]', now);
    insertDept.run('dept-sanit', 'SANIT', 'Sanitation', 'சுகாதாரம் மற்றும் தூய்மை', 'Waste collection, bin overflow, and drainage cleaning (Prototype Dept)', 24, 'Dr. Kavitha S [DEMO]', now);
    insertDept.run('dept-traffic', 'TRAFFIC', 'Traffic Management', 'போக்குவரத்து மேலாண்மை', 'Signals, bottlenecks, pedestrian crossings, and obstructions (Prototype Dept)', 36, 'Insp. Vikram Raj [DEMO]', now);
    insertDept.run('dept-safety', 'SAFETY', 'Public Safety', 'பொது பாதுகாப்பு', 'Open manholes, dark alleys, fallen branches, and hazard barriers (Prototype Dept)', 12, 'Mr. Rajeshwari N [DEMO]', now);
    insertDept.run('dept-access', 'ACCESS', 'Accessibility', 'அணுகல்தன்மை மற்றும் நடைபாதைகள்', 'Wheelchair ramps, tactile paving, and barrier-free footpaths (Prototype Dept)', 48, 'Arjun Menon [DEMO]', now);

    // 3. Profiles (DEMO accounts across all 5 roles)
    const insertUser = db.prepare(`
      INSERT INTO profiles (id, email, full_name, phone, locality, ward, preferred_lang, role, department_id, organisation_id, password_hash, is_demo, is_verified, volunteer_hours, bio, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?)
    `);
    insertUser.run('user-citizen-1', 'ananya.citizen@civicsaathi.demo', 'Ananya Krishnan [DEMO]', '+91-98401-11223', 'Adyar', 'Ward 174', 'en', 'citizen', null, null, demoPassHash, 14.5, 'Adyar resident & accessibility advocate', daysAgo(45));
    insertUser.run('user-citizen-2', 'karthik.citizen@civicsaathi.demo', 'Karthik Subramanian [DEMO]', '+91-98401-44556', 'Anna Nagar', 'Ward 102', 'ta', 'citizen', null, null, demoPassHash, 6.0, 'Anna Nagar East resident', daysAgo(35));
    insertUser.run('user-community-1', 'meera.community@civicsaathi.demo', 'Meera Natarajan [DEMO]', '+91-98402-77889', 'Velachery', 'Ward 177', 'en', 'community_member', null, null, demoPassHash, 26.0, 'Velachery Lake & Green Corridor coordinator', daysAgo(60));
    insertUser.run('user-org-1', 'rwa.adyar@civicsaathi.demo', 'Adyar Residents Welfare Assn [DEMO]', '+91-44-2441-9000', 'Adyar', 'Ward 174', 'en', 'organisation', null, 'org-adyar-rwa', demoPassHash, 42.0, 'Registered RWA coordinating civic cleanliness & safety', daysAgo(90));
    insertUser.run('user-org-2', 'nss.annauniv@civicsaathi.demo', 'Guindy College Civic NSS Club [DEMO]', '+91-44-2235-7000', 'Guindy', 'Ward 171', 'en', 'organisation', null, 'org-nss-club', demoPassHash, 55.0, 'Student volunteer unit supporting accessibility audits and tree planting', daysAgo(80));
    insertUser.run('user-officer-roads', 'officer.roads@civicsaathi.demo', 'Er. Senthil Kumar [DEMO]', '+91-94440-10001', 'Adyar', 'Zone 13', 'en', 'department_officer', 'dept-roads', null, demoPassHash, 0, 'Prototype Roads & Infrastructure Officer', daysAgo(120));
    insertUser.run('user-officer-water', 'officer.water@civicsaathi.demo', 'Eng. Priya Raman [DEMO]', '+91-94440-10002', 'Anna Nagar', 'Zone 8', 'en', 'department_officer', 'dept-water', null, demoPassHash, 0, 'Prototype Water Supply Engineer', daysAgo(120));
    insertUser.run('user-officer-traffic', 'officer.traffic@civicsaathi.demo', 'Insp. Vikram Raj [DEMO]', '+91-94440-10003', 'T. Nagar', 'Zone 10', 'en', 'department_officer', 'dept-traffic', null, demoPassHash, 0, 'Prototype Traffic Management Officer', daysAgo(120));
    insertUser.run('user-officer-access', 'officer.accessibility@civicsaathi.demo', 'Arjun Menon [DEMO]', '+91-94440-10004', 'Mylapore', 'Zone 9', 'en', 'department_officer', 'dept-access', null, demoPassHash, 0, 'Prototype Accessibility & Footpath Officer', daysAgo(120));
    insertUser.run('user-admin-1', 'admin@civicsaathi.demo', 'Central Civic Administrator [DEMO]', '+91-44-2538-4500', 'Ripon Building Central', 'HQ', 'en', 'admin', null, null, demoPassHash, 0, 'Prototype Central Command Administrator', daysAgo(180));

    // Department Members
    const insertDeptMember = db.prepare('INSERT INTO department_members (id, user_id, department_id, title, assigned_at) VALUES (?, ?, ?, ?, ?)');
    insertDeptMember.run('dm-1', 'user-officer-roads', 'dept-roads', 'Assistant Executive Engineer (Roads)', daysAgo(120));
    insertDeptMember.run('dm-2', 'user-officer-water', 'dept-water', 'Zonal Water Supply Engineer', daysAgo(120));
    insertDeptMember.run('dm-3', 'user-officer-traffic', 'dept-traffic', 'Traffic Operations Inspector', daysAgo(120));
    insertDeptMember.run('dm-4', 'user-officer-access', 'dept-access', 'Universal Design & Footpath Officer', daysAgo(120));

    // 4. Organisations
    const insertOrg = db.prepare(`
      INSERT INTO organisations (id, name, type, registration_no, locality, description, contact_email, verified_status, admin_notes, owner_user_id, is_demo, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    insertOrg.run('org-adyar-rwa', 'Adyar Residents Welfare Association [DEMO]', 'RWA', 'TN-RWA-2021-174', 'Adyar', 'Neighbourhood federation of Gandhinagar and Indira Nagar residents organizing safe clean-ups, streetlight audits, and park care.', 'rwa.adyar@civicsaathi.demo', 'verified', 'Verified prototype RWA profile', 'user-org-1', daysAgo(90));
    insertOrg.run('org-nss-club', 'Guindy College Civic NSS Club [DEMO]', 'College Club', 'NSS-UNIT-44B', 'Guindy', 'Student volunteers conducting accessibility ramp surveys, tree planting, and bilingual civic literacy camps.', 'nss.annauniv@civicsaathi.demo', 'verified', 'Verified student civic club', 'user-org-2', daysAgo(80));
    insertOrg.run('org-velachery-green', 'Velachery Lake Watch Collective [DEMO]', 'NGO', 'TN-NGO-2024-882', 'Velachery', 'Community-led stormwater drain awareness and neighbourhood cleanliness group.', 'meera.community@civicsaathi.demo', 'pending', 'Awaiting admin verification review', 'user-community-1', daysAgo(10));

    db.prepare('INSERT INTO organisation_members (id, organisation_id, user_id, role_in_org, joined_at) VALUES (?, ?, ?, ?, ?)').run('om-1', 'org-adyar-rwa', 'user-org-1', 'coordinator', daysAgo(90));
    db.prepare('INSERT INTO organisation_members (id, organisation_id, user_id, role_in_org, joined_at) VALUES (?, ?, ?, ?, ?)').run('om-2', 'org-nss-club', 'user-org-2', 'faculty_lead', daysAgo(80));
    db.prepare('INSERT INTO organisation_members (id, organisation_id, user_id, role_in_org, joined_at) VALUES (?, ?, ?, ?, ?)').run('om-3', 'org-adyar-rwa', 'user-citizen-1', 'member', daysAgo(40));

    // 5. Community Issues (grouped civic issues)
    const insertIssue = db.prepare(`
      INSERT INTO community_issues (id, title, title_ta, category, locality, latitude, longitude, status, priority, affected_estimate, department_id, first_reported_at, ai_impact_summary, is_demo, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    insertIssue.run(
      'issue-adyar-pothole',
      'LB Road & Sardar Patel Junction Waterlogged Pothole Cluster',
      'எல்.பி. சாலை மற்றும் சர்தார் படேல் சந்திப்பு நீர் தேங்கிய குழி பிரச்சனை',
      'Roads and Infrastructure',
      'Adyar',
      13.0067,
      80.2565,
      'In Progress',
      'High',
      '300+ daily commuters & 85 nearby shops',
      'dept-roads',
      daysAgo(9),
      'Multiple residents reported deep potholes near the bus bay causing two-wheeler skids and peak-hour bottlenecks.',
      daysAgo(9)
    );
    insertIssue.run(
      'issue-annanagar-water',
      'Anna Nagar 2nd Avenue Low Water Pressure & Valve Leakage',
      'அண்ணா நகர் 2வது அவென்யூ குறைந்த குடிநீர் அழுத்தம் மற்றும் வால்வு கசிவு',
      'Water Supply',
      'Anna Nagar',
      13.0850,
      80.2101,
      'Awaiting Verification',
      'High',
      '120 apartments along 2nd Avenue',
      'dept-water',
      daysAgo(6),
      'Grouped reports indicate main feeder valve leakage reducing morning supply pressure across Blocks C and D.',
      daysAgo(6)
    );
    insertIssue.run(
      'issue-tnagar-signal',
      'Panagal Park North Usman Pedestrian Signal Failure',
      'பனகல் பூங்கா வடக்கு உஸ்மான் சாலை சிக்னல் பழுது',
      'Traffic Management',
      'T. Nagar',
      13.0418,
      80.2341,
      'Open',
      'Critical',
      '500+ pedestrians & school commuters daily',
      'dept-traffic',
      daysAgo(3),
      'Pedestrian crossing timer stuck on red while evening retail traffic creates unsafe mid-road crossings.',
      daysAgo(3)
    );
    insertIssue.run(
      'issue-mylapore-ramp',
      'Luz Corner Tactile Footpath & Wheelchair Ramp Obstruction',
      'லஸ் கார்னர் மாற்றுத்திறனாளி சாய்வுதளம் மற்றும் நடைபாதை தடை',
      'Accessibility',
      'Mylapore',
      13.0339,
      80.2676,
      'Open',
      'High',
      'Senior citizens, wheelchair users & clinic visitors',
      'dept-access',
      daysAgo(4),
      'Damaged concrete curb ramp and construction debris forcing wheelchair users onto active traffic lanes.',
      daysAgo(4)
    );

    // 6. Complaints (full lifecycle showcase)
    const insertComplaint = db.prepare(`
      INSERT INTO complaints (
        id, reference_id, client_draft_id, citizen_id, title, description, original_language,
        category, locality, ward, latitude, longitude, status, urgency, safety_concern,
        department_id, assigned_officer_id, community_issue_id, ai_summary, ai_explanation,
        ai_confidence, ai_suggested_department_id, ai_suggested_groups, resolution_notes,
        citizen_feedback, citizen_rating, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);

    // CMP-2026-1001: In Progress (Roads)
    insertComplaint.run(
      'cmp-1001', 'CS-2026-1001', 'seed-1001', 'user-citizen-1',
      'Deep waterlogged pothole outside Adyar Bus Depot',
      'A 4-foot wide pothole has formed near the LB Road bus stop. Rainwater fills it and two-wheelers nearly skid every morning.',
      'en', 'Roads and Infrastructure', 'Adyar', 'Ward 174', 13.0067, 80.2565,
      'In Progress', 'High', 'Two-wheeler skid hazard during peak hours and poor visibility in rain.',
      'dept-roads', 'user-officer-roads', 'issue-adyar-pothole',
      'Waterlogged pothole near Adyar Bus Depot posing two-wheeler skid hazard.',
      'Classified as Roads and Infrastructure due to pothole/asphalt damage keywords; High urgency due to commuter safety risk.',
      0.94, 'dept-roads', JSON.stringify(['Adyar Civic Walkers', 'Adyar RWA Road Safety Group']),
      'Cold-mix patch crew scheduled for tonight after drainage clearing.', '', null, daysAgo(9), daysAgo(1)
    );

    // CMP-2026-1002: Potential duplicate linked to issue-adyar-pothole
    insertComplaint.run(
      'cmp-1002', 'CS-2026-1002', 'seed-1002', 'user-community-1',
      'Broken road crater near Sardar Patel Rd & LB Rd signal',
      'Right next to the bus bay at Adyar junction, asphalt has completely eroded causing traffic backup and splashing pedestrians.',
      'en', 'Roads and Infrastructure', 'Adyar', 'Ward 174', 13.0070, 80.2569,
      'Assigned to Department', 'High', 'Traffic bottleneck and splash risk for pedestrians waiting at signal.',
      'dept-roads', 'user-officer-roads', 'issue-adyar-pothole',
      'Eroded road surface at Sardar Patel Rd & LB Rd causing congestion.',
      'Grouped with CS-2026-1001 based on 55m proximity and matching road surface issue.',
      0.91, 'dept-roads', JSON.stringify(['Adyar Civic Walkers']),
      '', '', null, daysAgo(7), daysAgo(2)
    );

    // CMP-2026-1003: Citizen Verification (Water Supply - ready for Citizen to Verify or Reopen!)
    insertComplaint.run(
      'cmp-1003', 'CS-2026-1003', 'seed-1003', 'user-citizen-1',
      'Continuous drinking water valve leak near Anna Nagar 2nd Ave',
      'Clean drinking water is leaking continuously from the underground junction valve since Tuesday, lowering pressure in nearby homes.',
      'en', 'Water Supply', 'Anna Nagar', 'Ward 102', 13.0850, 80.2101,
      'Citizen Verification', 'High', 'Potable water wastage and slippery algae buildup on footpath.',
      'dept-water', 'user-officer-water', 'issue-annanagar-water',
      'Underground feeder valve leak causing potable water loss and low supply pressure.',
      'Assigned to Water Supply based on pipeline/valve leak indicators.',
      0.96, 'dept-water', JSON.stringify(['Anna Nagar Water Watch']),
      'Replaced corroded 4-inch gate valve gasket and pressure-tested line. Please inspect and verify.', '', null, daysAgo(6), daysAgo(0, 4)
    );

    // CMP-2026-1004: Tamil language complaint (Submitted - ready for Admin assignment)
    insertComplaint.run(
      'cmp-1004', 'CS-2026-1004', 'seed-1004', 'user-citizen-2',
      'அண்ணா நகர் பூங்கா தெருவில் தெருவிளக்கு எரியவில்லை',
      'அண்ணா நகர் 3வது பிரதான சாலையில் கடந்த 4 நாட்களாக 3 தெருவிளக்குகள் எரியவில்லை. இரவு நேரத்தில் முதியவர்கள் நடக்க சிரமமாக உள்ளது.',
      'ta', 'Electricity', 'Anna Nagar', 'Ward 102', 13.0868, 80.2124,
      'Submitted', 'High', 'Poor night visibility creating safety risk for elderly pedestrians.',
      null, null, null,
      '3 streetlights non-functional on Anna Nagar 3rd Main Road for 4 days, creating night safety risk.',
      'Detected Tamil complaint about non-functional streetlights ("தெருவிளக்கு"). Recommended Electricity Department.',
      0.92, 'dept-elec', JSON.stringify(['Anna Nagar Senior Citizens Forum']),
      '', '', null, daysAgo(2), daysAgo(2)
    );

    // CMP-2026-1005: Resolved with before/after photos!
    insertComplaint.run(
      'cmp-1005', 'CS-2026-1005', 'seed-1005', 'user-citizen-1',
      'Damaged street corner resurfacing at Besant Avenue',
      'Severe edge breakage near the Besant Nagar corner was causing water stagnation and bicycle falls.',
      'en', 'Roads and Infrastructure', 'Adyar', 'Ward 175', 13.0012, 80.2661,
      'Resolved', 'Medium', 'Edge drop-off hazard for cyclists.',
      'dept-roads', 'user-officer-roads', null,
      'Damaged asphalt corner at Besant Avenue resurfaced and verified by citizen.',
      'Matched Roads and Infrastructure with before/after photographic proof.',
      0.95, 'dept-roads', JSON.stringify(['Adyar Civic Walkers']),
      'Resurfaced 18m corner stretch with fresh hot-mix asphalt and painted lane markings.',
      'Verified on site — smooth surface and proper curb drainage restored. Thank you!', 5, daysAgo(22), daysAgo(5)
    );

    // CMP-2026-1006: Traffic Management (T. Nagar)
    insertComplaint.run(
      'cmp-1006', 'CS-2026-1006', 'seed-1006', 'user-community-1',
      'Pedestrian signal button unresponsive at Panagal Park crossing',
      'The pedestrian signal at North Usman Road stays red continuously while buses turn rapidly, making it unsafe for seniors and school students.',
      'en', 'Traffic Management', 'T. Nagar', 'Ward 136', 13.0418, 80.2341,
      'Assigned to Department', 'Critical', 'High pedestrian-vehicle collision risk at busy retail junction.',
      'dept-traffic', 'user-officer-traffic', 'issue-tnagar-signal',
      'Unresponsive pedestrian crossing signal at Panagal Park creating acute pedestrian risk.',
      'Classified as Traffic Management; Critical urgency due to school & elderly crossing hazard.',
      0.95, 'dept-traffic', JSON.stringify(['T. Nagar Pedestrian Safety Collective']),
      '', '', null, daysAgo(3), daysAgo(1)
    );

    // CMP-2026-1007: Accessibility (Mylapore)
    insertComplaint.run(
      'cmp-1007', 'CS-2026-1007', 'seed-1007', 'user-citizen-1',
      'Broken wheelchair curb ramp & blocked tactile tiles at Luz Corner',
      'The concrete curb ramp near Luz Church Road bus stop is broken and blocked by leftover paver stacks, forcing wheelchair users onto the main road.',
      'en', 'Accessibility', 'Mylapore', 'Ward 125', 13.0339, 80.2676,
      'Acknowledged', 'High', 'Wheelchair & visually impaired pedestrians forced into moving traffic.',
      'dept-access', 'user-officer-access', 'issue-mylapore-ramp',
      'Broken wheelchair curb ramp and obstructed tactile tiles at Luz Corner.',
      'Assigned to Accessibility Department; linked to Accessibility Safe-Route barrier node.',
      0.97, 'dept-access', JSON.stringify(['Chennai Barrier-Free Alliance']),
      'Site inspection logged; debris clearance requested.', '', null, daysAgo(4), daysAgo(1)
    );

    // CMP-2026-1008: Sanitation (Velachery)
    insertComplaint.run(
      'cmp-1008', 'CS-2026-1008', 'seed-1008', 'user-community-1',
      'Overflowing compost bin & blocked storm drain in Velachery 100ft Rd',
      'Public waste bin near Vijaya Nagar bus stand has not been cleared for 3 days and plastic waste is entering the storm drain.',
      'en', 'Sanitation', 'Velachery', 'Ward 177', 12.9791, 80.2212,
      'Under Review', 'Medium', 'Drain blockage risk ahead of evening showers.',
      'dept-sanit', null, null,
      'Overflowing public bin risking stormwater drain blockage in Velachery.',
      'Classified as Sanitation; recommended Sanitation Department.',
      0.89, 'dept-sanit', JSON.stringify(['Velachery Lake Watch Collective']),
      '', '', null, daysAgo(2), daysAgo(1)
    );

    // CMP-2026-1009: Potential duplicate candidate for Admin review (Adyar Pothole vs Besant/LB Road)
    insertComplaint.run(
      'cmp-1009', 'CS-2026-1009', 'seed-1009', 'user-citizen-2',
      'Uneven tarmac & mud accumulation near Adyar Signal bus shelter',
      'Muddy water and broken tarmac near the Adyar bus shelter making boarding buses difficult.',
      'en', 'Roads and Infrastructure', 'Adyar', 'Ward 174', 13.0063, 80.2562,
      'Submitted', 'Medium', 'Slippery boarding area for elderly commuters.',
      null, null, null,
      'Broken tarmac and mud near Adyar bus shelter.',
      'Possible match (76% similarity) with CS-2026-1001. Flagged for administrator review.',
      0.82, 'dept-roads', JSON.stringify(['Adyar Civic Walkers']),
      '', '', null, daysAgo(1), daysAgo(1)
    );

    // CMP-2026-1010: Reopened complaint example (Sanitation / Public Safety)
    insertComplaint.run(
      'cmp-1010', 'CS-2026-1010', 'seed-1010', 'user-citizen-1',
      'Damaged manhole cover slab near Thiruvanmiyur Canal Bank Rd',
      'A cracked concrete manhole slab rattles loudly when vehicles pass and has a 6-inch exposed gap.',
      'en', 'Public Safety', 'Adyar', 'Ward 176', 12.9918, 80.2589,
      'Reopened', 'Critical', 'Exposed gap poses fall hazard to pedestrians and cyclists at night.',
      'dept-roads', 'user-officer-roads', null,
      'Cracked manhole slab reopened after temporary barricade slipped.',
      'Citizen reopened after temporary wooden cover shifted within 48 hours.',
      0.93, 'dept-safety', JSON.stringify(['Adyar Civic Walkers']),
      'Temporary barricade placed earlier; permanent RCC slab casting ordered.',
      'Temporary barricade moved aside by heavy lorry; permanent slab still needed.', 2, daysAgo(14), daysAgo(0, 6)
    );

    // 7. Duplicate Complaint Links
    const insertDup = db.prepare(`
      INSERT INTO duplicate_complaint_links (id, primary_complaint_id, duplicate_complaint_id, community_issue_id, similarity_score, reason, status, reviewed_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertDup.run('dup-1', 'cmp-1001', 'cmp-1002', 'issue-adyar-pothole', 0.91, '55m spatial proximity + matching road pothole at LB Rd / Sardar Patel junction within 48h', 'confirmed', 'user-admin-1', daysAgo(7));
    insertDup.run('dup-2', 'cmp-1001', 'cmp-1009', 'issue-adyar-pothole', 0.76, '68m proximity near Adyar Signal bus shelter; overlapping tarmac/waterlogging keywords (needs admin verification)', 'suggested', null, daysAgo(1));

    // 8. Complaint Confirmations ("I am also affected")
    const insertConf = db.prepare('INSERT INTO complaint_confirmations (id, community_issue_id, complaint_id, user_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)');
    insertConf.run('conf-1', 'issue-adyar-pothole', 'cmp-1001', 'user-citizen-1', 'Affects my daily bus commute.', daysAgo(8));
    insertConf.run('conf-2', 'issue-adyar-pothole', 'cmp-1002', 'user-community-1', 'Almost skidded here yesterday morning.', daysAgo(7));
    insertConf.run('conf-3', 'issue-adyar-pothole', null, 'user-citizen-2', 'Water splashes onto pedestrians on the footpath.', daysAgo(5));
    insertConf.run('conf-4', 'issue-annanagar-water', 'cmp-1003', 'user-citizen-1', 'Low supply pressure in morning.', daysAgo(5));
    insertConf.run('conf-5', 'issue-annanagar-water', null, 'user-citizen-2', 'Our block tank did not fill today.', daysAgo(4));
    insertConf.run('conf-6', 'issue-tnagar-signal', 'cmp-1006', 'user-community-1', 'Very risky crossing in the evening.', daysAgo(2));
    insertConf.run('conf-7', 'issue-mylapore-ramp', 'cmp-1007', 'user-citizen-1', 'My grandfather cannot cross safely here.', daysAgo(3));

    // 9. Complaint History
    const insertHist = db.prepare(`
      INSERT INTO complaint_history (id, complaint_id, status, actor_id, actor_role, actor_name, note, admin_only, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertHist.run('h-1', 'cmp-1001', 'Submitted', 'user-citizen-1', 'citizen', 'Ananya Krishnan [DEMO]', 'Complaint registered with photograph and GPS coordinates.', 0, daysAgo(9));
    insertHist.run('h-2', 'cmp-1001', 'Under Review', 'user-admin-1', 'admin', 'Central Civic Administrator [DEMO]', 'AI classified as Roads and Infrastructure (94% confidence). Linked to Adyar Pothole Cluster.', 0, daysAgo(8, 18));
    insertHist.run('h-3', 'cmp-1001', 'Assigned to Department', 'user-admin-1', 'admin', 'Central Civic Administrator [DEMO]', 'Assigned to Roads and Infrastructure Department (Prototype).', 0, daysAgo(8));
    insertHist.run('h-4', 'cmp-1001', 'Acknowledged', 'user-officer-roads', 'department_officer', 'Er. Senthil Kumar [DEMO]', 'Site verified during morning ward round.', 0, daysAgo(5));
    insertHist.run('h-5', 'cmp-1001', 'In Progress', 'user-officer-roads', 'department_officer', 'Er. Senthil Kumar [DEMO]', 'Drainage pump deployed; cold-mix resurfacing scheduled tonight.', 0, daysAgo(1));

    insertHist.run('h-6', 'cmp-1003', 'Submitted', 'user-citizen-1', 'citizen', 'Ananya Krishnan [DEMO]', 'Reported drinking water valve leak on Anna Nagar 2nd Ave.', 0, daysAgo(6));
    insertHist.run('h-7', 'cmp-1003', 'Assigned to Department', 'user-admin-1', 'admin', 'Central Civic Administrator [DEMO]', 'Assigned to Water Supply Department.', 0, daysAgo(5, 12));
    insertHist.run('h-8', 'cmp-1003', 'In Progress', 'user-officer-water', 'department_officer', 'Eng. Priya Raman [DEMO]', 'Isolated feeder line and excavated valve pit.', 0, daysAgo(2));
    insertHist.run('h-9', 'cmp-1003', 'Resolution Evidence Uploaded', 'user-officer-water', 'department_officer', 'Eng. Priya Raman [DEMO]', 'Uploaded post-repair photograph showing sealed valve chamber.', 0, daysAgo(0, 5));
    insertHist.run('h-10', 'cmp-1003', 'Citizen Verification', 'user-officer-water', 'department_officer', 'Eng. Priya Raman [DEMO]', 'Awaiting citizen inspection and confirmation.', 0, daysAgo(0, 4));

    insertHist.run('h-11', 'cmp-1005', 'Submitted', 'user-citizen-1', 'citizen', 'Ananya Krishnan [DEMO]', 'Reported corner road breakage at Besant Avenue.', 0, daysAgo(22));
    insertHist.run('h-12', 'cmp-1005', 'Assigned to Department', 'user-admin-1', 'admin', 'Central Civic Administrator [DEMO]', 'Assigned to Roads and Infrastructure.', 0, daysAgo(20));
    insertHist.run('h-13', 'cmp-1005', 'In Progress', 'user-officer-roads', 'department_officer', 'Er. Senthil Kumar [DEMO]', 'Milling and asphalt laying underway.', 0, daysAgo(11));
    insertHist.run('h-14', 'cmp-1005', 'Resolution Evidence Uploaded', 'user-officer-roads', 'department_officer', 'Er. Senthil Kumar [DEMO]', 'Uploaded resurfaced street corner photo.', 0, daysAgo(7));
    insertHist.run('h-15', 'cmp-1005', 'Citizen Verification', 'user-officer-roads', 'department_officer', 'Er. Senthil Kumar [DEMO]', 'Sent for citizen verification.', 0, daysAgo(7));
    insertHist.run('h-16', 'cmp-1005', 'Resolved', 'user-citizen-1', 'citizen', 'Ananya Krishnan [DEMO]', 'Citizen verified resolution on site (5/5 rating).', 0, daysAgo(5));

    insertHist.run('h-17', 'cmp-1010', 'Submitted', 'user-citizen-1', 'citizen', 'Ananya Krishnan [DEMO]', 'Reported cracked manhole slab.', 0, daysAgo(14));
    insertHist.run('h-18', 'cmp-1010', 'Resolution Evidence Uploaded', 'user-officer-roads', 'department_officer', 'Er. Senthil Kumar [DEMO]', 'Placed warning cone & temporary plate.', 0, daysAgo(4));
    insertHist.run('h-19', 'cmp-1010', 'Reopened', 'user-citizen-1', 'citizen', 'Ananya Krishnan [DEMO]', 'Citizen rejected temporary fix: plate shifted by traffic; permanent RCC slab required.', 0, daysAgo(0, 6));

    // 10. Complaint Evidence (using realistic generated assets!)
    const insertEv = db.prepare(`
      INSERT INTO complaint_evidence (id, complaint_id, uploader_id, evidence_type, file_url, file_hash, original_name, mime_type, file_size, ai_authenticity_label, ai_suspicion_indicators, ai_confidence, ai_explanation, duplicate_hash_match_id, admin_reviewed, admin_review_note, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertEv.run(
      'ev-1001', 'cmp-1001', 'user-citizen-1', 'citizen_photo',
      '/src/assets/images/civic_road_pothole_1796306785484.jpg',
      'sha256-demo-pothole-1001', 'adyar_pothole_lb_road.jpg', 'image/jpeg', 248120,
      'No obvious issue detected', JSON.stringify([]), 0.89,
      'Visual scene shows waterlogged urban asphalt pothole consistent with Adyar LB Road complaint description. AI assessment is advisory only.',
      null, 1, 'Verified authentic field photograph.', daysAgo(9)
    );
    insertEv.run(
      'ev-1002', 'cmp-1002', 'user-community-1', 'citizen_photo',
      '/src/assets/images/civic_road_pothole_1796306785484.jpg',
      'sha256-demo-pothole-1001', 'sardar_patel_pothole.jpg', 'image/jpeg', 248120,
      'Needs further review', JSON.stringify(['Exact file hash matches earlier complaint CS-2026-1001', 'Possible shared/re-uploaded photo from related community report']), 0.78,
      'Image matches file hash from CS-2026-1001. Because both complaints refer to the same Adyar junction, this may be shared community evidence rather than fraud — queued for admin check.',
      'ev-1001', 0, '', daysAgo(7)
    );
    insertEv.run(
      'ev-1005-before', 'cmp-1005', 'user-citizen-1', 'citizen_photo',
      '/src/assets/images/civic_road_pothole_1796306785484.jpg',
      'sha256-demo-before-1005', 'besant_ave_before.jpg', 'image/jpeg', 248120,
      'No obvious issue detected', JSON.stringify([]), 0.85,
      'Consistent road damage evidence.', null, 1, '', daysAgo(22)
    );
    insertEv.run(
      'ev-1005-after', 'cmp-1005', 'user-officer-roads', 'resolution_proof',
      '/src/assets/images/civic_street_repaired_1796306785168.jpg',
      'sha256-demo-after-1005', 'besant_ave_resurfaced.jpg', 'image/jpeg', 265400,
      'No obvious issue detected', JSON.stringify([]), 0.93,
      'Shows freshly resurfaced asphalt corner with white lane markings matching resolution report.',
      null, 1, 'Proof verified by citizen.', daysAgo(7)
    );
    insertEv.run(
      'ev-1003-proof', 'cmp-1003', 'user-officer-water', 'resolution_proof',
      '/src/assets/images/civic_street_repaired_1796306785168.jpg',
      'sha256-demo-after-1003', 'anna_nagar_valve_sealed.jpg', 'image/jpeg', 214000,
      'No obvious issue detected', JSON.stringify([]), 0.87,
      'Shows sealed road trench after valve repair.', null, 0, '', daysAgo(0, 5)
    );
    insertEv.run(
      'ev-1007', 'cmp-1007', 'user-citizen-1', 'citizen_photo',
      '/src/assets/images/civic_accessibility_ramp_1796306786438.jpg',
      'sha256-demo-ramp-1007', 'luz_corner_tactile_ramp.jpg', 'image/jpeg', 231900,
      'No obvious issue detected', JSON.stringify([]), 0.90,
      'Shows pedestrian curb ramp and yellow tactile paving at urban crossing.', null, 1, '', daysAgo(4)
    );

    // Resolution Verification row for cmp-1003 (pending citizen review!) and cmp-1005 (verified)
    db.prepare(`
      INSERT INTO resolution_verifications (id, complaint_id, officer_id, citizen_id, proof_evidence_id, officer_note, decision, citizen_comment, decided_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run('rv-1003', 'cmp-1003', 'user-officer-water', 'user-citizen-1', 'ev-1003-proof', 'Replaced corroded gate valve gasket and restored footpath surface. Ready for resident verification.', 'pending', '', null, daysAgo(0, 4));

    db.prepare(`
      INSERT INTO resolution_verifications (id, complaint_id, officer_id, citizen_id, proof_evidence_id, officer_note, decision, citizen_comment, decided_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run('rv-1005', 'cmp-1005', 'user-officer-roads', 'user-citizen-1', 'ev-1005-after', 'Corner stretch resurfaced and lane markings restored.', 'verified', 'Checked in person — clean work!', daysAgo(5), daysAgo(7));

    // 11. Community Groups
    const insertGroup = db.prepare(`
      INSERT INTO community_groups (id, name, name_ta, category, locality, description, organisation_id, creator_id, member_count, is_demo, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    insertGroup.run('grp-adyar-walkers', 'Adyar Civic Walkers & Road Safety [DEMO]', 'அடையாறு நடைபாதை மற்றும் சாலை பாதுகாப்பு குழு', 'Roads and Infrastructure', 'Adyar', 'Residents auditing potholes, streetlights, and safe pedestrian paths across Ward 174 & 175.', 'org-adyar-rwa', 'user-org-1', 48, daysAgo(75));
    insertGroup.run('grp-barrier-free', 'Chennai Barrier-Free Alliance [DEMO]', 'தடையற்ற நடைபாதை கூட்டமைப்பு', 'Accessibility', 'Mylapore', 'Wheelchair users, seniors, and student volunteers mapping tactile paving and curb ramps.', 'org-nss-club', 'user-org-2', 64, daysAgo(65));
    insertGroup.run('grp-velachery-water', 'Velachery Lake & Drain Watch [DEMO]', 'வேளச்சேரி ஏரி மற்றும் வடிகால் கண்காணிப்பு', 'Sanitation', 'Velachery', 'Preventive pre-monsoon stormwater drain checks and clean neighbourhood drives.', null, 'user-community-1', 37, daysAgo(50));

    db.prepare('INSERT INTO group_members (id, group_id, user_id, role, joined_at) VALUES (?, ?, ?, ?, ?)').run('gm-1', 'grp-adyar-walkers', 'user-citizen-1', 'member', daysAgo(40));
    db.prepare('INSERT INTO group_members (id, group_id, user_id, role, joined_at) VALUES (?, ?, ?, ?, ?)').run('gm-2', 'grp-barrier-free', 'user-citizen-1', 'moderator', daysAgo(35));
    db.prepare('INSERT INTO group_members (id, group_id, user_id, role, joined_at) VALUES (?, ?, ?, ?, ?)').run('gm-3', 'grp-velachery-water', 'user-community-1', 'lead', daysAgo(50));

    // 12. Discussions, Comments, Polls
    const insertDisc = db.prepare(`
      INSERT INTO discussions (id, title, body, locality, category, community_issue_id, group_id, author_id, is_announcement, is_pinned, is_demo, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    insertDisc.run(
      'disc-1',
      'Coordinated footpath inspection around Adyar LB Road & Indira Nagar',
      'Several residents flagged waterlogging near the bus stop (Issue #1). Let us gather verified photos with exact landmarks and share them constructively so the Roads team can prioritize drainage + resurfacing together.',
      'Adyar', 'Roads and Infrastructure', 'issue-adyar-pothole', 'grp-adyar-walkers', 'user-org-1', 0, 1, daysAgo(5)
    );
    insertDisc.run(
      'disc-2',
      '[Announcement] Sunday Morning Sapling & Clean Park Drive at Gandhi Nagar Park',
      'Adyar RWA invites volunteers for a 2-hour sapling watering and litter-segregation awareness walk this Sunday at 7:00 AM. Gloves, water, and saplings are provided. No heavy infrastructure work involved.',
      'Adyar', 'Sanitation', null, 'grp-adyar-walkers', 'user-org-1', 1, 1, daysAgo(3)
    );
    insertDisc.run(
      'disc-3',
      'Accessibility audit notes: Mylapore Luz Corner to Kapaleeshwarar Tank',
      'Please avoid the north-east Luz Corner curb for wheelchair travel this week until the broken ramp is cleared. Alternate accessible path via PS Sivaswami Salai is clear as of yesterday.',
      'Mylapore', 'Accessibility', 'issue-mylapore-ramp', 'grp-barrier-free', 'user-citizen-1', 0, 0, daysAgo(2)
    );

    const insertComment = db.prepare('INSERT INTO comments (id, discussion_id, parent_comment_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)');
    insertComment.run('cmt-1', 'disc-1', null, 'user-citizen-1', 'I logged the morning water level photo in CS-2026-1001. Notice the side storm drain inlet is also blocked by leaves.', daysAgo(4));
    insertComment.run('cmt-2', 'disc-1', 'cmt-1', 'user-community-1', 'Good catch! Added "I am also affected" and noted the blocked inlet so both Roads & Sanitation can coordinate.', daysAgo(3));
    insertComment.run('cmt-3', 'disc-3', null, 'user-org-2', 'Our NSS student accessibility volunteers can re-verify the PS Sivaswami Salai ramp tomorrow morning.', daysAgo(1));

    db.prepare('INSERT INTO polls (id, question, locality, discussion_id, creator_id, closes_at, is_demo, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)').run(
      'poll-1',
      'Which Adyar civic priority should our RWA volunteer audit focus on next weekend?',
      'Adyar', 'disc-1', 'user-org-1', new Date(Date.now() + 7 * 86400000).toISOString(), daysAgo(4)
    );
    db.prepare('INSERT INTO poll_options (id, poll_id, label, vote_count) VALUES (?, ?, ?, ?)').run('po-1', 'poll-1', 'School-zone pedestrian crossing markings & signage', 18);
    db.prepare('INSERT INTO poll_options (id, poll_id, label, vote_count) VALUES (?, ?, ?, ?)').run('po-2', 'poll-1', 'Wheelchair curb ramp & tactile paving audit', 24);
    db.prepare('INSERT INTO poll_options (id, poll_id, label, vote_count) VALUES (?, ?, ?, ?)').run('po-3', 'poll-1', 'Pre-monsoon stormwater drain silt check', 15);

    // 13. Volunteer Activities & Applications (Strictly safe activities!)
    const insertAct = db.prepare(`
      INSERT INTO volunteer_activities (id, organisation_id, title, description, category, activity_date, location, locality, capacity, registration_deadline, safety_instructions, status, completion_evidence_url, is_demo, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    insertAct.run(
      'act-1', 'org-adyar-rwa',
      'Gandhi Nagar Park Tree Planting & Cleanliness Awareness [DEMO]',
      'Community tree planting (25 native neem & pungai saplings) and door-to-door dry/wet waste segregation pamphlet distribution.',
      'Tree Planting & Cleanliness',
      new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 16),
      'Gandhi Nagar 2nd Main Park, Adyar', 'Adyar', 30,
      new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 16),
      'Wear closed shoes, sun cap, and cotton clothing. Reusable gloves & drinking water provided. Strictly safe park activity — no road traffic or electrical work.',
      'open', '/src/assets/images/community_clean_drive_1796306787955.jpg', daysAgo(5)
    );
    insertAct.run(
      'act-2', 'org-nss-club',
      'Mylapore Barrier-Free Footpath Audit Walk [DEMO]',
      'Student and citizen volunteers walk 1.5 km along safe sidewalks with checklists to verify curb ramp slopes and tactile tile continuity.',
      'Accessibility Awareness',
      new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 16),
      'Kapaleeshwarar Temple North Mada St, Mylapore', 'Mylapore', 20,
      new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 16),
      'Stay strictly on pedestrian footpaths in pairs; wear high-visibility volunteer vests provided at check-in. Do not step into active road lanes.',
      'open', '/src/assets/images/civic_accessibility_ramp_1796306786438.jpg', daysAgo(4)
    );
    insertAct.run(
      'act-3', 'org-adyar-rwa',
      'Besant Beach Morning Clean-Up & Civic Outreach [DEMO]',
      'Completed community plastic-free awareness drive with 22 residents and student volunteers.',
      'Civic Awareness',
      daysAgo(10).slice(0, 16),
      'Elliot Beach Promenade, Besant Nagar', 'Adyar', 25,
      daysAgo(11).slice(0, 16),
      'Gloves, tongs, and hydration station provided. Completed safely.',
      'completed', '/src/assets/images/community_clean_drive_1796306787955.jpg', daysAgo(15)
    );

    const insertApp = db.prepare('INSERT INTO volunteer_applications (id, activity_id, user_id, motivation, status, hours_logged, reviewed_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    insertApp.run('vapp-1', 'act-3', 'user-citizen-1', 'Happy to help keep Besant Nagar promenade clean!', 'completed', 3.5, 'user-org-1', daysAgo(12));
    insertApp.run('vapp-2', 'act-1', 'user-community-1', 'Experienced with native sapling care.', 'approved', 0, 'user-org-1', daysAgo(2));
    insertApp.run('vapp-3', 'act-1', 'user-citizen-2', 'Would love to join with two friends from my street.', 'pending', 0, null, daysAgo(1));

    // 14. Accessibility Barriers & Navigation Graph (Adyar / Mylapore pedestrian corridor)
    const insertBar = db.prepare(`
      INSERT INTO accessibility_barriers (id, reporter_id, title, barrier_type, severity, locality, latitude, longitude, description, status, verified_by, last_verified_at, is_demo, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    insertBar.run('bar-1', 'user-citizen-1', 'Broken Curb Ramp & Paver Stack at Luz Corner', 'Broken Ramp', 'High', 'Mylapore', 13.0339, 80.2676, 'Unverified citizen report: Curb ramp lip damaged (>6cm step) and unused pavers blocking tactile tiles.', 'verified', 'user-officer-access', daysAgo(1), daysAgo(4));
    insertBar.run('bar-2', 'user-community-1', 'Parked Two-Wheelers Blocking Adyar LB Rd Footpath', 'Blocked Footpath', 'Medium', 'Adyar', 13.0069, 80.2572, 'Narrowed pedestrian walkway (<75cm clearance) near commercial shops.', 'reported', null, null, daysAgo(2));
    insertBar.run('bar-3', 'user-citizen-2', 'Missing Audio Crossing & Faded Zebra Stripes at Panagal Park', 'Unsafe Crossing', 'High', 'T. Nagar', 13.0418, 80.2341, 'Pedestrian crossing signal unresponsive; unsafe for visually impaired & elderly pedestrians.', 'verified', 'user-officer-traffic', daysAgo(1), daysAgo(3));
    insertBar.run('bar-4', 'user-citizen-1', 'Uneven Dug-up Sidewalk near Anna Nagar 2nd Ave', 'Damaged Pathway', 'Medium', 'Anna Nagar', 13.0848, 80.2108, 'Backfilled trench remains uneven; caution advised for wheelchair and walker users.', 'reported', null, null, daysAgo(2));

    const insertNode = db.prepare('INSERT INTO navigation_nodes (id, code, name, locality, latitude, longitude, node_type) VALUES (?, ?, ?, ?, ?, ?, ?)');
    insertNode.run('node-a', 'N-ADY-1', 'Adyar Telephone Exchange Junction', 'Adyar', 13.0052, 80.2554, 'transit_hub');
    insertNode.run('node-b', 'N-ADY-2', 'LB Road Bus Depot Corner', 'Adyar', 13.0069, 80.2572, 'bus_stop');
    insertNode.run('node-c', 'N-ADY-3', 'Gandhi Nagar 1st Main Quiet Walkway', 'Adyar', 13.0046, 80.2586, 'residential_path');
    insertNode.run('node-d', 'N-ADY-4', 'Indira Nagar MRTS Ramp Entrance', 'Adyar', 13.0061, 80.2602, 'station');
    insertNode.run('node-e', 'N-ADY-5', 'Besant Avenue Shaded Sidewalk', 'Adyar', 13.0024, 80.2625, 'pedestrian_crossing');
    insertNode.run('node-f', 'N-MYL-1', 'Luz Church Road Bus Stop', 'Mylapore', 13.0339, 80.2676, 'bus_stop');
    insertNode.run('node-g', 'N-MYL-2', 'PS Sivaswami Salai Accessible Path', 'Mylapore', 13.0352, 80.2660, 'pedestrian_crossing');
    insertNode.run('node-h', 'N-MYL-3', 'Kapaleeshwarar Tank North Promenade', 'Mylapore', 13.0342, 80.2696, 'landmark');

    const insertEdge = db.prepare('INSERT INTO navigation_edges (id, from_node_id, to_node_id, distance_m, accessibility_status, barrier_id, surface_note, last_verified_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    // Adyar graph: Direct path N-ADY-1 -> N-ADY-2 -> N-ADY-4 has blocked/caution barrier (bar-2); Alternate path N-ADY-1 -> N-ADY-3 -> N-ADY-4 is accessible!
    insertEdge.run('edge-1', 'node-a', 'node-b', 260, 'blocked', 'bar-2', 'Footpath obstructed by parked vehicles; steep curb reported', daysAgo(2));
    insertEdge.run('edge-2', 'node-b', 'node-d', 340, 'caution', 'bar-2', 'Narrow kerb near bus bay', daysAgo(2));
    insertEdge.run('edge-3', 'node-a', 'node-c', 320, 'accessible', null, 'Wide paved residential footpath with flush ramps (Community checked)', daysAgo(1));
    insertEdge.run('edge-4', 'node-c', 'node-d', 240, 'accessible', null, 'Level concrete sidewalk with tactile warning blocks', daysAgo(1));
    insertEdge.run('edge-5', 'node-c', 'node-e', 410, 'accessible', null, 'Tree-lined wide walkway with low curb height', daysAgo(3));
    insertEdge.run('edge-6', 'node-d', 'node-e', 380, 'accessible', null, 'Recently resurfaced corner sidewalk', daysAgo(5));
    // Mylapore graph: Direct N-MYL-1 -> N-MYL-3 blocked by bar-1; detour via N-MYL-2 is accessible!
    insertEdge.run('edge-7', 'node-f', 'node-h', 230, 'blocked', 'bar-1', 'Broken wheelchair ramp and paver stack reported (bar-1)', daysAgo(1));
    insertEdge.run('edge-8', 'node-f', 'node-g', 210, 'caution', 'bar-1', 'Approach from west side clear; avoid corner curb', daysAgo(1));
    insertEdge.run('edge-9', 'node-g', 'node-h', 390, 'accessible', null, 'Community-verified flat sidewalk with continuous curb cuts', daysAgo(1));

    // 15. Traffic Reports
    const insertTraffic = db.prepare(`
      INSERT INTO traffic_reports (id, complaint_id, reporter_id, report_type, locality, intersection_name, latitude, longitude, severity, description, time_of_day, data_source, status, is_demo, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    insertTraffic.run('trf-1', 'cmp-1006', 'user-community-1', 'Damaged Traffic Signal', 'T. Nagar', 'Panagal Park / North Usman Rd', 13.0418, 80.2341, 'Critical', 'Pedestrian crossing button unresponsive; turning buses conflict with pedestrians.', 'Evening Peak (5-8 PM)', 'Citizen Report', 'Active', daysAgo(3));
    insertTraffic.run('trf-2', 'cmp-1001', 'user-citizen-1', 'Road Obstruction', 'Adyar', 'LB Road & Sardar Patel Junction', 13.0067, 80.2565, 'High', 'Waterlogged pothole reducing 2-lane approach to 1 effective lane.', 'Morning Peak (8-11 AM)', 'Citizen Report', 'Active', daysAgo(9));
    insertTraffic.run('trf-3', null, 'user-citizen-2', 'Recurring Congestion', 'Velachery', 'Vijaya Nagar Bus Stand Junction', 12.9794, 80.2215, 'High', 'Daily 25-minute bottleneck due to unorganized auto-rickshaw staging near bus bay.', 'Evening Peak (5-8 PM)', 'Citizen Report', 'Active', daysAgo(4));
    insertTraffic.run('trf-4', null, 'user-community-1', 'Unsafe Pedestrian Crossing', 'Anna Nagar', 'Roundtana 2nd Avenue Crossing', 13.0846, 80.2179, 'High', 'Faded zebra stripes and high turning speeds near school zone.', 'Morning Peak (8-11 AM)', 'Citizen Report', 'Active', daysAgo(6));
    insertTraffic.run('trf-5', null, 'user-citizen-1', 'Recurring Congestion', 'Guindy', 'Kathipara Cloverleaf Merge', 13.0065, 80.2055, 'Medium', 'Evening queue spillover reported by commuters on Tuesdays-Fridays.', 'Evening Peak (5-8 PM)', 'Citizen Report', 'Active', daysAgo(5));

    // 16. Predictive Snapshots (honest, explainable)
    const insertPred = db.prepare(`
      INSERT INTO predictive_snapshots (id, locality, category, risk_level, predicted_volume_delta, confidence, recurrence_count, avg_resolution_hours, rationale, limitations, generated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertPred.run('pred-1', 'Adyar', 'Roads and Infrastructure', 'High', '+28% estimated over next 30 days', 0.84, 4, 148.5, '4 recurring pothole/manhole reports clustered near LB Road & Canal Bank Rd combined with seasonal shower vulnerability.', 'Projection derived from prototype demo history; does not reflect live municipal telemetry.', now);
    insertPred.run('pred-2', 'T. Nagar', 'Traffic Management', 'Elevated', '+22% estimated peak-hour reports', 0.79, 3, 96.0, 'High pedestrian density around Panagal Park retail zone with unresolved signal complaints.', 'Citizen-reported volume indicator only; not connected to live city traffic sensors.', now);
    insertPred.run('pred-3', 'Anna Nagar', 'Water Supply', 'Moderate', '+15% estimated feeder-line tickets', 0.75, 2, 112.0, 'Repeated valve pressure complaints along 2nd Avenue residential blocks.', 'Small sample size in demo dataset; treat as directional planning guidance.', now);
    insertPred.run('pred-4', 'Mylapore', 'Accessibility', 'Elevated', '+18% barrier reports expected', 0.81, 3, 120.0, 'Ongoing sidewalk work near Luz Corner increasing temporary ramp & tactile path disruptions.', 'Depends on volunteer and citizen reporting cadence.', now);

    // 17. Initial Notifications
    const insertNotif = db.prepare('INSERT INTO notifications (id, user_id, type, title, message, link_tab, reference_id, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)');
    insertNotif.run('n-1', 'user-citizen-1', 'resolution_verification', 'Verify Water Supply Fix (CS-2026-1003)', 'Eng. Priya Raman uploaded resolution evidence for Anna Nagar 2nd Ave valve leak. Please inspect and verify or reopen.', 'complaints', 'cmp-1003', daysAgo(0, 4));
    insertNotif.run('n-2', 'user-citizen-1', 'status_change', 'Roads Team Started Work on CS-2026-1001', 'Status updated to In Progress for Adyar Bus Depot pothole.', 'complaints', 'cmp-1001', daysAgo(1));
    insertNotif.run('n-3', 'user-admin-1', 'duplicate_review', 'Uncertain Duplicate Match Flagged', 'CS-2026-1009 (Adyar Signal bus shelter) has 76% similarity to CS-2026-1001 and awaits review.', 'admin', 'dup-2', daysAgo(1));
    insertNotif.run('n-4', 'user-officer-roads', 'reopened', 'Complaint Reopened by Citizen (CS-2026-1010)', 'Citizen reported temporary manhole barricade slipped on Canal Bank Rd.', 'officer', 'cmp-1010', daysAgo(0, 6));
  });

  tx();
}
