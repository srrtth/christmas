# SANTA at ESHWARA Nilayam

A ₹0, iPhone-first Secret Santa Progressive Web App powered by **React + Vite + Tailwind CSS** on GitHub Pages and a headless **Google Apps Script** REST API backed by a private JSON file in Google Drive.

## Project Layout

```text
christmas/
├── backend/
│   ├── appsscript.json              # Scopes (Drive, Mail, ScriptApp) & V8 runtime
│   ├── santa_eshwara_db.seed.json   # Initial skeleton JSON to upload to Drive
│   ├── db.gs                        # DriveApp read/write wrapped in LockService
│   ├── auth.gs                      # Salted SHA-256 OTP/PIN/tokens & rate limiting
│   ├── derangement.gs               # Constrained Secret Santa solver (Fisher-Yates + MRV DFS)
│   ├── mailer.gs                    # Branded HTML OTP + idempotent Dec 22 trigger
│   └── main.gs                      # doPost(e) router, projection guards & admin API
├── frontend/
│   ├── index.html                   # iOS PWA meta tags & Google Fonts
│   ├── public/                      # manifest.json + generated PNG app icons
│   └── src/                         # API client, metadata, audio, storyCard, screens
├── tests/
│   └── backend.adversarial.test.js  # Adversarial Node test suite against actual .gs code
└── .github/workflows/deploy.yml     # GitHub Pages auto-deploy
```

## Quick Deployment Runbook

### 1. Backend (Google Apps Script)

1. Upload `backend/santa_eshwara_db.seed.json` to Google Drive and rename it `santa_eshwara_db.json`. Keep it **private (owner-only)** and copy its **File ID** from the Drive URL.
2. Push backend via `clasp`:
   ```bash
   npm install -g @google/clasp
   clasp login
   cd backend
   clasp create --type standalone --title "Santa-Eshwara-API"
   clasp push
   ```
3. Compute your Admin PIN SHA-256 hash (never commit the raw PIN):
   ```bash
   node -e "console.log(require('crypto').createHash('sha256').update('YOUR_ADMIN_PIN').digest('hex'))"
   ```
4. In Apps Script **Project Settings → Script Properties**, add:
   - `DRIVE_FILE_ID` = `<your_drive_file_id>`
   - `ADMIN_PIN_HASH` = `<sha256_hex_from_step_3>`
   - `APP_URL` = `https://srrtth.github.io/christmas`
5. Click **Deploy → New Deployment → Web App**:
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Copy the `https://script.google.com/macros/s/.../exec` URL.
6. Set a **Time-Driven Trigger** for `sendDec22LaunchEmails` on **Dec 22, 2026 at 00:05 IST**.

### 2. Frontend (GitHub Pages)

1. Add repository secret `VITE_API_URL` in GitHub **Settings → Secrets and variables → Actions** with your Apps Script `/exec` URL.
2. Enable **Settings → Pages → Source: GitHub Actions**.
3. Push to `main` — `.github/workflows/deploy.yml` builds and publishes `frontend/dist`.

For local development:
```bash
cd frontend
cp .env.example .env.local
# Edit .env.local with your deployed /exec URL
npm install
npm run dev
```

## Running Tests

```bash
node --test tests/backend.adversarial.test.js
```

## Host Console

Navigate to `#admin` (or tap the footer text **5 times**). The dashboard is intentionally spoiler-free (it hides `assignedToId` unless you explicitly download the full JSON backup).
