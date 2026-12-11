# Codex conversation — Beauvoir (luna_final_review)

- Source session ID `01a2636f-1418-7860-924e-33004e6b7910`
- Started at `2026-12-11T04:49:13.758Z` UTC
- Recorded through `2026-12-11T04:51:40.033Z` UTC
- Status at the snapshot is **completed**.
- Parent session ID `01a260a8-b5fa-7e03-9a8c-e41640ee172d`

See the [transcript inventory](CODEX-TRANSCRIPTS.md) for source coverage and redactions.

## Assistant final · 2026-12-11T04:51:40.033Z

~~~text
- **High correctness risk — event deletion can erase a successful booking.** [`delete_event()`](<REDACTED_LOCAL_PATH>) checks for confirmed bookings, then deletes without locking the event. A buyer can commit a booking between those steps; deletion then cascades it, despite the buyer receiving 201. Verify with a coordinated two-connection PostgreSQL race. Acceptable outcomes: booking rejected, or deletion rejected with `HAS_CONFIRMED_BOOKINGS`; never a successful booking that disappears.

- **High correctness risk — concurrent event edits can corrupt seat accounting.** [`update_event()`](<REDACTED_LOCAL_PATH>) calculates the seat delta from a previously loaded event and saves absolute seat values without locking. A concurrent booking can have its decrement overwritten. Verify by pausing an admin edit after its read, booking tickets, then completing the edit; check `total_seats - seats_available` against confirmed tickets and ensure cancellation does not exceed capacity.

- **Security risk before public deployment — no login or registration throttling.** The auth endpoints are public, and the audit tests document that rapid attempts are not throttled. The project report defers throttling to pre-deployment; treat it as a launch blocker for a publicly reachable service, not a local-demo defect.

- **Invalid/overstrict test assumption — exact race-loser error under 20/50 threads.** The deep concurrency tests require every loser to return `SEATS_UNAVAILABLE`, but the booking service returns `INVALID_TICKET_COUNT` when a request’s initial read happens after inventory is already depleted. That can depend on thread scheduling, so this outcome alone does not prove overselling or a booking defect. Keep assertions on successful-booking count, final inventory, and booking rows; assert the error code only for requests known to have passed the initial check before inventory changed.

I found no high-severity regression in the recent frontend changes on read-only inspection. The checked-in test report predates the reported 613/40 audit result, so I could not map that aggregate to specific failing tests.
~~~
