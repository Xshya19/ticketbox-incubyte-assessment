# TicketBox Finalization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish and verify the single TicketBox assessment app, its evidence, and the required submission bundle.

**Architecture:** Preserve the React 19/Vite/Tailwind v4 frontend and Django REST/PostgreSQL backend. Complete the in-flight shared UI fixes, then verify all behavior against the real stack, refresh evidence from the final tree, and package only committed canonical-repository files.

**Tech Stack:** React 19, TypeScript, Vite, Tailwind CSS v4, Vitest, Playwright, Django REST Framework, PostgreSQL, pytest, ruff, mypy, Git bundle.

**Spec:** [TicketBox design decision](../specs/2026-12-11-ticketbox-competition-design.md) and the supplied Event Ticket Booking System Incubyte assessment PDF.

The [assessment audit](../../assessment-audit.md) tracks the requirements. The [test report](../../TEST_REPORT.md) records the measured results. The [AI record inventory](../../../prompts/provenance/README.md) tracks transcript provenance.

## Global Constraints

- Keep the app and all assessed flows in the canonical repository; do not combine sibling scratch projects.
- Preserve API contracts, race-safe booking transactions, authentication, authorization, and existing supported search fields.
- Use existing Tailwind v4 theme tokens and the Inter/Archivo type system; do not add another styling system or an animation dependency.
- Use only real event data and claims; seed demo records are labelled as demo data.
- Preserve keyboard operation, focus-visible states, reduced-motion support, and meaningful accessible labels.
- Keep copied Danny.md material out of the MIT assessment bundle; the source skill is CC BY-NC 4.0.
- Every source commit must include `Co-authored-by: OpenAI Codex <openai@openai.com>`.
- Run tests only for the requested verification and report measured results from the final commit.
- Do not include local credentials, local database state, build caches, or machine-specific paths in the bundle.

## Review Focus

- **Mobile width leakage:** At 360px, the admin table previously expanded the page to 598px; prove the root stays at viewport width and the mobile management cards remain readable.
- **Stale or inaccessible modal close:** Prove close animation, immediate hidden dialog semantics, focus restoration, Escape/backdrop behavior, and reduced-motion behavior.
- **Booking race and availability:** Keep the server authoritative; prove two buyers cannot consume the same last seat and no stale frontend state bypasses the API guard.
- **Ticket quantity and money boundaries:** Prove blank/invalid/over-available quantities settle correctly and large totals do not overflow their supported integer/decimal representation.
- **Release evidence drift:** Prove README, test report, screenshots, AI records, commit history, and bundle describe the exact final tree.

---

## File Map

- `frontend/src/App.tsx`: shared navigation and responsive header.
- `frontend/src/pages/AdminPage.tsx`: desktop semantic table and mobile event cards.
- `frontend/src/pages/EventDetailPage.tsx`: responsive event/booking-panel layout.
- `frontend/src/components/{AddSeatsControl,TicketPicker,ConfirmModal}.tsx`: touch targets, seat picking, and accessible modal transition.
- `frontend/src/styles/tokens.css`, `frontend/src/index.css`: design and motion tokens, including the contrast for form edges.
- `frontend/src/hooks/useSearch.ts`, `frontend/src/auth/returnPath.ts`: preserve search and page through a reload or authentication.
- `frontend/src/hooks/useEventStarted.ts`, `frontend/src/api/client.ts`: refresh local deadline state and isolate token refresh by session.
- `frontend/src/utils/format.ts`: display API decimal prices using integer paise.
- `frontend/tests/`: regression tests for responsive layout, picker values, modal state, and user journeys.
- `README.md`, `docs/TEST_REPORT.md`, `docs/screenshots/`: evidence and local demo instructions.
- `prompts/`: available conversation evidence, redaction notes and the open native export gap.
- `start.sh`, `LICENSE`: portable local setup and accurate license declaration.
- `outputs/Tiwari-Aayush-Udayraj.bundle`: final verified bundle, generated outside the repository.

## Tasks

### Task 1: Finish the in-flight responsive and interaction polish

**Files:**
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/pages/AdminPage.tsx`
- Modify: `frontend/src/pages/EventDetailPage.tsx`
- Modify: `frontend/src/components/AddSeatsControl.tsx`
- Modify: `frontend/src/components/TicketPicker.tsx`
- Modify: `frontend/src/pages/EventDetailPage.tsx`, `frontend/src/utils/format.ts`
- Modify: `frontend/src/hooks/useSearch.ts`, `frontend/src/auth/returnPath.ts`
- Modify: `frontend/src/components/ConfirmModal.tsx`
- Modify: `frontend/src/styles/tokens.css`
- Modify: `frontend/src/index.css`
- Test: `frontend/tests/AdminPage.test.tsx`, `frontend/tests/EventDetailPage.test.tsx`, `frontend/tests/TicketPicker.test.tsx`, `frontend/tests/deep-modal-toast.test.tsx`, `frontend/tests/e2e/deep-journeys.spec.ts`

**Interfaces:**
- Consumes: Existing routes, hooks, API types, event statuses, and `ConfirmModal` props.
- Produces: The same behavior and endpoint contract with responsive presentation, 44px mobile controls, and a shared reduced-motion-aware modal transition.

- [ ] **Step 1: Confirm the regression cases exist** for the admin semantic table/cards, 360px overflow, 768px event detail, picker controls, and modal open/close states.
- [ ] **Step 2: Run focused tests** with `cd frontend && npm test -- --run tests/AdminPage.test.tsx tests/EventDetailPage.test.tsx tests/TicketPicker.test.tsx tests/deep-modal-toast.test.tsx` and inspect any failures against the changed markup.
- [ ] **Step 3: Complete the mobile presentation** without changing API semantics; keep the semantic table for desktop and expose a mobile card layout. Ensure the header wraps without collisions and interactive targets are at least 44px where the layout allows.
- [ ] **Step 4: Complete the modal transition** with exact transition properties, shorter close timing, immediate inert/hidden close semantics, focus preservation/restoration, and a reduced-motion no-delay path.
- [ ] **Step 5: Re-run focused tests** and capture measured scroll widths at 360px, 390px, 768px, and 1280px; confirm root scroll width equals viewport width.
- [ ] **Step 6: Commit the self-contained UI change** with the required Codex co-author trailer.

### Task 2: Apply the selected visual direction and named-skill checks

**Files:**
- Modify: `frontend/src/pages/DashboardPage.tsx`
- Modify: `frontend/src/components/EventCard.tsx`
- Modify: `frontend/src/components/SearchFilters.tsx`
- Modify: `frontend/src/components/TicketPicker.tsx`
- Modify: `frontend/src/index.css`
- Modify: `frontend/src/styles/tokens.css`
- Test: `frontend/tests/DashboardPage.test.tsx`, `frontend/tests/EventCard.test.tsx`, `frontend/tests/SearchFilters.test.tsx`, `frontend/tests/TicketPicker.test.tsx`

**Interfaces:**
- Consumes: Current `EventItem`, `EventFilters`, seeded event data, TicketBox theme tokens, and the approved direction in the design spec.
- Produces: A compact lineup-first discovery experience, clear ticket-state hierarchy, and small interaction polish with no new package dependency.

- [ ] **Step 1: Add or confirm assertions** for honest event count/filter results, visible price/availability, and no change to supported search fields.
- [ ] **Step 2: Apply small craft improvements** including tabular numerals for changing totals, brief button feedback, input boundary contrast, and reduced-motion handling. Verify large decimal totals stay exact in both the picker and the confirmation.
- [ ] **Step 3: Preserve the primary booking path** and the existing visual identity; do not add an invented rating, testimonial, or metric.
- [ ] **Step 4: Run the focused frontend suite and inspect at 390px and 1280px.**
- [ ] **Step 5: Run a Hallmark app audit, inspect the rendered login route and document the findings.** Check URL restoration through login, long event names at the narrow viewport, and field contrast.
- [ ] **Step 6: Commit the visual pass separately** with the required co-author trailer.

### Task 3: Verify the complete application at the final code head

**Files:**
- Read/verify: all `backend/` and `frontend/` source/tests/configuration.
- No test-report edits until all commands finish.

**Interfaces:**
- Consumes: Tasks 1–2 changes and the documented local PostgreSQL setup.
- Produces: Exact pass/fail counts, coverage, lint/type/build/migration results, and E2E evidence.

- [ ] **Step 1: Run backend tests and coverage** with the canonical PostgreSQL test database; record pytest count and actual coverage output.
- [ ] **Step 2: Run backend static checks**: `ruff check`, `ruff format --check`, `mypy`, and `python manage.py makemigrations --check --dry-run`.
- [ ] **Step 3: Run frontend tests and coverage** with Vitest; record exact files, tests, and four coverage metrics.
- [ ] **Step 4: Run frontend checks**: `npm run lint` and `npm run build`.
- [ ] **Step 5: Run full Playwright E2E** against Django + Vite + PostgreSQL; record all outcomes and triage every failure before changing either code or a test expectation.
- [ ] **Step 6: Inspect the final app at 360px, 390px, 768px, 1280px, and 1920px;** verify focus, modal close/reopen, reduced motion, sold-out states, and no console/network errors on core paths.
- [ ] **Step 7: Commit only after the full verification set is green** or clearly document any intentionally deferred, non-blocking item.

### Task 4: Refresh user-facing evidence and export AI records

**Files:**
- Modify: `README.md`
- Modify: `docs/TEST_REPORT.md`
- Replace/update: `docs/screenshots/*.png` and screenshot descriptions
- Create: `prompts/Codex-*.md` for every available root and agent conversation
- Keep/verify: existing Muse/Ember session files and attribution

**Interfaces:**
- Consumes: Final committed tree, output of Task 3, canonical session JSONL logs, and PDF transcript requirements.
- Produces: Claims and artifacts that describe the exact verified deliverable.

- [ ] **Step 1: Export every available user-visible Codex root/agent record** in order; preserve wording, label role/source, redact secrets and local paths only as permitted, and exclude private reasoning/internal tool telemetry.
- [ ] **Step 2: Reconcile the README's claim** with what can actually be exported; remove any unsupported assertion that every original session is present.
- [ ] **Step 3: Capture the final dashboard, event detail, search, bookings, admin, form, login, and mobile screens** from the real app with clean data; remove references to stale/throwaway data.
- [ ] **Step 4: Regenerate `docs/TEST_REPORT.md` and README counts** from Task 3 outputs; list the command, runtime, environment, commit, coverage, and any unverified GitHub CI job accurately.
- [ ] **Step 5: Document known product limits** including upcoming-only management, cancelled history after event deletion, and the status of optional hosting. Document startup requirements, locked dependency versions and a bootstrap path without the local demo admin.
- [ ] **Step 6: Verify every README link and screenshot reference** resolves in the repo.
- [ ] **Step 7: Commit documentation/evidence** with the required co-author trailer.

### Task 5: Build and verify the assessment bundle

**Files:**
- Verify: root `LICENSE`, `.gitignore`, `start.sh`, `README.md`, `prompts/`, screenshots, all commits.
- Create outside repo: `outputs/Tiwari-Aayush-Udayraj.bundle`.

**Interfaces:**
- Consumes: All intended work committed on canonical `main`.
- Produces: A portable local setup, clean history, and a Git bundle containing the correct final `main` ref.

- [ ] **Step 1: Remove scratch artifacts, private `.env`/database state, caches, and any CC BY-NC derivative exploration from the assessment repository/bundle.** Keep the Danny.md skill installation outside the repository.
- [ ] **Step 2: Confirm README license statement matches the root MIT `LICENSE`;** confirm startup uses `./start.sh` and no user-specific absolute paths.
- [ ] **Step 3: Confirm every intended commit has the required co-author trailer** and no unstaged/untracked intended changes remain.
- [ ] **Step 4: Create the requested bundle** from the canonical repo with `git bundle create /path/to/outputs/Tiwari-Aayush-Udayraj.bundle --all`.
- [ ] **Step 5: Run `git bundle verify /path/to/outputs/Tiwari-Aayush-Udayraj.bundle`** and clone the bundle into a temporary directory. Confirm the advertised `main` points to the same final commit.
- [ ] **Step 6: Report the bundle path and exact verification result.**

## Self-review

- **Spec coverage:** UI behavior is covered by Tasks 1–2; full regression and quality checks by Task 3; transcript/screenshots/counts by Task 4; license/setup/history/bundle requirements by Task 5.
- **Task right-sizing:** Each task owns one reviewable deliverable and has an explicit check. Docs wait for real verification; bundle waits for commits.
- **Interfaces:** UI tasks preserve existing APIs. Evidence consumes exact Task 3 outputs. Packaging consumes committed Task 4 artifacts.
- **Review focus:** Mobile width, modal lifecycle, booking concurrency, money/quantity limits, and evidence drift are assigned to Tasks 1, 3, and 4.
- **Proportion:** The plan separates code, verification, evidence, and packaging; it does not restate implementation bodies.
