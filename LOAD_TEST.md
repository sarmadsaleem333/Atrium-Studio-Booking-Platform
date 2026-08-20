# LOAD_TEST.md — Project Atrium

Load test results and analysis using k6. Populated after load tests are executed (Phase 9+).

## Target SLOs

| Metric | Target |
|--------|--------|
| Hold creation p95 latency | < 250 ms at 250k existing booking rows |
| Hold creation p99 latency | < 500 ms |
| Cross-venue search p95 | < 500 ms |
| Zero overbookings under 200 concurrent hold requests for the same room | Enforced by exclusion constraint — not a soft target |
| Zero payment double-charges under duplicate webhook delivery | Enforced by `UNIQUE(charge_id, event_type)` |

## Test Scenarios

### Scenario 1: Concurrent Room Holds (INV-1 proof)
200 virtual users simultaneously attempt to hold the same room for the same interval.
Expected: exactly 1 succeeds with 201, all others receive 409. Zero double-bookings.
k6 script: `scripts/k6/concurrent-room-hold.js` `[TO FILL]`

### Scenario 2: Concurrent Equipment Holds (INV-2 proof)
200 virtual users simultaneously attempt to hold N units of equipment where fewer than N total units exist.
Expected: exactly as many succeed as there are available units. Zero over-allocations.
k6 script: `scripts/k6/concurrent-equipment-hold.js` `[TO FILL]`

### Scenario 3: Webhook Chaos (Payment integrity proof)
Paygate chaos modes active: 2% bad signatures, 30% duplicate delivery, 25% webhook-before-response race.
Expected: zero double-charges, zero missed confirmations, zero 5xx responses.
k6 script: `scripts/k6/webhook-chaos.js` `[TO FILL]`

### Scenario 4: Cross-Venue Search at Scale
250k booking rows seeded. 50 virtual users running combined-filter search queries.
Expected: p95 < 500ms.
k6 script: `scripts/k6/search-load.js` `[TO FILL]`

## Results

`[TO FILL AFTER BUILD — requires seeded database and deployed instance]`

### Scenario 1: Concurrent Room Holds
- Run date: `[TO FILL]`
- p50 / p95 / p99: `[TO FILL]`
- Double-bookings observed: `[TO FILL]`

### Scenario 2: Concurrent Equipment Holds
- Run date: `[TO FILL]`
- p50 / p95 / p99: `[TO FILL]`
- Over-allocations observed: `[TO FILL]`

### Scenario 3: Webhook Chaos
- Run date: `[TO FILL]`
- Double-charges observed: `[TO FILL]`
- Missed confirmations: `[TO FILL]`
- 5xx rate: `[TO FILL]`

### Scenario 4: Search at Scale
- Run date: `[TO FILL]`
- p50 / p95 / p99: `[TO FILL]`
