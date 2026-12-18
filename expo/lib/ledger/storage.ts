// Persistence: the whole ledger as one JSON document in the phone's own storage. Nothing leaves the device.

import AsyncStorage from "@react-native-async-storage/async-storage";

import { validDate } from "./dates";
import { emptyLedger, type Ledger } from "./types";

const KEY = "coach-ledger/v1";
const DAMAGED_KEY = "coach-ledger/v1/unreadable";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const amount = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : 0);
const text = (v: unknown) => (typeof v === "string" ? v : "");
const dateOrNull = (v: unknown) => (validDate(v) ? v : null);

/** Rebuilds a ledger from stored JSON, dropping any record that lacks an id or a valid date instead of failing whole. */
export function reviveLedger(raw: unknown): Ledger {
  const base = emptyLedger();
  if (!isRecord(raw)) return base;
  const list = (v: unknown) => (Array.isArray(v) ? v.filter(isRecord) : []);
  const settings = isRecord(raw.settings) ? raw.settings : {};
  const appearance = settings.appearance;
  return {
    version: 1,
    settings: {
      businessName: text(settings.businessName),
      currency: typeof settings.currency === "string" && settings.currency.length === 3 ? settings.currency : base.settings.currency,
      appearance: appearance === "light" || appearance === "dark" ? appearance : "system",
    },
    students: list(raw.students)
      .filter((s) => typeof s.id === "string" && validDate(s.createdAt))
      .map((s) => ({
        id: s.id as string,
        name: text(s.name) || "Unnamed student",
        phone: text(s.phone),
        email: text(s.email),
        defaultRateMinor: amount(s.defaultRateMinor),
        notes: text(s.notes),
        archivedAt: dateOrNull(s.archivedAt),
        createdAt: s.createdAt as string,
      })),
    packages: list(raw.packages)
      .filter((p) => typeof p.id === "string" && typeof p.studentId === "string" && validDate(p.purchasedAt))
      .map((p) => ({
        id: p.id as string,
        studentId: p.studentId as string,
        lessonCount: Math.max(1, amount(p.lessonCount)),
        priceMinor: amount(p.priceMinor),
        purchasedAt: p.purchasedAt as string,
        createdAt: validDate(p.createdAt) ? p.createdAt : (p.purchasedAt as string),
      })),
    lessons: list(raw.lessons)
      .filter((x) => typeof x.id === "string" && typeof x.studentId === "string" && validDate(x.startAt))
      .map((x) => ({
        id: x.id as string,
        studentId: x.studentId as string,
        startAt: x.startAt as string,
        durationMin: Math.max(5, amount(x.durationMin)),
        location: text(x.location),
        priceMinor: amount(x.priceMinor),
        packageId: typeof x.packageId === "string" ? x.packageId : null,
        status: x.status === "completed" || x.status === "cancelled" ? x.status : "scheduled",
        completedAt: dateOrNull(x.completedAt),
        cancelledAt: dateOrNull(x.cancelledAt),
        seriesId: typeof x.seriesId === "string" ? x.seriesId : null,
        createdAt: validDate(x.createdAt) ? x.createdAt : (x.startAt as string),
      })),
    payments: list(raw.payments)
      .filter((p) => {
        const t = p.target;
        return typeof p.id === "string" && typeof p.studentId === "string" && validDate(p.paidAt) && isRecord(t) && (t.kind === "package" || t.kind === "lesson") && typeof t.id === "string" && amount(p.amountMinor) > 0;
      })
      .map((p) => {
        const t = p.target as { kind: "package" | "lesson"; id: string };
        return {
          id: p.id as string,
          studentId: p.studentId as string,
          target: { kind: t.kind, id: t.id },
          amountMinor: amount(p.amountMinor),
          paidAt: p.paidAt as string,
          note: text(p.note),
          createdAt: validDate(p.createdAt) ? p.createdAt : (p.paidAt as string),
        };
      }),
  };
}

export interface Loaded {
  ledger: Ledger;
  /** True when stored data existed but could not be read; it is kept aside, never overwritten silently. */
  damaged: boolean;
}

export async function loadLedger(): Promise<Loaded> {
  const stored = await AsyncStorage.getItem(KEY);
  if (stored === null) return { ledger: emptyLedger(), damaged: false };
  try {
    return { ledger: reviveLedger(JSON.parse(stored)), damaged: false };
  } catch {
    await AsyncStorage.setItem(DAMAGED_KEY, stored).catch(() => {});
    return { ledger: emptyLedger(), damaged: true };
  }
}

export function saveLedger(ledger: Ledger): Promise<void> {
  return AsyncStorage.setItem(KEY, JSON.stringify(ledger));
}
