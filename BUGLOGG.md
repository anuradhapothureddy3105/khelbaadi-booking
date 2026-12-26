# Task 2: Booking Engine Bug Fixes

## Bug log

| # | Complaint(s) | Symptom (what people saw) | Root cause (file, function, why it was wrong) | Fix | Test that proves it |
| --- | --- | --- | --- | --- | --- |
| 1 | **C9** | Prices on the booking page appeared 100× too high (e.g. `₹1,60,000` for one hour of football, `₹1,40,000` instead of `₹1,400`), with wrong grouping and decimal paise. | `public/format.js`, `formatRupees`: displayed paise as whole rupees and used US number grouping instead of `en-IN`. | Divide paise by 100, format with `en-IN`, and show two decimals only when paise are non-zero. | `test/format.test.js`: “paise are shown as rupees”; “large amounts use Indian grouping (lakh and crore)”; “paise are shown only when they are not zero” |
| 2 | **C5** | Valid `+91`, `91`, leading-zero, spaced, and hyphenated Indian mobile numbers were rejected with `INVALID_PHONE` or treated as different people. | `src/phone.js`, `normalisePhone`: stripped only ordinary spaces and did not remove hyphens or supported country/STD prefixes. | Remove whitespace and hyphens, strip leading `+91` / 12-digit `91` / 11-digit `0`, validate `[6-9]\d{9}`, and store canonical 10 digits. | `test/holds.test.js`: “one phone number may hold at most 2 slots at a time, however it is written”; “invalid phone numbers are refused with 400 INVALID_PHONE” |
| 3 | **C3** | Thursday 5 pm (`17:00`) was charged off-peak (`₹800`) instead of peak (`₹1,400`). | `src/pricing.js`, `priceFor`: used `hour > 17` instead of `hour >= 17`. | Changed the peak threshold check to `hour >= 17`. | `test/pricing.test.js`: “weekday box cricket: off-peak before 17:00, peak from 17:00” |
| 4 | **C4** | On a US/non-IST server, a Monday slot got the weekend surcharge and a Saturday slot got weekday pricing; special dates (e.g. 3 Dec finals night) missed the surcharge. | `src/pricing.js`, `priceFor`: parsed dates in the host's local timezone and treated `{ date, label }` objects in `special-dates.json` as plain strings. | Used `weekdayOf(date)` (IST) for weekend detection and checked `special.dates.some((entry) => entry.date === date)` so the surcharge applies once. | `test/pricing.test.js`: “a Monday is not a weekend”; “a special date on a weekday adds Rs 200”; “a special date that is also a weekend adds Rs 200 only once” |
| 5 | **C2** | Vijay Nagar did not show its late `11 pm – midnight` (`23:00–24:00`) slot on Fridays and Saturdays. | `src/slots.js`, `openHours`: ignored `venue.lateClose` when computing closing hours. | Applied `venue.lateClose.closes` on weekdays listed in `venue.lateClose.days`. | `test/slots.test.js`: “VN-C1 on a Saturday also has the late 23:00 slot”; `test/pricing.test.js`: “the late 23:00 slot on a Saturday costs Rs 1,200” |
| 6 | **C10** | On a US test server, slots that had already started (or started within 60 minutes) still showed `free` and could be held. | `src/slots.js`, `slotStartMs`: parsed a timezone-less date-time string using the host computer's local timezone instead of IST. | Computed slot start instants explicitly in IST using `istMs(date, hour)`. | `test/holds.test.js`: “a slot that starts in less than 60 minutes cannot be held”; “a slot that has already started cannot be held” |
| 7 | **C6, C7** | Expired holds stayed shown as `held`, blocking walk-ins and keeping a customer's 2-hold limit full indefinitely. | `src/slots.js`, `gridFor` and `src/holds.js`, `createHold`: queries did not filter out holds where `expires_at <= now`. | Excluded expired holds in `gridFor` and the hold-limit count, and lazily marked expired active holds released with `expired_at`. | `test/holds.test.js`: “when a hold expires, the slot is free again”; `test/my-rules.test.js`: “rule 3: a phone number hold limit frees up when one hold expires” |
| 8 | **C8** | Confirming a hold after expiry still succeeded, and tapping Confirm twice created two separate booking references. | `src/holds.js`, `confirmHold`: did not check `now >= hold.expires_at`, distinguish expired vs. manually released holds, or return an existing booking on retry. | Return `410 HOLD_EXPIRED` when `now >= expires_at` (marking `expired_at`), `409 HOLD_RELEASED` for manually released holds, and return the existing booking row on retry. | `test/holds.test.js`: “confirming at or after expiry gives 410 HOLD_EXPIRED”; “confirming twice returns the same booking (safe to retry)” |
| 9 | **C1** | Two groups (or 20 simultaneous requests) could both pass the hold check and double-book the same slot. | `src/holds.js`, `createHold` & `db/migrations/001_create_tables.sql`: check-then-insert was not atomic and the schema had no unique constraint on live slot ownership. | Moved `await priceFor(...)` before the transaction, serialized check-and-insert with `BEGIN IMMEDIATE`, and enforced uniqueness in SQLite via `db/migrations/002_booking_integrity.sql`. | `test/holds.test.js`: “twenty people press Hold on the same slot at the same moment: exactly one wins” |

## Screenshots (before and after)

All before/after screenshots are stored in [`docs/screenshots/`](docs/screenshots/) and embedded in [`README.md`](README.md):

- Saturday `VN-C1` (`2026-12-26`): `before-saturday-slots.png` → `after-saturday-slots.png` (C2, C3, C9)
- Phone validation (`+91`) & hold flow: `before-phone-validation.png` → `after-slot-held.png` (C5)
- Thursday `VN-C1` (`2026-12-24`): `before-thursday-slots.jpg` → `after-thursday-slots.png` (C3, C9)

## The migration I added

`db/migrations/002_booking_integrity.sql` adds:

- `holds.expired_at` (`INTEGER`) so expired holds can be marked `released` while still returning `410 HOLD_EXPIRED` instead of `409 HOLD_RELEASED` on confirmation;
- partial unique index `holds_one_live_owner_per_slot` on `holds(slot_id) WHERE status IN ('active', 'confirmed')` so two live holds or bookings on the same slot are impossible;
- unique index `bookings_one_per_hold` on `bookings(hold_id)` so one hold maps to exactly one booking.

Migration `001_create_tables.sql` was left unchanged. JavaScript availability checks alone cannot prevent two concurrent requests (or two server processes sharing one SQLite database) from both reading “free” before either inserts; the database unique index is the final integrity guarantee.

## Replay results

- Self-check day `2026-11-28`: `Every response matches what was expected.` (`fingerprint 43ce276db1`)
- Proof day `2026-12-05`: `fingerprint c81cc53bd3`

Committed summaries: [`replay-output/2026-11-28-summary.txt`](replay-output/2026-11-28-summary.txt) and [`replay-output/2026-12-05-summary.txt`](replay-output/2026-12-05-summary.txt).

## One thing I learned

A booking engine must enforce its invariants below the UI: all date and time math has to use one explicit timezone (IST), expiry must be applied consistently in every query that treats a hold as active, and uniqueness under concurrency must be guaranteed by the database rather than application-level check-then-insert logic.
