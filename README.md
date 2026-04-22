# CoLab.cs — Deploy to Vercel

A free, real-time collaborative study board for CS students. Monaco + KaTeX + Firebase RTDB, wrapped in a Vercel serverless project.

**Live features**
- Monaco editor with C++ / Python / Java syntax highlighting
- KaTeX-rendered math (`$O(N \log N)$`, `$O(N^2)$`)
- Editable problem statement synced live
- Mistake & Correction board (name + line # + fix)
- Presence avatars, typing indicator, shareable room links
- Falls back to single-user mock mode if Firebase isn't configured (great for screenshots)

---

## Project structure

```
colab-cs/
├── public/
│   ├── index.html     ← the app
│   ├── app.js         ← client logic (Firebase, Monaco, KaTeX, UI)
│   └── styles.css     ← design system
├── api/
│   └── config.js      ← serverless fn: exposes Firebase config from env vars
├── vercel.json        ← routing + security headers
├── package.json       ← project metadata + scripts
├── firebase.rules.json ← paste into Firebase console → RTDB → Rules
└── .env.example       ← template for local env vars
```

---

## Deployment (3 steps, ~5 minutes)

### Step 1 — Create your Firebase project

1. Go to https://console.firebase.google.com and click **Add project**.
2. Name it anything (e.g. `colab-cs`). Analytics is optional.
3. In the sidebar: **Build → Realtime Database → Create Database**.
   - Pick any region.
   - Choose **Start in test mode** (we'll lock it down in step 3).
4. Click the gear icon → **Project settings** → scroll to **Your apps** → click **`</>` (Web)** → register with any nickname.
5. Copy the seven values from the `firebaseConfig` object. You'll paste them into Vercel next.

### Step 2 — Deploy to Vercel

Pick **one** of the two paths below.

#### Option A — Deploy with the Vercel CLI (fastest)

```bash
# 1. Install CLI once
npm install -g vercel

# 2. From the project folder
cd colab-cs

# 3. Login + deploy (creates a preview)
vercel

# 4. Answer the prompts:
#    - Set up and deploy?         Y
#    - Which scope?               (pick your account)
#    - Link to existing project?  N
#    - Project name?              colab-cs   (or anything)
#    - In which directory is your code?   ./
#    - Override settings?         N

# 5. Add your Firebase env vars
vercel env add FIREBASE_API_KEY production
vercel env add FIREBASE_AUTH_DOMAIN production
vercel env add FIREBASE_DATABASE_URL production
vercel env add FIREBASE_PROJECT_ID production
vercel env add FIREBASE_STORAGE_BUCKET production
vercel env add FIREBASE_MESSAGING_SENDER_ID production
vercel env add FIREBASE_APP_ID production

# 6. Ship to production
vercel --prod
```

You'll get a URL like `https://colab-cs.vercel.app`.

#### Option B — Deploy via the Vercel dashboard (GitHub-based)

1. Push this folder to a GitHub repo.
2. Go to https://vercel.com/new and import the repo.
3. **Framework preset:** *Other* (Vercel auto-detects static + `api/`).
4. **Root directory:** leave as `./`.
5. Click **Environment Variables** and add all seven `FIREBASE_*` keys from Step 1. Apply to *Production*, *Preview*, and *Development*.
6. Click **Deploy**. Done.

### Step 3 — Lock down your database

By default, Firebase's test-mode rules expire in 30 days and are world-writable. Replace them:

1. Firebase console → **Realtime Database → Rules**.
2. Paste the contents of `firebase.rules.json` from this repo.
3. Click **Publish**.

These rules: allow anyone to read/write under `rooms/`, enforce maximum sizes, and reject malformed data. For gated access, enable **Firebase Authentication** (Anonymous is enough) and replace the `.read`/`.write` rules with `"auth != null"`.

---

## Local development

```bash
npm install -g vercel
cd colab-cs

# Copy the env template and fill in your values
cp .env.example .env.local
# edit .env.local...

# Run a local dev server with serverless functions
vercel dev
```

Opens at http://localhost:3000. The `/api/config` endpoint will pick up `.env.local` automatically.

> **Note:** If you don't want to use Vercel locally, you can just open `public/index.html` with any static file server (`python3 -m http.server`, `npx serve public`, VS Code Live Server). The app will run in mock mode without real-time sync until deployed.

---

## How the pieces fit together

```
┌─────────────────────────────────────────────────┐
│              User's Browser                     │
│                                                 │
│  ┌──────────────┐   ┌────────────┐              │
│  │ Monaco Editor│──▶│  app.js    │              │
│  └──────────────┘   │            │              │
│  ┌──────────────┐   │            │              │
│  │    KaTeX     │──▶│            │              │
│  └──────────────┘   └─────┬──────┘              │
│                           │                     │
│                 fetch('/api/config')            │
└───────────────────────────┼─────────────────────┘
                            │
                            ▼
            ┌──────────────────────────┐
            │    Vercel Edge           │
            │  ┌────────────────────┐  │
            │  │ /api/config.js     │  │ ← reads env vars
            │  └─────────┬──────────┘  │
            │  ┌─────────▼──────────┐  │
            │  │ public/*.html/css/js│◀─┼─ static CDN
            │  └────────────────────┘  │
            └──────────────────────────┘
                            │
                            ▼
            ┌──────────────────────────┐
            │  Firebase Realtime DB    │
            │                          │
            │  rooms/<id>/code/<lang>  │ ◀─▶ all users
            │  rooms/<id>/corrections  │
            │  rooms/<id>/problem      │
            │  rooms/<id>/presence     │
            └──────────────────────────┘
```

---

## Cost

- **Vercel Hobby tier:** free. 100 GB bandwidth, unlimited serverless invocations up to 100 GB-Hrs.
- **Firebase Spark plan:** free. 100 simultaneous connections, 1 GB storage, 10 GB/month download — plenty for a study group of dozens.

You should only hit a paywall if you're running a whole campus.

---

## Customization

| Want to... | Edit... |
|---|---|
| Change the starter problem | `public/index.html` → `#problemBody` |
| Change starter code | `public/app.js` → `STARTER_CODE` |
| Add more languages | `public/index.html` add a `.lang-tab` button + `STARTER_CODE.<lang>` |
| Change colors / typography | `public/styles.css` → `:root` variables |
| Adjust sync debounce | `public/app.js` → search `180` (ms) |

---

## Switching to Supabase

If you prefer Supabase over Firebase, replace the contents of `api/config.js` with Supabase credentials and swap the Firebase SDK block in `public/index.html` for `@supabase/supabase-js`. The UI layer stays identical. Supabase schema:

```sql
create table rooms (
  id text primary key,
  problem_html text,
  code_cpp text, code_python text, code_java text,
  updated_at timestamptz default now()
);
create table corrections (
  id bigserial primary key,
  room_id text references rooms(id) on delete cascade,
  name text, line int, wrong text, fix text,
  lang text, author_id text,
  created_at timestamptz default now()
);
alter publication supabase_realtime add table rooms, corrections;
```

---

## Troubleshooting

**"offline-mock" stays in the header after deploying**
→ Your env vars aren't reaching the serverless function. In Vercel dashboard → Project → Settings → Environment Variables, confirm all seven `FIREBASE_*` keys are set for *Production*. Redeploy (`vercel --prod` or push a new commit).

**`databaseURL` errors in console**
→ Your `FIREBASE_DATABASE_URL` is missing or wrong. For most regions it's `https://<project>-default-rtdb.firebaseio.com`. For newer regions (europe-west1, etc.) it's `https://<project>-default-rtdb.<region>.firebasedatabase.app`. Check Firebase console → Realtime Database → the URL at the top.

**Permission denied writes**
→ You published the security rules but the room name contains a character the rules don't allow. Room IDs are normalized to `[a-z0-9-_]`.

**Monaco is slow on mobile**
→ It's heavy (~2 MB). Consider swapping for CodeMirror 6 if mobile is a primary target — the ~100 lines of Monaco-specific code in `app.js` would need to change, but the rest of the app is untouched.

---

## License

MIT. Fork it, host it, ship it to your class.
