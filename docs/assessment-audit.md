# Incubyte assessment audit

The four-page assessment calls for a full-stack ticket booking system, a Git history showing test-driven development, setup and screenshots in the README, a test report, and AI usage evidence. TicketBox is the single deliverable. The skill and design references inform the work described in the [design audit](design-and-skill-audit.md).

## Requirements and evidence

| Requirement | Implementation and evidence |
| --- | --- |
| Real database and protected API | PostgreSQL, Django REST Framework and JWT. The required routes and the added staff verification route are listed in the [API reference](../README.md#api-reference). |
| Unique event code and admin actions | Model and service constraints protect event codes and inventory. Role checks apply to create, update, delete and add-seats. The React Admin page has edit forms, seat controls, a desktop table and mobile cards. |
| Upcoming events and search | Upcoming list and pagination come from the API. Search covers name, venue, category, date and price. Submitted filters and page can be restored from the browser URL, including through login. |
| Booking quantity and inventory | An integer count is validated, the event is locked and seats are decremented in one PostgreSQL transaction. A constraint prevents negative inventory. The backend snapshots the booking record and decimal total. The frontend calculates the displayed total in integer paise. |
| Cancellation | Only the owner can cancel before the start. The service records the change and restores inventory once. The browser rechecks the deadline when acting on an open confirmation. Server time remains authoritative. |
| Own booking history | The API scopes results to the authenticated owner. The browser scopes the cache to the current session and synchronizes account changes between tabs. A confirmed booking shows a named group QR pass. |
| Responsive React interface | Search, booking, cancelled and sold-out states, admin, and account routes are present. See the [screenshots](../README.md#screenshots) and [browser results](TEST_REPORT.md). |
| Red, Green, Refactor | The Git history contains separate test and implementation commits for booking and cancellation. Recent focused tests cover demo startup persistence, booking totals, session changes, deadlines and pagination. See the [test report](TEST_REPORT.md). |
| Readiness evidence | Local setup, API reference, screenshots, test report, and AI usage disclosure are in the [README](../README.md). Deployment is optional. Hosting configuration is included for a preview. |
| Native AI histories or public shares | **Open.** The available Codex records preserve visible conversation text in derived Markdown. Eight earlier Muse records explicitly disclose reconstruction. Other early records have unverified completeness. See [conversation provenance](../prompts/provenance/README.md) for what was found and what native evidence is still needed. |
| Final packaging | **Open.** The existing bundle verifies at the previous committed snapshot. The latest implementation and checks are recorded in the [working checkout test report](TEST_REPORT.md), pending a refreshed submission package. |

## Release decisions

- Discovery combines one interactive highlight with a chronological lineup. The [current design audit](frontend-visual-refresh.md) explains the responsive layouts, original category artwork and printable passes.
- The list available to organizers covers upcoming events. The app refuses to delete an event with confirmed bookings. Deletion can remove cancelled history for that event. An archive and durable cancelled history would need a product decision and another data model change.
- Repeat demo seeding inserts missing fixtures while preserving existing reservations and inventory. Use a fresh demo database when you need fixture dates relative to today.
- The stored assessment PDF is timestamped December 10, 2026 at 10:27 CST. The initial repository commit `321490f` was made at 11:27 CST the same day. The recorded assessment file therefore predates the fresh repository's first commit by one hour. The original invitation timestamp and actual submission link are unavailable in the files here. Upload the regenerated bundle through the link in your invitation.
- The submitted commit is `b9d274bb662a3c69017ddba5f469c9f2475f5288`. The bundle is generated from that revision and verifies locally.

## Work handed to agents

| Workstream | Model selection | What the integrator checks |
| --- | --- | --- |
| UI review, pagination, URL search and browser failure triage | GPT‑6 Luna | Review the affected screens with existing data. Preserve keyboard access, last-page deletion, filter back navigation and existing booking behavior. Read the rendered state when a browser check fails. |
| Assessment, inventory, cutoff and session review | GPT‑6.2 Sol | Tie each finding to a requirement and file. Reproduce a separate regression with a controlled state, fix the cause, and verify the affected suite and shared state. |
| Evidence and packaging | GPT‑6 Luna or GPT‑6.2 Sol according to the task | Capture the real UI with synthetic accounts, report measured results, retain provenance, and verify that the bundle advertises the final canonical commit. |

Use the [finalization plan](superpowers/plans/2026-12-11-ticketbox-finalization.md) to repeat the release work after any code change. Refresh the conversation evidence and regenerate the bundle after adding any recovered original histories.
