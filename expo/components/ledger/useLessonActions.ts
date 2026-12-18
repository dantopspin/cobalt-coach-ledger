import { useToast } from "@/components/ui/Toast";
import { impact, success } from "@/lib/haptics";
import { notify } from "@/lib/confirm";
import * as logic from "@/lib/ledger/logic";
import { actions, getLedger } from "@/lib/ledger/store";
import type { Lesson } from "@/lib/ledger/types";

// A second tap on the same lesson within this window is a double tap, not a change of mind: it is dropped, so a
// lesson can't be completed and at once un-completed (or the reverse) by accident. Undo stays in the toast.
const DOUBLE_TAP_MS = 700;
const lastToggle = new Map<string, number>();

/** Completing and un-completing a lesson, with the haptic and the Undo toast, the same from every screen. */
export function useLessonActions() {
  const toast = useToast();

  const complete = (lesson: Lesson) => {
    const result = actions.completeLesson(lesson.id);
    if (!result.ok) {
      notify("Lesson not completed", result.error);
      return false;
    }
    success();
    const name = logic.studentById(getLedger(), lesson.studentId)?.name ?? "Lesson";
    const pkg = lesson.packageId ? logic.packageById(result.value, lesson.packageId) : undefined;
    const left = pkg ? logic.packageStats(result.value, pkg).remaining : null;
    toast.show({
      message: left === null ? `${name}'s lesson completed` : `${name}: ${left} ${left === 1 ? "session" : "sessions"} left`,
      action: { label: "Undo", onPress: () => actions.undoCompletion(lesson.id) },
    });
    return true;
  };

  const undo = (lesson: Lesson) => {
    const result = actions.undoCompletion(lesson.id);
    if (!result.ok) {
      notify("Couldn't undo", result.error);
      return false;
    }
    impact();
    toast.show({ message: "Completion undone", symbol: "arrow.uturn.backward" });
    return true;
  };

  const guarded = (lesson: Lesson, run: (lesson: Lesson) => boolean) => {
    const now = Date.now();
    if (now - (lastToggle.get(lesson.id) ?? 0) < DOUBLE_TAP_MS) return false;
    lastToggle.set(lesson.id, now);
    return run(lesson);
  };

  return {
    complete: (lesson: Lesson) => guarded(lesson, complete),
    undo: (lesson: Lesson) => guarded(lesson, undo),
    toggle: (lesson: Lesson) => guarded(lesson, lesson.status === "completed" ? undo : complete),
  };
}
