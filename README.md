# CivicSaathi AI

**Tagline:** Your Voice. Your Community. A Better City.  
**Problem Statement:** N-SG-12 – Smart Public Complaint Management

## Quick Start (Local Setup)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and optionally add your `GEMINI_API_KEY` (if omitted, the built-in rule-based fallback engine operates automatically):
   ```bash
   cp .env.example .env
   ```
3. Run the full-stack server (Express + Vite + SQLite on port 3000):
   ```bash
   npm run dev
   ```
4. Build for production:
   ```bash
   npm run build
   npm start
   ```

## Prototype Demo Accounts
All seeded demo accounts use password `CivicDemo@2026` (marked `[DEMO]` in the UI):
- **Citizen:** `ananya.citizen@civicsaathi.demo`
- **Community Member:** `meera.community@civicsaathi.demo`
- **Organisation:** `rwa.adyar@civicsaathi.demo`
- **Department Officers:** `officer.roads@civicsaathi.demo`, `officer.water@civicsaathi.demo`, `officer.traffic@civicsaathi.demo`, `officer.accessibility@civicsaathi.demo`
- **Central Admin:** `admin@civicsaathi.demo`
