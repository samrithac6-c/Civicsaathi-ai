<div align="center">

<!-- Animated Wave Header -->
<img src="https://capsule-render.vercel.app/api?type=waving&color=0:0F2744,50:134E4A,100:0D9488&height=220&section=header&text=CivicSaathi%20AI&fontSize=52&fontColor=F8FAFC&fontAlignY=38&animation=fadeIn&desc=Smart%20Public%20Complaint%20Management%20%26%20Community%20Action%20Platform&descAlignY=60&descSize=16" width="100%" alt="CivicSaathi AI Banner" />

<!-- Animated Typing Tagline -->
<a href="https://github.com/samrithac6-c/Civicsaathi-ai">
  <img src="https://readme-typing-svg.demolab.com?font=Plus+Jakarta+Sans&weight=700&size=22&duration=2800&pause=900&color=0D9488&center=true&vCenter=true&multiline=false&width=760&height=48&lines=Your+Voice.+Your+Community.+A+Better+City.;AI-Powered+Civic+Triage+%E2%80%A2+Bilingual+(EN+%2F+%E0%AE%A4%E0%AE%AE%E0%AE%BF%E0%AE%B4%E0%AF%8D);Offline-First+PWA+%E2%80%A2+Accessibility+Safe-Route+Mapper;Problem+Statement+N-SG-12+%E2%80%A2+Full-Stack+Monorepo" alt="CivicSaathi AI Animated Tagline" />
</a>

<br />

<!-- Tech Stack Badges -->
<p>
  <img src="https://img.shields.io/badge/React-19.0-0F2744?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-7.0-0F2744?style=for-the-badge&logo=typescript&logoColor=3178C6" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-8.4-0F2744?style=for-the-badge&logo=vite&logoColor=646CFF" alt="Vite 8" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4.3-0F2744?style=for-the-badge&logo=tailwindcss&logoColor=06B6D4" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/Express-4.21-134E4A?style=for-the-badge&logo=express&logoColor=FFFFFF" alt="Express" />
  <img src="https://img.shields.io/badge/SQLite-WAL_Mode-134E4A?style=for-the-badge&logo=sqlite&logoColor=38BDF8" alt="SQLite" />
  <img src="https://img.shields.io/badge/Gemini_AI-Fallback_Ready-0D9488?style=for-the-badge&logo=googlegemini&logoColor=FFFFFF" alt="Gemini AI" />
  <img src="https://img.shields.io/badge/PWA-Offline_Sync-0D9488?style=for-the-badge&logo=pwa&logoColor=FFFFFF" alt="PWA" />
</p>

<p>
  <a href="#-quick-start">Quick Start</a> •
  <a href="#-core-platform-modules">Modules</a> •
  <a href="#%EF%B8%8F-system-architecture">Architecture</a> •
  <a href="#-project-structure">Folder Structure</a> •
  <a href="#-municipal-departments--sla-matrix">Departments</a> •
  <a href="#-api-reference">API Reference</a> •
  <a href="#-seeded-demo-accounts">Demo Accounts</a>
</p>

</div>

---

## 🌟 Overview

**CivicSaathi AI** (*Problem Statement `N-SG-12` — Smart Public Complaint Management*) is an AI-powered, offline-first civic grievance and neighbourhood action platform built with a decoupled **React + Vite PWA `frontend/`** and an **Express + SQLite + Gemini AI `backend/`**.

It bridges **citizens, community organisations (RWAs / NGOs / NSS clubs), municipal department officers, and central administrators** through transparent AI triage, proximity-based duplicate clustering, accessibility safe-route navigation, predictive hotspot intelligence, and proof-based citizen verification.

<div align="center">
  <img src="frontend/src/assets/images/hero_indian_neighbourhood_1796306783940.jpg" width="88%" alt="CivicSaathi AI Neighbourhood Hero" />
</div>

---

## ✨ Core Platform Modules

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🤖 AI Triage &amp; Evidence Verification</h3>
      <ul>
        <li><strong>Dual-Engine Classification:</strong> Uses <code>@google/genai</code> when <code>GEMINI_API_KEY</code> is configured, with an automatic deterministic rule-based fallback engine when omitted.</li>
        <li><strong>Explainable Routing:</strong> Outputs category, urgency, safety concern, confidence score, and suggested department + local groups.</li>
        <li><strong>Evidence Image Analysis:</strong> Inspects uploaded photos/videos (<code>multer</code>, 15 MB limit, SHA-256 deduplication) and supports proof-of-resolution verification.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>📍 Duplicate Grouping &amp; Community Hub</h3>
      <ul>
        <li><strong>Haversine Geo-Clustering:</strong> Links nearby reports into unified <code>community_issues</code> with estimated household impact.</li>
        <li><strong>Neighbourhood Intelligence:</strong> Discussions, pinned announcements, locality polls with live voting, and AI discussion summaries.</li>
        <li><strong>Organisations &amp; Volunteering:</strong> Verified RWAs, NGOs, and college clubs publish volunteer drives, approve applicants, and log volunteer hours.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>♿ Accessibility Safe-Route Mapper</h3>
      <ul>
        <li><strong>Dijkstra Safe Routing:</strong> Computes barrier-aware pedestrian paths across <code>navigation_nodes</code> &amp; <code>navigation_edges</code>.</li>
        <li><strong>Barrier Reporting:</strong> Citizens report broken ramps, blocked footpaths, unsafe crossings, and missing facilities for verification and clearance.</li>
        <li><strong>Interactive Leaflet Maps:</strong> Visualizes civic issues, traffic hotspots, and accessible corridors on OpenStreetMap tiles.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>📡 Offline-First PWA &amp; Bilingual UX</h3>
      <ul>
        <li><strong>IndexedDB Sync Queue:</strong> Powered by <code>idb</code> — complaints &amp; attachments drafted offline sync automatically once connectivity returns.</li>
        <li><strong>Installable PWA:</strong> Configured with <code>vite-plugin-pwa</code> &amp; Workbox caching for fonts and OSM map tiles.</li>
        <li><strong>English &amp; தமிழ் (Tamil):</strong> Full UI dictionary + AI Multilingual Assistant supporting English and Tamil queries.</li>
      </ul>
    </td>
  </tr>
</table>

<details>
<summary><b>📊 Additional Intelligence &amp; Governance Capabilities</b></summary>
<br />

- **Traffic Hotspot Intelligence:** Crowdsourced congestion reports, severity tracking, and peak-hour pattern insights.
- **Predictive Civic Analytics:** Live database distributions combined with hotspot forecasting rules across wards and categories.
- **Global Search &amp; Notifications:** Instant cross-entity search modal and real-time in-app notification bell (`unread` tracking &amp; mark-all-read).
- **One-Click Source Export:** Built-in `GET /api/source-code.zip` endpoint (`backend/src/zipBuilder.ts`) exporting the clean `frontend/` + `backend/` source archive.

</details>

---

## 🏗️ System Architecture

```mermaid
flowchart LR
    subgraph Client["🌐 Frontend Workspace (frontend/ • Port 5173)"]
        UI["React 19 + Tailwind CSS UI"]
        MAP["Leaflet Maps & Charts"]
        IDB["IndexedDB Offline Drafts (idb)"]
        SW["PWA Service Worker (Workbox)"]
    end

    subgraph Proxy["⚡ Vite Dev Proxy / Prod Static"]
        VP["/api & /uploads Proxy"]
    end

    subgraph Server["⚙️ Backend Workspace (backend/ • Port 4000)"]
        EXP["Express 4 REST API"]
        AUTH["Auth & Role Middleware"]
        AI["Gemini AI + Fallback Engine"]
        DIJ["Dijkstra Safe-Route Engine"]
        ZIP["Source ZIP Builder"]
    end

    subgraph Storage["💾 Persistence"]
        SQL["SQLite (WAL Mode) • backend/data/civicsaathi.db"]
        UPL["Media Uploads • backend/uploads/"]
    end

    UI --> MAP
    UI --> IDB
    UI --> SW
    UI --> VP
    VP --> EXP
    EXP --> AUTH
    EXP --> AI
    EXP --> DIJ
    EXP --> ZIP
    EXP --> SQL
    EXP --> UPL
```

### 🔄 Complaint Resolution Lifecycle

```mermaid
flowchart LR
    A["📝 Submitted<br/>(Online or Offline Sync)"] --> B["🤖 AI Triage<br/>(Category, Urgency, Geo-Cluster)"]
    B --> C["🏛️ Assigned to Department<br/>(SLA Timer Starts)"]
    C --> D["🔧 In Progress<br/>(Officer Field Work)"]
    D --> E["📸 Awaiting Verification<br/>(Officer Resolution Proof)"]
    E --> F{"👤 Citizen Verification"}
    F -- "Verified ✅" --> G["🎉 Resolved & Rated"]
    F -- "Reopened 🔁" --> D
```

---

## 📁 Project Structure

```text
civicsaathi-ai/
├── frontend/                         # Independent React + Vite + PWA client workspace
│   ├── public/                       # App icons & PWA manifest assets
│   ├── src/
│   │   ├── assets/images/            # Bundled & root-served civic illustrations
│   │   ├── components/               # 19 feature views (Dashboards, Maps, Assistant, Auth, etc.)
│   │   ├── i18n/translations.ts      # English & Tamil (தமிழ்) localization dictionary
│   │   ├── types/civic.ts            # Shared frontend TypeScript models
│   │   ├── utils/api.ts              # Fetch client with Bearer token & safe asset URL guard
│   │   ├── utils/offlineDb.ts        # IndexedDB offline draft queue & online status hook
│   │   ├── App.tsx                   # Role-aware shell, navigation & background sync
│   │   └── main.tsx                  # React root & PWA service worker registration
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   └── vite.config.ts                # Vite 8 + Tailwind v4 + PWA + /api & /uploads proxy
│
├── backend/                          # Independent Express + SQLite + AI API workspace
│   ├── src/
│   │   ├── ai.ts                     # Gemini AI + rule-based triage, image & chat engine
│   │   ├── auth.ts                   # Password hashing, signed tokens & RBAC middleware
│   │   ├── db.ts                     # SQLite WAL schema, indexes & demo data seeding
│   │   ├── routes.ts                 # All REST endpoints across 12 civic modules
│   │   └── zipBuilder.ts             # Zero-dependency project ZIP generator
│   ├── data/                         # Runtime SQLite DB (gitignored)
│   ├── uploads/                      # Uploaded media evidence (gitignored)
│   ├── server.ts                     # Express app entrypoint & production static serving
│   ├── package.json
│   └── tsconfig.json
│
├── .env.example                      # Environment variable template
├── .gitignore                        # Ignores node_modules, dist, dev-dist, data, uploads, .env*
├── metadata.json                     # App permissions & Gemini capability metadata
├── package.json                      # npm workspaces orchestrator (frontend + backend)
└── README.md
```

---

## 🏛️ Municipal Departments & SLA Matrix

| Code | Department | Tamil Name | SLA Target | Prototype Head Officer |
| :--- | :--- | :--- | :---: | :--- |
| `ROADS` | **Roads and Infrastructure** | சாலைகள் மற்றும் உள்கட்டமைப்பு | `72 hrs` | Er. Senthil Kumar `[DEMO]` |
| `WATER` | **Water Supply** | குடிநீர் விநியோகம் | `48 hrs` | Eng. Priya Raman `[DEMO]` |
| `ELEC` | **Electricity** | மின்சாரம் | `24 hrs` | Er. Karthikeyan V `[DEMO]` |
| `SANIT` | **Sanitation** | சுகாதாரம் மற்றும் தூய்மை | `24 hrs` | Dr. Kavitha S `[DEMO]` |
| `TRAFFIC` | **Traffic Management** | போக்குவரத்து மேலாண்மை | `36 hrs` | Insp. Vikram Raj `[DEMO]` |
| `SAFETY` | **Public Safety** | பொது பாதுகாப்பு | `12 hrs` | Mr. Rajeshwari N `[DEMO]` |
| `ACCESS` | **Accessibility** | அணுகல்தன்மை மற்றும் நடைபாதைகள் | `48 hrs` | Arjun Menon `[DEMO]` |

---

## 🚀 Quick Start

### 1️⃣ Prerequisites
- **Node.js** `20+` (tested on `v24.17.0`) and **npm**

### 2️⃣ Install Workspace Dependencies
Run from the repository root (`civicsaathi-ai/`):
```bash
npm install --legacy-peer-deps
```
*(Uses `--legacy-peer-deps` to cleanly satisfy `vite@8` optional `esbuild` peer ranges.)*

### 3️⃣ Configure Environment Variables *(Optional)*
Copy `.env.example` to `.env` (at the root or inside `backend/`):
```bash
cp .env.example .env
```
| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | *(optional)* | Enables live Gemini AI triage, evidence analysis & assistant; omits cleanly to use the built-in rule-based fallback engine |
| `PORT` | `4000` (backend) / `5173` (frontend) | Override default server ports |
| `VITE_API_URL` | `http://localhost:4000` | Target backend URL used by Vite's dev proxy |
| `ADMIN_PASSCODE` | *(optional)* | Optional server-side passcode override for Central Admin access |

### 4️⃣ Run Development Servers
Start `backend` and `frontend` in two terminals:

```bash
# Terminal 1 — Express API + SQLite (http://localhost:4000)
npm run dev:backend

# Terminal 2 — Vite + React + Tailwind PWA (http://localhost:5173)
npm run dev:frontend
```

> **Live Local Endpoints:**
> - **Frontend App:** `http://localhost:5173` *(proxies `/api` and `/uploads` automatically to the backend)*
> - **Backend API:** `http://localhost:4000`

### 5️⃣ TypeScript Checks & Production Build
```bash
# Run TypeScript checks across both workspaces
npm run lint

# Build production frontend bundle (frontend/dist)
npm run build

# Serve built frontend + API from Express
NODE_ENV=production npm start
```

---

## 🔌 API Reference

<details>
<summary><b>Click to expand all backend API modules under <code>/api</code></b></summary>
<br />

| Module | Endpoints & Capabilities |
| :--- | :--- |
| **Auth & Demo** | `GET /api/demo-accounts`, `GET /api/auth/me`, login/registration & token issuing |
| **Departments** | `GET /api/departments` — lists the 7 municipal departments & SLA targets |
| **Complaints & Triage** | `GET /api/complaints`, `GET /api/complaints/:id`, create/update/triage, media upload, citizen verification & reopen |
| **Community Intelligence** | `GET /api/community/issues`, `GET /api/community/groups`, `GET /api/community/discussions`, polls & AI summaries |
| **Traffic Hotspots** | Traffic hotspot listings, crowd reports, and severity breakdowns |
| **Accessibility Mapper** | Barrier reporting, verification, and Dijkstra safe-route computation |
| **Predictive Analytics** | Ward/category trends and hotspot forecasting |
| **Organisations & Volunteers** | NGO/RWA/Club onboarding, volunteer drives, applications, and hours logging |
| **Central Admin** | Department assignment, duplicate/evidence review, and platform oversight |
| **Search & Notifications** | Global search across complaints/issues/groups + user notification feed |
| **AI Assistant** | Bilingual (`en` / `ta`) civic guidance assistant |
| **Source Export** | `GET /api/source-code.zip` — streams a complete ZIP of the workspace |

</details>

---

## 🔐 Seeded Demo Accounts

All seeded prototype accounts share the password **`CivicDemo@2026`** (marked `[DEMO]` in the UI):

| Role | Email | Scope / Persona |
| :--- | :--- | :--- |
| **Citizen** | `ananya.citizen@civicsaathi.demo` | Adyar resident & accessibility advocate (`EN`) |
| **Citizen** | `karthik.citizen@civicsaathi.demo` | Anna Nagar East resident (`தமிழ்`) |
| **Community Member** | `meera.community@civicsaathi.demo` | Velachery Lake & Green Corridor coordinator |
| **Organisation (RWA)** | `rwa.adyar@civicsaathi.demo` | Adyar Residents Welfare Association |
| **Organisation (Club)** | `nss.annauniv@civicsaathi.demo` | Guindy College Civic NSS Club |
| **Dept. Officer (Roads)** | `officer.roads@civicsaathi.demo` | Roads & Infrastructure (`Zone 13`) |
| **Dept. Officer (Water)** | `officer.water@civicsaathi.demo` | Water Supply (`Zone 8`) |
| **Dept. Officer (Traffic)** | `officer.traffic@civicsaathi.demo` | Traffic Management (`Zone 10`) |
| **Dept. Officer (Access)** | `officer.accessibility@civicsaathi.demo` | Accessibility & Footpaths (`Zone 9`) |
| **Central Admin** | `admin@civicsaathi.demo` | Ripon Building Central Command (`HQ`) |

---

<div align="center">

<img src="frontend/src/assets/images/civicsaathi_emblem_1796306786545.jpg" width="84" alt="CivicSaathi AI Emblem" />

<br /><br />

**Built for Smarter, More Accessible, Community-Driven Cities.**

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:0D9488,50:134E4A,100:0F2744&height=110&section=footer" width="100%" alt="CivicSaathi AI Footer" />

</div>
