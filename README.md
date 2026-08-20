# Project Atrium — Studio Booking Platform

A production-grade booking platform for a network of creative studios. Built on Next.js (App Router) + TypeScript, Prisma, and Postgres, with database-level concurrency guarantees for both room and equipment inventory.

## Stack

| Layer | Technology |
|---|---|
| Frontend + API | Next.js 16 (App Router), TypeScript |
| ORM | Prisma |
| Database | PostgreSQL — local via Docker, production via Neon (free tier) |
| Validation | Zod |
| Testing | Vitest (unit/integration), k6 (load) |
| CI | GitHub Actions |

## Key Correctness Guarantees

1. **Room double-booking is impossible** — enforced by a Postgres exclusion constraint (`btree_gist`), not application code. Holds identically across N replicas.
2. **Equipment over-allocation is impossible** — each physical unit is its own DB row; the same exclusion-constraint mechanism as rooms applies per unit.
3. **Payments are exactly-once in effect** — idempotency keys on outbound charges, business-effect deduplication (`UNIQUE(charge_id, event_type)`) on inbound webhooks.
4. **State transitions are audited and CAS-guarded** — every booking status change is an explicit function with `WHERE status = <expected>`, returning 409 on conflict. One `AuditEvent` row per transition, same transaction.
5. **Tenant isolation is query-layer enforced** — venue-scoped users cannot access another venue's data through any endpoint.

## Getting Started (local)

### Prerequisites

- Node.js 20+
- Docker (for local Postgres)
- `npm`

### Setup

```bash
# Install dependencies
npm install

# Start local Postgres
docker compose -f docker/docker-compose.yml up -d

# Run Prisma migrations
npx prisma migrate dev

# Seed the database
npx ts-node scripts/seed.ts

# Start dev server
npm run dev
```

### Running Tests

```bash
# Unit + integration tests
npm test

# With coverage
npm run test:coverage
```

## Project Structure

```
app/
  api/
    bookings/        # Booking lifecycle endpoints
    venues/          # Venue management
    rooms/           # Room CRUD and availability
    equipment/       # Equipment type + unit management
    paygate/         # Payment webhook receiver
    admin/           # Admin endpoints (reconciliation, reports)
    auth/            # Auth routes (NextAuth)
  (customer)/        # Customer-facing route group
  (dashboard)/       # Venue staff dashboard route group
lib/
  db/                # Prisma client singleton
  services/          # Domain services (booking, payment, state machine)
  auth/              # Auth config and session utilities
tests/               # Vitest test files
scripts/             # Seed and utility scripts
docker/              # Docker Compose for local Postgres
```

## Architecture

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the authoritative data model, state machine, concurrency strategy, and payment integrity model.

## Decision Log

See [DECISIONS.md](./DECISIONS.md).

## AI Build Log

See [AI_LOG.md](./AI_LOG.md).

## Timeline

See [TIMELINE.md](./TIMELINE.md).
