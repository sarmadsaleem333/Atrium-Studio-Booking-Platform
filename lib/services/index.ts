// lib/services/index.ts
// Domain service barrel export.
// Services are added phase-by-phase:
//   Phase 1: booking-state-machine, room-availability, equipment-allocation
//   Phase 2: payment, webhook-handler
//   Phase 3+: cancellation, reconciliation, notifications
