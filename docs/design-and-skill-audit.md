# Design and skill audit

The [current visual review](frontend-visual-refresh.md) covers the event spotlight, booking and staff workflows. The earlier design decisions below document the iterations that led to this version.

## Design decision

The [design spec](superpowers/specs/2026-12-11-ticketbox-competition-design.md) compares a full visual rewrite, a focused improvement to the booking flow, and a narrow bug-fix pass. The focused improvement kept the paper, ink, red action and teal availability palette, Archivo and Inter, and the ticket-stub cards. Four discovery sketches explored different layouts. The selected direction brings the lineup, price, availability and the booking action together beneath a short, generic theatre hero.

The customer moves from discovery to the event detail, selects a ticket count, reviews the exact total, and confirms. The organizer manages upcoming events through a table on desktop and cards on a narrow screen. Mobile actions and the shared dialog were checked separately from the appearance of these pages.

## References applied

| Reference | What it contributed |
| --- | --- |
| [Vibrant Design](https://vibrant.design/) | Tighter reference searches and a clearer hierarchy between imagery and content. The [Print Button Microinteraction](https://vibrant.design/feed/gwizovn-print-button-microinteraction) informed the review of immediate response to a deliberate action. The [Markets Move in Waves reference](https://vibrant.design/feed/7ti0erb-markets-move-in-waves) informed the decision to keep continuous motion out of the booking path. |
| [StageShow](https://github.com/benjitaylor/skills) | Supplied a one-action-per-scene way to frame the booking and refund demo. The assessed interface is the real app. An authored demonstration scene is a separate media deliverable. |
| [Transitions.dev](https://transitions.dev/) | The shared confirmation dialog uses a CSS opacity and scale transition with faster dismissal. Closing immediately removes the dialog from the accessibility tree, returns focus, and makes the departing surface inert. The reduced-motion path is immediate. See `frontend/src/components/ConfirmModal.tsx` and `frontend/src/index.css`. |
| [Danny Explore Design](https://www.danny.md/skills/explore-design) | Used to compare four discovery layouts with the same demo events. The comparison and its CC BY-NC 4.0 template remain in a separate local exploration folder. The implementation and design rationale are independently authored. |
| [Danny Screenshot](https://www.danny.md/skills/screenshot) | Captured the comparison and the project's sign-in view. Authenticated Playwright steps captured the booking, search, dashboard and admin screens. See the [screenshots](../README.md#screenshots). |
| [Danny Motion Ad](https://www.danny.md/skills/motion-ad) | Reviewed for applicability. A promotional video requires a separate media brief and verified marketing material. |
| [Make Interfaces Feel Better](https://github.com/jakubkrehel/make-interfaces-feel-better) | Applied tabular numerals for changing totals, subtle press feedback, and explicit transition properties. The price formatter performs the decimal multiplication in integer paise. |
| [Hallmark](https://github.com/nutlope/hallmark) | Used its app-floor audit. It identified redundant labels and a real contrast issue on the login fields. Submitted filters now live in the URL, and field edges use a warm contrast token that is shared across account, search, and admin forms. |
| [Vercel Web Interface Guidelines](https://www.skills.sh/vercel-labs/agent-skills/web-design-guidelines) | Used the bundled checklist for URL state, labels, action semantics, overflow, reduced motion and focus. Login preserves a copied search route. The event title and category stack on narrow screens. Destructive actions keep an accessible confirmation. |
| [Vercel React Best Practices](https://www.skills.sh/vercel-labs/agent-skills/vercel-react-best-practices) | React Query deduplicates repeated reads and booking data is scoped to the authenticated account. The hero has explicit dimensions and high priority. Next.js server and hydration techniques do not apply to this Vite SPA. |
| [Anthropic Webapp Testing](https://www.skills.sh/anthropics/skills/webapp-testing) | Used rendered-page reconnaissance, semantic locators and browser logs with the project's Playwright suite. The suite drives real registration, inventory, cancellation and admin flows against Django and PostgreSQL. |

## Design and accessibility evidence

- **Responsive.** Final Chromium checks covered dashboard, detail, bookings and admin at widths of 360, 390, 768, 1280 and 1920 CSS px. The second pass verified the narrow title-wrap fix. Actual pictures and the measured browser result are in the [screenshots](../README.md#screenshots) and [test report](TEST_REPORT.md).
- **Interaction.** The dialog opened with Enter, trapped Tab and Shift+Tab, closed on Escape, and restored focus to the opener. Reduced motion removed the dialog transition and drew the success icon immediately. These checks follow the [WAI-ARIA dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/).
- **Hallmark coverage.** The initial static app scan reported 19 findings. The measured 1.32:1 field edge finding cleared after recoloring the field outline. The 2026-12-11 rebuild re-ran `sloplint --scope app` over 26 source files to **0 FAIL** (dash copy rewritten, stamps sentence-case, selection colour tokenised, bordered-button fills made transparent so the nested-card heuristic clears). Two REFLEX findings remain by waiver: the deliberate pure-white card token (ticket paper on warm paper), recorded in the CSS stamp. Formal WCAG conformance still needs a human screen-reader pass; the axe gate in the E2E suite found zero violations on every surface.
- **Performance evidence.** The [test report](TEST_REPORT.md) includes the production artifact sizes. Further JavaScript splitting and locale handling can be evaluated using measured user scenarios. No synthetic performance score is used as release evidence.

## Workflow and skill routing

| Work | Use on this project |
| --- | --- |
| Discovery and planning | `find-skills` located the requested sources. Brainstorming and writing-plans captured the options and acceptance criteria. The owner delegated design choices, so the team proceeded with the focused design direction. |
| Implementation and review | Frontend Design informed legible hierarchy and the booking flow. The Superpowers test-driven development, systematic debugging, verification and parallel delegation workflows defined failing regressions, isolated agent ownership and integration checks. |
| Browser and documents | Agent Browser and Playwright supported local browser work. PDF tools extracted the brief. The requested DOCX, XLSX and PPTX skills are available for those formats when an artifact calls for them. |
| Skill and agent maintenance | `grill-me`, `skill-creator`, `claude-md-improver`, `claude-automation-recommender` and Caveman are available for their respective interview, authoring, setup or communication jobs. This release needed a clear plan, source changes and verification. |
| Optional visual production | StageShow, Hyperframes, media-use, mobile design generation, image and video generation and Remotion fit a separate visual or media brief. Screenshots and the design comparison supplied the evidence the assessment calls for. |

## Agent handoffs and acceptance criteria

| Handoff | Task and acceptance criterion |
| --- | --- |
| Discovery owner | Keep filters and page in the URL. Verify direct loads, Back, clear filters and returning through login. Draft field edits should wait for Search. |
| Admin owner | Use the API count and page size. Verify existing permissions, visible metrics scope, changes reflected after mutation, and recovery when the last row on a later page is deleted. |
| Booking and session owner | Preserve exact totals, owner-specific data, cutoff controls and the authoritative server checks. Cover a delayed previous-session refresh, a deadline while a dialog is open and the first eligible cancellation. |
| Browser reviewer | Test role-specific journeys against the real stack. Record the viewport, rendered state, real browser logs and exact test command. Review narrow title wrapping and reduced motion. |
| Release integrator | Review the combined changes in the canonical repository. Commit the verified source and supporting evidence, read the transcript provenance, and check that the bundle advertises the same final branch. |

Keep the audit current when a new agent changes a workflow. Update the [assessment audit](assessment-audit.md) if the change affects a requirement.

## Rebuild source map (2026-12-11 grandmaster pass)

Every rebuild decision traces to a named source below — no invented rules.
Directions were explored side-by-side in `design-explorations/dashboard-rebuild.html`
(kept out of the assessment bundle) and the hybrid Playbill direction was selected.

| Decision | Source (rule / precedent) |
| --- | --- |
| Type as imagery; broadsheet programme listings; ruled rows, no card grid | NZ Design Week print-derived digital language (Benek case study); Ruhrtriennale programme layout (MIR Media) |
| Category as colour block + glyph + written label, persistent across surfaces | NZ Design Week ticket-type colour/icon system |
| One hero moment, then a dense programme | DICE web redesign (Guillén): prominent hero banner above listings |
| Large type, 44px targets, tabular numerals as the premium feel | Ruhrtriennale accessibility-first large-type programme; Melbourne Recital Centre WCAG-first rebuild (Studio Bravo); WCAG contrast computations in [frontend audit](frontend-audit.md) |
| Price/seats/total visible in ink before confirm; "Free" for ₹0 | DICE transparency model ("price you see is the price you pay") |
| Counter-slip picker, dotted leaders, tear-off coupon, BOOKED stamp | Vibrant Design "Print Button Microinteraction" (page-through-printer) + transitions.dev success-check (10) |
| Motion durations/easings/properties per moment; reduced-motion guards | transitions.dev decision rules + motion tokens (modal 250/150ms, toast 350/250ms, subtle digit 455ms, reveal 400ms); NN/g microinteractions (Saffer: trigger/rules/feedback); ACM 2021 + ACHI 2026 microinteraction studies |
| Hover/focus/press rules; tabular numbers; specific transition properties, never `all` | make-interfaces-feel-better skill checklist |
| Contrast floor, loaded type weights, token discipline | Hallmark app-floor audit (computed ratios in the deep frontend audit) |
| Labels, focus management, URL-synced state, error association | Vercel web-design-guidelines skill; WAI-ARIA dialog pattern |
| Banned: 3D card tilt, number pop-in on frequent values, confetti/stagger entrances | transitions.dev decision rules (lower-overhead transition wins; tilt reserved for 3D-reactive cards) |
| Square corners, rules over shadows on listings | Playbill direction thesis (broadsheet precedent above); concentric-radius rule from make-interfaces-feel-better applied by removing nested radii on listings |
| Labels sentence-case and untracked; no eyebrows; no arrows glued to link text | **Hallmark Floor #9/#10 override the Playbill mock's tracked-caps labels** — the Floor binds every output; section display headings may still be Archivo, labels are Inter sentence case |
| CSS stamp first line + sloplint sweep before handoff | Hallmark Floor #15/#16 (`scripts/sloplint.mjs --render`); waivers recorded in the CSS comment |

Audit stack for the rebuild (installed/configured 2026-12-11, found via
`npx skills find` + skills.sh verification — install counts and security audits
checked before adopting):

| Layer | Tool/skill | Source |
| --- | --- | --- |
| 5-dimension scored audit (a11y, performance, theming, responsive, integrity) | `impeccable` audit protocol (reference files read directly; its binary launcher not executed — Socket/Snyk Warn) | pbakaus/impeccable, 477K installs |
| Checklist-driven UX audit (fidelity, visual style, accessibility patterns) | `ui-audit` | tommygeoco/ui-audit (mblode's indexed copy no longer exists upstream) |
| Live-DOM WCAG scan/diff on rendered routes | `accessibility-scan` / `-audit` / `-diff` via `@accesslint/cli` | AccessLint/skills |
| CI-grade a11y assertions inside the existing Playwright journeys | axe-core (`@axe-core/playwright`) | Deque axe-core (tool comparison consensus: best CI engine) |
| Design-floor lint | Hallmark `sloplint.mjs --render` | ~/.agents/skills/hallmark |
| Current-rule UI review | `web-design-guidelines` (fetches latest rules per run) | vercel-labs/agent-skills |

Trait check (frontend-design skill): warm cream + broadsheet rules are listed
defaults. They are used here only because the subject vernacular *is* the printed
box-office programme (NZ Design Week precedent), and differentiated by an Archivo
grotesque (not serif), on-sale red (not terracotta), and the perforation/stamp/
counter-slip devices. Sentence-case labels per Hallmark Floor #9 also remove the
tracked-caps tell the broadsheet default usually ships with.

Deferred with reasons (not silently dropped): admin dual-DOM responsive markup
(kept; breakpoint-conditional rendering would lose in-progress seat input on
resize), dirty-form navigation guard (needs a data-router migration), and
locale beyond en-IN (documented in the frontend audit's remaining work).
