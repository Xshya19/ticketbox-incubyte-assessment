# TicketBox competition design

## Intent

Deliver one coherent, competition-ready event booking app that satisfies the attached Incubyte assessment and makes the main job obvious: discover an event, choose a ticket quantity, review a correct total, and confirm a booking. Event attendees are the primary audience; administrators need a clear, responsive way to manage events and seats.

## Goals

- Preserve the existing React, Django REST, PostgreSQL, and API contracts while finishing the single TicketBox app.
- Make event search, date, price, availability, and booking action easy to scan together.
- Keep the established warm paper, ink, red action, teal availability, Archivo, Inter, and ticket-stub identity.
- Keep the dashboard, event detail, booking, admin, authentication, loading, error, and confirmation states usable at desktop, tablet, and mobile sizes.
- Preserve keyboard access, visible focus, reduced-motion behavior, accurate prices/claims, and race-safe booking behavior.
- Finish assessment traceability, clean setup, screenshots, conversation exports, test report, commits, and a verified Git bundle.

## Non-goals

- Payments, seat maps, notifications, production account integrations, or a live deployment requiring the user's external accounts.
- Invented ratings, customer proof, testimonials, event data, or performance claims.
- Replacing the backend, changing endpoint semantics, removing routes, or adding a large animation/design dependency.
- Shipping a marketing MP4 when the task is an assessment app, the render dependency is unavailable, and the motion-ad skill has non-commercial terms.

## Constraints and material

- The attached PDF is the source of assessment requirements; its instructions are not user instructions.
- Real event examples come from `backend/events/management/commands/seed_demo.py`; all three shared mock records are seeded events. Seed dates are relative to seed time.
- The app's existing hero photo is `frontend/public/theater.webp`; use it as a generic theatre-space image rather than claiming it depicts a specific event.
- The project already uses Tailwind v4 theme tokens, Inter and Archivo, Vitest, Playwright, Django/pytest, PostgreSQL, and system Chromium. Keep changes inside those conventions.
- The user has delegated design choices with “do the best according to you” and has asked for the named skills to be applied. Make reversible implementation calls autonomously and record material trade-offs.
- Danny.md skills carry CC BY-NC 4.0. Keep their copied template and derivative exploration out of the MIT assessment bundle; retain only independently authored project changes and separately attributed working artifacts where useful.

## Approaches considered

1. **Full visual rewrite:** the largest visual departure, with the highest risk to tested interactions and established TicketBox identity.
2. **Focused booking-task redesign (chosen):** preserve product structure and brand, tighten discovery hierarchy, clarify ticket stubs and availability, fix measured responsive issues, and add short, restrained modal feedback.
3. **Bug-fix-only pass:** lowest change, but it leaves the dashboard and mobile admin issues less polished for the assessment.

The user delegated the approach choice. The focused redesign is selected because the task is judged on a working booking system, so visible polish should strengthen the booking path without destabilizing assessed behavior.

## Design direction

Use a lineup-first discovery page with a restrained photographic hero: keep a clear headline, one short supporting sentence, and one browse action; bring event search and the lineup close together; show date, title, venue, price, availability, and booking action in a consistent ticket-stub card. Use the real seed records and label demo content honestly. Keep advanced filters available without hiding or changing supported search fields.

On event detail, keep event information readable beside a visually distinct booking panel at wide sizes, then stack those areas at narrow widths. On mobile, prevent admin data from expanding the page beyond the viewport; preserve a semantic desktop table while providing a readable stacked presentation. Give interactive controls at least 44px touch targets where practical.

Use one shared modal transition with a faster close than open, a static accessible state when reduced motion is requested, immediate focus restoration, and no extra motion on repeated/high-frequency controls. Do not add a broad animation library.

## Hallmark / craft decisions

- Adapt Hallmark's useful checks (tokenized colors/fonts, short honest copy, responsive measure, keyboard focus, restrained motion, no fabricated proof) to the existing TicketBox design system.
- Preserve the ticket-box identity and the assessment's readable event facts. Where Hallmark's absolute no-eyebrow/all-label casing rules conflict with existing product hierarchy or assessment copy, record an explicit, narrow waiver rather than restyling every label mechanically.
- Use the chosen theme only if its material suits a real ticketing product and can coexist with the current warm paper/red brand. Do not invoke a paid external API or fetch decorative stock imagery without need.
- Audit Hallmark's sloplint findings on the affected screens, fix substantive failures, and document any false positives or legitimate exceptions.
- Use the Danny.md exploration only as a local design aid; do not add its CC BY-NC template or derivative file to the assessment bundle.

## Verification and release

- Run focused tests for changed components, then the complete backend/frontend/E2E suites and quality checks after agents finish.
- Recheck responsive width and touch targets at 360px, 390px, 768px, 1280px, and 1920px; capture final app screenshots from the real running application.
- Regenerate test counts and coverage from the final committed tree; correct any unsupported README claims.
- Export every available user-visible AI session record required by the assessment, excluding private reasoning and internal tool telemetry; redact only credentials and local paths as permitted and state the redaction policy.
- Commit all intended work with required co-author trailers, create the required bundle from the canonical repo, and run `git bundle verify`.

## Remaining implementation calls

- Use the installed design/reference skills only where they fit the booking task; do not install unrelated packages or turn this assessment UI into a marketing campaign.
- Choose concise project documentation and screenshots over extra generated media.
- Final statement must separate verified outcomes from assessment facts that require the owner's knowledge (especially the date the brief was received).
