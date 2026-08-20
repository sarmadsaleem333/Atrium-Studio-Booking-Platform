import { describe, it, expect, vi, beforeEach } from "vitest";
import { bookingStateMachine, StateTransitionError } from "../lib/services/booking-state-machine";
import { prisma } from "../lib/db";
import { BookingStatus } from "@prisma/client";

// Mock the prisma client
vi.mock("../lib/db", () => {
  return {
    prisma: {
      $transaction: vi.fn(),
    },
  };
});

describe("Booking State Machine", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockSuccessfulTransaction = () => {
    vi.mocked(prisma.$transaction).mockImplementation(async (callback) => {
      const tx = {
        $executeRaw: vi.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(1)
      };
      return await callback(tx as any);
    });
  };

  const mockFailedTransaction = () => {
    vi.mocked(prisma.$transaction).mockImplementation(async (callback) => {
      const tx = {
        $executeRaw: vi.fn().mockResolvedValueOnce(0) // 0 rows updated
      };
      return await callback(tx as any);
    });
  };

  it("should successfully transition HELD to PENDING_PAYMENT on submitPayment", async () => {
    mockSuccessfulTransaction();
    const result = await bookingStateMachine.submitPayment("booking-1", BookingStatus.HELD);
    expect(result).toBe(true);
    expect(prisma.$transaction).toHaveBeenCalled();
  });

  it("should throw StateTransitionError if expected state does not match on submitPayment", async () => {
    mockFailedTransaction();
    await expect(bookingStateMachine.submitPayment("booking-1", BookingStatus.HELD))
      .rejects.toThrow(StateTransitionError);
  });

  it("should successfully transition PENDING_PAYMENT to CONFIRMED on confirm", async () => {
    mockSuccessfulTransaction();
    const result = await bookingStateMachine.confirm("booking-1", BookingStatus.PENDING_PAYMENT);
    expect(result).toBe(true);
  });

  it("should successfully transition HELD to EXPIRED on expire", async () => {
    mockSuccessfulTransaction();
    const result = await bookingStateMachine.expire("booking-1", BookingStatus.HELD);
    expect(result).toBe(true);
  });

  it("should successfully transition PENDING_PAYMENT to FAILED on fail", async () => {
    mockSuccessfulTransaction();
    const result = await bookingStateMachine.fail("booking-1", BookingStatus.PENDING_PAYMENT);
    expect(result).toBe(true);
  });

  it("should successfully transition HELD to CANCELLED on cancel", async () => {
    mockSuccessfulTransaction();
    const result = await bookingStateMachine.cancel("booking-1", BookingStatus.HELD);
    expect(result).toBe(true);
  });

  it("should successfully transition CANCELLED to REFUNDED on refund", async () => {
    mockSuccessfulTransaction();
    const result = await bookingStateMachine.refund("booking-1", BookingStatus.CANCELLED);
    expect(result).toBe(true);
  });

  it("should successfully transition CONFIRMED to COMPLETED on complete", async () => {
    mockSuccessfulTransaction();
    const result = await bookingStateMachine.complete("booking-1", BookingStatus.CONFIRMED);
    expect(result).toBe(true);
  });
});
