# Standardize Tech Stack Tags & Interactive Admin Tag Picker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create a standardized tech stack tags config, update normalization logic and tests, migrate database tags/seed files, and enhance the Admin Project and Freelance editors with an interactive click-to-select tag picker.

**Architecture:** Define the canonical 44 tech stack tags in `src/lib/tech-stack-config.ts` with synonym normalization mapping. Update `normalizePortfolioTags` and `syncTags` to adhere strictly to this config. Create a reusable Astro admin component `TechStackPicker.astro` that lets users click tags to toggle selection and auto-generates comma-separated values for the underlying form. Execute a migration script to clean and standardize the MySQL database (`tags`, `project_tags`, and `freelance_projects.tech_stack_json`) and project seed files.

**Tech Stack:** Astro 7, TypeScript, Drizzle ORM / MySQL2, Bun (`bun:test`), Tailwind CSS v4.

**Spec:** Standardized list of 44 tags requested by user:
`AWS, Bootstrap, CI/CD, CodeIgniter, Docker, Express, FastAPI, Fastify, Gemini API, Git, Javascript, jQuery, Kafka, LangChain, Laravel, Livewire, Lumen, MongoDB, MUI, MySQL, Nextjs, Nodejs, Nuxtjs, OpenRouter API, pgvector, PhoneGap, PHP, PostgreSQL, Prisma, Puppeteer, Python, Python Scrapy, Qdrant, React, React Native, Redis, SPA, Supabase, Tailwind, Technical SEO, TypeScript, Vuejs, Vuetify, WSO2 ESB`.

## Global Constraints

- Tech stack tags must strictly conform to the 44 standardized names with proper casing.
- Normalization must map synonyms (`Tailwind CSS` -> `Tailwind`, `NodeJs` / `Node.js` -> `Nodejs`, `VueJs` / `Vue` -> `Vuejs`, `ReactJs` / `React.js` -> `React`, `Bootstrap CSS` -> `Bootstrap`).
- Deprecated/unmapped non-tech tags (such as `AI-assisted development`, `xxx`, `Sequelize`) are removed.
- Admin editors (`/admin/projects/[id]` and `/admin/freelance/[id]`) must preserve the existing input element ID contract (`proj-tags` and `fl-tech`) with comma-separated values so server actions and existing test suites continue working seamlessly.
- `bun test`, `bun run typecheck`, and `bun run check` must pass without regressions.

## Review Focus

1. **Tag Picker search and toggle UX:** User can click a tag to add/remove, search/filter through 44 tags, and see active tags clearly as removable badges with synced comma-separated output.
2. **Database tag deduplication and referential integrity:** Merging tags like `Tailwind CSS` -> `Tailwind` and `Vue` -> `Vuejs` must re-link `project_tags` without throwing primary key duplicate errors (`ON DUPLICATE KEY IGNORE` or checking first).
3. **Freelance JSON arrays:** `freelance_projects.tech_stack_json` must contain valid JSON string arrays of standardized tags.
4. **Seed JSON consistency:** Updating `src/seed/projects/*/project.json` ensures future `portfolio:import` calls do not re-introduce non-standard tags (`Tailwind CSS`).
5. **Backwards compatibility:** `normalizePortfolioTags` maintains compatibility with existing unit tests while applying new standard mappings.

---

### Task 1: Centralized Tech Stack Config & Normalizer

**Files:**
- Create: `src/lib/tech-stack-config.ts`
- Modify: `src/lib/portfolio-data.ts:71-86`
- Modify: `src/actions/index.ts:55-86`
- Test: `tests/unit.test.ts`

**Interfaces:**
- Produces:
  - `STANDARDIZED_TECH_STACK_TAGS: readonly string[]` (44 tags)
  - `TAG_SYNONYMS: Record<string, string>`
  - `normalizeTechStackTag(raw: string): string | null`
  - `normalizePortfolioTags(rawTags: string[]): string[]`

- [ ] **Step 1: Write unit tests in `tests/unit.test.ts`**

Add tests asserting:
1. `normalizePortfolioTags(['Node.js', ' node.js ', 'Kafka', ''])` returns `['Nodejs', 'Kafka']`.
2. `normalizePortfolioTags(['Tailwind CSS', 'VueJs', 'Vue', 'ReactJs', 'Bootstrap CSS'])` returns `['Tailwind', 'Vuejs', 'React', 'Bootstrap']`.
3. `normalizePortfolioTags(['AI-assisted development'])` filters out unknown/excluded non-standard tags if configured, or maps known synonyms.
4. `STANDARDIZED_TECH_STACK_TAGS` contains exactly 44 tags including `Tailwind`, `Nodejs`, `Vuejs`, `React`, `FastAPI`, `OpenRouter API`, `Gemini API`.

- [ ] **Step 2: Run unit test to verify failure**

Run: `bun test tests/unit.test.ts`
Expected: FAIL because `Tailwind CSS` -> `Tailwind` mapping does not exist yet.

- [ ] **Step 3: Implement `src/lib/tech-stack-config.ts` and update `src/lib/portfolio-data.ts` & `src/actions/index.ts`**

1. Define `STANDARDIZED_TECH_STACK_TAGS` array with the exact 44 items.
2. Define `TAG_SYNONYMS` map (handling case-insensitive variations, `.js` suffixes, `Tailwind CSS` -> `Tailwind`, `Vue` -> `Vuejs`, `Bootstrap CSS` -> `Bootstrap`, `ReactJs` -> `React`, `NodeJs` -> `Nodejs`).
3. Update `normalizePortfolioTags` to apply the synonym map and maintain deduplication while preserving display casing from standard tags.
4. Update `syncTags` in `src/actions/index.ts` to utilize `normalizePortfolioTags`.

- [ ] **Step 4: Run unit tests to verify they pass**

Run: `bun test tests/unit.test.ts`
Expected: PASS.

---

### Task 2: Database Migration & Seed Standardization Script

**Files:**
- Create: `scripts/standardize-db-tags.ts`
- Modify: `src/seed/projects/b2b-payment-automation/project.json`
- Modify: `src/seed/projects/poolpack-marketplace/project.json`
- Modify: `src/seed/projects/white-label-hotel-mobile/project.json`
- Modify: `src/seed/projects/indihome-loyalty-platform/project.json`

**Interfaces:**
- Consumes: `STANDARDIZED_TECH_STACK_TAGS`, `normalizePortfolioTags`, `db`, `tags`, `projectTags`, `freelanceProjects`.
- Performs:
  - Standardizes `src/seed/projects/*/project.json` (`Tailwind CSS` -> `Tailwind`).
  - Ensures all 44 standardized tags exist in MySQL `tags` table with `kind = 'tech'`.
  - Re-links `project_tags` rows from legacy tags (`Tailwind CSS`, `Vue`) to their canonical equivalents (`Tailwind`, `Vuejs`).
  - Deletes obsolete/deprecated tags (`xxx`, `Sequelize`, `Tailwind CSS`, `Vue`) from `tags`.
  - Updates `tech_stack_json` in `freelance_projects` with normalized arrays.

- [ ] **Step 1: Write and run `scripts/standardize-db-tags.ts`**

Script steps:
1. Ensure all 44 standardized tags exist in `tags` table.
2. Query all `project_tags` joined with `tags`. Re-link any project attached to `Tailwind CSS` (id 24) to `Tailwind` (id 36), and `Vue` (id 33) to `Vuejs` (id 3).
3. Remove unused/non-standard tags from `tags` table (`xxx`, `Sequelize`, `Tailwind CSS`, `Vue`).
4. Read all rows from `freelance_projects`, parse `techStackJson`, normalize tags with `normalizePortfolioTags`, and update `techStackJson`.
5. Update seed files in `src/seed/projects/` to replace `Tailwind CSS` with `Tailwind`.

- [ ] **Step 2: Verify database contents**

Run verification query verifying:
- Exactly 44 tech tags exist in `tags` table.
- All 14 main projects have valid, standardized tags in `project_tags`.
- All 12 freelance projects have normalized JSON tags in `freelance_projects`.

---

### Task 3: Interactive `TechStackPicker.astro` Admin Component

**Files:**
- Create: `src/components/admin/TechStackPicker.astro`
- Modify: `src/pages/admin/projects/[id].astro`
- Modify: `src/pages/admin/freelance/[id].astro`

**Interfaces:**
- Props:
  - `inputId: string` (e.g. `'proj-tags'` or `'fl-tech'`)
  - `initialTags: string[]`
  - `label?: string`
  - `hint?: string`
- Behavior:
  - Renders a hidden/synced input with `id={inputId}` containing the comma-separated tags (`tag1, tag2, ...`).
  - Renders "Selected Tags" area with removable badge chips (`[Tag Name ×]`).
  - Renders a search input (`Cari tag teknologi...`).
  - Renders "Available Tags" cloud: 44 clickable chips grouped or sorted alphabetically.
  - Clicking an available tag toggles it (adds to selected if not selected, removes if selected).
  - Selected tags in the cloud show active visual styling (accent background, checkmark).
  - Automatically updates the comma-separated `input.value` whenever tags are toggled.

- [ ] **Step 1: Implement `src/components/admin/TechStackPicker.astro`**

Implement component with clean styling matching the Admin CMS theme (`var(--accent)`, `var(--border-subtle)`, `var(--bg-elevated)`), client-side interactivity (search filter, toggle tag, remove chip, auto-sync comma-separated string to `#${inputId}`).

- [ ] **Step 2: Integrate `TechStackPicker` into `src/pages/admin/projects/[id].astro`**

Replace the manual text input with:
```astro
<TechStackPicker
  inputId="proj-tags"
  initialTags={tagNames}
  label="Tech Stack Tags"
  hint="Klik tag untuk memilih atau membatalkan pilihan. Tag otomatis diformat dengan koma."
/>
```

- [ ] **Step 3: Integrate `TechStackPicker` into `src/pages/admin/freelance/[id].astro`**

Replace the manual text input with:
```astro
<TechStackPicker
  inputId="fl-tech"
  initialTags={techStack}
  label="Tech Stack"
  hint="Klik tag untuk memilih atau membatalkan pilihan. Tag otomatis diformat dengan koma."
/>
```

---

### Task 4: Integration Verification & Regression Testing

**Files:**
- Modify/Run: `tests/integration.test.ts`
- Run: `bun test`
- Run: `bun run typecheck`
- Run: `bun run check`
- Run: `bun run build`

- [ ] **Step 1: Run full test suite**

Run: `bun test`
Expected: All tests pass.

- [ ] **Step 2: Run typecheck and astro check**

Run: `bun run typecheck && bun run check`
Expected: Clean output with 0 errors.

- [ ] **Step 3: Run static content build check**

Run: `bun run build:content`
Expected: Clean content materialization.
