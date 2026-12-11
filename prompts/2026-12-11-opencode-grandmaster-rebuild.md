# OpenCode session record — grandmaster frontend rebuild (2026-12-11)

Tool: OpenCode (Muse Spark). This file is a derived record written by the
assistant at the end of the session summarising the work; it is NOT a native
tool export. The native-export gap described in `provenance/README.md` applies
to this session as well.

## What happened

1. The owner asked to install a list of design skills and apply them to the
   project, using multiple agents. Most named skills were already installed
   globally; missing-on-demand installs were added later (impeccable,
   ui-audit, AccessLint accessibility skills).
2. Two candidate projects existed in the workspace. Parallel audit agents
   assessed both (TicketBox Python/Django app vs. a TypeScript "Will Call"
   restart). TicketBox was selected as canonical: 132 TDD commits with
   co-author trailers, 638 backend tests, and brief-complete deliverables.
   The other app was frozen as a sibling scratch project.
3. Test-first fixes landed: destructive-confirm safe focus, toast
   enter/exit + dismiss + error lifetime, admin/search/add-seats error
   association with first-invalid focus, lazy-route error boundary,
   stored-session shape validation. A deep frontend audit (Hallmark,
   make-interfaces-feel-better, web-design-guidelines, vercel-react-best-
   practices lenses) produced the remaining defect list.
4. Design research (web): NZ Design Week, DICE, Ruhrtriennale, Melbourne
   Recital Centre precedents; microinteraction literature (NN/g, Saffer,
   ACM 2021, ACHI 2026). Four directions were explored side-by-side in
   `design-explorations/dashboard-rebuild.html`; the Playbill hybrid was
   implemented: masthead hero, ruled listings grouped by month, category
   colour-block + label taxonomy, torn booking coupon, counter-slip picker,
   sold-out/booked stamps, square-corner system, real font weights.
5. Bugs found by the verification gates: stored-session validation rejected
   numeric backend user ids (whole E2E suite red at login; fixed test-first);
   a 50-thread booking test failed from PostgreSQL `too many clients` caused
   by idle dev-server connections (CONN_MAX_AGE=600), not by app logic.
6. Final verification: Vitest 248/248, Playwright 33/33 (incl. new axe-core
   accessibility gate, zero violations), pytest 638 passed + 19 slow passed,
   coverage 98% backend / 91.01% statements frontend, ruff/mypy/migrations
   clean, Hallmark sloplint 0 FAIL, AccessLint login scan clean.
7. Commits: `feat: rebuild the frontend as a Playbill programme`
   (7ee53a2 in the assessment repo at time of writing) followed by the
   docs/evidence commit carrying this record. Every commit carries an
   AI co-author trailer.

## Owner direction (paraphrased)

Install and use the best skills per task; do not improvise design rules —
follow templates, books, research and skill instructions; audit the whole
frontend deeply; use multiple agents; make the result indistinguishable
from expert professional work.
