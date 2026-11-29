# Putting StockWise online

One Node.js server runs the API **and** serves the website, so you only deploy one thing.

```
Browser ──HTTPS──> Render (backend/server.js) ──> MongoDB Atlas (production database)
                     ├─ /api/...  → API
                     └─ /         → Frontend/InventoryManagement.html
```

## 1. Production database (MongoDB Atlas)
1. In Atlas, create a **new cluster or project for production**. Don't reuse your test database.
2. Under **Database Access**, add a user with a long random password.
3. Under **Network Access**, add `0.0.0.0/0`, because Render's IP addresses change. The strong password protects it.
4. Under **Connect → Drivers**, copy the URI and use the database name `inventory_management`.
5. Turn on **Backups** if your plan has them. Otherwise use `npm run backup` (see below).

## 2. Email for "forgot password" (Resend, free plan)
1. Sign up at https://resend.com and add and verify your domain. To test without a domain, use `onboarding@resend.dev`, which only sends to your own email.
2. Create an **API key**.
3. Use the key as `RESEND_API_KEY`, and set `EMAIL_FROM` to something like `StockWise <no-reply@yourdomain.com>`.

Without these settings the app still works, but reset emails are only printed in the server log.

## 3. Hosting (Render)
1. Push the code to GitHub (on `main`).
2. In Render, go to **New → Blueprint**, pick the repository, and Render reads `render.yaml`.
3. Fill in the secret values when Render asks:
   | Variable | Value |
   |---|---|
   | `MONGODB_URI` | production Atlas URI |
   | `APP_URL` | e.g. `https://stockwise.onrender.com` (later your domain) |
   | `RESEND_API_KEY`, `EMAIL_FROM` | from step 2 |
   `JWT_SECRET` is generated automatically. `NODE_ENV=production` and `TRUST_PROXY=1` are already set.
4. Deploy. When `/api/health` shows `OK`, open the site.
5. If you already have products in a database without businesses, run the migration once from the Render **Shell**:
   `npm run migrate:businesses -- your@email.com "Your Business"`

The free plan sleeps after inactivity, so the first visit then takes about 30 seconds. Use a paid instance for real customers.

## 4. Your own domain
1. Buy a domain (for example a `.kz` domain from a local registrar, or Namecheap or Cloudflare).
2. In Render, go to **Settings → Custom Domains → Add**, then create the DNS record Render shows you.
3. HTTPS is automatic.
4. Change `APP_URL` to `https://yourdomain`.

## 5. Backups
```sh
cd backend
npm run backup                                   # saves backend/backups/<date>/
npm run restore -- backups/<date-folder> --yes   # REPLACES current data with the backup
```
Backups contain real customer data, so they are kept out of git (see `.gitignore`). Store copies somewhere safe, such as an encrypted drive or cloud storage. Atlas paid tiers also make automatic snapshots.

## 6. Security checklist before real customers
- [ ] `JWT_SECRET` is long and random (Render generates it).
- [ ] `NODE_ENV=production` is set (it turns on HTTPS-only headers).
- [ ] The production Atlas user has a strong password, and the test database is separate.
- [ ] `.env` is never committed.
- [ ] Password reset emails arrive (test it once).
- [ ] You have tested a backup **and** a restore on a copy.
- [ ] A lawyer has reviewed the Terms of Service and Privacy Policy (Phase 4).

## Settings reference
See `backend/.env.example` for every variable with an explanation.
