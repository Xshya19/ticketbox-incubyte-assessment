# TicketBox test report

## Current working checkout

Verified the current frontend pass on 12 December 2026 UTC with PostgreSQL and system Chromium. Browser tests ran from an isolated source copy with a fresh `npm ci` install. The Django suite used the project virtual environment. All test data came from disposable databases and synthetic accounts.

Application and test commit: `b9d274bb662a3c69017ddba5f469c9f2475f5288`. The final bundle contains this commit and the following release-document update.

| Suite | Passed | Coverage or scope |
| --- | ---: | --- |
| Django and PostgreSQL | 660 | 97.26% statement coverage, above the 90% project threshold |
| Optional performance and scale | 19 | Pagination, query counts and booking history on seeded datasets |
| React and Vitest | 275 | 92.35% line coverage and 87.37% branch coverage |
| Chromium and Playwright | 35 | All browser journeys passed on a clean install with retries disabled. |
| Firefox ESR and Selenium | 1 | A separate end-to-end check covered registration, highlight navigation, filtering, booking, opening the saved pass and cancellation. |

Ruff lint and formatting, mypy, system checks, migration drift, ESLint and the production frontend build passed. The previous clean-install check passed on both stacks and the updated dependencies returned zero advisory hits in npm and pip-audit. The main production chunk was about 149 kB gzip and the main stylesheet about 12 kB gzip.

### Latest visual and interaction checks

- The unfiltered dashboard displays actual events with one highlight per available category. Navigating among them keeps keyboard focus on the selected arrow. Reduced-motion mode disables the entrance transitions. The spotlight is omitted when filters are active.
- Chromium displayed the first event title at 390 × 844 and 1440 × 900. The 390px event page showed the ticket selector and booking action without scrolling. The 320px review and expanded history both fit the viewport.
- The organizer editor was checked at 320, 360, 390, 640, 768, 1024, 1280 and 1920 CSS pixels. Explicit single-column grid sizing resolved a 24px overflow in the Schedule section on smaller screens.
- Invalid search precision now produces a field error. The timezone regression spans the 23-hour calendar day in Chicago. A search, event detail and return journey restored the selected category.
- With two tickets open, the print action included one selected pass. ZXing decoded the printed QR to the selected booking ID. The other guest and screen controls were absent from extracted PDF text.
- The account-loading state now provides a page heading and status. Login and registration passed the AccessLint checks. Hallmark returned zero failures. Its white-color suggestions concern contrast and the QR quiet zone. Its staff success warning was checked against real confirmed and cancelled API responses.
- A reload during initial session restoration could spend a rotating token twice. A fresh access token now avoids that extra request. Expired access and invalid sessions exercise the refresh and login paths in the browser suite.
- The admin test helper now waits for the table and active page before looking for a row. The previous helper could start searching during the loading state and wait for an incorrectly named pagination control.

## Issues verified and fixed

| Area | Reproduced issue | Result |
| --- | --- | --- |
| Installation | The pinned pytest-env release required pytest 9.1.1 while the project pinned pytest 8.4.2. A new environment could not install the test tools. | Matched pytest-env 1.10.0 with pytest 9.1.1. [pytest-env metadata](https://pypi.org/project/pytest-env/1.10.0/). |
| Dependency advisories | The package audit flagged the old Django REST Framework runtime and the old pytest development tool. | Updated the pins to Django REST Framework 3.18.2 and pytest 9.1.1. [Django REST Framework package](https://pypi.org/project/djangorestframework/3.18.2/), [pytest release](https://github.com/pytest-dev/pytest/releases/tag/9.1.1). |
| Account boundaries | One tab could retain its previous account and booking cache while the credentials changed in a second tab. | Account changes replace private cache and route state. Requests and late responses are rejected if their account changes. A live two-tab test confirmed that signing out removes the previous account's booking view. |
| Organizer inventory | Saving a venue change with an older seat count could increase capacity after another person booked. | The organizer's baseline is compared under the existing row lock. Metadata changes preserve live inventory. Conflicting intentional seat edits return `409 INVENTORY_CHANGED` without partial writes. Unchanged local dates preserve the original timestamp, including the repeated daylight-saving hour. |
| Booking history | Returning to a recently visited booking list could hide the newly issued pass for up to the cache window. | Successful booking invalidates the history query. The focused regression uses the same fresh query cache for both visits. |
| Seat display | The admin table could show the old seat count after a successful seat addition while the event list refetched. | The table uses the confirmed inventory from the mutation response while the list refreshes. |
| Local launcher | An existing dependency directory could keep outdated packages after a manifest change. | The launcher syncs both manifests. A disposable startup check verified the upgrade and a second start without reinstalling. |
| Search recovery | Active filters disappeared when nothing matched. | Individual filter buttons stay available with zero results, preserve the other constraints and move focus to the updated results. |
| Accessible purchase | The seat warning lacked contrast on the dark booking panel, and the copy button's accessible name differed from its visible label. | The warning uses a light stage text color and the copy button uses its visible label. The live pass journey runs axe on the warning state, the issued pass and staff verification. |
| Mobile ticket | Expanding a ticket nested its QR under a narrow date column and pushed it well below the initial viewport. | The open pass uses the full card width. On phones the QR precedes the long ticket details. A software decoder matched the same booking reference on the issued pass, the 320px expanded booking and a 144dpi render of the PDF. [Mobile pass](screenshots/13-ticket-mobile.png). |

The rendered review also covered keyboard disclosure, focus after confirmation, copy feedback, Escape and focus restore for dialogs, reduced motion, visible form boundaries and responsive reflow. The first event title fit at 390 × 844 and 1440 × 900. Axe found zero serious or critical issues on the exercised states. For source decisions and the precise contrast pairs, see the [frontend audit](frontend-visual-refresh.md).

## Release boundaries

These checks cover local Chromium, Firefox ESR and PostgreSQL. A software decoder confirmed that the QR references match the selected bookings. Physical scanners, simultaneous refresh rotation in separate tabs, human screen-reader use, remote CI and production hosting require separate verification. Staff lookup reads booking status and party details.

The Git bundle includes the final commit and verifies locally. The stored assessment PDF timestamp precedes the initial repository commit by about an hour. The original invitation timestamp and exact submission URL are unavailable here. Original AI transcript exports remain incomplete for several earlier sessions. [Assessment audit](assessment-audit.md), [conversation provenance](../prompts/provenance/README.md).

## Previous committed release

- Date of verification: 2026-12-11
- Application and test commit: `c5416af` (deep audit fix wave on the Playbill rebuild)
- HEAD after that commit is docs/evidence only; no code changed after `c5416af` for the counts below.
- Local environment: Kali GNU/Linux, Python 3.14.10, PostgreSQL 18.7, Node.js 24.23.0, npm 11.21.3, system Chromium
- Browser setup: Django on port 8000, Vite on port 5173, disposable PostgreSQL database containing the local demo fixtures
- GitHub Actions: the workflow is included and awaits its first run on a remote

## Results

| Suite | Passed | Failed | Selection |
| --- | ---: | ---: | --- |
| Backend pytest | 640 | 0 | Default suite. 19 opt-in tests deselected. |
| Backend timed smoke tests | 19 | 0 | `-m slow` in a separate test database. |
| Frontend Vitest | 249 | 0 | 29 test files. |
| Browser journeys | 33 | 0 | Chromium: 31 journey/polish specs + 2 axe-core accessibility scans (zero violations on login, dashboard, detail, bookings, admin). |

The default backend suite covered **97.09%** of 859 statements across the configured Django packages and passed the 90% gate. Frontend branch coverage was 88.02%, function coverage was 89.04%, line coverage was 93.27%, and statement coverage was 91.34%.

## Commands and checks

Run from a repository clone with the prerequisites in the [README](../README.md). Set a local `DATABASE_URL` and install the development requirements before running Python checks.

```sh
(cd backend && .venv/bin/pytest -q --cov-fail-under=90 -p no:cacheprovider)
(cd backend && .venv/bin/pytest -m slow -q --no-cov -p no:cacheprovider)
npm --prefix frontend run test:coverage
(cd backend && .venv/bin/ruff check . && .venv/bin/ruff format --check .)
(cd backend && .venv/bin/mypy && .venv/bin/python manage.py makemigrations --check --dry-run)
npm --prefix frontend run lint
npm --prefix frontend run build
```

Ruff lint and formatting passed with 73 Python files correctly formatted. Mypy found no issues across 48 source files. Django reported no migration changes. ESLint and the TypeScript/Vite build passed. The final build emitted 435.48 kB of JavaScript and 43.70 kB of CSS before compression, or 136.37 kB and 8.57 kB gzip, respectively. Hallmark's sloplint (`--scope app`) reported 0 FAIL findings after fixes (2 REFLEX pure-white-card findings waived on the record in the CSS stamp). AccessLint's live-DOM scan of the login page reported no violations; authenticated surfaces are covered by the axe gate above.

PyJWT emitted two warnings in tests deliberately signing malformed token fixtures with a short signing key. Vitest emitted jsdom navigation warnings from tests that exercise browser location changes.

## Behavior pinned by the regressions

| Behavior | Evidence |
| --- | --- |
| Concurrent booking | Ten attempts against five seats produce five bookings and five rejections, with zero remaining seats. The synchronized concurrency test separately pins the lock-loser error. |
| Inventory and price | Cancellation restores the reserved seats once. Reseeding preserves edited event data and prior bookings. Price snapshots and large frontend totals retain their decimal precision. |
| Auth hardening | Login is throttled per (IP, email), register/refresh per IP; refresh tokens rotate and the presented token is blacklisted; logout revokes server-side; registration enforces Django password validators with a 128-char cap. |
| Account changes | The booking query includes the account identifier. Delayed refresh success, failure and retry from a previous account cannot overwrite, clear or reuse the current session. |
| Event start | The Book action disables and Cancel is removed while a page stays open. Open confirmations close at the cutoff and the action rechecks the deadline before sending work to the server. |
| Navigation and management | Search terms and page restore from the URL and through login. Opening later admin pages and deleting a last-page event are covered. |

## Browser journeys

The suite uses `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium npm --prefix frontend run e2e` with a live local backend and Playwright's Vite server. Tests create isolated event fixtures and synthetic accounts. They try to cancel and delete created fixtures, and the disposable database is used for test users. The browser cases cover registration, search, price and quantity, booking, refunds and restocking, errors and retry, admin checks, refresh, keyboard focus, and reduced motion.

## Responsive and accessibility review

A separate Chromium run used production frontend assets and a dedicated seed database. Dashboard, event detail, bookings and admin were checked at 360×844, 390×844, 768×1024, 1280×900 and 1920×1080 (a 320px source review is recorded in the [frontend audit](frontend-audit.md)). After stacking the event title and badge on narrow screens, the final check found no clipping or horizontal overflow and no console, asset or API errors in those scenarios.

In the confirmation dialog, Enter opened the dialog, Tab and Shift+Tab wrapped, and Escape closed it and returned focus. Reduced motion removed the transition and immediately showed the final success mark.

Hallmark's local rendered audit found a 1.32:1 outline on two login inputs. The new control border computes to 4.07:1 against white and 3.81:1 against the paper surface. The repeated rendered pass cleared the input contrast finding. The 2026-12-11 rebuild re-ran sloplint to 0 FAIL (see the [design audit](design-and-skill-audit.md) source map) and added the axe gate; formal WCAG conformance still needs a human screen-reader pass, which the automated checks do not replace.

## Screenshots and deployment

The [nine screenshots](../README.md#screenshots) are from a local run with a synthetic attendee and demo organizer. The capture database was discarded after verification. Hosting remains optional and has not been tested on Render or Vercel.
