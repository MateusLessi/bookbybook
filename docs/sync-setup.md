# Setting up optional sync (Supabase, free plan)

Sync is optional. Without it BookByBook works fully offline on each device. With it, where you stopped, bookmarks and edited titles follow you between devices. Audio and book files never leave the device.

You need a free Supabase project. Nothing secret goes into the repository: the app only uses the project URL and the **publishable** key, which are public by design. Row Level Security (in the SQL below) makes each account see only its own rows.

## 1. Create the project
1. Sign in at supabase.com and create a new project (free plan). Pick a region close to you. Save the database password somewhere safe; the app does not need it.
2. Open **SQL Editor**, paste the whole content of [`supabase/migrations/0001_sync.sql`](../supabase/migrations/0001_sync.sql) and run it. It creates one table, its access rules and two functions.

## 2. Authentication settings
In **Authentication → Sign In / Providers → Email**:
- Keep **Email** enabled.
- **Confirm email**: either is fine. If on, after creating the account you open the link in the e-mail once, then sign in inside the app with your password.

In **Authentication → URL Configuration**, set **Site URL** to where the app is published (for this repository: `https://mateuslessi.github.io/bookbybook/`).

Optional, for a personal deployment: after creating your own account in the app, turn off **Allow new users to sign up** so nobody else can create accounts on your project.

## 3. Give the values to the build
In **Project Settings → API Keys** copy the **Project URL** (`https://<id>.supabase.co`) and the **Publishable key** (`sb_publishable_…`). Never use the secret key.

- GitHub Pages deploy: repository **Settings → Secrets and variables → Actions → Variables**, create `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`, then re-run the deploy workflow.
- Local development: copy `.env.example` to `.env.local` and fill both values.

## 4. Use it
On each device: **Settings → Sync between devices**, create the account on the first device and sign in on the others. Sync runs when the app opens, every 2 minutes while open, when the connection comes back and when you switch away from the app. **Sync now** forces it.

## Limits worth knowing
- Free projects pause after about a week without use. Restore it in the dashboard; the app keeps working offline meanwhile.
- A book is recognised on another device only if the same files were imported there (matched by content, not by name).
- Forgot the password: reset the user in **Authentication → Users** (there is no reset e-mail flow in the app yet).
