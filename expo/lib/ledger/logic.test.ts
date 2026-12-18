import { describe, expect, test } from "bun:test";

import * as L from "./logic";
import { allocate, formatMoney, parseMoney } from "./money";
import { emptyLedger, type Ledger, type Result } from "./types";

const must = (r: Result): Ledger => {
  if (!r.ok) throw new Error(r.error);
  return r.value;
};
const at = (day: number, hour = 10) => new Date(2026, 11, day, hour).toISOString();

function withStudent() {
  return must(L.saveStudent(emptyLedger(), { id: "s1", name: "  Maya   Okafor ", phone: "", email: "", defaultRateMinor: 9000, notes: "" }));
}

function withPackage() {
  let l = withStudent();
  l = must(L.savePackage(l, { id: "p1", studentId: "s1", lessonCount: 10, priceMinor: 80000, purchasedAt: at(1) }));
  l = must(L.recordPayment(l, { id: "pay1", target: { kind: "package", id: "p1" }, amountMinor: 30000, paidAt: at(1), note: "" }));
  for (let i = 0; i < 3; i += 1) {
    l = must(L.saveLesson(l, { id: `l${i}`, studentId: "s1", startAt: at(2 + i), durationMin: 60, location: "", priceMinor: 0, packageId: "p1" }));
  }
  return l;
}

describe("money", () => {
  test("parses amounts as typed, into minor units", () => {
    expect(parseMoney("800", "USD")).toBe(80000);
    expect(parseMoney("$1,250.50", "USD")).toBe(125050);
    expect(parseMoney("40,5", "EUR")).toBe(4050);
    expect(parseMoney("1.200,75", "EUR")).toBe(120075);
    expect(parseMoney("0.1", "USD")).toBe(10);
    expect(parseMoney("8000", "JPY")).toBe(8000);
    expect(parseMoney("1.999", "USD")).toBe(199900);
    expect(parseMoney("12.345", "JPY")).toBe(12345);
    expect(parseMoney("1.2345", "USD")).toBeNull();
    expect(parseMoney("-5", "USD")).toBeNull();
    expect(parseMoney("abc", "USD")).toBeNull();
    expect(parseMoney("", "USD")).toBeNull();
  });
  test("formats with separators and full decimals", () => {
    expect(formatMoney(80000, "USD")).toBe("$800.00");
    expect(formatMoney(123456789, "USD")).toBe("$1,234,567.89");
    expect(formatMoney(8000, "JPY")).toContain("8,000");
  });
  test("allocation always adds up to the total", () => {
    expect(allocate(80000, 10)).toEqual(Array(10).fill(8000));
    expect(allocate(10000, 3)).toEqual([3334, 3333, 3333]);
    expect(allocate(10000, 3).reduce((a, b) => a + b, 0)).toBe(10000);
  });
});

describe("the specification's package scenario", () => {
  test("10 lessons for $800, $300 paid, three completed", () => {
    let l = withPackage();
    for (let i = 0; i < 3; i += 1) l = must(L.completeLesson(l, `l${i}`));
    const stats = L.packageStats(l, l.packages[0]);
    expect(stats.remaining).toBe(7);
    expect(stats.status).toBe("partial");
    expect(L.totalReceived(l)).toBe(30000);
    expect(L.totalOutstanding(l)).toBe(50000);
    expect(L.studentOutstanding(l, "s1")).toBe(50000);
    expect(L.totalEarned(l)).toBe(24000);

    const month = L.periodSummary(l, new Date(2026, 11, 1), new Date(2027, 0, 1));
    expect(month.received).toBe(30000);
    expect(month.earned).toBe(24000);
    expect(month.completedLessons).toBe(3);
    expect(month.teachingMinutes).toBe(180);
  });

  test("undoing one completion restores the session and the revenue, not the payment", () => {
    let l = withPackage();
    for (let i = 0; i < 3; i += 1) l = must(L.completeLesson(l, `l${i}`));
    l = must(L.undoCompletion(l, "l1"));
    expect(L.packageStats(l, l.packages[0]).remaining).toBe(8);
    expect(L.totalEarned(l)).toBe(16000);
    expect(L.totalReceived(l)).toBe(30000);
    expect(l.payments).toHaveLength(1);
    expect(L.totalOutstanding(l)).toBe(50000);
  });

  test("completing the same lesson repeatedly deducts one session", () => {
    let l = withPackage();
    for (let i = 0; i < 5; i += 1) l = must(L.completeLesson(l, "l0"));
    expect(L.packageStats(l, l.packages[0]).used).toBe(1);
    expect(L.totalEarned(l)).toBe(8000);
  });
});

describe("packages", () => {
  test("remaining sessions never go below zero", () => {
    let l = withStudent();
    l = must(L.savePackage(l, { id: "p1", studentId: "s1", lessonCount: 1, priceMinor: 5000, purchasedAt: at(1) }));
    l = must(L.saveLesson(l, { id: "a", studentId: "s1", startAt: at(2), durationMin: 60, location: "", priceMinor: 0, packageId: "p1" }));
    expect(L.saveLesson(l, { id: "b", studentId: "s1", startAt: at(3), durationMin: 60, location: "", priceMinor: 0, packageId: "p1" }).ok).toBe(false);
    l = must(L.completeLesson(l, "a"));
    const stats = L.packageStats(l, l.packages[0]);
    expect(stats.remaining).toBe(0);
    expect(stats.finished).toBe(true);
    // Even records that bypass the booking check cannot overdraw the package.
    const forced: Ledger = { ...l, lessons: [...l.lessons, { ...l.lessons[0], id: "c", status: "scheduled", completedAt: null }] };
    expect(L.completeLesson(forced, "c").ok).toBe(false);
  });

  test("a cancelled package lesson uses no session and frees its booking", () => {
    let l = withPackage();
    l = must(L.cancelLesson(l, "l0"));
    const stats = L.packageStats(l, l.packages[0]);
    expect(stats.used).toBe(0);
    expect(stats.booked).toBe(2);
    expect(L.totalEarned(l)).toBe(0);
    expect(L.completeLesson(l, "l0").ok).toBe(false);
  });

  test("an uneven price is earned in full across the sessions", () => {
    let l = withStudent();
    l = must(L.savePackage(l, { id: "p1", studentId: "s1", lessonCount: 3, priceMinor: 10000, purchasedAt: at(1) }));
    for (let i = 0; i < 3; i += 1) {
      l = must(L.saveLesson(l, { id: `l${i}`, studentId: "s1", startAt: at(2 + i), durationMin: 45, location: "", priceMinor: 0, packageId: "p1" }));
      l = must(L.completeLesson(l, `l${i}`));
    }
    expect(L.totalEarned(l)).toBe(10000);
  });

  test("a new package keeps the earlier one as history", () => {
    let l = withPackage();
    l = must(L.savePackage(l, { id: "p2", studentId: "s1", lessonCount: 5, priceMinor: 45000, purchasedAt: at(20) }));
    expect(L.studentPackages(l, "s1").map((s) => s.pkg.id)).toEqual(["p2", "p1"]);
    expect(L.activePackage(l, "s1")?.pkg.id).toBe("p1");
    expect(L.totalOutstanding(l)).toBe(50000 + 45000);
  });

  test("low packages are flagged at two sessions or fewer", () => {
    let l = withStudent();
    l = must(L.savePackage(l, { id: "p1", studentId: "s1", lessonCount: 3, priceMinor: 30000, purchasedAt: at(1) }));
    expect(L.lowPackages(l)).toHaveLength(0);
    l = must(L.saveLesson(l, { id: "a", studentId: "s1", startAt: at(2), durationMin: 60, location: "", priceMinor: 0, packageId: "p1" }));
    l = must(L.completeLesson(l, "a"));
    expect(L.lowPackages(l)).toHaveLength(1);
  });
});

describe("payments", () => {
  test("the same payment submitted twice is recorded once", () => {
    let l = withPackage();
    const again = { id: "pay2", target: { kind: "package", id: "p1" } as const, amountMinor: 10000, paidAt: at(5), note: "" };
    l = must(L.recordPayment(l, again));
    l = must(L.recordPayment(l, again));
    expect(l.payments).toHaveLength(2);
    expect(L.totalReceived(l)).toBe(40000);
  });

  test("a payment can't exceed what is due or be zero", () => {
    const l = withPackage();
    expect(L.recordPayment(l, { id: "x", target: { kind: "package", id: "p1" }, amountMinor: 50001, paidAt: at(5), note: "" }).ok).toBe(false);
    expect(L.recordPayment(l, { id: "y", target: { kind: "package", id: "p1" }, amountMinor: 0, paidAt: at(5), note: "" }).ok).toBe(false);
    const paid = must(L.recordPayment(l, { id: "z", target: { kind: "package", id: "p1" }, amountMinor: 50000, paidAt: at(5), note: "" }));
    expect(L.packageStats(paid, paid.packages[0]).status).toBe("paid");
    expect(L.totalOutstanding(paid)).toBe(0);
  });
});

describe("standalone lessons", () => {
  const base = () => must(L.saveLesson(withStudent(), { id: "l1", studentId: "s1", startAt: at(8), durationMin: 90, location: "Court 2", priceMinor: 9000, packageId: null }));

  test("earn and charge only once completed; payment is separate", () => {
    let l = base();
    expect(L.totalEarned(l)).toBe(0);
    expect(L.totalOutstanding(l)).toBe(0);
    l = must(L.completeLesson(l, "l1"));
    expect(L.totalEarned(l)).toBe(9000);
    expect(L.totalOutstanding(l)).toBe(9000);
    expect(L.totalReceived(l)).toBe(0);
    l = must(L.recordPayment(l, { id: "p", target: { kind: "lesson", id: "l1" }, amountMinor: 4000, paidAt: at(8), note: "cash" }));
    expect(L.totalOutstanding(l)).toBe(5000);
    expect(L.lessonMoney(l, l.lessons[0]).status).toBe("partial");
    l = must(L.undoCompletion(l, "l1"));
    expect(L.totalEarned(l)).toBe(0);
    expect(L.totalOutstanding(l)).toBe(0);
    expect(L.totalReceived(l)).toBe(4000);
  });

  test("cancelling creates no charge and keeps payments", () => {
    let l = base();
    l = must(L.recordPayment(l, { id: "p", target: { kind: "lesson", id: "l1" }, amountMinor: 9000, paidAt: at(7), note: "" }));
    l = must(L.cancelLesson(l, "l1"));
    expect(L.totalEarned(l)).toBe(0);
    expect(L.totalOutstanding(l)).toBe(0);
    expect(L.totalReceived(l)).toBe(9000);
    expect(L.deleteLesson(l, "l1").ok).toBe(false);
  });

  test("changing the student's rate keeps recorded prices", () => {
    let l = must(L.completeLesson(base(), "l1"));
    l = must(L.saveStudent(l, { id: "s1", name: "Maya Okafor", phone: "", email: "", defaultRateMinor: 12000, notes: "" }));
    expect(l.lessons[0].priceMinor).toBe(9000);
    expect(L.totalEarned(l)).toBe(9000);
    expect(l.students).toHaveLength(1);
    expect(l.students[0].name).toBe("Maya Okafor");
  });

  test("weekly recurrence creates the asked number once, a week apart at the same local time", () => {
    const input = { id: "r", studentId: "s1", startAt: new Date(2026, 9, 20, 17, 30).toISOString(), durationMin: 60, location: "", priceMinor: 9000, packageId: null, occurrences: 4 };
    let l = must(L.saveLesson(withStudent(), input));
    expect(l.lessons).toHaveLength(4);
    for (const x of l.lessons) {
      expect(new Date(x.startAt).getHours()).toBe(17);
      expect(new Date(x.startAt).getMinutes()).toBe(30);
    }
    expect(new Date(l.lessons[3].startAt).getDate()).toBe(10);
    // Saving the same form again edits the first lesson; it never adds another series.
    l = must(L.saveLesson(l, input));
    expect(l.lessons).toHaveLength(4);
  });

  test("overlaps are found, cancelled lessons ignored", () => {
    let l = base();
    expect(L.overlapping(l, at(8, 11), 60)).toHaveLength(1);
    expect(L.overlapping(l, new Date(2026, 11, 8, 11, 30).toISOString(), 60)).toHaveLength(0);
    expect(L.overlapping(l, at(8, 11), 60, "l1")).toHaveLength(0);
    l = must(L.cancelLesson(l, "l1"));
    expect(L.overlapping(l, at(8, 11), 60)).toHaveLength(0);
  });
});

describe("currency", () => {
  test("relabels amounts without converting them", () => {
    const l = must(L.changeCurrency(withPackage(), "EUR"));
    expect(l.packages[0].priceMinor).toBe(80000);
    expect(formatMoney(l.packages[0].priceMinor, l.settings.currency)).toContain("800.00");
  });
  test("keeps every figure reading the same across different decimals, or refuses", () => {
    const yen = must(L.changeCurrency(withPackage(), "JPY"));
    expect(yen.packages[0].priceMinor).toBe(800);
    expect(yen.payments[0].amountMinor).toBe(300);
    expect(must(L.changeCurrency(yen, "USD")).packages[0].priceMinor).toBe(80000);
    let odd = withStudent();
    odd = must(L.saveLesson(odd, { id: "l", studentId: "s1", startAt: at(3), durationMin: 60, location: "", priceMinor: 4550, packageId: null }));
    expect(L.changeCurrency(odd, "JPY").ok).toBe(false);
  });
});
