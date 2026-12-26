# Task 2: Booking Engine Bug Fixes

Bug-fix submission for **Khelbaadi Turfs (fictional)** — a Node.js + built-in SQLite (`node:sqlite`) slot booking application for box cricket and 5-a-side football pitches in Indore.

> **Data notice:** All venues, customers, phone numbers, prices, and traffic replays are synthetic data provided for the Torodo task. No external npm packages are used.

---

## Summary of Fixes

| # | Area | Problem | Fix |
| --- | --- | --- | --- |
| 1 | Price formatting (`public/format.js`) | Prices showed 100× too high (e.g. `₹1,40,000` instead of `₹1,400`) with wrong grouping. | Divided paise by 100, formatted with `en-IN` grouping, and showed decimals only when paise are non-zero. |
| 2 | Phone normalization (`src/phone.js`) | `+91`, `91`, leading `0`, spaces, and hyphens were rejected or treated as different customers. | Stripped whitespace/hyphens and supported prefixes to validate and store canonical 10-digit Indian mobile numbers. |
| 3 | Peak & special-date pricing (`src/pricing.js`) | `5 pm` (`17:00`) was charged off-peak and special-date objects were compared as strings. | Changed peak rule to `hour >= 17`, used `weekdayOf(date)` (IST), and matched `{ date, label }` entries by `entry.date`. |
| 4 | Late closing & timezone safety (`src/slots.js`) | Vijay Nagar missed its `11 pm – midnight` slot on Fri/Sat; slot start times depended on host timezone. | Applied `venue.lateClose` for configured weekdays and calculated slot instants via `istMs`. |
| 5 | Hold expiry & idempotent confirmation (`src/holds.js`, `src/slots.js`) | Expired holds blocked slots and could still be confirmed; retrying confirm created duplicate booking refs. | Ignored expired holds in grid/limits, marked them released with `expired_at`, returned `410 HOLD_EXPIRED`, and returned existing booking on retry. |
| 6 | Concurrency integrity (`src/holds.js`, `db/migrations/002_booking_integrity.sql`) | Concurrent hold requests could pass check-then-insert and double-book the same slot. | Wrapped hold creation in `BEGIN IMMEDIATE` and added partial unique index `holds_one_live_owner_per_slot` plus unique `bookings_one_per_hold`. |

See [`BUGLOG.md`](BUGLOG.md) for the full root-cause table, migration explanation, and replay details.

---

## Screenshots: Before vs. After

### 1. Saturday Slots — Vijay Nagar (`VN-C1`, `2026-12-26`)
Fixes: **100× price display**, **`5 pm` peak pricing**, and **missing `11 pm – midnight` slot**.

| Before (with bugs) | After (fixed) |
| --- | --- |
| ![Before Saturday slots](docs/screenshots/before-saturday-slots.png) | ![After Saturday slots](docs/screenshots/after-saturday-slots.png) |
| Shows `₹100,000` / `₹160,000`, `5 pm - 6 pm` at off-peak `₹100,000`, and no `11 pm - midnight` slot. | Shows `₹1,000` / `₹1,600`, `5 pm - 6 pm` at peak `₹1,600`, `11 pm - midnight` at `₹1,200`, and booked slots correctly (`17 free slots.`). |

---

### 2. Phone Validation & Holding a Slot (`+91` Format)
Fixes: **`+91` Indian mobile number rejected** during hold creation.

| Before (with bugs) | After (fixed) |
| --- | --- |
| ![Before phone validation](docs/screenshots/before-phone-validation.png) | ![After slot held](docs/screenshots/after-slot-held.png) |
| Entering `+91` failed with `"Please give a valid 10-digit Indian mobile number."` | Hold succeeds cleanly, showing the **Slot held** dialog with `₹1,600` and the 10-minute countdown (`Confirm within 9:51`). |

---

### 3. Thursday Slots — Vijay Nagar (`VN-C1`, `2026-12-24`)
Fixes: **100× price display** and **`5 pm` peak pricing** on weekdays (no `11 pm` slot on Thursday, as expected).

| Before (with bugs) | After (fixed) |
| --- | --- |
| ![Before Thursday slots](docs/screenshots/before-thursday-slots.jpg) | ![After Thursday slots](docs/screenshots/after-thursday-slots.png) |
| Shows `₹80,000` / `₹140,000` and `5 pm - 6 pm` at off-peak `₹80,000`. | Shows `₹800` / `₹1,400` and `5 pm - 6 pm` at peak `₹1,400`. |

---

## Verification Results

### Unit Tests (`npm test`)
```text
tests 45
pass 45
fail 0
```
Includes all 38 provided tests, the example health-check test, and **6 new rule tests** in [`test/my-rules.test.js`](test/my-rules.test.js).

### Traffic Replays
| Day | Command | Output |
| --- | --- | --- |
| Self-check (`2026-11-28`) | `npm run replay -- data/replay-2026-11-28.jsonl` | `Every response matches what was expected.` · `fingerprint 43ce276db1` |
| Proof (`2026-12-05`) | `npm run replay -- data/replay-2026-12-05.jsonl` | Completed successfully · `fingerprint c81cc53bd3` |

Committed summary files are in [`replay-output/`](replay-output/).

---

## Database Migration

- **`db/migrations/001_create_tables.sql`** — left unchanged.
- **`db/migrations/002_booking_integrity.sql`** — added:
  - `holds.expired_at` column to distinguish expired holds (`410 HOLD_EXPIRED`) from manually released holds (`409 HOLD_RELEASED`);
  - partial unique index `holds_one_live_owner_per_slot` on `holds(slot_id) WHERE status IN ('active', 'confirmed')`;
  - unique index `bookings_one_per_hold` on `bookings(hold_id)`.

---

## Running Locally

Requires **Node.js 22.13+** (uses built-in `node:sqlite`, no `npm install` needed).

```bash
# Run all tests
npm test

# Replay self-check and proof traffic
npm run replay -- data/replay-2026-11-28.jsonl
npm run replay -- data/replay-2026-12-05.jsonl

# Start demo server (clock set to 2026-12-18T16:30:00+05:30)
npm run demo

# Start server with real clock
npm start
```

Open `http://localhost:3000` in your browser.

---

## Key Files

- [`BUGLOG.md`](BUGLOG.md) — detailed bug log and lessons learned
- [`db/migrations/002_booking_integrity.sql`](db/migrations/002_booking_integrity.sql) — integrity migration
- [`replay-output/2026-11-28-summary.txt`](replay-output/2026-11-28-summary.txt) — self-check replay summary
- [`replay-output/2026-12-05-summary.txt`](replay-output/2026-12-05-summary.txt) — proof replay summary
- [`docs/booking-rules.md`](docs/booking-rules.md) — specification
- [`docs/complaints.md`](docs/complaints.md) — soft-launch complaints
- [`docs/screenshots/`](docs/screenshots/) — before/after screenshots
