// Builds export files and the per-student summary from the ledger. Pure text; sharing lives in share.ts.

import { formatDate, formatDuration, formatTime } from "./dates";
import * as logic from "./logic";
import { formatMoney, formatPlain } from "./money";
import type { ID, Ledger } from "./types";

const cell = (value: string | number) => {
  const text = String(value);
  // A leading =, +, - or @ would run as a formula in a spreadsheet.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const csv = (rows: (string | number)[][]) => rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";

const two = (n: number) => String(n).padStart(2, "0");
const localDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};
const localTime = (iso: string) => {
  const d = new Date(iso);
  return `${two(d.getHours())}:${two(d.getMinutes())}`;
};

export const exportStamp = (now = new Date()) => localDate(now.toISOString());

/** Everything in the ledger, as stored, with a note of when and from which version it was exported. */
export function backupJson(l: Ledger, appVersion: string, now = new Date()): string {
  return JSON.stringify({ app: "Coach Ledger", appVersion, exportedAt: now.toISOString(), amounts: "integer minor units", ...l }, null, 2);
}

export function paymentsCsv(l: Ledger): string {
  const code = l.settings.currency;
  const rows: (string | number)[][] = [["Date", "Student", "For", "Amount", "Currency", "Note"]];
  const sorted = [...l.payments].sort((a, b) => a.paidAt.localeCompare(b.paidAt));
  for (const p of sorted) {
    rows.push([localDate(p.paidAt), logic.studentById(l, p.studentId)?.name ?? "Unknown student", describeTarget(l, p.target), formatPlain(p.amountMinor, code).replace(/,/g, ""), code, p.note]);
  }
  return csv(rows);
}

export function lessonsCsv(l: Ledger): string {
  const code = l.settings.currency;
  const earned = new Map(logic.earnedEntries(l).map((e) => [e.lesson.id, e.amount]));
  const rows: (string | number)[][] = [["Date", "Time", "Student", "Minutes", "Location", "Status", "Billing", "Price", "Earned", "Paid", "Currency"]];
  const sorted = [...l.lessons].sort((a, b) => a.startAt.localeCompare(b.startAt));
  const plain = (n: number) => formatPlain(n, code).replace(/,/g, "");
  for (const x of sorted) {
    const money = logic.lessonMoney(l, x);
    rows.push([
      localDate(x.startAt),
      localTime(x.startAt),
      logic.studentById(l, x.studentId)?.name ?? "Unknown student",
      x.durationMin,
      x.location,
      x.status,
      x.packageId ? "package" : "standalone",
      x.packageId ? "" : plain(x.priceMinor),
      plain(earned.get(x.id) ?? 0),
      x.packageId ? "" : plain(money.paid),
      code,
    ]);
  }
  return csv(rows);
}

export function describeTarget(l: Ledger, target: { kind: "package" | "lesson"; id: ID }): string {
  if (target.kind === "package") {
    const pkg = logic.packageById(l, target.id);
    return pkg ? `${pkg.lessonCount}-lesson package` : "Package";
  }
  const lesson = logic.lessonById(l, target.id);
  return lesson ? `Lesson on ${formatDate(new Date(lesson.startAt))}` : "Lesson";
}

/** A short plain-text statement for one student, for the share sheet. */
export function studentSummary(l: Ledger, studentId: ID, now = new Date()): string {
  const student = logic.studentById(l, studentId);
  if (!student) return "";
  const code = l.settings.currency;
  const lines: string[] = [];
  const from = l.settings.businessName.trim();
  lines.push(`Lesson summary for ${student.name}`);
  lines.push(from ? `From ${from}, ${formatDate(now)}` : formatDate(now));

  const packages = logic.studentPackages(l, studentId);
  const open = packages.filter((s) => !s.finished);
  if (open.length > 0) {
    lines.push("", "Packages");
    for (const s of open) {
      lines.push(`${s.pkg.lessonCount} lessons, ${formatMoney(s.pkg.priceMinor, code)}: ${s.used} used, ${s.remaining} left. Paid ${formatMoney(s.paid, code)}${s.outstanding > 0 ? `, ${formatMoney(s.outstanding, code)} due` : ", paid in full"}.`);
    }
  }

  const { upcoming, history } = logic.studentLessons(l, studentId, now);
  if (upcoming.length > 0) {
    lines.push("", "Coming up");
    for (const x of upcoming.slice(0, 5)) {
      const d = new Date(x.startAt);
      lines.push(`${formatDate(d)}, ${formatTime(d)}, ${formatDuration(x.durationMin)}${x.location ? `, ${x.location}` : ""}`);
    }
    if (upcoming.length > 5) lines.push(`and ${upcoming.length - 5} more`);
  }

  const taught = history.filter((x) => x.status === "completed");
  if (taught.length > 0) {
    lines.push("", `Recent lessons (${taught.length} completed in all)`);
    for (const x of taught.slice(0, 5)) lines.push(`${formatDate(new Date(x.startAt))}, ${formatDuration(x.durationMin)}`);
  }

  const payments = logic.studentPayments(l, studentId);
  lines.push("", "Payments");
  if (payments.length === 0) lines.push("None recorded yet.");
  for (const p of payments.slice(0, 5)) lines.push(`${formatDate(new Date(p.paidAt))}: ${formatMoney(p.amountMinor, code)}`);
  lines.push(`Total paid: ${formatMoney(payments.reduce((s, p) => s + p.amountMinor, 0), code)}`);
  const due = logic.studentOutstanding(l, studentId);
  lines.push(due > 0 ? `Balance due: ${formatMoney(due, code)}` : "Nothing due.");
  return lines.join("\n");
}
