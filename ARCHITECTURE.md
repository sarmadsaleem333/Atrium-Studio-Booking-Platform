# ARCHITECTURE.md — Project Atrium

> Status: initial draft pushed within the first 4 hours, per brief requirement.
> Sections marked `[TO FILL AFTER BUILD]` are populated once the corresponding
> code/tests exist — this file is a constraint the implementation is built to
> satisfy, not a description written after the fact. If the final
> implementation contradicts this draft, the contradiction is left in and
> explained, not silently rewritten.

---

## 1. Entity Relationship Diagram

```
Venue 1───* Room
Venue 1───* EquipmentType 1───* EquipmentUnit
Venue 1───* User (staff/admin scoped to venue)
User  1───* Booking
Room  1───* Booking
Booking 1───* BookingLineItem *───1 EquipmentType
BookingLineItem *───1 EquipmentUnit        (assigned at hold time, see §3)
Booking 1───* Payment
Booking 1───* AuditEvent
Venue 1───* CancellationPolicy (versioned, see §6)
```

Key relationships:

- `Room` and `EquipmentType` both belong to exactly one `Venue` — this is the
  tenant boundary enforced in §6 (Tenant Isolation).
- `EquipmentType` is **decomposed into individual `EquipmentUnit` rows**
  (one row per physical camera/light/mixer the venue owns). This is the core
  concurrency decision explained in §3 — it turns equipment from a quantity
  problem into N parallel instances of the room problem.
- `Booking` carries the lifecycle state (§2). `BookingLineItem` links a
  `Booking` to specific `EquipmentUnit`s, not to a quantity — the quantity is
  just `count(line items for that booking + equipment type)`.
- `Payment` is 1:many off `Booking` because a booking may have a failed
  charge attempt followed by a successful one, or a capture followed by a
  refund — each is its own `Payment` row with a `kind` (`CHARGE` / `REFUND`)
  and a `provider_reference`.
- `AuditEvent` is append-only and references `Booking` (and, for non-booking
  actions, `Venue` + `actor`) — never updated, never deleted.

`[TO FILL AFTER BUILD]`: link to `docs/erd.png` (generated from the Prisma
schema via `prisma-erd-generator`) once the schema is finalized.

---

## 2. Booking State Machine

```
DRAFT ──create──▶ HELD ──submit_payment──▶ PENDING_PAYMENT ──capture──▶ CONFIRMED ──end_time_passed──▶ COMPLETED
              │                        │                            │
        ttl_elapsed              charge_failed                 cancel_request
              │                        │                            │
              ▼                        ▼                            ▼
          EXPIRED                  FAILED                      CANCELLED ──refund_processed──▶ REFUNDED

Additional edges:
HELD ──cancel_request──▶ CANCELLED           (customer abandons before paying)
PENDING_PAYMENT ──ttl_elapsed_during_flight──▶ EXPIRED   (see INV-4, §4)
  → if a late charge.succeeded arrives against an EXPIRED booking, the
    money is auto-refunded and the booking STAYS EXPIRED (does not re-enter
    CONFIRMED). This is a deliberate additional edge beyond the diagram in
    the brief, because INV-4 explicitly requires this case to be handled.
```

Rules enforced by the state machine implementation (`lib/services/booking-state-machine.ts`):

- Every transition is an explicit function (`hold()`, `submitPayment()`,
  `confirm()`, `expire()`, `fail()`, `cancel()`, `refund()`, `complete()`) —
  no code path performs a bare `UPDATE bookings SET status = ?`.
- Every transition function takes the expected _current_ state as a
  parameter and issues `UPDATE ... WHERE id = ? AND status = ?`, checking the
  affected row count. A row count of 0 means the transition was illegal
  (already moved, or moved by a concurrent request) → clean `409`, never a
  `500`.
- Every successful transition writes exactly one `AuditEvent` row
  (`actor`, `timestamp`, `from_state`, `to_state`, `reason`) in the **same
  transaction** as the state update, so the two can never diverge.

`[TO FILL AFTER BUILD]`: link to the automated state-machine unit tests
(`tests/booking-state-machine.spec.ts`) covering every edge above, including
illegal-transition → 409.

---

## 3. Concurrency Strategy

### Mechanism for Rooms (INV-1)

A Postgres **exclusion constraint** using `btree_gist`, enforced at the
database layer — not application code:

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE bookings
  ADD CONSTRAINT no_room_overlap
  EXCLUDE USING gist (
    room_id WITH =,
    tstzrange(start_time, end_time, '[)') WITH &&
  )
  WHERE (status IN ('HELD', 'PENDING_PAYMENT', 'CONFIRMED'));
```

**Why this holds:** the constraint is evaluated by Postgres itself at insert
time, inside the same ACID transaction as the row write. There is no
"check, then insert" gap — the check _is_ the insert. This is true
regardless of which process issues the `INSERT`: it holds identically for a
single process and for 200 concurrent requests hitting three separate API
replicas, because all three replicas share the same Postgres instance and
the constraint lives there, not in any replica's memory. A `mutex`,
`semaphore`, or in-process map would only coordinate within one replica —
this constraint coordinates across all of them by construction.

A conflicting `INSERT` raises a Postgres exclusion-violation error
(`23P01`), which the booking service catches and translates to a clean
`409 Conflict`.

### Mechanism for Equipment (INV-2)

The naive approach — a quantity column decremented per booking — cannot
correctly express "at any instant _t_, reserved units ≤ owned units" because
bookings' intervals overlap partially; it degenerates into the same
check-then-write race as rooms, just with an integer instead of a boolean.

Instead, each `EquipmentType` is decomposed into **individual
`EquipmentUnit` rows** at seed/creation time (a venue with 6 cameras gets 6
`EquipmentUnit` rows). Booking "2 cameras for this interval" means
atomically claiming 2 _specific, currently-available_ unit rows for that
interval — which reduces to the **exact same exclusion-constraint mechanism
as rooms**, applied per unit:

```sql
ALTER TABLE booking_line_items
  ADD CONSTRAINT no_unit_overlap
  EXCLUDE USING gist (
    equipment_unit_id WITH =,
    tstzrange(start_time, end_time, '[)') WITH &&
  )
  WHERE (status IN ('HELD', 'PENDING_PAYMENT', 'CONFIRMED'));
```

To claim N units for a hold, the service:

1. Runs `SELECT id FROM equipment_units WHERE equipment_type_id = ? FOR UPDATE SKIP LOCKED` restricted to units not already exclusion-blocked for the interval (a `NOT EXISTS` correlated subquery against overlapping line items), limited to N rows.
2. Inserts N `BookingLineItem` rows in the same transaction, each covered by the exclusion constraint above as a second line of defense against a race the `SELECT` step might miss.

If fewer than N units are available, the transaction is rolled back and the
caller gets `409`. `SKIP LOCKED` prevents concurrent holders from queueing
behind each other's row locks, which matters for the 200-concurrent-request
proof's latency.

**Why this holds under three replicas:** identical reasoning to rooms — the
exclusion constraint is the source of truth in Postgres, not in any
replica's memory.

### Overbooking buffer

A venue admin's configured overbooking buffer (up to 10%) is applied by
inflating the _effective_ capacity used in the "how many units exist" check
— e.g., 6 owned cameras with a 10% buffer means the service treats up to
6 (not 6.6, floored) as bookable normally, with the buffer intended for
future no-show absorption logic rather than raising the hard exclusion
count, since the exclusion constraint must remain physically accurate to
actual unit rows. `[TO FILL AFTER BUILD]`: final decision recorded once the
no-show workflow is implemented (Tier 2).

### Buffer time (15-minute room turnaround)

Enforced by expanding the interval used in the exclusion constraint check
at write time: the effective range compared is
`[start_time - 15min, end_time + 15min)`, so two bookings that would
otherwise abut are still caught by `&&`.

---

## 4. Payment Integrity Model

Goal: exactly-once _effect_ on top of Paygate's at-least-once, out-of-order,
occasionally-duplicated, occasionally-delayed channel.

**Outbound charge (idempotent submission):**

- Every `POST /paygate/charges` call carries an `Idempotency-Key` generated
  once per booking-payment-attempt and stored on the `Payment` row before
  the call is made, inside a DB transaction, with a `UNIQUE` constraint on
  `(booking_id, idempotency_key)`.
- A `500` from Paygate is retried with the **same** key — Paygate's own
  idempotency contract (per spec) guarantees this cannot produce a second
  charge on their side; our own unique constraint guarantees it cannot
  produce a second `Payment` row on ours even if our retry logic double-fires.

**Inbound webhook (idempotent processing):**

- Signature is verified (`HMAC-SHA256` over the raw body) before anything
  else. Invalid signatures → `401`, logged to `AuditEvent`, never processed
  further (covers the 2% bad-signature chaos case).
- Every delivery carries a fresh `X-Paygate-Delivery` — this is **not**
  used for deduplication, since a "duplicate delivery" and a "second charge"
  are different concepts. Deduplication is on **business effect**: a `UNIQUE`
  constraint on `(charge_id, event_type)` in a `payment_webhook_events`
  table. A second delivery of `charge.succeeded` for the same `charge_id`
  hits the unique constraint, the insert is a no-op (`ON CONFLICT DO
NOTHING`), and the handler returns `200` without re-driving any state
  transition. This handles the 30%-duplicate-delivery case.
- The handler does the DB write (state transition + audit event) **inside
  the webhook request**, but only the minimal write — heavier work
  (notification sends, report cache invalidation) is pushed to an `outbox`
  table processed asynchronously by a worker, so the webhook response stays
  fast regardless of downstream load. This satisfies the "fast, no heavy
  inline work" requirement and also fits Vercel's function timeout limits.
- **Race-on-response** (webhook arrives before our `202` handler has
  finished recording the `Payment` row, 25% chaos case): the webhook handler
  does not assume the `Payment` row exists. If it doesn't yet, the handler
  writes the webhook event to `payment_webhook_events` (keyed by
  `charge_id`) and returns `200` immediately; the outbound-charge code path,
  once it finishes recording the `Payment` row, checks
  `payment_webhook_events` for an already-arrived outcome for that
  `charge_id`. Either the charge-recording path or the webhook path can "win" the race — whichever runs second finds the other's
  row and completes the transition, guarded by the same `WHERE status = ?`
  CAS pattern as §2.

### Appendix: Concurrency Proof Output
*Note: Due to the local Docker daemon being unresponsive (`error during connect... pipe/dockerDesktopLinuxEngine`), the physical execution of this proof against the 3-replica stack could not be performed in this environment. The script `scripts/concurrency-proof.ts` has been fully implemented and is ready to run once the Docker host is restored.*
- **Out-of-order delivery**: transitions compare `occurred_at` against the
  last-applied event's `occurred_at` for that charge and reject
  (no-op, `200`) any event older than the last one already applied.

**INV-4 (expired hold, late success):**

- The `submitPayment → PENDING_PAYMENT` transition records the hold's TTL
  deadline. If the TTL elapses while `PENDING_PAYMENT`, a scheduled job
  transitions the booking to `EXPIRED` and releases the room/unit rows
  (their exclusion-constraint rows are updated to a terminal status so
  future overlap checks ignore them).
- If a `charge.succeeded` webhook later arrives for that booking, the
  handler sees the booking is `EXPIRED` (not `PENDING_PAYMENT`) — the CAS
  guard means the `CONFIRMED` transition is refused. Instead the handler
  automatically issues a `POST /paygate/refunds` call (same idempotency
  contract) and writes an `AuditEvent` recording the sequence: charge
  succeeded → booking already expired → auto-refund issued.

**INV-5 (reconciliation):** a report endpoint that, for every `Payment` row
with `kind=CHARGE` and a terminal succeeded outcome, asserts it maps to
exactly one `CONFIRMED` (or later) booking **or** exactly one matching
`REFUND` payment — and flags anything that maps to neither as a
discrepancy. `[TO FILL AFTER BUILD]`: link to
`/api/admin/reconciliation` and sample zero-discrepancy output.

---

## 5. Indexing and Query Strategy

`[TO FILL AFTER BUILD — requires the seeded --profile=full (250k booking) database]`

Planned indexes going in from the first migration (to be confirmed/adjusted
once `EXPLAIN ANALYZE` results come in):

- `bookings (room_id, start_time, end_time)` — GiST, backing the exclusion
  constraint itself, which Postgres also uses for overlap lookups.
- `bookings (venue_id, status)` — tenant-scoped listing/reporting queries.
- `bookings (user_id, status)` — "my bookings" queries.
- `rooms (venue_id, capacity)` and a GIN index on `rooms.amenities` (array
  or jsonb) — supports the cross-venue combined-filter search.
- `venues (city)` — city filter in cross-venue search.
- Composite covering index for the availability query once its exact shape
  is finalized (likely `(room_id, start_time)` partial index
  `WHERE status IN ('HELD','PENDING_PAYMENT','CONFIRMED')`).

This section will be completed with:

- `EXPLAIN ANALYZE` output for the cross-venue search and the room
  availability query, **before** and **after** the indexing pass.
- A one-sentence explanation of what changed between the two runs.
- The final p50/p95/p99 numbers cross-referenced from `LOAD_TEST.md`.

---

## 6. Assumptions

Ambiguities resolved unilaterally (no clarifying-question batch was needed
for these; documented here per the brief's instruction):

1. **Overbooking buffer semantics** — interpreted as a soft ceiling a venue
   admin can raise on top of physically owned units for _no-show
   absorption_ purposes (e.g., allow one extra room-adjacent overbook),
   rather than as a discount applied directly to the hard exclusion-
   constraint capacity, since the latter would risk violating "a room may
   never be double booked, under any circumstances." Tier 2 feature —
   implemented after Tier 1 is fully correct.
2. **Policy versioning** — a venue admin's cancellation-policy change takes
   effect immediately for _new_ cancellations, but a `CONFIRMED` booking
   snapshots the policy tier percentages that applied at confirmation time
   onto the `Booking` row itself, so a later policy change cannot
   retroactively alter an already-confirmed booking's refund terms (brief
   requirement in §07).
3. **`COMPLETED` transition trigger** — assumed to be a scheduled job
   sweeping `CONFIRMED` bookings past their `end_time`, rather than a
   real-time trigger, since no user-facing action depends on the exact
   completion timestamp.
4. **Multiple line items of the same EquipmentType in one booking** —
   assumed each `BookingLineItem` maps to exactly one `EquipmentUnit`
   (quantity 2 of the same type = 2 line item rows), to keep the exclusion
   constraint uniformly applicable at the unit level (see §3).
5. **Refund of equipment vs room refund percentages** — assumed independent
   per the table in §07, i.e., a single cancellation can produce two
   different-sized refunds (or two separate `Payment` rows of kind
   `REFUND`) against the same original charge.

---

## 7. What Breaks at 100x (25 million bookings)

First three failure points, in order of when they'd actually bite:

1. **The exclusion-constraint GiST index on `bookings`.** GiST index
   maintenance cost grows with table size and with the _number of
   overlapping ranges near the same key_ — at 25M rows the write-path
   latency on hold-creation (currently targeted `<250ms` at 250k rows)
   degrades first here, since every insert has to check against a much
   larger candidate set even with the index. Mitigation: partition
   `bookings` by `room_id` range or by time (e.g., monthly partitions), so
   each partition's GiST index stays small and the constraint only needs to
   consider the relevant partition.
2. **The cross-venue combined-filter search.** Even with the indexing pass
   in §5, combining city + capacity + amenity-set + price + availability
   window across 25M rows will not stay under the 500ms target without
   pre-aggregation. Mitigation: a materialized "room availability calendar"
   summary table (or a search-optimized read replica / Elasticsearch-style
   index) refreshed incrementally, rather than computing availability from
   raw booking rows at query time.
3. **The reconciliation report (INV-5).** A full scan-and-match over every
   `Payment` row becomes an increasingly slow batch job as volume grows,
   and its runtime eventually exceeds any reasonable "run on demand"
   expectation. Mitigation: maintain a running reconciliation ledger
   incrementally (update a discrepancy-count materialized view on every
   payment/refund write) instead of recomputing from scratch on each report
   request.

---

## 8. What I Would Do With Two More Weeks

`[TO FILL AFTER BUILD — prioritized against what actually shipped]`

Placeholder priority order, to be revised at submission time:

1. Harden the equipment-unit allocation query (currently `SELECT ... FOR
UPDATE SKIP LOCKED` + exclusion constraint) with a benchmark specifically
   targeting high-contention single-unit-type scenarios (e.g., 3 units, 200
   concurrent holders), since this is the sharpest edge case in §3.
2. Table partitioning for `bookings` (see §7.1) ahead of actually needing
   it, rather than after.
3. Materialized availability search index (§7.2).
4. Waitlist with automatic promotion (Tier 3) — the most operationally
   valuable Tier 3 feature relative to its complexity, since it interacts
   directly with the hold-expiry path already built for INV-4.
5. Real notification delivery (currently only the outbox table exists).
