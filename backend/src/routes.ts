import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import {
  analyzeComplaintWithAI,
  analyzeEvidenceImage,
  runMultilingualAssistant,
  summarizeCommunityDiscussions,
} from './ai.ts';
import {
  type AuthedRequest,
  type AuthUser,
  createAuthMiddleware,
  hashPassword,
  requireAuth,
  requireRoles,
  signToken,
  validatePasswordStrength,
  verifyPassword,
} from './auth.ts';
import {db} from './db.ts';
import {buildProjectZipBuffer} from './zipBuilder.ts';

const UPLOAD_DIR = process.env.VERCEL
  ? path.join('/tmp', 'civicsaathi-uploads')
  : path.resolve(import.meta.dirname, '..', 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, {recursive: true});
}

const ALLOWED_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: {fileSize: 15 * 1024 * 1024},
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIMES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file format. Only JPEG, PNG, WebP, GIF, MP4, and WebM are permitted.'));
    }
  },
});

function createNotification(
  userId: string,
  type: string,
  title: string,
  message: string,
  linkTab = 'complaints',
  referenceId = ''
) {
  if (!userId) return;
  db.prepare(
    'INSERT INTO notifications (id, user_id, type, title, message, link_tab, reference_id, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)'
  ).run(`notif-${crypto.randomUUID().slice(0, 8)}`, userId, type, title, message, linkTab, referenceId, new Date().toISOString());
}

function getAuthUserById(id: string): AuthUser | undefined {
  return db
    .prepare(
      'SELECT id, email, full_name, role, department_id, organisation_id, locality, preferred_lang, is_demo FROM profiles WHERE id = ?'
    )
    .get(id) as AuthUser | undefined;
}

const LOCALITY_COORDS: Record<string, [number, number]> = {
  Adyar: [13.0067, 80.2565],
  'Anna Nagar': [13.085, 80.2101],
  'T. Nagar': [13.0418, 80.2341],
  Velachery: [12.9791, 80.2212],
  Mylapore: [13.0339, 80.2676],
  Guindy: [13.0065, 80.2055],
  Tambaram: [12.9249, 80.1],
};

function sanitizeUser(row: Record<string, unknown>) {
  const {password_hash: _pw, ...safe} = row;
  return safe;
}

export function createApiRouter() {
  const router = express.Router();
  router.use(createAuthMiddleware(getAuthUserById));

  // ==================== AUTH & DEMO ACCOUNTS ====================
  router.get('/demo-accounts', (_req, res) => {
    const accounts = db
      .prepare(
        `SELECT p.id, p.email, p.full_name, p.role, p.locality, p.preferred_lang, p.department_id, p.organisation_id,
                d.name as department_name, o.name as organisation_name
         FROM profiles p
         LEFT JOIN departments d ON p.department_id = d.id
         LEFT JOIN organisations o ON p.organisation_id = o.id
         WHERE p.is_demo = 1
         ORDER BY CASE p.role
           WHEN 'citizen' THEN 1
           WHEN 'community_member' THEN 2
           WHEN 'organisation' THEN 3
           WHEN 'department_officer' THEN 4
           WHEN 'admin' THEN 5
         END`
      )
      .all();
    res.json({accounts});
  });

  router.post('/auth/login', (req, res) => {
    const {email, password, expectedRole} = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      res.status(400).json({error: 'Email and password are required.'});
      return;
    }

    const user = db
      .prepare('SELECT * FROM profiles WHERE lower(email) = lower(?)')
      .get(email.trim()) as Record<string, unknown> | undefined;

    if (!user) {
      res.status(401).json({error: 'Invalid email or password.'});
      return;
    }

    const adminPasscode = process.env.ADMIN_PASSCODE?.trim();
    const isAdminOverride =
      user.role === 'admin' && adminPasscode && adminPasscode.length > 0 && password === adminPasscode;

    if (!isAdminOverride && !verifyPassword(password, String(user.password_hash))) {
      res.status(401).json({error: 'Invalid email or password.'});
      return;
    }

    if (expectedRole && user.role !== expectedRole) {
      res.status(403).json({
        error: `This account is registered under the "${String(user.role).replace('_', ' ')}" role. Please use the matching role tab.`,
      });
      return;
    }

    const token = signToken(String(user.id), user.role as AuthUser['role']);
    res.json({token, user: sanitizeUser(user)});
  });

  router.post('/auth/register', (req, res) => {
    const {email, password, fullName, phone, locality, ward, preferredLang, role, orgName, orgType, orgRegNo, orgDescription} =
      req.body ?? {};

    // Module 2 security rule: Public registration must never grant admin or department_officer privileges!
    const allowedPublicRoles = new Set(['citizen', 'community_member', 'organisation']);
    const requestedRole = typeof role === 'string' ? role : 'citizen';
    if (!allowedPublicRoles.has(requestedRole)) {
      res.status(403).json({
        error: 'Public registration cannot grant Administrator or Department Officer privileges.',
      });
      return;
    }

    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      res.status(400).json({error: 'Please enter a valid email address.'});
      return;
    }
    if (typeof fullName !== 'string' || fullName.trim().length < 2) {
      res.status(400).json({error: 'Full name is required.'});
      return;
    }
    const pwError = validatePasswordStrength(password);
    if (pwError) {
      res.status(400).json({error: pwError});
      return;
    }

    const existing = db.prepare('SELECT id FROM profiles WHERE lower(email) = lower(?)').get(email.trim());
    if (existing) {
      res.status(409).json({error: 'An account with this email already exists.'});
      return;
    }

    const userId = `usr-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    const safeLocality = typeof locality === 'string' && locality.trim() ? locality.trim() : 'Adyar';
    const safeLang = preferredLang === 'ta' ? 'ta' : 'en';
    const passHash = hashPassword(password);
    let orgId: string | null = null;

    const tx = db.transaction(() => {
      if (requestedRole === 'organisation') {
        orgId = `org-${crypto.randomUUID().slice(0, 8)}`;
        const allowedTypes = new Set(['NGO', 'RWA', 'College Club', 'Volunteer Group', 'Local Community Organisation']);
        const safeOrgType = allowedTypes.has(orgType) ? orgType : 'Local Community Organisation';
        db.prepare(
          `INSERT INTO profiles (id, email, full_name, phone, locality, ward, preferred_lang, role, department_id, organisation_id, password_hash, is_demo, is_verified, volunteer_hours, bio, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, null, ?, ?, 0, 1, 0, ?, ?)`
        ).run(
          userId,
          email.trim().toLowerCase(),
          fullName.trim(),
          typeof phone === 'string' ? phone.trim() : '',
          safeLocality,
          typeof ward === 'string' && ward.trim() ? ward.trim() : 'Ward 174',
          safeLang,
          requestedRole,
          orgId,
          passHash,
          typeof orgDescription === 'string' ? orgDescription.trim() : '',
          now
        );

        db.prepare(
          `INSERT INTO organisations (id, name, type, registration_no, locality, description, contact_email, verified_status, admin_notes, owner_user_id, is_demo, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 'Pending administrator verification', ?, 0, ?)`
        ).run(
          orgId,
          typeof orgName === 'string' && orgName.trim() ? orgName.trim() : fullName.trim(),
          safeOrgType,
          typeof orgRegNo === 'string' ? orgRegNo.trim() : '',
          safeLocality,
          typeof orgDescription === 'string' && orgDescription.trim()
            ? orgDescription.trim()
            : 'Registered community organisation on CivicSaathi AI prototype.',
          email.trim().toLowerCase(),
          userId,
          now
        );

        db.prepare('INSERT INTO organisation_members (id, organisation_id, user_id, role_in_org, joined_at) VALUES (?, ?, ?, ?, ?)').run(
          `om-${crypto.randomUUID().slice(0, 8)}`,
          orgId,
          userId,
          'coordinator',
          now
        );
      } else {
        db.prepare(
          `INSERT INTO profiles (id, email, full_name, phone, locality, ward, preferred_lang, role, department_id, organisation_id, password_hash, is_demo, is_verified, volunteer_hours, bio, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, null, null, ?, 0, 1, 0, '', ?)`
        ).run(
          userId,
          email.trim().toLowerCase(),
          fullName.trim(),
          typeof phone === 'string' ? phone.trim() : '',
          safeLocality,
          typeof ward === 'string' && ward.trim() ? ward.trim() : 'Ward 174',
          safeLang,
          requestedRole,
          passHash,
          now
        );
      }
    });

    tx();
    const created = db.prepare('SELECT * FROM profiles WHERE id = ?').get(userId) as Record<string, unknown>;
    const token = signToken(userId, requestedRole as AuthUser['role']);
    res.status(201).json({token, user: sanitizeUser(created)});
  });

  router.get('/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const profile = db
      .prepare(
        `SELECT p.*, d.name as department_name, d.name_ta as department_name_ta, o.name as organisation_name, o.verified_status as organisation_verified_status
         FROM profiles p
         LEFT JOIN departments d ON p.department_id = d.id
         LEFT JOIN organisations o ON p.organisation_id = o.id
         WHERE p.id = ?`
      )
      .get(req.user!.id) as Record<string, unknown> | undefined;

    const unreadRow = db
      .prepare('SELECT COUNT(*) as cnt FROM notifications WHERE user_id = ? AND is_read = 0')
      .get(req.user!.id) as {cnt: number};

    res.json({
      user: profile ? sanitizeUser(profile) : null,
      unreadNotifications: unreadRow.cnt,
    });
  });

  router.patch('/auth/profile', requireAuth, (req: AuthedRequest, res) => {
    const {fullName, phone, locality, preferredLang, bio} = req.body ?? {};
    db.prepare(
      `UPDATE profiles
       SET full_name = COALESCE(?, full_name),
           phone = COALESCE(?, phone),
           locality = COALESCE(?, locality),
           preferred_lang = COALESCE(?, preferred_lang),
           bio = COALESCE(?, bio)
       WHERE id = ?`
    ).run(
      typeof fullName === 'string' && fullName.trim() ? fullName.trim() : null,
      typeof phone === 'string' ? phone.trim() : null,
      typeof locality === 'string' && locality.trim() ? locality.trim() : null,
      preferredLang === 'ta' || preferredLang === 'en' ? preferredLang : null,
      typeof bio === 'string' ? bio.trim() : null,
      req.user!.id
    );
    const updated = db.prepare('SELECT * FROM profiles WHERE id = ?').get(req.user!.id) as Record<string, unknown>;
    res.json({user: sanitizeUser(updated)});
  });

  // ==================== DEPARTMENTS ====================
  router.get('/departments', (_req, res) => {
    const departments = db.prepare('SELECT * FROM departments ORDER BY name ASC').all();
    res.json({departments});
  });

  // ==================== COMPLAINTS & AI TRIAGE ====================
  router.post('/complaints/analyze', async (req, res) => {
    const {title, description, category, locality, latitude, longitude} = req.body ?? {};
    if (typeof title !== 'string' || typeof description !== 'string' || !title.trim() || !description.trim()) {
      res.status(400).json({error: 'Title and description are required for AI analysis.'});
      return;
    }

    const existing = db
      .prepare(
        'SELECT id, reference_id, title, description, category, locality, latitude, longitude, community_issue_id, created_at FROM complaints ORDER BY created_at DESC LIMIT 100'
      )
      .all() as Array<{
      id: string;
      reference_id: string;
      title: string;
      description: string;
      category: string;
      locality: string;
      latitude: number | null;
      longitude: number | null;
      community_issue_id: string | null;
      created_at: string;
    }>;

    const analysis = await analyzeComplaintWithAI(
      {
        title: title.trim(),
        description: description.trim(),
        category: typeof category === 'string' ? category : undefined,
        locality: typeof locality === 'string' && locality.trim() ? locality.trim() : 'Adyar',
        latitude: typeof latitude === 'number' ? latitude : null,
        longitude: typeof longitude === 'number' ? longitude : null,
      },
      existing
    );

    const dept = db.prepare('SELECT id, name, name_ta FROM departments WHERE id = ?').get(analysis.departmentId);
    res.json({analysis, recommendedDepartment: dept});
  });

  router.get('/complaints', (req: AuthedRequest, res) => {
    const {q, category, locality, status, urgency, mine, scope} = req.query;

    // Enforce Department Officer scope when requesting officer queue
    if (scope === 'department') {
      if (!req.user || req.user.role !== 'department_officer' || !req.user.department_id) {
        res.status(403).json({error: 'Department officer credentials required for department workspace.'});
        return;
      }
    }

    const where: string[] = [];
    const params: unknown[] = [];

    if (scope === 'department' && req.user?.department_id) {
      where.push('c.department_id = ?');
      params.push(req.user.department_id);
    }

    if (mine === 'true') {
      if (!req.user) {
        res.status(401).json({error: 'Sign in required to filter your complaints.'});
        return;
      }
      where.push('c.citizen_id = ?');
      params.push(req.user.id);
    }

    if (typeof category === 'string' && category && category !== 'All') {
      where.push('c.category = ?');
      params.push(category);
    }
    if (typeof locality === 'string' && locality && locality !== 'All') {
      where.push('c.locality = ?');
      params.push(locality);
    }
    if (typeof status === 'string' && status && status !== 'All') {
      where.push('c.status = ?');
      params.push(status);
    }
    if (typeof urgency === 'string' && urgency && urgency !== 'All') {
      where.push('c.urgency = ?');
      params.push(urgency);
    }
    if (typeof q === 'string' && q.trim()) {
      const like = `%${q.trim()}%`;
      where.push('(c.reference_id LIKE ? OR c.title LIKE ? OR c.description LIKE ? OR c.locality LIKE ? OR c.category LIKE ?)');
      params.push(like, like, like, like, like);
    }

    const sql = `
      SELECT c.*,
             d.name as department_name,
             d.name_ta as department_name_ta,
             sd.name as ai_suggested_department_name,
             p.full_name as citizen_name,
             o.full_name as assigned_officer_name,
             (SELECT COUNT(*) FROM complaint_confirmations cc WHERE cc.community_issue_id = c.community_issue_id) as community_support_count,
             (SELECT file_url FROM complaint_evidence ce WHERE ce.complaint_id = c.id ORDER BY ce.created_at ASC LIMIT 1) as primary_image_url
      FROM complaints c
      LEFT JOIN departments d ON c.department_id = d.id
      LEFT JOIN departments sd ON c.ai_suggested_department_id = sd.id
      LEFT JOIN profiles p ON c.citizen_id = p.id
      LEFT JOIN profiles o ON c.assigned_officer_id = o.id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY c.created_at DESC
    `;

    const complaints = db.prepare(sql).all(...params);
    res.json({complaints});
  });

  router.post('/complaints', requireAuth, async (req: AuthedRequest, res) => {
    const {
      title,
      description,
      category,
      locality,
      ward,
      latitude,
      longitude,
      originalLanguage,
      clientDraftId,
    } = req.body ?? {};

    if (typeof title !== 'string' || title.trim().length < 3) {
      res.status(400).json({error: 'Complaint title must be at least 3 characters.'});
      return;
    }
    if (typeof description !== 'string' || description.trim().length < 8) {
      res.status(400).json({error: 'Complaint description must be at least 8 characters.'});
      return;
    }

    // Idempotent check for offline Smart Sync (Module 8)
    if (typeof clientDraftId === 'string' && clientDraftId.trim()) {
      const existingByDraft = db
        .prepare('SELECT * FROM complaints WHERE client_draft_id = ?')
        .get(clientDraftId.trim()) as Record<string, unknown> | undefined;
      if (existingByDraft) {
        res.status(200).json({complaint: existingByDraft, deduplicated: true});
        return;
      }
    }

    const safeLocality = typeof locality === 'string' && locality.trim() ? locality.trim() : 'Adyar';
    const fallbackCoord = LOCALITY_COORDS[safeLocality] || [13.04, 80.24];
    const lat = typeof latitude === 'number' && !Number.isNaN(latitude) ? latitude : fallbackCoord[0] + (Math.random() - 0.5) * 0.008;
    const lng = typeof longitude === 'number' && !Number.isNaN(longitude) ? longitude : fallbackCoord[1] + (Math.random() - 0.5) * 0.008;

    const existingForDup = db
      .prepare(
        'SELECT id, reference_id, title, description, category, locality, latitude, longitude, community_issue_id, created_at FROM complaints ORDER BY created_at DESC LIMIT 100'
      )
      .all() as Array<{
      id: string;
      reference_id: string;
      title: string;
      description: string;
      category: string;
      locality: string;
      latitude: number | null;
      longitude: number | null;
      community_issue_id: string | null;
      created_at: string;
    }>;

    const analysis = await analyzeComplaintWithAI(
      {
        title: title.trim(),
        description: description.trim(),
        category: typeof category === 'string' ? category : undefined,
        locality: safeLocality,
        latitude: lat,
        longitude: lng,
      },
      existingForDup
    );

    const finalCategory = typeof category === 'string' && category.trim() && category !== 'Auto' ? category.trim() : analysis.category;
    const deptRow = db.prepare('SELECT id FROM departments WHERE name = ?').get(finalCategory) as {id: string} | undefined;
    const suggestedDeptId = deptRow?.id || analysis.departmentId;

    const complaintId = `cmp-${crypto.randomUUID().slice(0, 8)}`;
    const countRow = db.prepare('SELECT COUNT(*) as cnt FROM complaints').get() as {cnt: number};
    const referenceId = `CS-2026-${1001 + countRow.cnt}`;
    const now = new Date().toISOString();

    const topDuplicate = analysis.duplicateCandidates[0];
    let communityIssueId: string | null = null;

    const tx = db.transaction(() => {
      // If strong similarity (>= 0.80) and existing complaint already belongs to a Community Issue, group them cleanly while keeping records separate
      if (topDuplicate && topDuplicate.similarityScore >= 0.8) {
        if (topDuplicate.communityIssueId) {
          communityIssueId = topDuplicate.communityIssueId;
        } else {
          communityIssueId = `issue-${crypto.randomUUID().slice(0, 8)}`;
          db.prepare(
            `INSERT INTO community_issues (id, title, title_ta, category, locality, latitude, longitude, status, priority, affected_estimate, department_id, first_reported_at, ai_impact_summary, is_demo, created_at)
             VALUES (?, ?, '', ?, ?, ?, ?, 'Open', ?, '25-75 local residents', ?, ?, ?, 0, ?)`
          ).run(
            communityIssueId,
            `${safeLocality}: ${topDuplicate.title}`,
            finalCategory,
            safeLocality,
            lat,
            lng,
            analysis.urgency,
            suggestedDeptId,
            now,
            analysis.aiSummary,
            now
          );
          db.prepare('UPDATE complaints SET community_issue_id = ? WHERE id = ?').run(communityIssueId, topDuplicate.complaintId);
        }
      }

      db.prepare(
        `INSERT INTO complaints (
          id, reference_id, client_draft_id, citizen_id, title, description, original_language,
          category, locality, ward, latitude, longitude, status, urgency, safety_concern,
          department_id, assigned_officer_id, community_issue_id, ai_summary, ai_explanation,
          ai_confidence, ai_suggested_department_id, ai_suggested_groups, resolution_notes,
          citizen_feedback, citizen_rating, is_demo, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted', ?, ?, ?, null, ?, ?, ?, ?, ?, ?, '', '', null, 0, ?, ?)`
      ).run(
        complaintId,
        referenceId,
        typeof clientDraftId === 'string' && clientDraftId.trim() ? clientDraftId.trim() : null,
        req.user!.id,
        title.trim(),
        description.trim(),
        originalLanguage === 'ta' ? 'ta' : 'en',
        finalCategory,
        safeLocality,
        typeof ward === 'string' && ward.trim() ? ward.trim() : 'Ward 174',
        lat,
        lng,
        analysis.urgency,
        analysis.safetyConcern,
        suggestedDeptId,
        communityIssueId,
        analysis.aiSummary,
        analysis.aiExplanation,
        analysis.confidence,
        analysis.departmentId,
        JSON.stringify(analysis.suggestedGroups),
        now,
        now
      );

      db.prepare(
        `INSERT INTO complaint_history (id, complaint_id, status, actor_id, actor_role, actor_name, note, admin_only, created_at)
         VALUES (?, ?, 'Submitted', ?, ?, ?, ?, 0, ?)`
      ).run(
        `hist-${crypto.randomUUID().slice(0, 8)}`,
        complaintId,
        req.user!.id,
        req.user!.role,
        req.user!.full_name,
        `Complaint registered (${referenceId}). AI recommended ${finalCategory} (${Math.round(analysis.confidence * 100)}% confidence).`,
        now
      );

      for (const dup of analysis.duplicateCandidates) {
        const dupStatus = dup.similarityScore >= 0.8 ? 'confirmed' : 'suggested';
        db.prepare(
          `INSERT OR IGNORE INTO duplicate_complaint_links (id, primary_complaint_id, duplicate_complaint_id, community_issue_id, similarity_score, reason, status, reviewed_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, null, ?)`
        ).run(
          `dup-${crypto.randomUUID().slice(0, 8)}`,
          dup.complaintId,
          complaintId,
          communityIssueId || dup.communityIssueId,
          dup.similarityScore,
          dup.reason,
          dupStatus,
          now
        );
      }

      // Sync Traffic Intelligence & Accessibility Barriers automatically when relevant
      if (finalCategory === 'Traffic Management') {
        db.prepare(
          `INSERT INTO traffic_reports (id, complaint_id, reporter_id, report_type, locality, intersection_name, latitude, longitude, severity, description, time_of_day, data_source, status, is_demo, created_at)
           VALUES (?, ?, ?, 'Road Obstruction', ?, ?, ?, ?, ?, ?, 'Current Report', 'Citizen Report', 'Active', 0, ?)`
        ).run(
          `trf-${crypto.randomUUID().slice(0, 8)}`,
          complaintId,
          req.user!.id,
          safeLocality,
          title.trim().slice(0, 60),
          lat,
          lng,
          analysis.urgency,
          description.trim(),
          now
        );
      }

      if (finalCategory === 'Accessibility') {
        db.prepare(
          `INSERT INTO accessibility_barriers (id, reporter_id, title, barrier_type, severity, locality, latitude, longitude, description, status, is_demo, created_at)
           VALUES (?, ?, ?, 'Damaged Pathway', ?, ?, ?, ?, ?, 'reported', 0, ?)`
        ).run(
          `bar-${crypto.randomUUID().slice(0, 8)}`,
          req.user!.id,
          title.trim().slice(0, 80),
          analysis.urgency === 'Low' ? 'Low' : analysis.urgency === 'Medium' ? 'Medium' : 'High',
          safeLocality,
          lat,
          lng,
          `Unverified citizen report: ${description.trim()}`,
          now
        );
      }
    });

    tx();

    // Notify citizen & admins
    createNotification(
      req.user!.id,
      'complaint_submitted',
      `Complaint Registered (${referenceId})`,
      `Your complaint "${title.trim()}" was saved and routed to ${finalCategory} for review.`,
      'complaints',
      complaintId
    );

    const admins = db.prepare("SELECT id FROM profiles WHERE role = 'admin'").all() as Array<{id: string}>;
    for (const adm of admins) {
      createNotification(
        adm.id,
        'new_complaint',
        `New Complaint ${referenceId} (${safeLocality})`,
        `${finalCategory} · Urgency: ${analysis.urgency}${analysis.duplicateCandidates.length ? ' · Potential duplicate match detected' : ''}`,
        'admin',
        complaintId
      );
    }

    const created = db
      .prepare(
        `SELECT c.*, d.name as department_name, p.full_name as citizen_name
         FROM complaints c
         LEFT JOIN departments d ON c.department_id = d.id
         LEFT JOIN profiles p ON c.citizen_id = p.id
         WHERE c.id = ?`
      )
      .get(complaintId);

    res.status(201).json({
      complaint: created,
      aiAnalysis: analysis,
      deduplicated: false,
    });
  });

  router.get('/complaints/:id', (req: AuthedRequest, res) => {
    const complaint = db
      .prepare(
        `SELECT c.*,
                d.name as department_name,
                d.name_ta as department_name_ta,
                sd.name as ai_suggested_department_name,
                p.full_name as citizen_name,
                p.locality as citizen_locality,
                o.full_name as assigned_officer_name
         FROM complaints c
         LEFT JOIN departments d ON c.department_id = d.id
         LEFT JOIN departments sd ON c.ai_suggested_department_id = sd.id
         LEFT JOIN profiles p ON c.citizen_id = p.id
         LEFT JOIN profiles o ON c.assigned_officer_id = o.id
         WHERE c.id = ?`
      )
      .get(req.params.id) as Record<string, unknown> | undefined;

    if (!complaint) {
      res.status(404).json({error: 'Complaint not found.'});
      return;
    }

    const canSeeAdminNotes = req.user?.role === 'admin';
    const history = db
      .prepare(
        `SELECT * FROM complaint_history
         WHERE complaint_id = ? ${canSeeAdminNotes ? '' : 'AND admin_only = 0'}
         ORDER BY created_at ASC`
      )
      .all(req.params.id);

    const evidence = db
      .prepare('SELECT * FROM complaint_evidence WHERE complaint_id = ? ORDER BY created_at ASC')
      .all(req.params.id);

    const resolutionVerification = db
      .prepare('SELECT * FROM resolution_verifications WHERE complaint_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(req.params.id);

    const duplicates = db
      .prepare(
        `SELECT dl.*,
                p.reference_id as primary_ref, p.title as primary_title,
                dup.reference_id as duplicate_ref, dup.title as duplicate_title
         FROM duplicate_complaint_links dl
         JOIN complaints p ON dl.primary_complaint_id = p.id
         JOIN complaints dup ON dl.duplicate_complaint_id = dup.id
         WHERE dl.primary_complaint_id = ? OR dl.duplicate_complaint_id = ?`
      )
      .all(req.params.id, req.params.id);

    const communityIssue = complaint.community_issue_id
      ? db
          .prepare(
            `SELECT ci.*,
                    (SELECT COUNT(*) FROM complaint_confirmations cc WHERE cc.community_issue_id = ci.id) as support_count,
                    (SELECT COUNT(*) FROM complaints c2 WHERE c2.community_issue_id = ci.id) as related_complaint_count
             FROM community_issues ci WHERE ci.id = ?`
          )
          .get(String(complaint.community_issue_id))
      : null;

    res.json({
      complaint,
      history,
      evidence,
      resolutionVerification: resolutionVerification || null,
      duplicates,
      communityIssue,
    });
  });

  // Upload photo/video evidence (Citizen or Officer)
  router.post('/complaints/:id/evidence', requireAuth, upload.single('file'), async (req: AuthedRequest, res) => {
    const complaint = db.prepare('SELECT * FROM complaints WHERE id = ?').get(req.params.id) as
      | {id: string; citizen_id: string; department_id: string | null; description: string; reference_id: string}
      | undefined;

    if (!complaint) {
      res.status(404).json({error: 'Complaint not found.'});
      return;
    }

    if (!req.file) {
      res.status(400).json({error: 'No file uploaded.'});
      return;
    }

    const evidenceType =
      req.body?.evidenceType === 'resolution_proof'
        ? 'resolution_proof'
        : req.file.mimetype.startsWith('video/')
          ? 'citizen_video'
          : 'citizen_photo';

    if (
      evidenceType === 'resolution_proof' &&
      req.user!.role !== 'department_officer' &&
      req.user!.role !== 'admin'
    ) {
      res.status(403).json({error: 'Only department officers or administrators may upload resolution proof.'});
      return;
    }

    const resolvedFilePath = path.resolve(UPLOAD_DIR, req.file.filename);
    if (!resolvedFilePath.startsWith(UPLOAD_DIR + path.sep)) {
      res.status(400).json({error: 'Invalid file path.'});
      return;
    }

    const fileBytes = fs.readFileSync(resolvedFilePath);
    const fileHash = crypto.createHash('sha256').update(fileBytes).digest('hex');

    const duplicateMatch = db
      .prepare('SELECT id FROM complaint_evidence WHERE file_hash = ? AND complaint_id != ? LIMIT 1')
      .get(fileHash, complaint.id) as {id: string} | undefined;

    const aiScreen = await analyzeEvidenceImage({
      filePath: resolvedFilePath,
      mimeType: req.file.mimetype,
      fileSize: req.file.size,
      fileHash,
      description: complaint.description,
      duplicateMatchId: duplicateMatch?.id || null,
    });

    const evId = `ev-${crypto.randomUUID().slice(0, 8)}`;
    const fileUrl = `/uploads/${req.file.filename}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO complaint_evidence (
        id, complaint_id, uploader_id, evidence_type, file_url, file_hash, original_name,
        mime_type, file_size, ai_authenticity_label, ai_suspicion_indicators, ai_confidence,
        ai_explanation, duplicate_hash_match_id, admin_reviewed, admin_review_note, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, '', ?)`
    ).run(
      evId,
      complaint.id,
      req.user!.id,
      evidenceType,
      fileUrl,
      fileHash,
      req.file.originalname,
      req.file.mimetype,
      req.file.size,
      aiScreen.label,
      JSON.stringify(aiScreen.indicators),
      aiScreen.confidence,
      aiScreen.explanation,
      duplicateMatch?.id || null,
      now
    );

    if (aiScreen.label !== 'No obvious issue detected') {
      const admins = db.prepare("SELECT id FROM profiles WHERE role = 'admin'").all() as Array<{id: string}>;
      for (const adm of admins) {
        createNotification(
          adm.id,
          'evidence_review',
          `Evidence Flagged for Review (${complaint.reference_id})`,
          `AI marked uploaded evidence as "${aiScreen.label}". Complaint remains active pending human review.`,
          'admin',
          evId
        );
      }
    }

    const created = db.prepare('SELECT * FROM complaint_evidence WHERE id = ?').get(evId);
    res.status(201).json({evidence: created});
  });

  // Officer / Admin status update & department forwarding
  router.patch('/complaints/:id/status', requireRoles('department_officer', 'admin'), (req: AuthedRequest, res) => {
    const {status, note, forwardDepartmentId, adminOnly} = req.body ?? {};
    const complaint = db.prepare('SELECT * FROM complaints WHERE id = ?').get(req.params.id) as
      | {id: string; citizen_id: string; department_id: string | null; reference_id: string; status: string}
      | undefined;

    if (!complaint) {
      res.status(404).json({error: 'Complaint not found.'});
      return;
    }

    // Strict RBAC check: officer can only mutate complaints in their assigned department!
    if (req.user!.role === 'department_officer' && complaint.department_id !== req.user!.department_id) {
      res.status(403).json({error: 'Access denied: this complaint belongs to another department.'});
      return;
    }

    const allowedStatuses = new Set([
      'Submitted',
      'Under Review',
      'Acknowledged',
      'Assigned to Department',
      'In Progress',
      'Resolution Evidence Uploaded',
      'Citizen Verification',
      'Resolved',
      'Reopened',
    ]);

    const nextStatus = typeof status === 'string' && allowedStatuses.has(status) ? status : complaint.status;
    // Module 14: Never mark complaint as Resolved directly without citizen verification unless Admin override with explicit note
    if (nextStatus === 'Resolved' && req.user!.role === 'department_officer') {
      res.status(400).json({
        error: 'Officers must upload resolution proof to move a complaint to Citizen Verification; citizens confirm final Resolved status.',
      });
      return;
    }

    const now = new Date().toISOString();
    const newDeptId =
      typeof forwardDepartmentId === 'string' && forwardDepartmentId.trim()
        ? forwardDepartmentId.trim()
        : complaint.department_id;

    let assignedOfficerId: string | null | undefined = undefined;
    if (newDeptId && newDeptId !== complaint.department_id) {
      const deptOfficer = db
        .prepare("SELECT id FROM profiles WHERE role = 'department_officer' AND department_id = ? LIMIT 1")
        .get(newDeptId) as {id: string} | undefined;
      assignedOfficerId = deptOfficer?.id || null;
    } else if (req.user!.role === 'department_officer') {
      assignedOfficerId = req.user!.id;
    }

    const tx = db.transaction(() => {
      if (assignedOfficerId !== undefined) {
        db.prepare(
          'UPDATE complaints SET status = ?, department_id = ?, assigned_officer_id = ?, updated_at = ? WHERE id = ?'
        ).run(nextStatus, newDeptId, assignedOfficerId, now, complaint.id);
      } else {
        db.prepare('UPDATE complaints SET status = ?, department_id = ?, updated_at = ? WHERE id = ?').run(
          nextStatus,
          newDeptId,
          now,
          complaint.id
        );
      }

      const historyNote =
        typeof note === 'string' && note.trim()
          ? note.trim()
          : forwardDepartmentId
            ? `Forwarded complaint to ${newDeptId} department.`
            : `Status updated to ${nextStatus}.`;

      db.prepare(
        `INSERT INTO complaint_history (id, complaint_id, status, actor_id, actor_role, actor_name, note, admin_only, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `hist-${crypto.randomUUID().slice(0, 8)}`,
        complaint.id,
        nextStatus,
        req.user!.id,
        req.user!.role,
        req.user!.full_name,
        historyNote,
        adminOnly && req.user!.role === 'admin' ? 1 : 0,
        now
      );
    });

    tx();

    if (!adminOnly) {
      createNotification(
        complaint.citizen_id,
        'status_change',
        `Update on ${complaint.reference_id}: ${nextStatus}`,
        typeof note === 'string' && note.trim() ? note.trim() : `Your complaint status moved to ${nextStatus}.`,
        'complaints',
        complaint.id
      );
    }

    const updated = db.prepare('SELECT * FROM complaints WHERE id = ?').get(complaint.id);
    res.json({complaint: updated});
  });

  // Officer uploads resolution proof -> Citizen Verification
  router.post(
    '/complaints/:id/resolution-proof',
    requireRoles('department_officer', 'admin'),
    upload.single('file'),
    async (req: AuthedRequest, res) => {
      const complaint = db.prepare('SELECT * FROM complaints WHERE id = ?').get(req.params.id) as
        | {id: string; citizen_id: string; department_id: string | null; reference_id: string; description: string}
        | undefined;

      if (!complaint) {
        res.status(404).json({error: 'Complaint not found.'});
        return;
      }

      if (req.user!.role === 'department_officer' && complaint.department_id !== req.user!.department_id) {
        res.status(403).json({error: 'Access denied: complaint belongs to another department.'});
        return;
      }

      const officerNote =
        typeof req.body?.officerNote === 'string' && req.body.officerNote.trim()
          ? req.body.officerNote.trim()
          : 'Resolution work completed; evidence uploaded for citizen verification.';

      const now = new Date().toISOString();
      let evId: string | null = null;

      if (req.file) {
        const resolvedFilePath = path.resolve(UPLOAD_DIR, req.file.filename);
        const fileBytes = fs.readFileSync(resolvedFilePath);
        const fileHash = crypto.createHash('sha256').update(fileBytes).digest('hex');
        const aiScreen = await analyzeEvidenceImage({
          filePath: resolvedFilePath,
          mimeType: req.file.mimetype,
          fileSize: req.file.size,
          fileHash,
          description: `${complaint.description} | Officer note: ${officerNote}`,
          duplicateMatchId: null,
        });

        evId = `ev-${crypto.randomUUID().slice(0, 8)}`;
        db.prepare(
          `INSERT INTO complaint_evidence (
            id, complaint_id, uploader_id, evidence_type, file_url, file_hash, original_name,
            mime_type, file_size, ai_authenticity_label, ai_suspicion_indicators, ai_confidence,
            ai_explanation, duplicate_hash_match_id, admin_reviewed, admin_review_note, created_at
          ) VALUES (?, ?, ?, 'resolution_proof', ?, ?, ?, ?, ?, ?, ?, ?, ?, null, 0, '', ?)`
        ).run(
          evId,
          complaint.id,
          req.user!.id,
          `/uploads/${req.file.filename}`,
          fileHash,
          req.file.originalname,
          req.file.mimetype,
          req.file.size,
          aiScreen.label,
          JSON.stringify(aiScreen.indicators),
          aiScreen.confidence,
          aiScreen.explanation,
          now
        );
      }

      const tx = db.transaction(() => {
        db.prepare(
          `UPDATE complaints
           SET status = 'Citizen Verification', resolution_notes = ?, assigned_officer_id = ?, updated_at = ?
           WHERE id = ?`
        ).run(officerNote, req.user!.id, now, complaint.id);

        db.prepare(
          `INSERT INTO complaint_history (id, complaint_id, status, actor_id, actor_role, actor_name, note, admin_only, created_at)
           VALUES (?, ?, 'Resolution Evidence Uploaded', ?, ?, ?, ?, 0, ?)`
        ).run(
          `hist-${crypto.randomUUID().slice(0, 8)}`,
          complaint.id,
          req.user!.id,
          req.user!.role,
          req.user!.full_name,
          officerNote,
          now
        );

        db.prepare(
          `INSERT INTO complaint_history (id, complaint_id, status, actor_id, actor_role, actor_name, note, admin_only, created_at)
           VALUES (?, ?, 'Citizen Verification', ?, ?, ?, ?, 0, ?)`
        ).run(
          `hist-${crypto.randomUUID().slice(0, 8)}`,
          complaint.id,
          req.user!.id,
          req.user!.role,
          req.user!.full_name,
          'Sent to citizen for proof-based verification.',
          now
        );

        db.prepare(
          `INSERT INTO resolution_verifications (id, complaint_id, officer_id, citizen_id, proof_evidence_id, officer_note, decision, citizen_comment, decided_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'pending', '', null, ?)`
        ).run(
          `rv-${crypto.randomUUID().slice(0, 8)}`,
          complaint.id,
          req.user!.id,
          complaint.citizen_id,
          evId,
          officerNote,
          now
        );
      });

      tx();

      createNotification(
        complaint.citizen_id,
        'resolution_verification',
        `Verify Resolution for ${complaint.reference_id}`,
        `${req.user!.full_name} uploaded resolution proof. Please review and confirm or reopen.`,
        'complaints',
        complaint.id
      );

      res.json({ok: true, status: 'Citizen Verification', evidenceId: evId});
    }
  );

  // Citizen verifies or rejects resolution (Module 14)
  router.post('/complaints/:id/verify-resolution', requireAuth, (req: AuthedRequest, res) => {
    const {decision, comment, rating} = req.body ?? {};
    const complaint = db.prepare('SELECT * FROM complaints WHERE id = ?').get(req.params.id) as
      | {id: string; citizen_id: string; assigned_officer_id: string | null; reference_id: string}
      | undefined;

    if (!complaint) {
      res.status(404).json({error: 'Complaint not found.'});
      return;
    }

    if (complaint.citizen_id !== req.user!.id && req.user!.role !== 'admin') {
      res.status(403).json({error: 'Only the reporting citizen can confirm or reject resolution.'});
      return;
    }

    if (decision !== 'verified' && decision !== 'rejected') {
      res.status(400).json({error: 'Decision must be "verified" or "rejected".'});
      return;
    }

    const nextStatus = decision === 'verified' ? 'Resolved' : 'Reopened';
    const now = new Date().toISOString();
    const safeComment = typeof comment === 'string' && comment.trim() ? comment.trim() : decision === 'verified' ? 'Verified by citizen.' : 'Issue persists; reopened by citizen.';
    const safeRating = typeof rating === 'number' && rating >= 1 && rating <= 5 ? Math.round(rating) : decision === 'verified' ? 5 : 2;

    const tx = db.transaction(() => {
      db.prepare('UPDATE complaints SET status = ?, citizen_feedback = ?, citizen_rating = ?, updated_at = ? WHERE id = ?').run(
        nextStatus,
        safeComment,
        safeRating,
        now,
        complaint.id
      );

      db.prepare(
        `UPDATE resolution_verifications
         SET decision = ?, citizen_comment = ?, decided_at = ?
         WHERE id = (SELECT id FROM resolution_verifications WHERE complaint_id = ? ORDER BY created_at DESC LIMIT 1)`
      ).run(decision, safeComment, now, complaint.id);

      db.prepare(
        `INSERT INTO complaint_history (id, complaint_id, status, actor_id, actor_role, actor_name, note, admin_only, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
      ).run(
        `hist-${crypto.randomUUID().slice(0, 8)}`,
        complaint.id,
        nextStatus,
        req.user!.id,
        req.user!.role,
        req.user!.full_name,
        decision === 'verified' ? `Citizen verified resolution (${safeRating}/5): ${safeComment}` : `Citizen rejected resolution and reopened complaint: ${safeComment}`,
        now
      );
    });

    tx();

    if (complaint.assigned_officer_id) {
      createNotification(
        complaint.assigned_officer_id,
        decision === 'verified' ? 'resolution_verified' : 'reopened',
        `${complaint.reference_id} ${decision === 'verified' ? 'Verified by Citizen' : 'Reopened by Citizen'}`,
        safeComment,
        'officer',
        complaint.id
      );
    }

    res.json({status: nextStatus});
  });

  // ==================== COMMUNITY INTELLIGENCE (MODULE 4) ====================
  router.get('/community/issues', (req: AuthedRequest, res) => {
    const userId = req.user?.id || '';
    const issues = db
      .prepare(
        `SELECT ci.*,
                d.name as department_name,
                (SELECT COUNT(*) FROM complaints c WHERE c.community_issue_id = ci.id) as related_complaint_count,
                (SELECT COUNT(*) FROM complaint_confirmations cc WHERE cc.community_issue_id = ci.id) as support_count,
                EXISTS(SELECT 1 FROM complaint_confirmations cc2 WHERE cc2.community_issue_id = ci.id AND cc2.user_id = ?) as user_supported
         FROM community_issues ci
         LEFT JOIN departments d ON ci.department_id = d.id
         ORDER BY support_count DESC, ci.created_at DESC`
      )
      .all(userId);
    res.json({issues});
  });

  router.post('/community/issues/:id/support', requireAuth, (req: AuthedRequest, res) => {
    const issue = db.prepare('SELECT id, title FROM community_issues WHERE id = ?').get(req.params.id) as
      | {id: string; title: string}
      | undefined;
    if (!issue) {
      res.status(404).json({error: 'Community issue not found.'});
      return;
    }

    const existing = db
      .prepare('SELECT id FROM complaint_confirmations WHERE community_issue_id = ? AND user_id = ?')
      .get(issue.id, req.user!.id);

    if (existing) {
      res.status(409).json({error: 'You have already confirmed that you are affected by this issue.'});
      return;
    }

    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
    db.prepare(
      'INSERT INTO complaint_confirmations (id, community_issue_id, complaint_id, user_id, note, created_at) VALUES (?, ?, null, ?, ?, ?)'
    ).run(`conf-${crypto.randomUUID().slice(0, 8)}`, issue.id, req.user!.id, note, new Date().toISOString());

    const cntRow = db
      .prepare('SELECT COUNT(*) as cnt FROM complaint_confirmations WHERE community_issue_id = ?')
      .get(issue.id) as {cnt: number};

    res.status(201).json({supportCount: cntRow.cnt, userSupported: true});
  });

  router.get('/community/groups', (req: AuthedRequest, res) => {
    const userId = req.user?.id || '';
    const groups = db
      .prepare(
        `SELECT cg.*,
                o.name as organisation_name,
                EXISTS(SELECT 1 FROM group_members gm WHERE gm.group_id = cg.id AND gm.user_id = ?) as is_member
         FROM community_groups cg
         LEFT JOIN organisations o ON cg.organisation_id = o.id
         ORDER BY cg.member_count DESC`
      )
      .all(userId);
    res.json({groups});
  });

  router.post('/community/groups', requireAuth, (req: AuthedRequest, res) => {
    const {name, category, locality, description} = req.body ?? {};
    if (typeof name !== 'string' || !name.trim() || typeof description !== 'string' || !description.trim()) {
      res.status(400).json({error: 'Group name and description are required.'});
      return;
    }
    const id = `grp-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO community_groups (id, name, name_ta, category, locality, description, organisation_id, creator_id, member_count, is_demo, created_at)
       VALUES (?, ?, '', ?, ?, ?, ?, ?, 1, 0, ?)`
    ).run(
      id,
      name.trim(),
      typeof category === 'string' && category.trim() ? category.trim() : 'Civic Action',
      typeof locality === 'string' && locality.trim() ? locality.trim() : req.user!.locality,
      description.trim(),
      req.user!.organisation_id,
      req.user!.id,
      now
    );
    db.prepare('INSERT INTO group_members (id, group_id, user_id, role, joined_at) VALUES (?, ?, ?, ?, ?)').run(
      `gm-${crypto.randomUUID().slice(0, 8)}`,
      id,
      req.user!.id,
      'lead',
      now
    );
    const group = db.prepare('SELECT * FROM community_groups WHERE id = ?').get(id);
    res.status(201).json({group});
  });

  router.post('/community/groups/:id/join', requireAuth, (req: AuthedRequest, res) => {
    const group = db.prepare('SELECT id FROM community_groups WHERE id = ?').get(req.params.id);
    if (!group) {
      res.status(404).json({error: 'Community group not found.'});
      return;
    }
    const exists = db
      .prepare('SELECT id FROM group_members WHERE group_id = ? AND user_id = ?')
      .get(req.params.id, req.user!.id);
    if (!exists) {
      db.prepare('INSERT INTO group_members (id, group_id, user_id, role, joined_at) VALUES (?, ?, ?, ?, ?)').run(
        `gm-${crypto.randomUUID().slice(0, 8)}`,
        req.params.id,
        req.user!.id,
        'member',
        new Date().toISOString()
      );
      db.prepare('UPDATE community_groups SET member_count = member_count + 1 WHERE id = ?').run(req.params.id);
    }
    res.json({joined: true});
  });

  router.get('/community/discussions', (_req, res) => {
    const discussions = db
      .prepare(
        `SELECT d.*, p.full_name as author_name, p.role as author_role, cg.name as group_name
         FROM discussions d
         JOIN profiles p ON d.author_id = p.id
         LEFT JOIN community_groups cg ON d.group_id = cg.id
         ORDER BY d.is_pinned DESC, d.created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const commentsStmt = db.prepare(
      `SELECT c.*, p.full_name as author_name, p.role as author_role
       FROM comments c
       JOIN profiles p ON c.author_id = p.id
       WHERE c.discussion_id = ?
       ORDER BY c.created_at ASC`
    );

    const enriched = discussions.map((d) => ({
      ...d,
      comments: commentsStmt.all(String(d.id)),
    }));
    res.json({discussions: enriched});
  });

  router.post('/community/discussions', requireAuth, (req: AuthedRequest, res) => {
    const {title, body, locality, category, communityIssueId, groupId, isAnnouncement} = req.body ?? {};
    if (typeof title !== 'string' || !title.trim() || typeof body !== 'string' || !body.trim()) {
      res.status(400).json({error: 'Discussion title and message are required.'});
      return;
    }
    const id = `disc-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const canAnnounce = req.user!.role === 'organisation' || req.user!.role === 'admin' ? (isAnnouncement ? 1 : 0) : 0;

    db.prepare(
      `INSERT INTO discussions (id, title, body, locality, category, community_issue_id, group_id, author_id, is_announcement, is_pinned, is_demo, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)`
    ).run(
      id,
      title.trim(),
      body.trim(),
      typeof locality === 'string' && locality.trim() ? locality.trim() : req.user!.locality,
      typeof category === 'string' && category.trim() ? category.trim() : 'General Civic',
      typeof communityIssueId === 'string' && communityIssueId ? communityIssueId : null,
      typeof groupId === 'string' && groupId ? groupId : null,
      req.user!.id,
      canAnnounce,
      now
    );

    const created = db
      .prepare('SELECT d.*, p.full_name as author_name, p.role as author_role FROM discussions d JOIN profiles p ON d.author_id = p.id WHERE d.id = ?')
      .get(id);
    res.status(201).json({discussion: {...(created as object), comments: []}});
  });

  router.post('/community/discussions/:id/comments', requireAuth, (req: AuthedRequest, res) => {
    const {body, parentCommentId} = req.body ?? {};
    if (typeof body !== 'string' || !body.trim()) {
      res.status(400).json({error: 'Comment text is required.'});
      return;
    }
    const id = `cmt-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO comments (id, discussion_id, parent_comment_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, req.params.id, typeof parentCommentId === 'string' ? parentCommentId : null, req.user!.id, body.trim(), now);
    const created = db
      .prepare('SELECT c.*, p.full_name as author_name, p.role as author_role FROM comments c JOIN profiles p ON c.author_id = p.id WHERE c.id = ?')
      .get(id);
    res.status(201).json({comment: created});
  });

  router.get('/community/polls', (req: AuthedRequest, res) => {
    const userId = req.user?.id || '';
    const polls = db.prepare('SELECT * FROM polls ORDER BY created_at DESC').all() as Array<Record<string, unknown>>;
    const optionsStmt = db.prepare('SELECT * FROM poll_options WHERE poll_id = ?');
    const voteStmt = db.prepare('SELECT option_id FROM votes WHERE poll_id = ? AND user_id = ?');

    const enriched = polls.map((p) => {
      const options = optionsStmt.all(String(p.id));
      const userVote = userId ? (voteStmt.get(String(p.id), userId) as {option_id: string} | undefined) : undefined;
      return {
        ...p,
        options,
        userVotedOptionId: userVote?.option_id || null,
      };
    });
    res.json({polls: enriched});
  });

  router.post('/community/polls/:id/vote', requireAuth, (req: AuthedRequest, res) => {
    const {optionId} = req.body ?? {};
    if (typeof optionId !== 'string' || !optionId) {
      res.status(400).json({error: 'Option ID is required.'});
      return;
    }

    const existing = db
      .prepare('SELECT id FROM votes WHERE poll_id = ? AND user_id = ?')
      .get(req.params.id, req.user!.id);
    if (existing) {
      res.status(409).json({error: 'You have already voted in this community poll.'});
      return;
    }

    const opt = db
      .prepare('SELECT id FROM poll_options WHERE id = ? AND poll_id = ?')
      .get(optionId, req.params.id);
    if (!opt) {
      res.status(404).json({error: 'Poll option not found.'});
      return;
    }

    const tx = db.transaction(() => {
      db.prepare('INSERT INTO votes (id, poll_id, option_id, user_id, created_at) VALUES (?, ?, ?, ?, ?)').run(
        `vt-${crypto.randomUUID().slice(0, 8)}`,
        req.params.id,
        optionId,
        req.user!.id,
        new Date().toISOString()
      );
      db.prepare('UPDATE poll_options SET vote_count = vote_count + 1 WHERE id = ?').run(optionId);
    });
    tx();

    const options = db.prepare('SELECT * FROM poll_options WHERE poll_id = ?').all(req.params.id);
    res.json({options, userVotedOptionId: optionId});
  });

  router.post('/community/ai-summary', async (req, res) => {
    const {locality, lang} = req.body ?? {};
    const filterLoc = typeof locality === 'string' && locality !== 'All' ? locality : '';
    const discussions = (
      filterLoc
        ? db.prepare('SELECT title, body, category FROM discussions WHERE locality = ? ORDER BY created_at DESC LIMIT 10').all(filterLoc)
        : db.prepare('SELECT title, body, category FROM discussions ORDER BY created_at DESC LIMIT 10').all()
    ) as Array<{title: string; body: string; category: string}>;

    const issues = (
      filterLoc
        ? db
            .prepare(
              `SELECT ci.title, ci.category, ci.priority,
                      (SELECT COUNT(*) FROM complaint_confirmations cc WHERE cc.community_issue_id = ci.id) as support_count
               FROM community_issues ci WHERE ci.locality = ?`
            )
            .all(filterLoc)
        : db
            .prepare(
              `SELECT ci.title, ci.category, ci.priority,
                      (SELECT COUNT(*) FROM complaint_confirmations cc WHERE cc.community_issue_id = ci.id) as support_count
               FROM community_issues ci`
            )
            .all()
    ) as Array<{title: string; category: string; priority: string; support_count: number}>;

    const intelligence = await summarizeCommunityDiscussions(filterLoc || 'Chennai Neighbourhoods', discussions, issues, lang === 'ta' ? 'ta' : 'en');
    res.json({intelligence});
  });

  router.post('/moderation/report', requireAuth, (req: AuthedRequest, res) => {
    const {targetType, targetId, reason} = req.body ?? {};
    if (typeof targetType !== 'string' || typeof targetId !== 'string' || typeof reason !== 'string' || !reason.trim()) {
      res.status(400).json({error: 'Target and reason are required to submit a moderation report.'});
      return;
    }
    const id = `mod-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(
      'INSERT INTO moderation_reports (id, reporter_id, target_type, target_id, reason, status, created_at) VALUES (?, ?, ?, ?, ?, \'open\', ?)'
    ).run(id, req.user!.id, targetType, targetId, reason.trim(), new Date().toISOString());
    res.status(201).json({reportId: id});
  });

  // ==================== TRAFFIC HOTSPOT INTELLIGENCE (MODULE 6) ====================
  router.get('/traffic/hotspots', (_req, res) => {
    const reports = db
      .prepare(
        `SELECT tr.*, p.full_name as reporter_name, c.reference_id as complaint_ref
         FROM traffic_reports tr
         LEFT JOIN profiles p ON tr.reporter_id = p.id
         LEFT JOIN complaints c ON tr.complaint_id = c.id
         ORDER BY tr.created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    // Group hotspots by intersection/locality
    const groupMap = new Map<
      string,
      {
        key: string;
        locality: string;
        intersection: string;
        latitude: number;
        longitude: number;
        reportCount: number;
        maxSeverity: string;
        types: string[];
        peakTimes: string[];
        priorityRecommendation: string;
      }
    >();

    const sevRank: Record<string, number> = {Low: 1, Medium: 2, High: 3, Critical: 4};

    for (const r of reports) {
      const loc = String(r.locality);
      const inter = String(r.intersection_name);
      const key = `${loc}::${inter}`;
      const existing = groupMap.get(key);
      if (!existing) {
        groupMap.set(key, {
          key,
          locality: loc,
          intersection: inter,
          latitude: Number(r.latitude),
          longitude: Number(r.longitude),
          reportCount: 1,
          maxSeverity: String(r.severity),
          types: [String(r.report_type)],
          peakTimes: [String(r.time_of_day)],
          priorityRecommendation:
            sevRank[String(r.severity)] >= 3 ? 'Immediate Junction Inspection' : 'Scheduled Traffic Patrol Review',
        });
      } else {
        existing.reportCount += 1;
        if (sevRank[String(r.severity)] > sevRank[existing.maxSeverity]) {
          existing.maxSeverity = String(r.severity);
        }
        if (!existing.types.includes(String(r.report_type))) existing.types.push(String(r.report_type));
        if (!existing.peakTimes.includes(String(r.time_of_day))) existing.peakTimes.push(String(r.time_of_day));
        existing.priorityRecommendation =
          existing.reportCount >= 2 || sevRank[existing.maxSeverity] >= 3
            ? 'High Priority Traffic Engineering Review'
            : 'Monitor Citizen Reports';
      }
    }

    const timeDistribution = db
      .prepare('SELECT time_of_day as label, COUNT(*) as count FROM traffic_reports GROUP BY time_of_day ORDER BY count DESC')
      .all();

    res.json({
      reports,
      hotspots: Array.from(groupMap.values()),
      timeDistribution,
      disclaimer:
        'Citizen-reported traffic intelligence only. CivicSaathi AI prototype is not connected to live government traffic CCTV or loop-sensor feeds.',
    });
  });

  router.post('/traffic/reports', requireAuth, (req: AuthedRequest, res) => {
    const {reportType, locality, intersectionName, latitude, longitude, severity, description, timeOfDay} = req.body ?? {};
    const allowedTypes = new Set([
      'Recurring Congestion',
      'Damaged Traffic Signal',
      'Unsafe Pedestrian Crossing',
      'Road Obstruction',
    ]);
    if (!allowedTypes.has(reportType) || typeof intersectionName !== 'string' || !intersectionName.trim()) {
      res.status(400).json({error: 'Valid report type and intersection name are required.'});
      return;
    }

    const safeLoc = typeof locality === 'string' && locality.trim() ? locality.trim() : 'Adyar';
    const baseCoord = LOCALITY_COORDS[safeLoc] || [13.04, 80.24];
    const id = `trf-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO traffic_reports (id, complaint_id, reporter_id, report_type, locality, intersection_name, latitude, longitude, severity, description, time_of_day, data_source, status, is_demo, created_at)
       VALUES (?, null, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Citizen Report', 'Active', 0, ?)`
    ).run(
      id,
      req.user!.id,
      reportType,
      safeLoc,
      intersectionName.trim(),
      typeof latitude === 'number' ? latitude : baseCoord[0] + (Math.random() - 0.5) * 0.004,
      typeof longitude === 'number' ? longitude : baseCoord[1] + (Math.random() - 0.5) * 0.004,
      ['Low', 'Medium', 'High', 'Critical'].includes(severity) ? severity : 'Medium',
      typeof description === 'string' ? description.trim() : '',
      typeof timeOfDay === 'string' && timeOfDay.trim() ? timeOfDay.trim() : 'Evening Peak (5-8 PM)',
      now
    );

    const created = db.prepare('SELECT * FROM traffic_reports WHERE id = ?').get(id);
    res.status(201).json({report: created});
  });

  // ==================== ACCESSIBILITY SAFE-ROUTE MAPPER (MODULE 7) ====================
  router.get('/accessibility/graph', (_req, res) => {
    const nodes = db.prepare('SELECT * FROM navigation_nodes ORDER BY locality, name').all();
    const edges = db
      .prepare(
        `SELECT ne.*,
                nf.name as from_name, nf.latitude as from_lat, nf.longitude as from_lng,
                nt.name as to_name, nt.latitude as to_lat, nt.longitude as to_lng,
                ab.title as barrier_title, ab.barrier_type, ab.status as barrier_status
         FROM navigation_edges ne
         JOIN navigation_nodes nf ON ne.from_node_id = nf.id
         JOIN navigation_nodes nt ON ne.to_node_id = nt.id
         LEFT JOIN accessibility_barriers ab ON ne.barrier_id = ab.id`
      )
      .all();

    const barriers = db
      .prepare(
        `SELECT ab.*, p.full_name as reporter_name
         FROM accessibility_barriers ab
         LEFT JOIN profiles p ON ab.reporter_id = p.id
         ORDER BY ab.created_at DESC`
      )
      .all();

    res.json({
      nodes,
      edges,
      barriers,
      disclaimer:
        'Community-reported accessibility conditions. Unverified labels indicate pending field confirmation. No route can be guaranteed 100% barrier-free.',
    });
  });

  router.get('/accessibility/route', (req, res) => {
    const {from, to, profile} = req.query;
    if (typeof from !== 'string' || typeof to !== 'string' || !from || !to) {
      res.status(400).json({error: 'Start and destination nodes are required.'});
      return;
    }

    const nodes = db.prepare('SELECT * FROM navigation_nodes').all() as Array<{
      id: string;
      name: string;
      locality: string;
      latitude: number;
      longitude: number;
    }>;
    const edges = db
      .prepare(
        `SELECT ne.*, ab.title as barrier_title, ab.status as barrier_status
         FROM navigation_edges ne
         LEFT JOIN accessibility_barriers ab ON ne.barrier_id = ab.id`
      )
      .all() as Array<{
      id: string;
      from_node_id: string;
      to_node_id: string;
      distance_m: number;
      accessibility_status: 'accessible' | 'caution' | 'blocked';
      barrier_id: string | null;
      barrier_title: string | null;
      surface_note: string;
      last_verified_at: string;
    }>;

    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    if (!nodeMap.has(from) || !nodeMap.has(to)) {
      res.status(404).json({error: 'Selected route nodes do not exist.'});
      return;
    }

    // Build undirected adjacency list with accessibility penalty weights
    const adj = new Map<string, Array<{to: string; edge: (typeof edges)[0]; cost: number}>>();
    for (const n of nodes) adj.set(n.id, []);

    for (const e of edges) {
      if (e.accessibility_status === 'blocked') continue; // Avoid blocked barriers completely!
      const penalty = e.accessibility_status === 'caution' ? (profile === 'wheelchair' ? 2500 : 1200) : 0;
      const cost = e.distance_m + penalty;
      adj.get(e.from_node_id)?.push({to: e.to_node_id, edge: e, cost});
      adj.get(e.to_node_id)?.push({to: e.from_node_id, edge: e, cost});
    }

    // Dijkstra shortest safe path
    const dist = new Map<string, number>();
    const prev = new Map<string, {nodeId: string; edge: (typeof edges)[0]} | null>();
    const unvisited = new Set<string>(nodes.map((n) => n.id));
    for (const n of nodes) {
      dist.set(n.id, Infinity);
      prev.set(n.id, null);
    }
    dist.set(from, 0);

    while (unvisited.size > 0) {
      let current: string | null = null;
      let best = Infinity;
      for (const id of unvisited) {
        const d = dist.get(id) ?? Infinity;
        if (d < best) {
          best = d;
          current = id;
        }
      }
      if (!current || best === Infinity || current === to) break;
      unvisited.delete(current);

      for (const neighbor of adj.get(current) || []) {
        if (!unvisited.has(neighbor.to)) continue;
        const alt = best + neighbor.cost;
        if (alt < (dist.get(neighbor.to) ?? Infinity)) {
          dist.set(neighbor.to, alt);
          prev.set(neighbor.to, {nodeId: current, edge: neighbor.edge});
        }
      }
    }

    if ((dist.get(to) ?? Infinity) === Infinity) {
      res.json({
        found: false,
        message: 'No barrier-free connected path found between these two nodes in the current prototype graph.',
        segments: [],
        pathNodes: [],
      });
      return;
    }

    const pathNodes: typeof nodes = [];
    const segments: typeof edges = [];
    let cur: string | null = to;
    while (cur) {
      const n = nodeMap.get(cur);
      if (n) pathNodes.unshift(n);
      const p = prev.get(cur);
      if (p) {
        segments.unshift(p.edge);
        cur = p.nodeId;
      } else {
        cur = null;
      }
    }

    const totalDistanceM = segments.reduce((acc, s) => acc + s.distance_m, 0);
    const hasCaution = segments.some((s) => s.accessibility_status === 'caution');

    res.json({
      found: true,
      totalDistanceM,
      hasCaution,
      pathNodes,
      segments,
      disclaimer:
        'Suggested route avoids reported blocked segments based on community & officer logs. Unverified segments may have temporary obstacles — exercise caution.',
    });
  });

  router.post('/accessibility/barriers', requireAuth, (req: AuthedRequest, res) => {
    const {title, barrierType, severity, locality, latitude, longitude, description, edgeId} = req.body ?? {};
    const allowedTypes = new Set([
      'Broken Ramp',
      'Blocked Footpath',
      'Damaged Pathway',
      'Unsafe Crossing',
      'Missing Facility',
      'Obstructed Walkway',
    ]);
    if (!allowedTypes.has(barrierType) || typeof title !== 'string' || !title.trim()) {
      res.status(400).json({error: 'Barrier title and valid barrier type are required.'});
      return;
    }

    const safeLoc = typeof locality === 'string' && locality.trim() ? locality.trim() : 'Adyar';
    const baseCoord = LOCALITY_COORDS[safeLoc] || [13.0067, 80.2565];
    const id = `bar-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO accessibility_barriers (id, reporter_id, title, barrier_type, severity, locality, latitude, longitude, description, status, is_demo, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'reported', 0, ?)`
      ).run(
        id,
        req.user!.id,
        title.trim(),
        barrierType,
        ['Low', 'Medium', 'High'].includes(severity) ? severity : 'Medium',
        safeLoc,
        typeof latitude === 'number' ? latitude : baseCoord[0] + (Math.random() - 0.5) * 0.004,
        typeof longitude === 'number' ? longitude : baseCoord[1] + (Math.random() - 0.5) * 0.004,
        typeof description === 'string' ? description.trim() : '',
        now
      );

      if (typeof edgeId === 'string' && edgeId) {
        const edgeStatus = severity === 'High' ? 'blocked' : 'caution';
        db.prepare(
          'UPDATE navigation_edges SET accessibility_status = ?, barrier_id = ?, surface_note = ?, last_verified_at = ? WHERE id = ?'
        ).run(edgeStatus, id, `Reported barrier: ${title.trim()} (Unverified)`, now, edgeId);
      }
    });

    tx();
    const created = db.prepare('SELECT * FROM accessibility_barriers WHERE id = ?').get(id);
    res.status(201).json({barrier: created});
  });

  router.patch('/accessibility/barriers/:id', requireRoles('department_officer', 'admin'), (req: AuthedRequest, res) => {
    const {status} = req.body ?? {};
    if (!['reported', 'verified', 'cleared'].includes(status)) {
      res.status(400).json({error: 'Status must be reported, verified, or cleared.'});
      return;
    }
    const now = new Date().toISOString();
    const tx = db.transaction(() => {
      db.prepare('UPDATE accessibility_barriers SET status = ?, verified_by = ?, last_verified_at = ? WHERE id = ?').run(
        status,
        req.user!.id,
        now,
        req.params.id
      );
      if (status === 'cleared') {
        db.prepare(
          "UPDATE navigation_edges SET accessibility_status = 'accessible', barrier_id = null, surface_note = 'Barrier cleared and verified', last_verified_at = ? WHERE barrier_id = ?"
        ).run(now, req.params.id);
      }
    });
    tx();
    res.json({ok: true});
  });

  // ==================== PREDICTIVE CIVIC ANALYTICS (MODULE 5) ====================
  router.get('/analytics/predictive', (_req, res) => {
    const categoryStats = db
      .prepare(
        `SELECT category,
                COUNT(*) as total,
                SUM(CASE WHEN status IN ('Resolved') THEN 1 ELSE 0 END) as resolved_count,
                SUM(CASE WHEN urgency IN ('High','Critical') THEN 1 ELSE 0 END) as high_urgency_count
         FROM complaints
         GROUP BY category
         ORDER BY total DESC`
      )
      .all() as Array<{category: string; total: number; resolved_count: number; high_urgency_count: number}>;

    const localityStats = db
      .prepare(
        `SELECT locality,
                COUNT(*) as total,
                AVG(latitude) as avg_lat,
                AVG(longitude) as avg_lng,
                SUM(CASE WHEN status = 'Reopened' THEN 1 ELSE 0 END) as reopened_count,
                SUM(CASE WHEN status != 'Resolved' THEN 1 ELSE 0 END) as active_count
         FROM complaints
         GROUP BY locality
         ORDER BY total DESC`
      )
      .all() as Array<{
      locality: string;
      total: number;
      avg_lat: number;
      avg_lng: number;
      reopened_count: number;
      active_count: number;
    }>;

    const monthlyTrends = db
      .prepare(
        `SELECT strftime('%Y-%m', created_at) as month,
                COUNT(*) as complaints,
                SUM(CASE WHEN status = 'Resolved' THEN 1 ELSE 0 END) as resolved
         FROM complaints
         GROUP BY month
         ORDER BY month ASC`
      )
      .all();

    // Compute live predictive hotspots from actual DB distributions + fallback snapshot rules
    const liveHotspots = localityStats.map((loc) => {
      const topCatRow = db
        .prepare('SELECT category, COUNT(*) as c FROM complaints WHERE locality = ? GROUP BY category ORDER BY c DESC LIMIT 1')
        .get(loc.locality) as {category: string; c: number} | undefined;
      const topCategory = topCatRow?.category || 'Roads and Infrastructure';
      const riskScore = loc.active_count * 1.4 + loc.reopened_count * 2.2;
      const riskLevel = riskScore >= 4.5 ? 'High' : riskScore >= 2.5 ? 'Elevated' : 'Moderate';
      const confidence = Number(Math.min(0.91, 0.62 + loc.total * 0.05).toFixed(2));
      return {
        locality: loc.locality,
        topCategory,
        latitude: loc.avg_lat || LOCALITY_COORDS[loc.locality]?.[0] || 13.04,
        longitude: loc.avg_lng || LOCALITY_COORDS[loc.locality]?.[1] || 80.24,
        supportingComplaints: loc.total,
        activeOpen: loc.active_count,
        reopenedCount: loc.reopened_count,
        riskLevel,
        predictedDelta: riskLevel === 'High' ? '+25% to +35% projected volume' : '+12% to +20% projected volume',
        confidence,
        rationale: `${loc.total} historical complaints (${loc.active_count} active, ${loc.reopened_count} reopened), concentrated in ${topCategory}.`,
        limitations:
          'Statistical trend projection from historical prototype database records — not a confirmed future event or live sensor forecast.',
      };
    });

    const snapshots = db.prepare('SELECT * FROM predictive_snapshots ORDER BY confidence DESC').all();

    res.json({
      categoryStats,
      localityStats,
      monthlyTrends,
      liveHotspots,
      snapshots,
      engineLabel: process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
        ? 'Hybrid Statistical + Gemini Analytics'
        : 'Rule-Based Statistical Fallback Engine',
    });
  });

  // ==================== ORGANISATIONS & VOLUNTEERING (MODULES 10 & 11) ====================
  router.get('/organisations', (_req, res) => {
    const organisations = db
      .prepare(
        `SELECT o.*,
                (SELECT COUNT(*) FROM volunteer_activities va WHERE va.organisation_id = o.id) as activity_count,
                (SELECT COUNT(*) FROM community_groups cg WHERE cg.organisation_id = o.id) as group_count
         FROM organisations o
         ORDER BY CASE o.verified_status WHEN 'verified' THEN 1 WHEN 'pending' THEN 2 ELSE 3 END, o.created_at DESC`
      )
      .all();
    res.json({organisations});
  });

  router.get('/volunteers/activities', (req: AuthedRequest, res) => {
    const userId = req.user?.id || '';
    const activities = db
      .prepare(
        `SELECT va.*,
                o.name as organisation_name,
                o.verified_status as organisation_verified,
                (SELECT COUNT(*) FROM volunteer_applications vapp WHERE vapp.activity_id = va.id AND vapp.status IN ('approved','completed')) as approved_count,
                (SELECT COUNT(*) FROM volunteer_applications vapp WHERE vapp.activity_id = va.id) as total_applicants,
                (SELECT status FROM volunteer_applications vapp WHERE vapp.activity_id = va.id AND vapp.user_id = ?) as my_application_status
         FROM volunteer_activities va
         JOIN organisations o ON va.organisation_id = o.id
         ORDER BY va.activity_date DESC`
      )
      .all(userId);
    res.json({activities});
  });

  router.post('/organisations/activities', requireRoles('organisation', 'admin'), (req: AuthedRequest, res) => {
    const {
      title,
      description,
      category,
      activityDate,
      location,
      locality,
      capacity,
      registrationDeadline,
      safetyInstructions,
      organisationId,
    } = req.body ?? {};

    if (typeof title !== 'string' || !title.trim() || typeof description !== 'string' || !description.trim()) {
      res.status(400).json({error: 'Activity title and description are required.'});
      return;
    }

    // Module 10 safety rule: Never assign volunteers to hazardous infrastructure work or emergency response
    const combined = `${title} ${description}`.toLowerCase();
    if (/live wire|high voltage|manhole entry|sewer entry|demolition|riot|emergency rescue|excavation/.test(combined)) {
      res.status(400).json({
        error: 'Safety policy: Volunteers cannot be assigned to hazardous infrastructure repairs, electrical work, or emergency response.',
      });
      return;
    }

    const orgId = req.user!.role === 'admin' && typeof organisationId === 'string' ? organisationId : req.user!.organisation_id;
    if (!orgId) {
      res.status(400).json({error: 'No organisation profile linked to this account.'});
      return;
    }

    const id = `act-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO volunteer_activities (
        id, organisation_id, title, description, category, activity_date, location, locality,
        capacity, registration_deadline, safety_instructions, status, completion_evidence_url, is_demo, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', '', 0, ?)`
    ).run(
      id,
      orgId,
      title.trim(),
      description.trim(),
      typeof category === 'string' && category.trim() ? category.trim() : 'Civic Awareness',
      typeof activityDate === 'string' && activityDate ? activityDate : new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 16),
      typeof location === 'string' && location.trim() ? location.trim() : 'Local Neighbourhood Park',
      typeof locality === 'string' && locality.trim() ? locality.trim() : req.user!.locality,
      typeof capacity === 'number' && capacity > 0 ? Math.min(200, capacity) : 25,
      typeof registrationDeadline === 'string' && registrationDeadline ? registrationDeadline : new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 16),
      typeof safetyInstructions === 'string' && safetyInstructions.trim()
        ? safetyInstructions.trim()
        : 'Daylight pedestrian-safe activity only. Follow coordinator instructions and wear closed footwear.',
      now
    );

    const created = db.prepare('SELECT * FROM volunteer_activities WHERE id = ?').get(id);
    res.status(201).json({activity: created});
  });

  router.patch('/organisations/activities/:id', requireRoles('organisation', 'admin'), upload.single('evidence'), (req: AuthedRequest, res) => {
    const act = db.prepare('SELECT * FROM volunteer_activities WHERE id = ?').get(req.params.id) as
      | {id: string; organisation_id: string}
      | undefined;
    if (!act) {
      res.status(404).json({error: 'Activity not found.'});
      return;
    }
    if (req.user!.role === 'organisation' && act.organisation_id !== req.user!.organisation_id) {
      res.status(403).json({error: 'You may only manage activities for your own organisation.'});
      return;
    }

    const nextStatus = ['open', 'ongoing', 'completed', 'cancelled'].includes(req.body?.status) ? req.body.status : null;
    const evidenceUrl = req.file ? `/uploads/${req.file.filename}` : null;

    db.prepare(
      `UPDATE volunteer_activities
       SET status = COALESCE(?, status),
           completion_evidence_url = COALESCE(?, completion_evidence_url)
       WHERE id = ?`
    ).run(nextStatus, evidenceUrl, act.id);

    const updated = db.prepare('SELECT * FROM volunteer_activities WHERE id = ?').get(act.id);
    res.json({activity: updated});
  });

  router.post('/volunteers/activities/:id/apply', requireAuth, (req: AuthedRequest, res) => {
    const activity = db.prepare('SELECT * FROM volunteer_activities WHERE id = ?').get(req.params.id) as
      | {id: string; title: string; organisation_id: string; status: string}
      | undefined;
    if (!activity) {
      res.status(404).json({error: 'Volunteer activity not found.'});
      return;
    }
    if (activity.status !== 'open') {
      res.status(400).json({error: 'Registrations are closed for this activity.'});
      return;
    }

    const existing = db
      .prepare('SELECT id FROM volunteer_applications WHERE activity_id = ? AND user_id = ?')
      .get(activity.id, req.user!.id);
    if (existing) {
      res.status(409).json({error: 'You have already applied for this activity.'});
      return;
    }

    const id = `vapp-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(
      'INSERT INTO volunteer_applications (id, activity_id, user_id, motivation, status, hours_logged, created_at) VALUES (?, ?, ?, ?, \'pending\', 0, ?)'
    ).run(id, activity.id, req.user!.id, typeof req.body?.motivation === 'string' ? req.body.motivation.trim() : '', new Date().toISOString());

    const orgOwner = db.prepare('SELECT owner_user_id FROM organisations WHERE id = ?').get(activity.organisation_id) as
      | {owner_user_id: string}
      | undefined;
    if (orgOwner?.owner_user_id) {
      createNotification(
        orgOwner.owner_user_id,
        'volunteer_application',
        'New Volunteer Application',
        `${req.user!.full_name} applied for "${activity.title}".`,
        'organisation',
        id
      );
    }

    res.status(201).json({applicationId: id, status: 'pending'});
  });

  router.get('/volunteers/applications', requireAuth, (req: AuthedRequest, res) => {
    let applications: unknown[] = [];
    if (req.user!.role === 'organisation' && req.user!.organisation_id) {
      applications = db
        .prepare(
          `SELECT vapp.*, va.title as activity_title, va.activity_date, p.full_name as volunteer_name, p.locality as volunteer_locality, p.email as volunteer_email
           FROM volunteer_applications vapp
           JOIN volunteer_activities va ON vapp.activity_id = va.id
           JOIN profiles p ON vapp.user_id = p.id
           WHERE va.organisation_id = ?
           ORDER BY vapp.created_at DESC`
        )
        .all(req.user!.organisation_id);
    } else if (req.user!.role === 'admin') {
      applications = db
        .prepare(
          `SELECT vapp.*, va.title as activity_title, va.activity_date, p.full_name as volunteer_name, p.locality as volunteer_locality
           FROM volunteer_applications vapp
           JOIN volunteer_activities va ON vapp.activity_id = va.id
           JOIN profiles p ON vapp.user_id = p.id
           ORDER BY vapp.created_at DESC`
        )
        .all();
    } else {
      applications = db
        .prepare(
          `SELECT vapp.*, va.title as activity_title, va.activity_date, va.location, o.name as organisation_name
           FROM volunteer_applications vapp
           JOIN volunteer_activities va ON vapp.activity_id = va.id
           JOIN organisations o ON va.organisation_id = o.id
           WHERE vapp.user_id = ?
           ORDER BY vapp.created_at DESC`
        )
        .all(req.user!.id);
    }

    const leaderboard = db
      .prepare(
        `SELECT id, full_name, locality, volunteer_hours
         FROM profiles
         WHERE volunteer_hours > 0
         ORDER BY volunteer_hours DESC
         LIMIT 8`
      )
      .all();

    res.json({applications, leaderboard});
  });

  router.patch('/volunteers/applications/:id', requireRoles('organisation', 'admin'), (req: AuthedRequest, res) => {
    const {status, hoursLogged} = req.body ?? {};
    if (!['approved', 'rejected', 'completed'].includes(status)) {
      res.status(400).json({error: 'Invalid volunteer application status.'});
      return;
    }

    const appRow = db
      .prepare(
        `SELECT vapp.*, va.organisation_id, va.title
         FROM volunteer_applications vapp
         JOIN volunteer_activities va ON vapp.activity_id = va.id
         WHERE vapp.id = ?`
      )
      .get(req.params.id) as {id: string; user_id: string; organisation_id: string; title: string; hours_logged: number} | undefined;

    if (!appRow) {
      res.status(404).json({error: 'Application not found.'});
      return;
    }
    if (req.user!.role === 'organisation' && appRow.organisation_id !== req.user!.organisation_id) {
      res.status(403).json({error: 'Cannot manage applications for another organisation.'});
      return;
    }

    const hours = status === 'completed' ? (typeof hoursLogged === 'number' && hoursLogged > 0 ? hoursLogged : 2.5) : appRow.hours_logged;
    const hoursDelta = status === 'completed' ? Math.max(0, hours - appRow.hours_logged) : 0;

    const tx = db.transaction(() => {
      db.prepare('UPDATE volunteer_applications SET status = ?, hours_logged = ?, reviewed_by = ? WHERE id = ?').run(
        status,
        hours,
        req.user!.id,
        appRow.id
      );
      if (hoursDelta > 0) {
        db.prepare('UPDATE profiles SET volunteer_hours = volunteer_hours + ? WHERE id = ?').run(hoursDelta, appRow.user_id);
      }
    });
    tx();

    createNotification(
      appRow.user_id,
      'volunteer_status',
      `Volunteer Application ${status.toUpperCase()}`,
      `Your application for "${appRow.title}" is now marked ${status}${hoursDelta > 0 ? ` (+${hoursDelta}h credited)` : ''}.`,
      'volunteers',
      appRow.id
    );

    res.json({ok: true, status, hoursLogged: hours});
  });

  // ==================== CENTRAL ADMIN WORKSPACE (MODULE 13) ====================
  router.get('/admin/overview', requireRoles('admin'), (_req, res) => {
    const kpis = db
      .prepare(
        `SELECT
          COUNT(*) as total_complaints,
          SUM(CASE WHEN status IN ('Submitted','Under Review','Acknowledged','Assigned to Department','In Progress','Resolution Evidence Uploaded','Citizen Verification') THEN 1 ELSE 0 END) as pending_complaints,
          SUM(CASE WHEN urgency IN ('High','Critical') AND status != 'Resolved' THEN 1 ELSE 0 END) as high_priority_complaints,
          SUM(CASE WHEN department_id IS NOT NULL AND status IN ('Assigned to Department','In Progress') THEN 1 ELSE 0 END) as assigned_complaints,
          SUM(CASE WHEN status = 'Resolved' THEN 1 ELSE 0 END) as resolved_complaints,
          SUM(CASE WHEN status = 'Reopened' THEN 1 ELSE 0 END) as reopened_complaints
         FROM complaints`
      )
      .get() as Record<string, number>;

    const counts = db
      .prepare(
        `SELECT
          (SELECT COUNT(*) FROM community_groups) as active_groups,
          (SELECT COUNT(*) FROM organisations) as registered_organisations,
          (SELECT COUNT(*) FROM volunteer_activities) as volunteer_activities`
      )
      .get() as Record<string, number>;

    const departmentPerformance = db
      .prepare(
        `SELECT d.id, d.name, d.sla_hours,
                COUNT(c.id) as total,
                SUM(CASE WHEN c.status = 'Resolved' THEN 1 ELSE 0 END) as resolved,
                SUM(CASE WHEN c.status = 'Reopened' THEN 1 ELSE 0 END) as reopened,
                SUM(CASE WHEN c.status IN ('Submitted','Under Review','Assigned to Department','In Progress') THEN 1 ELSE 0 END) as active
         FROM departments d
         LEFT JOIN complaints c ON c.department_id = d.id
         GROUP BY d.id
         ORDER BY total DESC`
      )
      .all();

    const duplicateQueue = db
      .prepare(
        `SELECT dl.*,
                p.reference_id as primary_ref, p.title as primary_title, p.locality as primary_locality,
                dup.reference_id as duplicate_ref, dup.title as duplicate_title, dup.locality as duplicate_locality
         FROM duplicate_complaint_links dl
         JOIN complaints p ON dl.primary_complaint_id = p.id
         JOIN complaints dup ON dl.duplicate_complaint_id = dup.id
         ORDER BY CASE dl.status WHEN 'suggested' THEN 1 ELSE 2 END, dl.created_at DESC`
      )
      .all();

    const evidenceQueue = db
      .prepare(
        `SELECT ce.*, c.reference_id, c.title as complaint_title
         FROM complaint_evidence ce
         JOIN complaints c ON ce.complaint_id = c.id
         ORDER BY CASE ce.ai_authenticity_label WHEN 'Potentially suspicious evidence' THEN 1 WHEN 'Needs further review' THEN 2 ELSE 3 END, ce.admin_reviewed ASC, ce.created_at DESC`
      )
      .all();

    const officers = db
      .prepare(
        `SELECT p.id, p.email, p.full_name, p.locality, p.department_id, p.is_demo, d.name as department_name
         FROM profiles p
         LEFT JOIN departments d ON p.department_id = d.id
         WHERE p.role = 'department_officer'
         ORDER BY p.created_at DESC`
      )
      .all();

    const moderationQueue = db
      .prepare(
        `SELECT mr.*, p.full_name as reporter_name
         FROM moderation_reports mr
         LEFT JOIN profiles p ON mr.reporter_id = p.id
         ORDER BY CASE mr.status WHEN 'open' THEN 1 ELSE 2 END, mr.created_at DESC`
      )
      .all();

    res.json({
      kpis: {...kpis, ...counts},
      departmentPerformance,
      duplicateQueue,
      evidenceQueue,
      officers,
      moderationQueue,
    });
  });

  router.post('/admin/duplicates/:id/review', requireRoles('admin'), (req: AuthedRequest, res) => {
    const {decision} = req.body ?? {};
    if (decision !== 'confirmed' && decision !== 'rejected') {
      res.status(400).json({error: 'Decision must be confirmed or rejected.'});
      return;
    }

    const link = db.prepare('SELECT * FROM duplicate_complaint_links WHERE id = ?').get(req.params.id) as
      | {id: string; primary_complaint_id: string; duplicate_complaint_id: string; community_issue_id: string | null}
      | undefined;

    if (!link) {
      res.status(404).json({error: 'Duplicate suggestion not found.'});
      return;
    }

    const now = new Date().toISOString();
    const tx = db.transaction(() => {
      db.prepare('UPDATE duplicate_complaint_links SET status = ?, reviewed_by = ? WHERE id = ?').run(
        decision,
        req.user!.id,
        link.id
      );

      if (decision === 'confirmed') {
        const primary = db
          .prepare('SELECT title, category, locality, latitude, longitude, urgency, department_id, community_issue_id FROM complaints WHERE id = ?')
          .get(link.primary_complaint_id) as Record<string, unknown>;

        let issueId = (primary.community_issue_id as string | null) || link.community_issue_id;
        if (!issueId) {
          issueId = `issue-${crypto.randomUUID().slice(0, 8)}`;
          db.prepare(
            `INSERT INTO community_issues (id, title, title_ta, category, locality, latitude, longitude, status, priority, affected_estimate, department_id, first_reported_at, ai_impact_summary, is_demo, created_at)
             VALUES (?, ?, '', ?, ?, ?, ?, 'Open', ?, '30-100 residents', ?, ?, 'Grouped by Central Administrator after duplicate review.', 0, ?)`
          ).run(
            issueId,
            `${String(primary.locality)}: ${String(primary.title)}`,
            primary.category,
            primary.locality,
            primary.latitude || 13.04,
            primary.longitude || 80.24,
            primary.urgency,
            primary.department_id,
            now,
            now
          );
        }
        db.prepare('UPDATE complaints SET community_issue_id = ? WHERE id IN (?, ?)').run(
          issueId,
          link.primary_complaint_id,
          link.duplicate_complaint_id
        );
      }
    });

    tx();
    res.json({ok: true, status: decision});
  });

  router.post('/admin/evidence/:id/review', requireRoles('admin'), (req: AuthedRequest, res) => {
    const {note, label} = req.body ?? {};
    const allowedLabels = ['No obvious issue detected', 'Needs further review', 'Potentially suspicious evidence'];
    const nextLabel = allowedLabels.includes(label) ? label : null;

    db.prepare(
      `UPDATE complaint_evidence
       SET admin_reviewed = 1,
           admin_review_note = ?,
           ai_authenticity_label = COALESCE(?, ai_authenticity_label)
       WHERE id = ?`
    ).run(typeof note === 'string' ? note.trim() : 'Reviewed by Central Administrator.', nextLabel, req.params.id);

    res.json({ok: true});
  });

  router.patch('/admin/organisations/:id/verify', requireRoles('admin'), (req: AuthedRequest, res) => {
    const {status, adminNotes} = req.body ?? {};
    if (!['verified', 'rejected', 'pending'].includes(status)) {
      res.status(400).json({error: 'Status must be verified, rejected, or pending.'});
      return;
    }
    const org = db.prepare('SELECT id, name, owner_user_id FROM organisations WHERE id = ?').get(req.params.id) as
      | {id: string; name: string; owner_user_id: string | null}
      | undefined;
    if (!org) {
      res.status(404).json({error: 'Organisation not found.'});
      return;
    }
    db.prepare('UPDATE organisations SET verified_status = ?, admin_notes = ? WHERE id = ?').run(
      status,
      typeof adminNotes === 'string' ? adminNotes.trim() : '',
      org.id
    );
    if (org.owner_user_id) {
      createNotification(
        org.owner_user_id,
        'org_verification',
        `Organisation Verification: ${status.toUpperCase()}`,
        `${org.name} status was updated to ${status} by Central Admin.`,
        'organisation',
        org.id
      );
    }
    res.json({ok: true});
  });

  router.post('/admin/officers', requireRoles('admin'), (req: AuthedRequest, res) => {
    const {email, fullName, departmentId, locality, password} = req.body ?? {};
    if (typeof email !== 'string' || typeof fullName !== 'string' || typeof departmentId !== 'string') {
      res.status(400).json({error: 'Email, full name, and department are required.'});
      return;
    }
    const pwErr = validatePasswordStrength(password);
    if (pwErr) {
      res.status(400).json({error: pwErr});
      return;
    }
    const exists = db.prepare('SELECT id FROM profiles WHERE lower(email) = lower(?)').get(email.trim());
    if (exists) {
      res.status(409).json({error: 'Email already registered.'});
      return;
    }
    const id = `usr-off-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO profiles (id, email, full_name, phone, locality, ward, preferred_lang, role, department_id, organisation_id, password_hash, is_demo, is_verified, volunteer_hours, bio, created_at)
         VALUES (?, ?, ?, '', ?, 'Zone HQ', 'en', 'department_officer', ?, null, ?, 0, 1, 0, 'Department Officer account provisioned by Central Admin', ?)`
      ).run(
        id,
        email.trim().toLowerCase(),
        fullName.trim(),
        typeof locality === 'string' && locality.trim() ? locality.trim() : 'Ripon Building Central',
        departmentId,
        hashPassword(password),
        now
      );
      db.prepare('INSERT INTO department_members (id, user_id, department_id, title, assigned_at) VALUES (?, ?, ?, ?, ?)').run(
        `dm-${crypto.randomUUID().slice(0, 8)}`,
        id,
        departmentId,
        'Department Officer',
        now
      );
    });
    tx();
    res.status(201).json({officerId: id});
  });

  router.patch('/admin/moderation/:id', requireRoles('admin'), (req: AuthedRequest, res) => {
    const {status, resolutionNote} = req.body ?? {};
    if (!['resolved', 'dismissed'].includes(status)) {
      res.status(400).json({error: 'Invalid moderation status.'});
      return;
    }
    db.prepare('UPDATE moderation_reports SET status = ?, moderator_id = ?, resolution_note = ? WHERE id = ?').run(
      status,
      req.user!.id,
      typeof resolutionNote === 'string' ? resolutionNote.trim() : '',
      req.params.id
    );
    res.json({ok: true});
  });

  router.get('/admin/export-csv', requireRoles('admin'), (_req, res) => {
    const rows = db
      .prepare(
        `SELECT c.reference_id, c.title, c.category, c.locality, c.status, c.urgency,
                d.name as department, c.created_at, c.updated_at, c.is_demo
         FROM complaints c
         LEFT JOIN departments d ON c.department_id = d.id
         ORDER BY c.created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const escapeCsv = (val: unknown) => {
      const s = String(val ?? '');
      if (/[,"\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
      return s;
    };

    const header = 'Reference ID,Title,Category,Locality,Status,Urgency,Department,Created At,Updated At,Demo Record';
    const lines = rows.map((r) =>
      [
        r.reference_id,
        r.title,
        r.category,
        r.locality,
        r.status,
        r.urgency,
        r.department || 'Unassigned',
        r.created_at,
        r.updated_at,
        r.is_demo ? 'DEMO' : 'USER',
      ]
        .map(escapeCsv)
        .join(',')
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="civicsaathi-analytics.csv"');
    res.send([header, ...lines].join('\n'));
  });

  // ==================== GLOBAL SEARCH & NOTIFICATIONS (MODULE 16) ====================
  router.get('/search', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q) {
      res.json({complaints: [], issues: [], organisations: [], activities: [], groups: []});
      return;
    }
    const like = `%${q}%`;
    const complaints = db
      .prepare(
        `SELECT id, reference_id, title, category, locality, status, urgency
         FROM complaints
         WHERE reference_id LIKE ? OR title LIKE ? OR category LIKE ? OR locality LIKE ?
         ORDER BY created_at DESC LIMIT 6`
      )
      .all(like, like, like, like);
    const issues = db
      .prepare(
        `SELECT id, title, category, locality, priority, status
         FROM community_issues
         WHERE title LIKE ? OR category LIKE ? OR locality LIKE ?
         LIMIT 5`
      )
      .all(like, like, like);
    const organisations = db
      .prepare(
        `SELECT id, name, type, locality, verified_status
         FROM organisations
         WHERE name LIKE ? OR locality LIKE ? OR type LIKE ?
         LIMIT 5`
      )
      .all(like, like, like);
    const activities = db
      .prepare(
        `SELECT id, title, locality, category, activity_date, status
         FROM volunteer_activities
         WHERE title LIKE ? OR locality LIKE ? OR category LIKE ?
         LIMIT 5`
      )
      .all(like, like, like);
    const groups = db
      .prepare(
        `SELECT id, name, locality, category, member_count
         FROM community_groups
         WHERE name LIKE ? OR locality LIKE ? OR category LIKE ?
         LIMIT 5`
      )
      .all(like, like, like);

    res.json({complaints, issues, organisations, activities, groups});
  });

  router.get('/notifications', requireAuth, (req: AuthedRequest, res) => {
    const notifications = db
      .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
      .all(req.user!.id);
    res.json({notifications});
  });

  router.patch('/notifications/:id/read', requireAuth, (req: AuthedRequest, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(req.params.id, req.user!.id);
    res.json({ok: true});
  });

  router.post('/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
    res.json({ok: true});
  });

  // ==================== AI MULTILINGUAL ASSISTANT (MODULE 15) ====================
  router.post('/ai/assistant', async (req, res) => {
    const {message, lang, mode, complaintContext} = req.body ?? {};
    if (typeof message !== 'string' || !message.trim()) {
      res.status(400).json({error: 'Please enter a question or complaint description.'});
      return;
    }
    const validMode = ['chat', 'draft_letter', 'explain_status', 'summarize_community'].includes(mode) ? mode : 'chat';
    const result = await runMultilingualAssistant({
      message: message.trim(),
      lang: lang === 'ta' ? 'ta' : 'en',
      mode: validMode,
      complaintContext: typeof complaintContext === 'string' ? complaintContext : undefined,
    });
    res.json(result);
  });

  // ==================== SOURCE CODE ZIP EXPORT ====================
  router.get('/source-code.zip', (_req, res) => {
    const zipBuffer = buildProjectZipBuffer();
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="civicsaathi-ai-source.zip"');
    res.setHeader('Content-Length', String(zipBuffer.length));
    res.send(zipBuffer);
  });

  return router;
}
