# Putting ACADEMY DZ online — step by step

> 🇩🇿 **النسخة العربية الكاملة:** [docs/ar/launch.md](ar/launch.md) (also covers
> a custom domain, the platform status page and the post-deployment smoke test).

Everything below can be done **from a phone browser** (Chrome or Safari).
You will create two free accounts — **Supabase** (database and logins) and
**Vercel** (the website) — and connect them to this GitHub repository.

> 🔐 **Golden rule:** passwords and *secret* keys are typed **only** into
> Supabase, Vercel or GitHub settings pages. Never paste them into a chat,
> an e-mail, a screenshot or the code.

---

## Step 1 — Create the Supabase project (≈ 5 min)

1. Open **supabase.com** → *Start your project* → sign in with GitHub.
2. *New project*:
   - **Name:** `academy-dz`
   - **Database password:** press *Generate*, then save it in your password
     manager (you need it once, in step 3B).
   - **Region:** *West EU (Paris)* — the closest to Algeria.
3. Wait until the project is ready (about 2 minutes).

## Step 2 — Create the database (≈ 3 min)

**Option A — from the phone (recommended for the first setup)**

1. On GitHub, open the file
   `academy-dz/supabase/setup/all-migrations.sql` (on the branch that
   contains this work), tap **Raw**, then *Select all* → *Copy*.
2. In Supabase: left menu → **SQL Editor** → *New query* → paste → **Run**.
3. You should see *Success. No rows returned*. That single file creates the
   63 tables, all security rules, the curriculum (levels 1AM → 3AS, streams,
   subjects), the 58 wilayas and the storage buckets.

**Option B — automatic, for future updates (after the code is on `main`)**

1. Supabase → **Connect** (top bar) → *Session pooler* → copy the URI and
   replace `[YOUR-PASSWORD]` with the database password from step 1.
2. GitHub → repository **Settings → Secrets and variables → Actions →
   New repository secret**: name `SUPABASE_DB_URL`, value = that URI.
3. Each time new migrations are added: GitHub → **Actions** →
   *ACADEMY DZ — deploy database migrations* → **Run workflow**.

## Step 3 — Configure logins and e-mails (≈ 10 min)

1. Supabase → **Authentication → Sign In / Providers → Email**:
   keep *Enable Email provider* and *Confirm email* **on**; set
   *Minimum password length* to **8**.
2. Supabase → **Authentication → URL Configuration**:
   - **Site URL:** your site address, e.g. `https://academy-dz.vercel.app`
     (update it later if you buy a domain).
   - **Redirect URLs:** add `https://academy-dz.vercel.app/**`
3. Supabase → **Authentication → Emails → Templates**. For each template,
   open the matching file in `academy-dz/supabase/templates/` on GitHub,
   tap **Raw**, copy everything and paste it into the *Message body*:

   | Supabase template | File | Subject |
   |---|---|---|
   | Confirm signup | `confirm-signup.html` | تأكيد حسابك في ACADEMY DZ |
   | Reset password | `reset-password.html` | إعادة تعيين كلمة المرور |
   | Change email address | `change-email.html` | تأكيد تغيير البريد الإلكتروني |

4. **Sending e-mails to real users (required before launch).** Supabase's
   built-in mailer only sends a handful of e-mails per hour, for testing.
   Create a free account at an e-mail provider (for example **Brevo** or
   **Resend**), verify your sending domain there, then fill in
   Supabase → **Authentication → Emails → SMTP Settings** with the host,
   port, user and password the provider gives you. Sender name: `ACADEMY DZ`.

## Step 4 — Put the website online with Vercel (≈ 5 min)

1. Open **vercel.com** → sign in with GitHub → **Add New… → Project** →
   import this repository (allow Vercel access to it when asked).
2. **Root Directory:** tap *Edit* and choose **`academy-dz`**. The framework
   is detected automatically (Next.js).
3. **Environment Variables** — values come from Supabase →
   **Project Settings → API Keys** (and *Data API* for the URL):

   | Name | Where to find it | Secret? |
   |---|---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL, `https://xxxx.supabase.co` | no |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | *Publishable key* (`sb_publishable_…`) | no (public by design) |
   | `SUPABASE_SECRET_KEY` | *Secret key* (`sb_secret_…`) | **yes — Vercel only** |
   | `NEXT_PUBLIC_SITE_URL` | your site address (optional) | no |
   | `CHARGILY_SECRET_KEY` | card payments, see step 6 (optional) | **yes — Vercel only** |

4. Tap **Deploy**. After about 2 minutes you get the address of your site.
5. Vercel publishes the **production** site from the `main` branch. Until
   this work is merged into `main`, Vercel shows it as a *Preview*
   deployment of its branch; you can also change *Settings → Git →
   Production Branch*.
6. If the final address differs from what you typed in step 3.2, update the
   Supabase *Site URL* and *Redirect URLs*.

**Check:** open `https://your-site/api/health`. `"status":"ok"` means the site
and the database work; `"degraded"` means a setting is wrong (the details are
on the platform status page after step 5 — the public link reveals none on
purpose). A build that stops with *ACADEMY DZ configuration problems* names
the variable to fix (usually a secret placed in a `NEXT_PUBLIC_` variable).

## Step 5 — Make yourself the super administrator (≈ 2 min)

1. Open your new site → **إنشاء حساب** → create your own account → confirm it
   from the e-mail.
2. Supabase → **SQL Editor** → *New query*, type (with your e-mail):

   ```sql
   select public.bootstrap_super_admin('your-email@example.com');
   ```

   → **Run**. This works only once: when a super admin exists, roles are
   managed from the dashboard.
3. Sign out and sign in again: you now land on **الإدارة العامة**.

## Step 6 — First settings

In the dashboard open **الإدارة العامة → إعدادات المنصة** (on a phone: the
☰ menu at the top). From there you can:

- open or close new registrations (the database itself refuses sign-ups
  while closed);
- open or close teacher applications;
- require (or not) a content manager's approval before a course is published;
- set the support e-mail shown in the footer;
- write the bank transfer instructions (CCP / BaridiMob) shown to students
  who pay by transfer.

Changes apply immediately and are recorded in **سجل العمليات** (audit log).

Then open **خطط الاشتراك** to create your plans (until there is one, the
landing page honestly states that offers will be announced) and, if you
want, **رموز التخفيض** for promotions.

### Card payments with Chargily (optional, ≈ 10 min)

Payment by transfer works without this. To accept CIB and Edahabia cards:

1. Create an account on **pay.chargily.com** and open *Developers corner*.
2. Copy the **test** secret key (`test_sk_…`) first. In Vercel add the
   variable `CHARGILY_SECRET_KEY` (secret, never `NEXT_PUBLIC_`) and make
   sure `SUPABASE_SECRET_KEY` is set too, then redeploy.
3. In Chargily, set the webhook URL to
   `https://your-domain.dz/api/webhooks/chargily`.
4. Make a test payment with Chargily's test card; the payment page turns
   «مدفوع» by itself and an invoice appears.
5. When Chargily has approved your account, replace the key with the
   **live** key (`live_sk_…`) and redeploy. The mode follows the key.

---

### Checklist

- [ ] Supabase project in *West EU (Paris)*
- [ ] `all-migrations.sql` executed successfully
- [ ] Site URL + Redirect URLs set
- [ ] 3 Arabic e-mail templates pasted
- [ ] Custom SMTP configured (before inviting real users)
- [ ] Vercel project with Root Directory `academy-dz` and 3–4 variables
- [ ] Super admin bootstrapped
- [ ] Bank transfer instructions written, first plan created
- [ ] (optional) `CHARGILY_SECRET_KEY` set and webhook URL registered
- [ ] Nightly encrypted backup turned on and tested once ([BACKUPS.md](BACKUPS.md))
- [ ] Dashboard → حالة المنصة shows no red item
- [ ] Actions → *ACADEMY DZ — smoke test* green against your address

### Troubleshooting

| Symptom | Fix |
|---|---|
| The landing page says the curriculum cannot be loaded | Check the two `NEXT_PUBLIC_SUPABASE_*` variables in Vercel, then *Redeploy*. |
| The confirmation e-mail link says "link invalid" | The link was already used or is older than 24 h: sign in, or use "forgot password". |
| E-mails never arrive | Configure custom SMTP (step 3.4); check the spam folder. |
| `bootstrap_super_admin` says "No registered user" | Create and confirm the account on the site first, then retry with the same e-mail. |
