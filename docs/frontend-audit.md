# TicketBox frontend audit

This audit covers discovery, detail, booking history, account screens and admin. It combines a Luna source review with Chromium checks against the local Django and PostgreSQL stack. Frontend Design, Make Interfaces Feel Better, Vercel's Web Interface Guidelines and React Best Practices, Hallmark, and the webapp-testing workflow informed the review.

## Findings and fixes

| Priority | Finding | Change and acceptance evidence |
| --- | --- | --- |
| High | At 390×844 the full hero and filters put the first card at y=1,229. The first title started below the screen. | The header and hero are shorter. Keyword search stays visible. A 44px disclosure button exposes the advanced filters below 640px. At 390px the first card starts at y=619 and its full title is visible. |
| High | Event names competed for width with the category and clipped in the 360px detail heading. | The card title owns the full content width. The category lives beside the booking action. Detail stacks the badge and title on narrow screens, and long strings wrap safely. |
| High | Keyboard focus had no skip path. It could return to the document body after a route change or a remounted search form. | The first Tab exposes Skip to content. Enter focuses the content container. Changes between page paths focus the new route content, and submitting a search focuses the results region. Async errors announce their summary while retaining Retry. |
| High | Hallmark measured only 1.32:1 for the login field boundary. | Account, search, quantity and admin inputs share a warm boundary token. Its contrast is 4.07:1 against white and 3.81:1 against paper. The rendered login check cleared the field-edge finding. |
| High | A delayed refresh could update or clear a different session. Private bookings also needed distinct cache entries. | Account IDs scope booking query keys. A previous session's refresh cannot mutate or retry under the new session. Regression coverage includes delayed success, failure and concurrent refreshes. |
| Medium | A click or Enter on registration could trigger duplicate requests, and field errors had no accessible association. | The submitting state and a synchronous guard allow one request. Login and registration mark invalid inputs and connect the field messages. Focus moves to the first invalid input after the message is rendered. |
| Medium | An open page could display outdated Book or Cancel controls after the event began. | The event timestamp triggers a UI update. Pending confirmations close at the cutoff, and mutations recheck eligibility. The server still validates the final request. |
| Medium | Admin management stopped after the first 50 events, and the shared paginator rendered one element per page. | Admin uses the API count and a 10-item page. Deleting the last item on a page restores a valid page. A 1,000-page dataset displays a bounded page window with the current, first and last pages. |
| Medium | Attendees loaded the organizer code in the first bundle. | The admin list and edit form now load only when an admin opens their routes. The production build emits separate chunks. See the measured sizes in the [test report](TEST_REPORT.md). |
| Medium | Action icons lacked a consistent source and size. | The project pins Lucide React and uses named imports for search, filtering, pagination and the ticket stepper. Text or accessible names still identify every action. Decorative SVGs are hidden from accessibility APIs. |

## Route and state checks

| Route | What was checked |
| --- | --- |
| Dashboard | Upcoming, loading, no matches, retry, applied filters, URL and Back, advanced filter disclosure, and event-card availability. Keyword search applies on submission. |
| Event detail | Normal, sold out, started, unavailable, quantity validation, exact decimal totals, confirmation, duplicate activation, and the success state with reduced motion. |
| My bookings | Empty state, owner-only cache, retry, confirmed and cancelled states, eligible cancellation, and expired deadline. |
| Admin | Role guard, add and edit workflows, duplicate event code, delete protection, adding seats, current page metrics, desktop table, mobile cards, and empty/error states. |
| Account | Registration and login, password mismatch, duplicate registration, pending protection, field error focus, and continuation of an authenticated search link. |

The manual Chromium review covered 320, 360, 390, 768, 1280 and 1920 CSS px across the routes under review. At 390 px the mobile filter button opened with Enter, keyboard users could skip the header, and both the attendee and admin headers fit for the captured accounts. The dialog's Tab, Shift+Tab, Escape and reduced-motion checks are recorded in the [test report](TEST_REPORT.md). These checks establish the tested behavior in Chromium.

## Icon library decision

| GitHub project | Relevant characteristic |
| --- | --- |
| [Lucide](https://github.com/lucide-icons/lucide) | Typed React components, consistent outline strokes, and named imports that allow tree shaking. Selected for TicketBox. |
| [Heroicons](https://github.com/tailwindlabs/heroicons) | Strong Tailwind integration with outline and multiple solid sizes. |
| [Iconoir](https://github.com/iconoir-icons/iconoir) | A large library with thin 24px strokes and React support. |

The selected icons are 16px next to control labels and 18px in the stepper. All use the button's color. The 44px hit target stays separate from the drawn glyph. Previous, Next, Search, Filters, Increase tickets and Decrease tickets remain the names of their controls. See [Lucide's React guide](https://lucide.dev/guide/react) and [accessibility guidance](https://lucide.dev/how-to/accessibility). The [upstream license notice](../frontend/public/lucide-license.txt) ships with the frontend.

## Remaining frontend work

| Priority | Next improvement | Acceptance |
| --- | --- | --- |
| Medium | ~~Connect every admin edit field's error to that input and focus the first invalid input after a failed save.~~ **Done 2026-12-11:** `AdminEventForm` pairs every field (including category) with `aria-invalid`/`aria-describedby` and focuses the first invalid field in DOM order on client and API failures; the same pattern now covers search filters and AddSeats. | Keyboard submit verified by unit tests in `AdminEventForm.test.tsx` / `SearchFilters.test.tsx`. |
| Medium | Locale-specific date formatting. **Partly done 2026-12-11:** weekday/month/time now come from `Intl.DateTimeFormat` (still `en-IN` by product choice) with invalid-date guards; multi-locale support remains future work. | Compare list, detail and booking dates across locales and time zones, including a day boundary. |
| Medium | Test real assistive technology and two additional browser engines. Current browser evidence is Chromium, now including an axe-core gate (zero violations) and an AccessLint live-DOM scan of login. | Run VoiceOver or NVDA and Safari/Firefox on the essential journeys, and measure text reflow at zoom. |
| Low | ~~Add a route-loading error recovery state for lazy chunks.~~ **Done 2026-12-11:** `RouteErrorBoundary` wraps the lazy routes with retry + home recovery and resets on navigation. Measuring first visit on a throttled mobile profile remains open. | Failed-chunk retry verified in `RouteErrorBoundary.test.tsx`. |

The [design and skill audit](design-and-skill-audit.md) records reference choices and tool scope. The [assessment audit](assessment-audit.md) keeps frontend quality work separate from the remaining conversation provenance requirement.
