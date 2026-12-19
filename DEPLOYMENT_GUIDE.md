# IUSF 2027 — Deployment Guide

This guide takes the project from a ZIP file to a live website on **Vercel** backed by **Supabase**, step by step. Every command says **where** to run it.

> **Where commands run**
> - 💻 **Terminal** — a terminal on your computer, opened **inside the project folder** (`iusf2027/`) unless stated otherwise.
> - 🗄️ **Supabase SQL Editor** — Supabase Dashboard → your project → **SQL Editor** → *New query*.
> - 🌐 **Dashboard** — a page in the Supabase / Vercel / GitHub website.

Contents

1. Required software and accounts
2. Local project setup
3. Environment variable configuration
4. Supabase project creation
5. Database setup and migrations
6. Supabase authentication configuration, the first Super Admin, roles and sessions
7. Storage bucket setup and policies
8. GitHub repository setup
9. Vercel project creation
10. GitHub-to-Vercel integration
11. Production environment variables
12. Deployment
13. Custom domain configuration
14. Supabase redirect URLs
15. Testing the deployed website
16. Backup and maintenance recommendations
17. Common deployment errors and solutions

---

## 1. Required software and accounts

| Item | Version / notes | Check (💻 Terminal) |
|---|---|---|
| Node.js | **20.19+, 22.12+ or 24+** (22 LTS recommended) — <https://nodejs.org> | `node -v` |
| npm | comes with Node.js | `npm -v` |
| Git | any recent version — <https://git-scm.com> | `git --version` |
| Supabase account | <https://supabase.com> (free tier works for testing; see §16 for production) | — |
| GitHub account | <https://github.com> | — |
| Vercel account | <https://vercel.com> — sign up **with your GitHub account** | — |
| Supabase CLI *(optional)* | run through `npx`, nothing to install | `npx supabase --version` |

Optional, only for the automated test-suites (§15): PostgreSQL 15+ server binaries, Python 3.10+ with `pip install playwright`, Google Chrome.

---

## 2. Local project setup

💻 Terminal (in the folder where you keep projects):

```bash
unzip iusf2027.zip        # or extract with your file manager
cd iusf2027
npm ci                    # installs the exact dependency versions from package-lock.json and generates the Prisma Client
```

After §3–§6 are done you can run the site locally:

```bash
npm run dev               # http://localhost:3000  (redirects to /en or /ar)
```

Useful commands (💻 Terminal, project folder):

| Command | What it does |
|---|---|
| `npm run dev` | development server with hot reload |
| `npm run build` then `npm start` | production build and server |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `npm test` | unit tests (validation, translations, dates, CSV) |
| `npm run test:db` | database / Row Level Security tests on a local PostgreSQL |
| `npm run test:e2e` | full browser tests (see `tests/e2e/README.md`) |
| `npm run db:setup` | create the tables, access rules and functions in a new database (§5) |
| `npm run db:seed` | load the initial content into a new database (§5) |
| `npm run admin:create -- …` | create the first super admin (§6.5) |
| `npm run db:bundle` | regenerate `supabase/setup-all-in-one.sql` from the migrations |

---

## 3. Environment variable configuration

Five variables are required; the others are optional (see `.env.example`):

| Name | Where to find the value | Exposed to browsers? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → **Project Settings → Data API** → *Project URL* (e.g. `https://abcd1234.supabase.co`) | yes (safe) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → **Project Settings → API Keys** → *Publishable key* (`sb_publishable_…`) **or** the *Legacy API keys* tab → `anon` `public` | yes (safe — RLS protects data) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → **Project Settings → API Keys** → *Secret key* (`sb_secret_…`) **or** *Legacy API keys* → `service_role`. Used to create admin accounts | **NO — server only** |
| `DATABASE_URL` | Supabase → **Connect** (top of the project page) → *Transaction pooler*, port **6543**: `postgresql://postgres.YOUR_REF:[YOUR-PASSWORD]@….pooler.supabase.com:6543/postgres`. Replace `[YOUR-PASSWORD]` with the database password from §4 | **NO — server only** |
| `DIRECT_URL` *(only for `npm run db:setup`, §5)* | the same page → *Session pooler*, port **5432**, with the same password. The website never uses it, so do not add it on Vercel | **NO — server only** |
| `NEXT_PUBLIC_SITE_URL` | the public address of the site, no trailing slash (`http://localhost:3000` locally, `https://iusf2027.example.edu.eg` in production) | yes |
| `DATABASE_CA_CERT` *(optional)* | the text of the certificate from Supabase → **Project Settings → Database → SSL Configuration**. Connections to Supabase are always encrypted; with this set, the server's identity is verified too | no |
| `ADMIN_SETUP_TOKEN` *(optional, temporary)* | a random secret of 24+ characters you generate (§6.5). Enables the one-time *Create the first Super Admin* page. **Delete it after use.** | **NO — server only** |
| `ADMIN_IDLE_TIMEOUT_MINUTES` *(optional)* | minutes without activity before an admin is signed out — default **30** (5–1440) | no |
| `ADMIN_MAX_SESSION_HOURS` *(optional)* | hours after sign-in before an admin must sign in again — default **12** (1–720) | no |

**Special characters in the database password** must be percent-encoded in `DATABASE_URL` and `DIRECT_URL`: `@` → `%40`, `#` → `%23`, `$` → `%24`, `%` → `%25`, `^` → `%5E`, `&` → `%26`, `/` → `%2F`, `?` → `%3F`. For example, `p@ss#1` becomes `p%40ss%231`. A password of letters and digits only avoids this.

Generate a setup token (💻 Terminal): `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"`

💻 Terminal:

```bash
cp .env.example .env.local
```

Open `.env.local` in a text editor and paste the values. **Never** commit `.env.local` (it is already in `.gitignore`), never paste the service role / secret key or the database connection string into any variable that starts with `NEXT_PUBLIC_`, and never share it in chat or e-mail.

> `NEXT_PUBLIC_*` values are embedded at **build time**. After changing them on Vercel you must **redeploy** (§12).

---

## 4. Supabase project creation

🌐 <https://supabase.com/dashboard>

1. **New project**.
2. *Organization*: your university organisation (create one if needed).
3. *Name*: `iusf2027`.
4. *Database password*: click **Generate**, then store it in your password manager (needed for `DATABASE_URL`, the CLI and backups).
5. *Region*: the one closest to your users — for Egypt, **Central EU (Frankfurt)** (`eu-central-1`) is a good choice. Remember it; Vercel will use a matching region (§9).
6. **Create new project** and wait ~2 minutes until the status is *Healthy*.
7. Copy the URL, the keys and the database connection strings described in §3 into `.env.local`.

---

## 5. Database setup and migrations

Two steps: first the **structure**, from `supabase/migrations/` (Option A, B or C), then the **initial content**, from the Prisma seeder.

The migration files are applied in file-name order:

| File | Contents |
|---|---|
| `20261212000100_core_schema.sql` | tables, constraints, indexes, integrity triggers (exactly one leader, unique student IDs, theme ↔ faculty checks) |
| `20261212000200_security.sql` | roles helpers, **Row Level Security** on every table, grants |
| `20261212000300_functions.sql` | `submit_abstract`, `submit_project`, rate limiter, admin list/search/status/stats functions |
| `20261212000400_storage.sql` | `public-media` storage bucket + policies |
| `20261212000500_initial_content.sql` | empty: the initial content moved to the seeder. The file stays because existing databases have it in their migration history |
| `20261213000600_access_control.sql` | roles & permission matrix (Super Admin, Conference Admin, Reviewer, Read-Only Admin + custom roles), reviewer assignments and evaluations, contact-data masking, secure status tracking, audit log, forced password change, optional student accounts; rewrites every policy and admin function to check permissions |
| `20261215000700_tighten_rights.sql` | removes default rights on the role tables that nobody needs |
| `20261216000800_themes_and_faculty_access.sql` | several themes per submission (`abstract_themes`, `project_themes`), themes only from the chosen faculties, assigned and allowed faculties of admins (`admin_user_faculties`), and their limits in every admin function |
| `20261216000900_final_content.sql` | existing databases only: final faculty themes, conference date 20 April 2027, deadline 20 March 2027, new texts. Content edited in the dashboard stays as it is |
| `20261217001000_cross_faculty_projects.sql` | who sees which submissions: every admin except a Super Admin sees only joint projects of their assigned faculty and at least one other allowed faculty, and no abstracts (corrected by the next file). Functions only; no table, row or policy changes |
| `20261217001100_own_faculty_access.sql` | the assigned faculty always gives access to its own abstracts and projects; allowed faculties add only joint projects with it. Two functions; no table, row or policy changes |
| `20261217001200_joint_project_contacts.sql` | joint projects show full student IDs and WhatsApp numbers to every admin who may view them, except reviewers. Two functions; no table, row or policy changes |
| `20261219001300_faculty_order.sql` | existing databases only: stored order of the faculties (Physical Therapy, Arts, Nursing, Computers & IT, Engineering, Business, Dentistry, Pharmacy), so that it matches the website. Optional: the website's display order is fixed in `src/lib/faculty-order.ts`. Changes nothing if the order was already edited in the dashboard |

Every file is **idempotent** (safe to run twice).

> **Upgrading a site from before December 2026 (one theme per submission)?**
>
> 1. Make a database dump (§16).
> 2. Apply `20261216000800_themes_and_faculty_access.sql`, then `20261216000900_final_content.sql`, `20261217001000_cross_faculty_projects.sql`, `20261217001100_own_faculty_access.sql`, `20261217001200_joint_project_contacts.sql` and `20261219001300_faculty_order.sql` (below, *a single file*). The old website keeps working in the meantime, except that the conference themes can no longer be chosen in the forms.
> 3. Deploy this version.
> 4. 🌐 **Admin users**: choose the assigned faculty and the allowed faculties of every Conference Admin, Reviewer and Read-Only Admin. Until then they see no submissions.
>
> Submissions keep their theme, also a conference theme. Faculty themes that are not in the final list are hidden, not deleted.
>
> **Upgrading from the version where an allowed faculty opened all its submissions?** Apply `20261217001000_cross_faculty_projects.sql`, `20261217001100_own_faculty_access.sql`, `20261217001200_joint_project_contacts.sql` and `20261219001300_faculty_order.sql` (below, *a single file*), then deploy. Check under **Admin users** that everyone except the Super Admins has an assigned faculty.
>
> **Upgrading from the version with the old faculty order (Computers & IT first)?** Just deploy: the website shows the faculties in the order of `src/lib/faculty-order.ts` (Physical Therapy, Arts, Nursing, Computers & IT, Engineering, Business, Dentistry, Pharmacy), whatever their *Order* in the dashboard. To change it, reorder that list and deploy. Applying `20261219001300_faculty_order.sql` is optional; it only makes the stored order match.
>
> **Upgrading from a version without Prisma?** Add `DATABASE_URL` on Vercel (§11) **before** deploying this version, otherwise the site shows *This site needs to be configured*. Then apply `20261215000700_tighten_rights.sql` (below, *a single file*); it only removes rights that the website does not use. No seeding is needed.
>
> **Upgrading from the version without roles and permissions?** Also apply `20261213000600_access_control.sql` (🗄️ SQL Editor, or `npx supabase db push`). Existing *editor* accounts become *Conference Admins*; submissions made before the upgrade have no tracking key, so those teams check their status with the leader's student ID + WhatsApp number.

Choose **one** of the three options.

### Option A — One command, through Prisma (recommended)

💻 Terminal (project folder, with `DIRECT_URL` in `.env.local`, §3):

```bash
npm run db:setup
```

It prints the database it changes; check that it is the one you mean:

```
Setting up YOUR-POOLER-HOST.pooler.supabase.com:5432/postgres
Script executed successfully.
```

All migration files are sent as one unit: after an error, nothing has been created. To apply *a single file*, for example one that is added later:

```bash
npx prisma db execute --config prisma/setup.config.ts --file supabase/migrations/FILE_NAME.sql
```

### Option B — Supabase SQL Editor

1. 💻 Terminal (only if you edited a migration): `npm run db:bundle`
2. Open `supabase/setup-all-in-one.sql` in a text editor, select all, copy.
3. 🗄️ SQL Editor → *New query* → paste → **Run**. You should see *Success. No rows returned*.

### Option C — Supabase CLI

💻 Terminal (project folder):

```bash
npx supabase login                          # opens the browser once
npx supabase init                           # only if supabase/config.toml does not exist; answer "N" to VS Code / Deno prompts
npx supabase link --project-ref YOUR_REF    # YOUR_REF = the part before .supabase.co; enter the DB password from §4
npx supabase db push                        # applies all files in supabase/migrations
```

Without `login` and `link`, the connection string of `DIRECT_URL` (§3) works too: `npx supabase db push --db-url "postgresql://…:5432/postgres"`.

> Do not use `prisma db push` or `prisma migrate` for this step; they are switched off in `prisma.config.ts`. They would create the tables **without** Row Level Security, open to anyone who has the public API key.

### Load the initial content

💻 Terminal (project folder, with `DATABASE_URL` in `.env.local`):

```bash
npm run db:seed
```

This loads the 8 faculties, their 40 final themes and the 4 conference themes, the settings, the homepage texts and the committee from `prisma/seed-data.ts`. On a new database it prints:

```
Seeding YOUR-POOLER-HOST.pooler.supabase.com:6543/postgres
Added: settings 1, faculties 8, themes 44, committee members 6, texts 9.
Rows that already existed were left unchanged.
```

The first line names the database that is being filled: check that it is the one you mean. Running the command again never changes existing rows, so edits made in the dashboard are safe. Initial rows that were **deleted** in the dashboard do come back.

### Verify

🗄️ SQL Editor:

```sql
-- 8 faculties with their published themes: 6, 5, 5, 5, 4, 4, 5, 6
select f.slug, count(t.id) as themes
from public.faculties f left join public.themes t on t.faculty_id = f.id and t.is_published
group by f.slug, f.sort_order order by f.sort_order;

-- every table must show rowsecurity = true
select tablename, rowsecurity from pg_tables where schemaname = 'public' order by 1;

-- the four built-in roles and how many permissions each has (super_admin has all, implicitly)
select r.key, count(rp.permission_key) from public.admin_roles r
left join public.role_permissions rp on rp.role_key = r.key group by r.key, r.sort_order order by r.sort_order;
-- expected: super_admin 0, conference_admin 11, reviewer 1, read_only 2
```

---

## 6. Supabase authentication configuration

**Who signs in:** organisers only. Students submit **without accounts** (they get a reference number and a private tracking key instead). Student accounts exist only if a Super Admin explicitly switches them on (§6.8).

### 6.1 Email provider and sign-ups
🌐 Supabase → **Authentication → Sign In / Providers**

- **Email**: enabled.
- **Allow new users to sign up**: **disable** (default for this project). Admin accounts are created by a Super Admin (dashboard → *Admin users*), by the setup page or script (§6.5). Invitations and accounts created by the app still work with sign-ups disabled.
  - Only if you turn on **student accounts** (§6.8) must sign-ups be **enabled** — students' accounts are created by their first e-mail code. A signed-up account has no admin rights and can see only its own submissions.
- **Confirm email**: may stay on; accounts created by the app/script are pre-confirmed.

### 6.2 E-mail templates
🌐 Supabase → **Authentication → Emails → Templates**. Replace the link in each body as follows (these links work even when the e-mail is opened on another device):

| Template | Link to use |
|---|---|
| **Reset Password** | `<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/en/admin/reset-password">Reset your password</a>` |
| **Invite user** (admin invitations) | `<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/en/admin/reset-password">Accept the invitation and choose a password</a>` |
| **Magic Link** (only for student accounts, §6.8) | `<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/en/account">Sign in</a>` and add the line `Or enter this code: {{ .Token }}` |

(Use `/ar/...` in `next` for Arabic-first templates. The default `{{ .ConfirmationURL }}` links also work, through `/auth/callback`, when opened in the same browser.)

### 6.3 SMTP (recommended for production)
Supabase's built-in mailer is rate-limited and meant for testing. 🌐 **Authentication → Emails → SMTP Settings**: enter your university SMTP server (host, port, user, password, sender `no-reply@your-domain`). Invitations, password resets and student codes all depend on it.

### 6.4 Passwords and sessions
🌐 Supabase → **Authentication → Sign In / Providers → Email** (and **Auth → Attack Protection** / **Sessions** where your plan offers them):

| Setting | Recommended |
|---|---|
| Minimum password length | **6**, the lowest Supabase allows (the app enforces 6+ characters mixing three of: lower case, capitals, digits, symbols) |
| Password requirements | *Lowercase, uppercase letters, digits* |
| Leaked password protection | **On** (Pro plan) |
| Secure password change | **On** — Supabase then asks for a recent sign-in before a password change; the *My account* page also always asks for the current password |
| JWT expiry | 3600 s (default) |
| Time-box / inactivity timeout (Pro) | optional; the app already signs admins out after `ADMIN_IDLE_TIMEOUT_MINUTES` (30) without activity and `ADMIN_MAX_SESSION_HOURS` (12) after sign-in |

Session features built into the app:
- **Rate-limited sign-in**: 10 attempts per 15 minutes per network + e-mail address, 50 per network. Password-reset requests: 3 per hour per address.
- **Idle timeout and maximum session length** (above) — enforced on every admin request; the sign-in page says why the person was signed out.
- **Sign out on all devices**: *My account → Sign out on all devices* revokes every session of that account.
- **Changing a password** signs the person out on their other devices.
- **Passwords set by a Super Admin** work right away and stay valid; the person can change theirs under *My account*. With **Admin users → Require a new password** the person must choose a new one before anything else is available — the database itself grants no permissions until they do.
- **Adding a removed person again** with *I'll set a password for them* replaces their old password. For somebody who is still in the list, the password does not change.
- Deactivated or removed admins lose access on their very next request (every page, action and database function re-checks).

### 6.5 Create the first Super Admin
No credentials are built into the code. Choose **one** way:

**A — One-time setup page (recommended, no terminal):**
1. Generate a token (§3) and add `ADMIN_SETUP_TOKEN` to Vercel (Production only, mark *Sensitive*), then **Redeploy**.
2. Open `https://your-site/en/admin/setup`. The page exists only while the token is set **and** no active Super Admin exists — otherwise it answers *404*.
3. Enter the token, your name, e-mail and a password (6+ characters; longer is safer). You are signed in as Super Admin.
4. 🌐 Vercel → delete `ADMIN_SETUP_TOKEN` → **Redeploy**. (Even if you forget, the page stays closed while a Super Admin exists. It allows 5 attempts per hour per network and compares the token in constant time.)

**B — Script** (💻 Terminal, with `.env.local` pointing at the **production** project):
```bash
npm run admin:create -- --email "chair@your-university.edu.eg" --password "Choose-A-Strong-Password-2027" --name "Conference Chair" --role super_admin
```
Expected output: `✔ chair@… is now super_admin.`

**C — Supabase dashboard + SQL:**
1. 🌐 Supabase → **Authentication → Users → Add user → Create new user** → e-mail + password, tick *Auto Confirm User*.
2. 🗄️ SQL Editor:
   ```sql
   insert into public.admin_users (user_id, email, full_name, role)
   select id, email, 'Conference Chair', 'super_admin' from auth.users where email = 'chair@your-university.edu.eg'
   on conflict (user_id) do update set role = 'super_admin', is_active = true;
   ```

Then sign in at `/en/admin/login` and add the rest of the team under **Admin users** — either *Email them an invitation link* (they choose their own password) or *I'll set a password for them* (it works right away and stays valid). Keep **at least two** active Super Admins; the database refuses to remove or demote the last one.

For each person, choose:

- **Role**: what they can do (§6.6).
- **Assigned faculty**: the faculty they belong to. They can see all its abstracts and the projects of this faculty alone.
- **Allowed faculties to view submissions**: adds the joint projects of the assigned faculty with these faculties.

Everyone except a Super Admin sees the submissions of their own faculty, **plus** joint projects that include their assigned faculty **and** at least one of the allowed faculties. Example for *assigned: Engineering, allowed: Computers & IT and Physical Therapy*:

| Submission | Visible |
|---|:-:|
| Abstract of Engineering | ✔ |
| Project of Engineering only | ✔ |
| Project of Engineering and Computers & IT, or of Engineering and Physical Therapy | ✔ |
| Project of Engineering, Computers & IT and Pharmacy | ✔ |
| Abstract of Computers & IT, or of Physical Therapy | — |
| Project of Computers & IT only, or of Physical Therapy only | — |
| Project of Computers & IT and Physical Therapy | — |
| Project of Engineering and Pharmacy | — |

With no allowed faculty, a person still sees their own faculty. Without an assigned faculty they see no submissions. Reviewers see only what is also assigned to them. A Super Admin always sees everything, whatever is selected for them.

A Super Admin can change all of this at any time with **Edit**; it applies from the person's next click. Nobody can change their own role, status or faculties, so a second Super Admin is needed for that.

### 6.6 Roles and permissions
Defaults (🌐 dashboard → **Roles & permissions** to change them; Super Admins can also add custom roles such as *Faculty coordinator*):

| Permission | Super Admin | Conference Admin | Reviewer | Read-Only Admin |
|---|:-:|:-:|:-:|:-:|
| View submissions | ✔ all | own faculty and shared projects (§6.5) | the same, and only if assigned to them | own faculty and shared projects (§6.5) |
| See student IDs and WhatsApp numbers | ✔ | ✔ | masked | joint projects only, otherwise masked |
| Evaluate assigned submissions | ✔ | ✔ | ✔ | — |
| Assign submissions to reviewers | ✔ | ✔ | — | — |
| Change status and message the team | ✔ | ✔ | — | — |
| Internal notes | ✔ | ✔ | — | — |
| Download exports (CSV / Excel) | ✔ | ✔ | — | — |
| Delete submissions | ✔ | — | — | — |
| Faculties & research themes | ✔ | ✔ | — | — |
| Website text & committee | ✔ | ✔ | — | — |
| Conference settings & deadlines | ✔ | ✔ | — | — |
| Reports & analytics | ✔ | ✔ | — | ✔ |
| Admin users & roles | ✔ only | — | — | — |
| Audit log | ✔ only | — | — | — |

Every rule is enforced three times: the page/navigation, the server action, and the database (RLS policies and permission checks inside every `admin_*` function). Submission tables cannot be read directly by any signed-in user — only through those functions, which return only the submissions of §6.5 and mask contact data for roles without *See student IDs and WhatsApp numbers*.

### 6.7 Audit log
Super Admins see **Audit log** in the dashboard: sign-ins and sign-outs, password changes, exports, status changes, reviewer assignments, deletions, settings changes, and every change to admins, roles and permissions. Entries cannot be edited or deleted from the dashboard.

### 6.8 Optional student accounts (off by default)
Students never need an account unless a **Super Admin** turns it on: dashboard → **Settings → Access and tracking → Require student accounts to submit** (other admins cannot change this; the database refuses it). Optionally restrict sign-in to the university e-mail domain (e.g. `iu.edu.eg`).

When on:
1. Enable sign-ups (§6.1) and set the *Magic Link* template (§6.2).
2. Students sign in at `/en/account/sign-in` with a 6-digit e-mail code (no password), submit, and follow their submissions at `/en/account`.
3. Admin e-mail addresses cannot use student sign-in, so the dashboard always needs a password.

Status tracking for teams works in both modes: `/en/track` with the reference number + tracking key from the confirmation page (or the leader's student ID + WhatsApp number). It can be switched off in *Settings → Access and tracking*. 8 wrong attempts lock a reference for an hour; a network can make 30 checks per 10 minutes. The page never shows student IDs or phone numbers.

---

## 7. Storage bucket setup and policies

The migration `20261212000400_storage.sql` already created everything. 🌐 Supabase → **Storage** should list a bucket **`public-media`** marked *Public*, 5 MB limit, PNG/JPEG/WebP only.

Policies (🌐 Storage → Policies, or Authentication → Policies → `storage.objects`):

| Policy | Who |
|---|---|
| `public-media: public read` | everyone can view images |
| `public-media: editors upload / update / delete` | only active admins whose role has *faculties*, *website content* or *settings* management |

If the bucket is missing (e.g. the storage schema was not ready when migrations ran), simply run `20261212000400_storage.sql` again in the 🗄️ SQL Editor.

The site shows the **official Innovation University logo** published on iu.edu.eg by default (header: the purple logo; footer: the white logo). To serve your own copy instead, upload the files supplied by the university's communications office in the dashboard → *Settings → University logo*. If the logo cannot load, the university name is shown as text — no logo is redrawn.

---

## 8. GitHub repository setup

1. 🌐 <https://github.com/new> → name `iusf2027` → **Private** → *Create repository* (no README/licence, the project has its own).
2. 💻 Terminal (project folder):

```bash
git init
git add .
git status                       # make sure .env.local is NOT listed
git commit -m "IUSF 2027 website"
git branch -M main
git remote add origin https://github.com/YOUR-ORG/iusf2027.git
git push -u origin main
```

---

## 9. Vercel project creation

🌐 <https://vercel.com/new>

1. **Import Git Repository** → choose `iusf2027` (grant Vercel access to the repository if asked).
2. *Framework Preset*: **Next.js** (auto-detected). Leave *Build Command*, *Output Directory* and *Install Command* on their defaults.
3. *Root Directory*: `./`
4. Expand **Environment Variables** and add the five required variables from §11 **before** the first deploy.
5. After the project is created: **Settings → Functions → Function Region** → choose the region nearest your Supabase region (e.g. **Frankfurt, Germany — fra1** for `eu-central-1`). This matters: every database query makes several round trips, so a distant region slows down every page.
6. **Settings → General → Node.js Version**: 22.x (or 20.x).

---

## 10. GitHub-to-Vercel integration

Importing from GitHub connects the two automatically:

- every push to **`main`** → a **Production** deployment;
- every other branch / pull request → a **Preview** deployment with its own URL.

Check 🌐 Vercel → Project → **Settings → Git**: *Connected Git Repository* shows `YOUR-ORG/iusf2027`, *Production Branch* = `main`.

Recommended workflow (💻 Terminal):

```bash
git checkout -b content-update
# …edit code…
npm run typecheck && npm run lint && npm test
git commit -am "Describe the change"
git push -u origin content-update      # Vercel builds a Preview URL; review it, then merge the PR into main
```

(Website text, faculties, themes, deadlines and settings are edited in the admin dashboard — no deployment needed.)

---

## 11. Production environment variables

🌐 Vercel → Project → **Settings → Environment Variables** — add each name with the value, ticking the environments shown:

| Name | Production | Preview | Development |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | ✔ | ✔ | ✔ |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✔ | ✔ | ✔ |
| `SUPABASE_SERVICE_ROLE_KEY` | ✔ (mark **Sensitive**) | ✔ (Sensitive) | ✔ |
| `DATABASE_URL` (*Transaction pooler*, port 6543) | ✔ (mark **Sensitive**) | ✔ (Sensitive) | ✔ |
| `NEXT_PUBLIC_SITE_URL` | `https://your-final-domain` | your preview URL or leave the production one | `http://localhost:3000` |
| `ADMIN_SETUP_TOKEN` | only during first setup (§6.5), Sensitive — then delete | — | — |
| `DATABASE_CA_CERT` | optional | optional | optional |
| `ADMIN_IDLE_TIMEOUT_MINUTES` / `ADMIN_MAX_SESSION_HOURS` | optional | optional | optional |

Tip: to use a separate Supabase project for previews, give Preview its own four Supabase values (URL, both keys and `DATABASE_URL`). Otherwise previews read and write the production database.

To pull the same values into a local `.env.local` later (💻 Terminal): `npx vercel link` then `npx vercel env pull .env.local`.

---

## 12. Deployment

- **First deployment**: 🌐 click **Deploy** at the end of §9. Wait for *Ready* (~1–2 minutes) and open the `*.vercel.app` URL.
- **Later deployments**: `git push` to `main` (💻 Terminal) or 🌐 Vercel → Deployments → ⋯ → **Redeploy** (needed after changing environment variables).
- **From the terminal without GitHub** (💻 Terminal): `npx vercel` (preview) / `npx vercel --prod` (production).
- **Rollback**: 🌐 Vercel → Deployments → choose an earlier *Ready* deployment → ⋯ → **Promote to Production** (instant).

The build runs `next build`; all pages render on demand, so the build itself does not need the database.

---

## 13. Custom domain configuration

Example: `iusf2027.iu.edu.eg` (a sub-domain of the university site).

1. 🌐 Vercel → Project → **Settings → Domains → Add** → `iusf2027.iu.edu.eg`.
2. Vercel shows the DNS record to create. Ask the university IT/DNS administrator to add:
   - sub-domain: **CNAME** `iusf2027` → `cname.vercel-dns.com` (use the exact target Vercel displays);
   - apex domain instead: **A** `@` → the IP address Vercel displays.
3. Wait until Vercel shows *Valid Configuration*; HTTPS certificates are issued automatically.
4. Update `NEXT_PUBLIC_SITE_URL` to `https://iusf2027.iu.edu.eg` (§11) and **Redeploy** (§12).
5. Update the Supabase URLs (§14).

Check DNS (💻 Terminal): `nslookup iusf2027.iu.edu.eg`

---

## 14. Supabase redirect URLs

🌐 Supabase → **Authentication → URL Configuration**

- **Site URL**: `https://iusf2027.iu.edu.eg` (your final domain).
- **Redirect URLs** — add:
  - `https://iusf2027.iu.edu.eg/auth/callback`
  - `https://iusf2027.iu.edu.eg/auth/confirm`
  - `https://*-YOUR-VERCEL-TEAM.vercel.app/**` (preview deployments)
  - `http://localhost:3000/**` (local development)

These are used by password-reset, invitation and (if enabled) student sign-in e-mails.

---

## 15. Testing the deployed website

Work through this list on the production URL (desktop **and** phone):

**Public site**
- [ ] `/` redirects to `/en` or `/ar`; the language switch keeps you on the same page; Arabic is right-to-left.
- [ ] Each of the 8 faculty tabs opens its page; themes: CS&IT 6, Engineering 5, Physical Therapy 5, Dentistry 5, Pharmacy 4, Nursing 4, Business 5, Arts 6.
- [ ] Footer links work; the date is 20 April 2027 and the deadline 20 March 2027. **Sign in** is at the top of every page.

**Submissions**
- [ ] Abstract form: submit empty → error list; pick a faculty → only its themes appear, as checkboxes; pick another → the choice is cleared; >250 words is refused; duplicate student IDs are refused; exactly one leader.
- [ ] Submit a test abstract → a reference `IUSF27-A-XXXXXX` and a tracking key appear; *Download receipt* saves a text file.
- [ ] `/en/track` → reference + tracking key shows *Submitted*; a wrong key is refused; the page never shows IDs or phone numbers.
- [ ] Joint Collaborative Project: select two faculties → the themes of both appear; deselect one → its themes go, the others stay selected; invalid GitHub link refused; submit → `IUSF27-P-XXXXXX`.

**Admin** (`/en/admin`)
- [ ] Sign in with the Super Admin; the test submissions appear on the dashboard and lists.
- [ ] Create a Reviewer (invitation) and a Read-Only Admin; give both one faculty of the test project as assigned faculty and the other one as allowed faculty, and sign in as each in a private window: the reviewer sees nothing until you assign a submission, and sees student IDs masked; the read-only admin cannot change anything or export.
- [ ] The read-only admin sees abstracts of their assigned faculty only; the address of an abstract of another faculty opens *not found*.
- [ ] Assign the test project to the reviewer → evaluate it as the reviewer → set a status and a team message as Super Admin → the tracking page shows both.
- [ ] Take the allowed faculty away from the read-only admin (**Admin users → Edit**) → the project is gone from their list, and its address opens *not found*.
- [ ] Export CSV and Excel open correctly (Arabic text intact); the export appears in the **Audit log**.
- [ ] *My account → Sign out on all devices* ends the session in the other window too.
- [ ] `/en/admin/setup` answers 404, and `ADMIN_SETUP_TOKEN` is deleted from Vercel.
- [ ] Settings → upload the university logo; it appears in the header and footer.
- [ ] Sign out; `/en/admin` redirects to the sign-in page.
- [ ] Delete the test submissions (super admin → submission → *Delete submission*).

**Security spot-check** (💻 Terminal) — must return an error (401/403), never data:
```bash
curl "https://YOUR-REF.supabase.co/rest/v1/abstract_submissions?select=*" \
  -H "apikey: YOUR_PUBLISHABLE_OR_ANON_KEY" -H "Authorization: Bearer YOUR_PUBLISHABLE_OR_ANON_KEY"
```

**Automated suites** (💻 Terminal, needs the optional tools from §1): `npm test`, `npm run test:db`, `npm run test:e2e`. See `docs/TESTING_REPORT.md`.

---

## 16. Backup and maintenance recommendations

- **Plan.** For the live event use a paid Supabase plan: it includes daily backups, and free-tier projects can be **paused after a period of inactivity** (check Supabase's current plan terms). Upgrade at least for the submission period (now → April 2027).
- **Exports.** Before and after the 20 March 2027 deadline, export abstracts and projects (CSV + Excel) from the dashboard and store them in the university's document system.
- **Database dump** (💻 Terminal, any time; asks for the DB password):
  ```bash
  npx supabase db dump --linked -f backups/schema-$(date +%F).sql
  npx supabase db dump --linked --data-only -f backups/data-$(date +%F).sql
  ```
  Keep backups outside the Git repository (they contain personal data).
- **Restore** a data dump into an empty project that already has the migrations: 🗄️ SQL Editor → paste the data file → Run (or `psql "<connection string>" -f data.sql`).
- **Admin hygiene.** Review *Admin users* each month; deactivate people who no longer need access; keep at least two super admins.
- **Updates.** Monthly (💻 Terminal): `npm outdated`, update patch/minor versions, run the tests, deploy through a Preview first. Keep `prisma`, `@prisma/client` and `@prisma/adapter-pg` on the same **7.x** version. The Prisma CLI may suggest installing `prisma@latest`; in December 2026 that is a release candidate of version 8, so do not follow the suggestion without testing.
- **Database password.** If you reset it (Supabase → Project Settings → Database), update `DATABASE_URL` on Vercel and in `.env.local`, then **Redeploy**.
- **Monitoring.** Vercel → *Logs* for server errors; Supabase → *Logs* / *Reports* for the database. Watch the *Awaiting review* tile on the dashboard during the review period.
- **After the event.** Set *Accept new submissions* off (Settings), export everything, then decide with the university how long personal data (names, student IDs, WhatsApp numbers) is kept.

---

## 17. Common deployment errors and solutions

| Symptom | Cause | Fix |
|---|---|---|
| Site shows **"This site needs to be configured"** | `NEXT_PUBLIC_SUPABASE_URL` / `_ANON_KEY` missing at build time, or `DATABASE_URL` missing | Add them (§11) and **Redeploy** (§12). |
| Pages show "Something went wrong"; Vercel logs say ``The table `public.site_settings` does not exist in the current database`` | Migrations not applied | Run §5. |
| The site opens, but there are no faculties, themes or texts | The initial content was not loaded | `npm run db:seed` (§5). |
| Logs: `DATABASE_URL is not a valid postgresql:// connection string` | Special characters in the password are not percent-encoded, or the value is not a connection string | §3. |
| Logs: `Can't reach database server at …` | Wrong host or port; the project is paused; or the *Direct connection* string (`db.YOUR_REF.supabase.co`) is used, which needs IPv6 | Use the *Transaction pooler* string (§3); restore a paused project in the Supabase dashboard. |
| Logs: `Authentication failed against the database server` | Wrong database password, or it was reset | Update `DATABASE_URL` (§3, §16), redeploy. |
| Logs: `Invalid API key` / `JWT invalid` | Wrong key pasted, or keys from another project | Copy the keys again from the same project (§3); redeploy. |
| *Admin users* says "Creating accounts needs SUPABASE_SERVICE_ROLE_KEY on the server" | The key is missing on the server | Add it to Vercel (Production + Preview), redeploy. |
| Admin sign-in loops back to the login page | Cookies blocked, or `NEXT_PUBLIC_SUPABASE_URL` differs between build and runtime | Same URL everywhere; redeploy; allow cookies for the domain. |
| "No admin access" after signing in | The account has no row in `admin_users`, or it was deactivated | §6.5 (script or SQL), or reactivate under *Admin users*. |
| An admin sees "You do not have permission to open this page" | Their role lacks that permission | Change their role, or the role's permissions (*Roles & permissions*). |
| `/en/admin/setup` shows 404 | `ADMIN_SETUP_TOKEN` not set / shorter than 24 characters / not redeployed — or a Super Admin already exists | Set the token and redeploy, or sign in with the existing Super Admin. |
| Admins are signed out too often | Idle timeout | Raise `ADMIN_IDLE_TIMEOUT_MINUTES`, redeploy. |
| Password change says Supabase asks you to sign in again | *Secure password change* needs a recent sign-in | Sign out, sign in, change the password. |
| Invitation e-mail never arrives / "invitation could not be sent" | Built-in mailer limit or SMTP not set | §6.3; or create the account with a password you set. |
| Password-reset or invitation link says the link expired | Link opened in another browser with the default template, or redirect URL not allowed | Use the templates in §6.2 and add the URLs in §14. |
| Students: "If … can be used, a code is on its way" but nothing arrives | Sign-ups disabled while student accounts are on, SMTP limits, or the address belongs to an admin | §6.1, §6.3; admins cannot use student sign-in. |
| Tracking: "Too many unsuccessful attempts" | 8 wrong attempts on that reference within an hour | Wait an hour; check the key on the receipt. |
| Reset e-mails never arrive | Built-in mailer rate limit | Configure SMTP (§6.3); check Authentication → Logs. |
| Logo/banner upload: "The image could not be uploaded" | Bucket missing, file >5 MB, or not PNG/JPEG/WebP | Re-run `20261212000400_storage.sql`; use a smaller PNG/JPEG/WebP. |
| `npm run db:setup` stops with `P1000` or `P1013` | The password in `DIRECT_URL` is wrong, or has special characters that are not percent-encoded | Correct it (§3) and run the command again; nothing was created. |
| `supabase link` fails with password error | Wrong database password | Reset it in Supabase → Project Settings → Database. |
| `supabase db push`: "Remote migration versions not found in local migrations directory" | The tables were created with Option A or B (§5), which keep no migration history | Keep using Option A or B, or run `npx supabase migration repair --status applied 20261212000100 20261212000200 20261212000300 20261212000400 20261212000500 20261213000600 20261215000700 20261216000800 20261216000900 20261217001000 20261217001100 20261217001200 20261219001300`. |
| Vercel build: `Node.js version … is not supported` | Old Node selected | Settings → General → Node.js 20.x or 22.x. |
| Domain stuck on *Invalid Configuration* | DNS record missing / not propagated | Check the CNAME/A record (§13); wait up to 24 h for DNS. |
| Students see "Too many submissions from this network" | Rate limit (8 submissions / 10 min per network) hit, e.g. a whole computer lab behind one IP | Wait 10 minutes, or raise `RATE_LIMIT.max` in `src/actions/submit.ts` and redeploy. |
| Deadline seems to close at the wrong hour | Deadlines are stored in Cairo time | Admin → Settings → *Abstract deadline (Cairo time)*. |
