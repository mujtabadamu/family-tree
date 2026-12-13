# Family Tree

A fast, private family tree website. Import your tree from MyHeritage (or any genealogy app) as a GEDCOM file, explore it as an interactive chart, search anyone instantly, edit together with relatives, and export it back out at any time.

**Stack:** Next.js 16 (App Router, Server Actions) · React 19 · PostgreSQL · Prisma · NextAuth · Tailwind CSS 4

## Getting started

Needs Node.js 20.9+ and PostgreSQL 14+.

```bash
# 1. PostgreSQL (macOS, Homebrew)
brew install postgresql@17 && brew services start postgresql@17
createdb familytree

# 2. Configure
cp .env.example .env        # set DATABASE_URL, NEXTAUTH_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD

# 3. Install, create tables, create the admin account
npm install
npm run setup

# 4. Run
npm run dev                 # http://localhost:3000
```

Sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`, open **Manage**, and import your GEDCOM file.

## Bringing your tree over from MyHeritage

1. On myheritage.com go to **Family tree → Manage trees → Export to GEDCOM**.
2. MyHeritage emails you a download link. Download the `.ged` (or `.zip`) file.
3. In this app open **Manage**, then drop the file in. You see a preview (people, families, what will be added, updated or removed) before anything is saved.

Re-importing a newer export later is safe. People are matched by MyHeritage's `_UID`, so their pages, links and "this is me" connections keep working. The file is treated as the source of truth: it replaces the tree's contents.

**Export** (Manage → Download .ged) writes standard GEDCOM 5.5.1 that MyHeritage, Ancestry, FamilySearch, Gramps and others can open. You can optionally leave out living people's details.

## What's inside

| Area                                                                  | Where                       |
| --------------------------------------------------------------------- | --------------------------- |
| GEDCOM parser, importer, exporter, date handling                      | `src/lib/gedcom/`           |
| Database ↔ GEDCOM (batched import with stable ids, export loader)     | `src/lib/tree-io.ts`        |
| Tree layout (ancestors above, descendants below, no overlaps)         | `src/lib/tree-layout.ts`    |
| Relatives, search and relationship naming ("2nd cousin once removed") | `src/lib/graph.ts`          |
| Interactive tree (pan/zoom/pinch, keyboard, side panel)               | `src/components/tree/`      |
| Edit actions (add relative, edit, delete, unlink)                     | `src/app/actions/people.ts` |
| Database schema                                                       | `prisma/schema.prisma`      |

**Data model.** It mirrors GEDCOM: a `Person` belongs to `Family` records as a partner or as a child (`FamilyChild`, with pedigree such as adopted). This handles remarriage, half-siblings, single parents and adoption without special cases. Events, sources/citations and media are kept, so an import followed by an export loses nothing.

**Privacy.** Visitors who aren't signed in see deceased relatives in full, living relatives by name only, and people marked private not at all. Members are **Viewer** (sees everything), **Editor** (can also edit and export) or **Admin** (can also import and manage members).

**Speed.** The whole tree is sent to the browser once as compact, gzipped JSON (cached with ETags), so moving around the tree and searching need no further requests. A 6,000-person tree imports in about 1.5 seconds.

## Deploying (Vercel + Neon, free)

1. **Neon** (neon.tech): create a project. From _Connect_, copy two connection strings:
   the **pooled** one (host contains `-pooler`) and the **direct** one (pooling off).
   Add `&connect_timeout=15` to the end of both (the free database sleeps when idle).
2. **Vercel** (vercel.com): _Add New → Project_, import this GitHub repository and the
   `revamp` branch (or merge it into `master`). Before deploying, add these environment variables:

   | Name                    | Value                               |
   | ----------------------- | ----------------------------------- |
   | `DATABASE_URL`          | Neon pooled string                  |
   | `DATABASE_URL_UNPOOLED` | Neon direct string                  |
   | `NEXTAUTH_SECRET`       | output of `openssl rand -base64 32` |
   | `NEXTAUTH_URL`          | `https://<your-project>.vercel.app` |
   | `NEXT_PUBLIC_SITE_NAME` | e.g. `Nakwashiri Family Tree`       |

   The `vercel-build` script runs the database migrations automatically on every deploy.

3. **Create the admin account** once, from your computer:

   ```bash
   DATABASE_URL="<Neon direct string>" DATABASE_URL_UNPOOLED="<Neon direct string>" \
   ADMIN_EMAIL="you@example.com" ADMIN_PASSWORD="<a strong password>" npm run db:seed
   ```

4. Sign in on the live site and import your GEDCOM under **Manage**. Vercel accepts
   uploads up to about 4.5 MB: for a bigger file, upload it zipped.

## Quality and security checks

Installed automatically by `npm install` (husky). You need [gitleaks](https://github.com/gitleaks/gitleaks#installing) (`brew install gitleaks`).

| When           | What runs                                                                                                       |
| -------------- | --------------------------------------------------------------------------------------------------------------- |
| `git commit`   | gitleaks scans staged files for secrets, then ESLint + Prettier fix the staged files                            |
| commit message | must follow [Conventional Commits](https://www.conventionalcommits.org): `feat: …`, `fix(import): …`, `docs: …` |
| `git push`     | `npm run ci:check`: typecheck, lint, tests, format check, `npm audit` (high+), gitleaks, build                  |
| GitHub         | the same checks in `.github/workflows/ci.yml`; Dependabot opens weekly update PRs                               |

Run `npm run format` to format everything, `npm run security` for the audit and secret scan.

## Scripts

| Command                              |                                                              |
| ------------------------------------ | ------------------------------------------------------------ |
| `npm run dev`                        | Development server                                           |
| `npm run build` / `npm start`        | Production build / server                                    |
| `npm test`                           | Unit tests (GEDCOM round-trip, dates, layout, relationships) |
| `npm run typecheck` / `npm run lint` | Type-check / lint                                            |
| `npm run db:migrate`                 | Apply database migrations                                    |
| `npm run db:seed`                    | Create or reset the admin account from `.env`                |
