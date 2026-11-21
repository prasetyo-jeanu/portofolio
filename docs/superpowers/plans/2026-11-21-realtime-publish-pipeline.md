# Realtime Publish & Static Build Pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform the Publish & Static Build Pipeline into a realtime experience with Server-Sent Events (SSE), a live 4-stage stepper, streaming terminal logs, and zero-reload in-place DOM updates in the admin dashboard.

**Architecture:** Introduce an in-memory event bus and active state manager in `src/lib/publish.ts` that emits stage milestones and real-time process stdout/stderr log lines during builds. Expose an SSE endpoint at `/api/admin/publish/stream.ts` delivering live events to authenticated admin sessions. Update `src/pages/admin/publish/index.astro` and `src/pages/admin/index.astro` to consume the SSE stream, displaying an interactive stepper and live scrolling terminal, and injecting finished job cards directly into the DOM without calling `window.location.reload()`.

**Tech Stack:** Astro 7, TypeScript, Node.js EventEmitter, Bun (`Bun.spawn`, `ReadableStream`), Server-Sent Events (`EventSource`), Drizzle ORM / MySQL2, Tailwind CSS v4.

**Spec:** Approach A (SSE Stream + Live Stepper & In-Place UI) approved by user.

## Global Constraints

- Authentication: `/api/admin/publish/stream` must verify `locals.user` and reject unauthorized requests with 401.
- Zero Full-Page Reload: The admin UI on `/admin/publish` and `/admin/` must not call `window.location.reload()` on publish or rollback; all status badges, logs, and job history items must update dynamically via DOM manipulation.
- Streaming Safety: Event listeners on the server-side EventEmitter must be cleaned up when the client disconnects or aborts the SSE request to avoid memory leaks.
- Realtime Process Output: Child process output from Astro build and Pagefind must stream to clients line-by-line or chunk-by-chunk rather than buffering entirely until process exit.
- Backwards Compatibility: `actions.triggerPublish` and `actions.triggerRollback` maintain their existing return types.
- All existing tests (`bun test`), typecheck (`bun run typecheck`), and Astro check (`bun run check`) must pass without regressions.

## Review Focus

1. **SSE lifecycle and memory leak prevention:** Aborting or closing the browser tab must remove listeners from `publishEmitter`.
2. **Initial state synchronization:** Opening `/admin/publish` while a build is already running in another tab or background must immediately show the running job and stream subsequent logs.
3. **Live stdout/stderr streaming:** Process output from `bun astro build` and `bunx pagefind` must stream to the SSE clients while running.
4. **DOM insertion without reload:** On completion, the new job details card must be prepended to the jobs list with correct formatting, status colors, and expandable logs without refreshing the page.
5. **Rollback handling:** Rollback execution should also update UI in-place without page refresh.

---

### Task 1: Realtime Event Emitter & Streaming Command Execution in `src/lib/publish.ts`

**Files:**
- Modify: `src/lib/publish.ts`
- Test: `tests/publish-realtime.test.ts`

**Interfaces:**
- Produces:
  - `publishEmitter: EventEmitter`
  - `getActivePublishState(): ActivePublishState`
  - Events:
    - `'state'`: `ActivePublishState`
    - `'stage'`: `{ stage: PublishStage, message: string }`
    - `'log'`: `{ line: string, timestamp: string }`
    - `'complete'`: `{ jobId: number, status: 'success' | 'failed', summary: string, errorMessage?: string }`
  - Enhanced `runCommandCapture`: streams output lines through a callback as chunks arrive.

- [ ] **Step 1: Write unit tests in `tests/publish-realtime.test.ts`**

Test that:
1. `getActivePublishState()` returns idle state initially.
2. `publishEmitter` emits `'stage'` and `'log'` events when triggered.
3. Streamed lines are collected in `getActivePublishState().logs`.

- [ ] **Step 2: Run test to verify failure**

Run: `bun test tests/publish-realtime.test.ts`
Expected: FAIL because `publishEmitter` and `getActivePublishState` are not yet implemented.

- [ ] **Step 3: Implement streaming execution and event bus in `src/lib/publish.ts`**

1. Define `PublishStage` enum/type: `'idle' | 'materialize' | 'build' | 'pagefind' | 'deploy' | 'complete'`.
2. Define `ActivePublishState` interface and tracking variable.
3. Export `publishEmitter` and `getActivePublishState()`.
4. Update `runCommandCapture` to read stdout/stderr via `ReadableStream` chunks and fire `onLine` callback.
5. In `runPublishPipeline`, emit:
   - Stage 1: `materialize` ("Materializing published database content to MDX...")
   - Stage 2: `build` ("Running Astro SSG build...")
   - Stage 3: `pagefind` ("Generating Pagefind search index...")
   - Stage 4: `deploy` ("Deploying client build to live directory...")
   - Stage 5: `complete` ("Publishing pipeline complete.")
6. In `rollbackPreviousBuild`, emit rollback stage events and status.

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun test tests/publish-realtime.test.ts`
Expected: PASS.

---

### Task 2: Server-Sent Events (SSE) Route `/api/admin/publish/stream.ts`

**Files:**
- Create: `src/pages/api/admin/publish/stream.ts`
- Create: `src/pages/api/admin/publish/status.ts`
- Test: `tests/publish-realtime.test.ts`

**Interfaces:**
- `GET /api/admin/publish/stream`:
  - 401 if unauthenticated.
  - 200 `text/event-stream` with headers `Cache-Control: no-cache`, `Connection: keep-alive`.
  - Pushes `'init'` event with current active state.
  - Pushes `'stage'`, `'log'`, `'complete'` events as they occur.
  - Cleans up listener on `request.signal.onabort`.
- `GET /api/admin/publish/status`:
  - JSON endpoint returning `{ isRunning, activeState, recentJobs }`.

- [ ] **Step 1: Write integration tests in `tests/publish-realtime.test.ts`**

Test that:
1. Unauthenticated request to `/api/admin/publish/stream` returns 401.
2. Authenticated request receives `text/event-stream` Content-Type and initial state data.

- [ ] **Step 2: Implement `/api/admin/publish/stream.ts` and `/api/admin/publish/status.ts`**

Implement using Web `ReadableStream` and `TextEncoder` standard for SSE in Astro SSR.

- [ ] **Step 3: Run tests to verify they pass**

Run: `bun test tests/publish-realtime.test.ts`
Expected: PASS.

---

### Task 3: Interactive Realtime Admin UI on `/admin/publish` & Dashboard

**Files:**
- Modify: `src/pages/admin/publish/index.astro`
- Modify: `src/pages/admin/index.astro`

**Interfaces:**
- UI Elements in `src/pages/admin/publish/index.astro`:
  - Live Build Panel (`#live-build-panel`):
    - 4-Stage visual stepper:
      - 1: Materialize (DB &rarr; MDX)
      - 2: Static Build (Astro SSG)
      - 3: Search Index (Pagefind)
      - 4: Live Deploy (Atomic Swap)
    - Live Terminal Window (`#live-terminal`): monospace scrolling log viewer with clear/copy controls.
    - Duration timer badge (`#live-timer`).
  - Dynamic Jobs List (`#jobs-list`):
    - Dynamically prepends newly completed job cards with full details, status badges, and expandable log sections.
  - Zero `window.location.reload()`.

- [ ] **Step 1: Update `src/pages/admin/publish/index.astro`**

1. Add live stepper and terminal markup (hidden by default unless a job is running or triggered).
2. Connect `EventSource('/api/admin/publish/stream')`.
3. Handle incoming events (`stage`, `log`, `complete`):
   - Update stepper active/complete states.
   - Append log lines to live terminal and auto-scroll.
   - When complete: show alert, enable buttons, and dynamically insert new job card at top of `#jobs-list`.
4. Replace `window.location.reload()` with in-place DOM updates for both publish and rollback.

- [ ] **Step 2: Update `src/pages/admin/index.astro`**

1. Remove `window.location.reload()` from dashboard publish button handler.
2. Connect to publish status / SSE stream to show live build progress and update publishing status card in-place.

---

### Task 4: End-to-End Verification & Regression Testing

**Files:**
- Run: `bun test`
- Run: `bun run typecheck`
- Run: `bun run check`
- Run: `bun run build:content`

- [ ] **Step 1: Run full test suite**

Run: `bun test`
Expected: All tests pass.

- [ ] **Step 2: Run TypeScript and Astro diagnostics**

Run: `bun run typecheck && bun run check`
Expected: 0 errors.

- [ ] **Step 3: Trigger build verification**

Run: `bun run build:content`
Expected: 0 errors.
