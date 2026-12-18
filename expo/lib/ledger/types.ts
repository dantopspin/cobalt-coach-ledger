// Records of the local ledger. Every amount is an integer in the currency's minor unit (cents for USD).
// Every moment is an ISO 8601 UTC string; screens convert to the device's time zone for display.

export type ID = string;
export type LessonStatus = "scheduled" | "completed" | "cancelled";
export type Appearance = "system" | "light" | "dark";

export interface Student {
  id: ID;
  name: string;
  phone: string;
  email: string;
  /** Default price of a standalone lesson; a suggestion for new lessons only. */
  defaultRateMinor: number;
  notes: string;
  archivedAt: string | null;
  createdAt: string;
}

export interface LessonPackage {
  id: ID;
  studentId: ID;
  lessonCount: number;
  priceMinor: number;
  purchasedAt: string;
  createdAt: string;
}

export interface Lesson {
  id: ID;
  studentId: ID;
  startAt: string;
  durationMin: number;
  location: string;
  /** Price agreed when the lesson was booked; ignored while the lesson draws on a package. */
  priceMinor: number;
  packageId: ID | null;
  status: LessonStatus;
  completedAt: string | null;
  cancelledAt: string | null;
  /** Lessons created together by weekly recurrence share one id. */
  seriesId: ID | null;
  createdAt: string;
}

export type PaymentTarget = { kind: "package"; id: ID } | { kind: "lesson"; id: ID };

export interface Payment {
  id: ID;
  studentId: ID;
  target: PaymentTarget;
  amountMinor: number;
  paidAt: string;
  note: string;
  createdAt: string;
}

export interface Settings {
  businessName: string;
  /** ISO 4217 code. One currency per ledger. */
  currency: string;
  appearance: Appearance;
}

export interface Ledger {
  version: 1;
  settings: Settings;
  students: Student[];
  packages: LessonPackage[];
  lessons: Lesson[];
  payments: Payment[];
}

export type Result<T = Ledger> = { ok: true; value: T } | { ok: false; error: string };

export const emptyLedger = (): Ledger => ({
  version: 1,
  settings: { businessName: "", currency: "USD", appearance: "system" },
  students: [],
  packages: [],
  lessons: [],
  payments: [],
});
