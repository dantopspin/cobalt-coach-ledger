// The app's one source of truth: the ledger in memory, written to the phone after every change.

import { colorScheme } from "nativewind";
import { useSyncExternalStore } from "react";

import * as logic from "./logic";
import { loadLedger, saveLedger } from "./storage";
import { emptyLedger, type Appearance, type ID, type Ledger, type Result } from "./types";

interface State {
  ledger: Ledger;
  /** False until the stored ledger has been read. */
  ready: boolean;
  /** A plain-language problem with reading or saving, or null. */
  storageProblem: string | null;
}

let state: State = { ledger: emptyLedger(), ready: false, storageProblem: null };
const listeners = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function applyAppearance(appearance: Appearance) {
  try {
    colorScheme.set(appearance);
  } catch {
    // The appearance stays as the system's.
  }
}

// Writes run one after another so an older save can never land after a newer one.
let writing: Promise<void> = Promise.resolve();
function persist(ledger: Ledger) {
  writing = writing
    .then(() => saveLedger(ledger))
    .then(() => {
      if (state.storageProblem && state.ledger === ledger) set({ storageProblem: null });
    })
    .catch(() => set({ storageProblem: "Your latest changes couldn't be saved to this phone. Free up some storage, then make any change to try again." }));
}

let loading: Promise<void> | null = null;
export function loadStore(): Promise<void> {
  loading ??= loadLedger()
    .then(({ ledger, damaged }) => {
      set({
        ledger,
        ready: true,
        storageProblem: damaged ? "The saved ledger couldn't be read, so a new one was started. The old data was kept aside on this phone." : null,
      });
      applyAppearance(ledger.settings.appearance);
    })
    .catch(() => set({ ready: true, storageProblem: "The saved ledger couldn't be opened. Close the app and open it again before adding anything." }));
  return loading;
}

function commit(change: (ledger: Ledger) => Result): Result {
  if (!state.ready) return { ok: false, error: "Still opening your ledger. Try again in a moment." };
  const result = change(state.ledger);
  if (result.ok && result.value !== state.ledger) {
    set({ ledger: result.value });
    persist(result.value);
  }
  return result;
}

export const useLedger = () => useSyncExternalStore(subscribe, () => state.ledger, () => state.ledger);
export const useStoreReady = () => useSyncExternalStore(subscribe, () => state.ready, () => state.ready);
export const useStorageProblem = () => useSyncExternalStore(subscribe, () => state.storageProblem, () => state.storageProblem);
export const getLedger = () => state.ledger;

export const actions = {
  saveStudent: (input: logic.StudentInput) => commit((l) => logic.saveStudent(l, input)),
  setStudentArchived: (id: ID, archived: boolean) => commit((l) => logic.setStudentArchived(l, id, archived)),
  savePackage: (input: logic.PackageInput) => commit((l) => logic.savePackage(l, input)),
  deletePackage: (id: ID) => commit((l) => logic.deletePackage(l, id)),
  saveLesson: (input: logic.LessonInput) => commit((l) => logic.saveLesson(l, input)),
  completeLesson: (id: ID) => commit((l) => logic.completeLesson(l, id)),
  undoCompletion: (id: ID) => commit((l) => logic.undoCompletion(l, id)),
  cancelLesson: (id: ID) => commit((l) => logic.cancelLesson(l, id)),
  restoreLesson: (id: ID) => commit((l) => logic.restoreLesson(l, id)),
  deleteLesson: (id: ID) => commit((l) => logic.deleteLesson(l, id)),
  recordPayment: (input: logic.PaymentInput) => commit((l) => logic.recordPayment(l, input)),
  deletePayment: (id: ID) => commit((l) => logic.deletePayment(l, id)),
  setBusinessName: (businessName: string) => commit((l) => logic.updateSettings(l, { businessName })),
  setAppearance: (appearance: Appearance) => {
    const result = commit((l) => logic.updateSettings(l, { appearance }));
    if (result.ok) applyAppearance(appearance);
    return result;
  },
  changeCurrency: (code: string) => commit((l) => logic.changeCurrency(l, code)),
};

// The day the Schedule tab is showing, so a lesson started from the tab bar lands on it.
let viewedDay: Date | null = null;
export const setViewedDay = (day: Date | null) => {
  viewedDay = day;
};
export const getViewedDay = () => viewedDay;
