// Business rules of the ledger, as pure functions over one immutable `Ledger` value.
// Totals are always derived from the stored records; nothing here keeps a running counter.

import { addDays, validDate } from "./dates";
import { allocate, currencyOf } from "./money";
import type {
  ID,
  Ledger,
  Lesson,
  LessonPackage,
  Payment,
  PaymentTarget,
  Result,
  Settings,
  Student,
} from "./types";

const ok = (value: Ledger): Result => ({ ok: true, value });
const fail = (error: string): Result => ({ ok: false, error });

export const LOW_SESSIONS = 2;
const MAX_AMOUNT = 100_000_000_00;

let counter = 0;
/** A unique record id. The phone has no global `crypto`, so this is time plus randomness plus a counter. */
export function newId(): ID {
  counter = (counter + 1) % 1_000_000;
  return `${Date.now().toString(36)}-${Math.floor(Math.random() * 2 ** 40).toString(36)}-${counter.toString(36)}`;
}

const isAmount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= MAX_AMOUNT;

// ---------------------------------------------------------------------------------------------------------------------
// Reading

export const studentById = (l: Ledger, id: ID) => l.students.find((s) => s.id === id);
export const packageById = (l: Ledger, id: ID) => l.packages.find((p) => p.id === id);
export const lessonById = (l: Ledger, id: ID) => l.lessons.find((x) => x.id === id);

const byStart = (a: Lesson, b: Lesson) => a.startAt.localeCompare(b.startAt) || a.id.localeCompare(b.id);

export function paidTo(l: Ledger, target: PaymentTarget): number {
  let sum = 0;
  for (const p of l.payments) if (p.target.kind === target.kind && p.target.id === target.id) sum += p.amountMinor;
  return sum;
}

export type PaidStatus = "paid" | "partial" | "unpaid";
const paidStatus = (paid: number, price: number): PaidStatus =>
  paid >= price ? "paid" : paid > 0 ? "partial" : "unpaid";

export interface PackageStats {
  pkg: LessonPackage;
  /** Completed lessons drawn from the package. */
  used: number;
  /** Booked lessons that will draw on it once completed. */
  booked: number;
  remaining: number;
  /** Sessions neither used nor booked. */
  unbooked: number;
  paid: number;
  outstanding: number;
  /** Revenue earned so far: the shares of the sessions completed. */
  earned: number;
  status: PaidStatus;
  low: boolean;
  finished: boolean;
}

export function packageStats(l: Ledger, pkg: LessonPackage): PackageStats {
  let used = 0;
  let booked = 0;
  for (const x of l.lessons) {
    if (x.packageId !== pkg.id) continue;
    if (x.status === "completed") used += 1;
    else if (x.status === "scheduled") booked += 1;
  }
  used = Math.min(used, pkg.lessonCount);
  const remaining = pkg.lessonCount - used;
  const paid = paidTo(l, { kind: "package", id: pkg.id });
  const shares = allocate(pkg.priceMinor, pkg.lessonCount);
  let earned = 0;
  for (let i = 0; i < used; i += 1) earned += shares[i];
  return {
    pkg,
    used,
    booked,
    remaining,
    unbooked: Math.max(0, remaining - booked),
    paid,
    outstanding: Math.max(0, pkg.priceMinor - paid),
    earned,
    status: paidStatus(paid, pkg.priceMinor),
    low: remaining > 0 && remaining <= LOW_SESSIONS,
    finished: remaining === 0,
  };
}

export function studentPackages(l: Ledger, studentId: ID): PackageStats[] {
  return l.packages
    .filter((p) => p.studentId === studentId)
    .sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt) || b.createdAt.localeCompare(a.createdAt))
    .map((p) => packageStats(l, p));
}

/** The package a student is drawing on now: the oldest one with sessions left. */
export function activePackage(l: Ledger, studentId: ID): PackageStats | undefined {
  const open = studentPackages(l, studentId).filter((s) => !s.finished);
  return open[open.length - 1];
}

export interface LessonMoney {
  /** What the lesson charges on its own: zero for package and cancelled lessons. */
  price: number;
  paid: number;
  /** Charged and not yet paid. Only a completed standalone lesson is charged. */
  outstanding: number;
  /** What a payment recorded now may be at most. */
  payable: number;
  status: PaidStatus;
}

export function lessonMoney(l: Ledger, lesson: Lesson): LessonMoney {
  const paid = paidTo(l, { kind: "lesson", id: lesson.id });
  const standalone = lesson.packageId === null;
  const price = standalone && lesson.status !== "cancelled" ? lesson.priceMinor : 0;
  const charged = standalone && lesson.status === "completed" ? lesson.priceMinor : 0;
  return {
    price,
    paid,
    outstanding: Math.max(0, charged - paid),
    payable: Math.max(0, price - paid),
    status: paidStatus(paid, price),
  };
}

/** What a student owes: unpaid package balances plus unpaid completed standalone lessons. */
export function studentOutstanding(l: Ledger, studentId: ID): number {
  let sum = 0;
  for (const p of l.packages) if (p.studentId === studentId) sum += Math.max(0, p.priceMinor - paidTo(l, { kind: "package", id: p.id }));
  for (const x of l.lessons) if (x.studentId === studentId) sum += lessonMoney(l, x).outstanding;
  return sum;
}

export function totalOutstanding(l: Ledger): number {
  let sum = 0;
  for (const s of l.students) sum += studentOutstanding(l, s.id);
  return sum;
}

export interface EarnedEntry {
  lesson: Lesson;
  amount: number;
}

/**
 * Revenue earned by each completed lesson. A standalone lesson earns its own price. A package lesson earns the share
 * of the package price that belongs to its session, in the order the sessions were taught, so a package is counted
 * once, session by session, however and whenever it was paid for.
 */
export function earnedEntries(l: Ledger): EarnedEntry[] {
  const entries: EarnedEntry[] = [];
  const perPackage = new Map<ID, Lesson[]>();
  for (const x of l.lessons) {
    if (x.status !== "completed") continue;
    if (x.packageId === null) entries.push({ lesson: x, amount: x.priceMinor });
    else perPackage.set(x.packageId, [...(perPackage.get(x.packageId) ?? []), x]);
  }
  for (const [packageId, lessons] of perPackage) {
    const pkg = packageById(l, packageId);
    if (!pkg) continue;
    const shares = allocate(pkg.priceMinor, pkg.lessonCount);
    lessons.sort(byStart).forEach((lesson, i) => {
      if (i < shares.length) entries.push({ lesson, amount: shares[i] });
    });
  }
  return entries;
}

export const totalEarned = (l: Ledger) => earnedEntries(l).reduce((sum, e) => sum + e.amount, 0);
export const totalReceived = (l: Ledger) => l.payments.reduce((sum, p) => sum + p.amountMinor, 0);

const inRange = (iso: string, from: Date, to: Date) => {
  const t = new Date(iso).getTime();
  return t >= from.getTime() && t < to.getTime();
};

export interface PeriodSummary {
  /** Payments actually recorded in the period. */
  received: number;
  /** Revenue of lessons taught in the period. */
  earned: number;
  completedLessons: number;
  teachingMinutes: number;
  payments: Payment[];
}

/** Totals for lessons and payments dated in `[from, to)`, both in the device's time zone. */
export function periodSummary(l: Ledger, from: Date, to: Date): PeriodSummary {
  const payments = l.payments
    .filter((p) => inRange(p.paidAt, from, to))
    .sort((a, b) => b.paidAt.localeCompare(a.paidAt) || b.createdAt.localeCompare(a.createdAt));
  let earned = 0;
  let completedLessons = 0;
  let teachingMinutes = 0;
  for (const e of earnedEntries(l)) if (inRange(e.lesson.startAt, from, to)) earned += e.amount;
  for (const x of l.lessons) {
    if (x.status !== "completed" || !inRange(x.startAt, from, to)) continue;
    completedLessons += 1;
    teachingMinutes += x.durationMin;
  }
  return { received: payments.reduce((s, p) => s + p.amountMinor, 0), earned, completedLessons, teachingMinutes, payments };
}

export function lessonsBetween(l: Ledger, from: Date, to: Date): Lesson[] {
  return l.lessons.filter((x) => inRange(x.startAt, from, to)).sort(byStart);
}

export function studentLessons(l: Ledger, studentId: ID, now = new Date()) {
  const all = l.lessons.filter((x) => x.studentId === studentId).sort(byStart);
  const upcoming = all.filter((x) => x.status === "scheduled" && new Date(x.startAt).getTime() >= now.getTime() - 3600_000);
  const upcomingIds = new Set(upcoming.map((x) => x.id));
  const history = all.filter((x) => !upcomingIds.has(x.id)).reverse();
  return { upcoming, history };
}

export function studentPayments(l: Ledger, studentId: ID): Payment[] {
  return l.payments
    .filter((p) => p.studentId === studentId)
    .sort((a, b) => b.paidAt.localeCompare(a.paidAt) || b.createdAt.localeCompare(a.createdAt));
}

/** Lessons that are not cancelled and share any time with the given slot. */
export function overlapping(l: Ledger, startAt: string, durationMin: number, excludeId?: ID): Lesson[] {
  const from = new Date(startAt).getTime();
  const to = from + durationMin * 60_000;
  return l.lessons
    .filter((x) => {
      if (x.id === excludeId || x.status === "cancelled") return false;
      const a = new Date(x.startAt).getTime();
      return a < to && a + x.durationMin * 60_000 > from;
    })
    .sort(byStart);
}

export interface LowPackage {
  student: Student;
  stats: PackageStats;
}

/** Packages of active students with one or two sessions left, fewest first. */
export function lowPackages(l: Ledger): LowPackage[] {
  const out: LowPackage[] = [];
  for (const student of l.students) {
    if (student.archivedAt) continue;
    const open = studentPackages(l, student.id).filter((s) => !s.finished);
    // Sessions waiting in another open package mean the student is not about to run out.
    const left = open.reduce((sum, s) => sum + s.remaining, 0);
    if (open.length > 0 && left <= LOW_SESSIONS) out.push({ student, stats: open[open.length - 1] });
  }
  return out.sort((a, b) => a.stats.remaining - b.stats.remaining || a.student.name.localeCompare(b.student.name));
}

export interface PayableItem {
  target: PaymentTarget;
  due: number;
  lesson?: Lesson;
  stats?: PackageStats;
}

/** What a student can pay toward now: packages with a balance, then standalone lessons not fully paid. */
export function payableItems(l: Ledger, studentId: ID): PayableItem[] {
  const items: PayableItem[] = [];
  for (const stats of studentPackages(l, studentId)) {
    if (stats.outstanding > 0) items.push({ target: { kind: "package", id: stats.pkg.id }, due: stats.outstanding, stats });
  }
  const lessons = l.lessons.filter((x) => x.studentId === studentId && x.packageId === null && x.status !== "cancelled").sort(byStart);
  // Lessons already taught come first: they are the ones owed.
  for (const status of ["completed", "scheduled"] as const) {
    for (const lesson of lessons) {
      if (lesson.status !== status) continue;
      const due = lessonMoney(l, lesson).payable;
      if (due > 0) items.push({ target: { kind: "lesson", id: lesson.id }, due, lesson });
    }
  }
  return items;
}

// ---------------------------------------------------------------------------------------------------------------------
// Students

export interface StudentInput {
  id: ID;
  name: string;
  phone: string;
  email: string;
  defaultRateMinor: number;
  notes: string;
}

export function saveStudent(l: Ledger, input: StudentInput, now = new Date()): Result {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (name === "") return fail("Enter the student's name.");
  if (name.length > 80) return fail("Keep the name under 80 characters.");
  const email = input.email.trim();
  if (email !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("That email address doesn't look right.");
  if (!isAmount(input.defaultRateMinor)) return fail("Enter a valid lesson rate.");
  const fields = { name, phone: input.phone.trim(), email, defaultRateMinor: input.defaultRateMinor, notes: input.notes.trim() };
  const existing = studentById(l, input.id);
  // Changing a student's default rate never touches lessons or packages already recorded: each keeps its own price.
  if (existing) return ok({ ...l, students: l.students.map((s) => (s.id === input.id ? { ...s, ...fields } : s)) });
  return ok({ ...l, students: [...l.students, { id: input.id, ...fields, archivedAt: null, createdAt: now.toISOString() }] });
}

export function setStudentArchived(l: Ledger, id: ID, archived: boolean, now = new Date()): Result {
  if (!studentById(l, id)) return fail("That student no longer exists.");
  return ok({ ...l, students: l.students.map((s) => (s.id === id ? { ...s, archivedAt: archived ? now.toISOString() : null } : s)) });
}

// ---------------------------------------------------------------------------------------------------------------------
// Packages

export interface PackageInput {
  id: ID;
  studentId: ID;
  lessonCount: number;
  priceMinor: number;
  purchasedAt: string;
}

export function savePackage(l: Ledger, input: PackageInput, now = new Date()): Result {
  if (!studentById(l, input.studentId)) return fail("Choose a student.");
  if (!Number.isInteger(input.lessonCount) || input.lessonCount < 1 || input.lessonCount > 500) return fail("A package holds between 1 and 500 lessons.");
  if (!isAmount(input.priceMinor)) return fail("Enter the package's total price.");
  if (!validDate(input.purchasedAt)) return fail("Choose a valid purchase date.");
  const existing = packageById(l, input.id);
  if (!existing) {
    return ok({ ...l, packages: [...l.packages, { ...input, createdAt: now.toISOString() }] });
  }
  const stats = packageStats(l, existing);
  if (input.lessonCount < stats.used + stats.booked) {
    return fail(`${stats.used + stats.booked} lessons are already taught or booked on this package.`);
  }
  if (input.priceMinor < stats.paid) return fail("The price can't be lower than what has already been paid.");
  return ok({ ...l, packages: l.packages.map((p) => (p.id === input.id ? { ...p, lessonCount: input.lessonCount, priceMinor: input.priceMinor, purchasedAt: input.purchasedAt } : p)) });
}

/** Only a package nothing depends on can be removed; anything with lessons or payments is history. */
export function deletePackage(l: Ledger, id: ID): Result {
  if (!packageById(l, id)) return ok(l);
  if (l.lessons.some((x) => x.packageId === id)) return fail("Lessons are linked to this package, so it stays in the student's history.");
  if (l.payments.some((p) => p.target.kind === "package" && p.target.id === id)) return fail("Payments are recorded on this package. Delete them first.");
  return ok({ ...l, packages: l.packages.filter((p) => p.id !== id) });
}

// ---------------------------------------------------------------------------------------------------------------------
// Lessons

export interface LessonInput {
  id: ID;
  studentId: ID;
  startAt: string;
  durationMin: number;
  location: string;
  priceMinor: number;
  packageId: ID | null;
  /** Weekly occurrences to create, counting the first. Only read when the lesson is new. */
  occurrences?: number;
}

function checkLessonFields(l: Ledger, input: LessonInput): string | null {
  if (!studentById(l, input.studentId)) return "Choose a student.";
  if (!validDate(input.startAt)) return "Choose a valid date and time.";
  if (!Number.isInteger(input.durationMin) || input.durationMin < 5 || input.durationMin > 720) return "A lesson lasts between 5 minutes and 12 hours.";
  if (!isAmount(input.priceMinor)) return "Enter a valid lesson price.";
  if (input.packageId !== null) {
    const pkg = packageById(l, input.packageId);
    if (!pkg || pkg.studentId !== input.studentId) return "That package belongs to another student.";
  }
  return null;
}

export function saveLesson(l: Ledger, input: LessonInput, now = new Date()): Result {
  const problem = checkLessonFields(l, input);
  if (problem) return fail(problem);
  const location = input.location.trim();
  const existing = lessonById(l, input.id);

  if (existing) {
    if (existing.studentId !== input.studentId) return fail("A lesson stays with its student. Cancel it and book a new one instead.");
    const paid = paidTo(l, { kind: "lesson", id: existing.id });
    if (input.packageId !== null && paid > 0) return fail("Payments are recorded on this lesson, so it can't move onto a package.");
    if (input.packageId === null && input.priceMinor < paid) return fail("The price can't be lower than what has already been paid.");
    if (input.packageId !== null && input.packageId !== existing.packageId && existing.status !== "cancelled") {
      const stats = packageStats(l, packageById(l, input.packageId)!);
      if (stats.unbooked < 1) return fail("That package has no free sessions left.");
    }
    const next: Lesson = { ...existing, startAt: input.startAt, durationMin: input.durationMin, location, priceMinor: input.priceMinor, packageId: input.packageId };
    return ok({ ...l, lessons: l.lessons.map((x) => (x.id === existing.id ? next : x)) });
  }

  const occurrences = input.occurrences ?? 1;
  if (!Number.isInteger(occurrences) || occurrences < 1 || occurrences > 52) return fail("Repeat between 1 and 52 times.");
  if (input.packageId !== null) {
    const stats = packageStats(l, packageById(l, input.packageId)!);
    if (stats.unbooked < occurrences) {
      return fail(stats.unbooked === 0 ? "That package has no free sessions left." : `That package has ${stats.unbooked} free ${stats.unbooked === 1 ? "session" : "sessions"} left, fewer than ${occurrences} lessons.`);
    }
  }
  const seriesId = occurrences > 1 ? `${input.id}-series` : null;
  const first = new Date(input.startAt);
  const created: Lesson[] = [];
  for (let i = 0; i < occurrences; i += 1) {
    created.push({
      // Ids derive from the form's id, so saving the same form twice can never create the lessons twice.
      id: i === 0 ? input.id : `${input.id}-${i}`,
      studentId: input.studentId,
      // Adding calendar days keeps the same local time across a daylight-saving change.
      startAt: addDays(first, i * 7).toISOString(),
      durationMin: input.durationMin,
      location,
      priceMinor: input.priceMinor,
      packageId: input.packageId,
      status: "scheduled",
      completedAt: null,
      cancelledAt: null,
      seriesId,
      createdAt: now.toISOString(),
    });
  }
  return ok({ ...l, lessons: [...l.lessons, ...created] });
}

/**
 * Marks a lesson taught. A standalone lesson then counts as earned revenue and as a charge; a package lesson uses one
 * session. Completing a lesson that is already completed changes nothing, so a repeated tap cannot deduct twice.
 */
export function completeLesson(l: Ledger, id: ID, now = new Date()): Result {
  const lesson = lessonById(l, id);
  if (!lesson) return fail("That lesson no longer exists.");
  if (lesson.status === "completed") return ok(l);
  if (lesson.status === "cancelled") return fail("A cancelled lesson can't be completed. Restore it first.");
  if (lesson.packageId !== null) {
    const pkg = packageById(l, lesson.packageId);
    if (!pkg) return fail("This lesson's package is missing. Edit the lesson and choose another.");
    if (packageStats(l, pkg).remaining < 1) return fail("That package has no sessions left. Edit the lesson to charge it on its own or use a new package.");
  }
  return ok({ ...l, lessons: l.lessons.map((x) => (x.id === id ? { ...x, status: "completed", completedAt: now.toISOString() } : x)) });
}

/** Puts a completed lesson back to scheduled: its session and its earned revenue return, recorded payments stay. */
export function undoCompletion(l: Ledger, id: ID): Result {
  const lesson = lessonById(l, id);
  if (!lesson) return fail("That lesson no longer exists.");
  if (lesson.status !== "completed") return ok(l);
  return ok({ ...l, lessons: l.lessons.map((x) => (x.id === id ? { ...x, status: "scheduled", completedAt: null } : x)) });
}

/** A cancelled lesson uses no package session and charges nothing. Payments already recorded on it are kept. */
export function cancelLesson(l: Ledger, id: ID, now = new Date()): Result {
  const lesson = lessonById(l, id);
  if (!lesson) return fail("That lesson no longer exists.");
  if (lesson.status === "cancelled") return ok(l);
  return ok({ ...l, lessons: l.lessons.map((x) => (x.id === id ? { ...x, status: "cancelled", completedAt: null, cancelledAt: now.toISOString() } : x)) });
}

export function restoreLesson(l: Ledger, id: ID): Result {
  const lesson = lessonById(l, id);
  if (!lesson) return fail("That lesson no longer exists.");
  if (lesson.status !== "cancelled") return ok(l);
  if (lesson.packageId !== null) {
    const pkg = packageById(l, lesson.packageId);
    if (!pkg || packageStats(l, pkg).unbooked < 1) return fail("Its package has no free sessions left. Edit the lesson first.");
  }
  return ok({ ...l, lessons: l.lessons.map((x) => (x.id === id ? { ...x, status: "scheduled", cancelledAt: null } : x)) });
}

export function deleteLesson(l: Ledger, id: ID): Result {
  if (!lessonById(l, id)) return ok(l);
  if (l.payments.some((p) => p.target.kind === "lesson" && p.target.id === id)) return fail("Payments are recorded on this lesson. Cancel it instead, or delete the payments first.");
  return ok({ ...l, lessons: l.lessons.filter((x) => x.id !== id) });
}

// ---------------------------------------------------------------------------------------------------------------------
// Payments

export interface PaymentInput {
  id: ID;
  target: PaymentTarget;
  amountMinor: number;
  paidAt: string;
  note: string;
}

/**
 * Records money actually received against a package or a standalone lesson. A payment whose id is already stored is
 * ignored, so a double tap on Save records it once.
 */
export function recordPayment(l: Ledger, input: PaymentInput, now = new Date()): Result {
  if (l.payments.some((p) => p.id === input.id)) return ok(l);
  if (!isAmount(input.amountMinor) || input.amountMinor <= 0) return fail("Enter an amount greater than zero.");
  if (!validDate(input.paidAt)) return fail("Choose a valid payment date.");
  let studentId: ID;
  let due: number;
  if (input.target.kind === "package") {
    const pkg = packageById(l, input.target.id);
    if (!pkg) return fail("That package no longer exists.");
    studentId = pkg.studentId;
    due = packageStats(l, pkg).outstanding;
  } else {
    const lesson = lessonById(l, input.target.id);
    if (!lesson) return fail("That lesson no longer exists.");
    if (lesson.packageId !== null) return fail("This lesson is part of a package. Record the payment on the package.");
    if (lesson.status === "cancelled") return fail("A cancelled lesson has nothing to pay.");
    studentId = lesson.studentId;
    due = lessonMoney(l, lesson).payable;
  }
  if (due <= 0) return fail("This is already paid in full.");
  if (input.amountMinor > due) return fail("That is more than the amount still due.");
  const payment: Payment = { id: input.id, studentId, target: input.target, amountMinor: input.amountMinor, paidAt: input.paidAt, note: input.note.trim(), createdAt: now.toISOString() };
  return ok({ ...l, payments: [...l.payments, payment] });
}

export function deletePayment(l: Ledger, id: ID): Result {
  return ok({ ...l, payments: l.payments.filter((p) => p.id !== id) });
}

// ---------------------------------------------------------------------------------------------------------------------
// Settings

export function updateSettings(l: Ledger, patch: Partial<Omit<Settings, "currency">>): Result {
  const settings = { ...l.settings, ...patch };
  settings.businessName = settings.businessName.trim().slice(0, 80);
  return ok({ ...l, settings });
}

export const hasMoneyRecords = (l: Ledger) =>
  l.payments.length > 0 || l.packages.length > 0 || l.lessons.length > 0 || l.students.some((s) => s.defaultRateMinor > 0);

/**
 * Switches the ledger's one currency. Recorded amounts are relabelled, never converted: $800.00 becomes €800.00.
 * Between currencies with different decimals the stored minor units are rescaled so every figure reads the same
 * (¥8,000 becomes $8,000.00); a change that would have to round any amount is refused.
 */
export function changeCurrency(l: Ledger, code: string): Result {
  if (code === l.settings.currency) return ok(l);
  const from = currencyOf(l.settings.currency).exponent;
  const to = currencyOf(code).exponent;
  const settings = { ...l.settings, currency: code };
  if (from === to) return ok({ ...l, settings });
  const factor = 10 ** Math.abs(to - from);
  const amounts = [
    ...l.students.map((s) => s.defaultRateMinor),
    ...l.packages.map((p) => p.priceMinor),
    ...l.lessons.map((x) => x.priceMinor),
    ...l.payments.map((p) => p.amountMinor),
  ];
  if (to < from && amounts.some((a) => a % factor !== 0)) {
    return fail(`Some recorded amounts have decimals that ${currencyOf(code).name} doesn't use, so they can't be relabelled without rounding.`);
  }
  const scale = (a: number) => (to > from ? a * factor : a / factor);
  return ok({
    ...l,
    settings,
    students: l.students.map((s) => ({ ...s, defaultRateMinor: scale(s.defaultRateMinor) })),
    packages: l.packages.map((p) => ({ ...p, priceMinor: scale(p.priceMinor) })),
    lessons: l.lessons.map((x) => ({ ...x, priceMinor: scale(x.priceMinor) })),
    payments: l.payments.map((p) => ({ ...p, amountMinor: scale(p.amountMinor) })),
  });
}
