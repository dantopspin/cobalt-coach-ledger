import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { formatDuration, formatTime } from "@/lib/ledger/dates";
import * as logic from "@/lib/ledger/logic";
import { formatMoney } from "@/lib/ledger/money";
import { useLedger } from "@/lib/ledger/store";
import type { Lesson } from "@/lib/ledger/types";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

import { Icon } from "./kit";
import { useLessonActions } from "./useLessonActions";

/**
 * One lesson on the timeline: its time and length on the left, a rail with a node, who and how it is billed, and the
 * one-tap completion control on the right. `title` replaces the student's name where the screen already names them.
 */
export function LessonRow({ lesson, first, last, showDate }: { lesson: Lesson; first?: boolean; last?: boolean; showDate?: string }) {
  const ledger = useLedger();
  const c = useThemeColors();
  const { toggle } = useLessonActions();
  const student = logic.studentById(ledger, lesson.studentId);
  const start = new Date(lesson.startAt);
  const done = lesson.status === "completed";
  const cancelled = lesson.status === "cancelled";
  const money = logic.lessonMoney(ledger, lesson);

  const billing = cancelled
    ? "Cancelled"
    : lesson.packageId
      ? done
        ? "Completed, package session used"
        : "Package session"
      : `${formatMoney(lesson.priceMinor, ledger.settings.currency)}, ${done ? (money.status === "paid" ? "paid" : money.status === "partial" ? "part paid" : "unpaid") : money.paid > 0 ? (money.status === "paid" ? "prepaid" : "part prepaid") : "not completed"}`;
  const detail = lesson.location ? `${lesson.location}\n${billing}` : billing;
  const who = student?.name ?? "Unknown student";
  const name = showDate ?? who;

  return (
    <View className="flex-row items-stretch pl-margin pr-stack">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${who}, ${showDate ? `${showDate}, ` : ""}${formatTime(start)}, ${formatDuration(lesson.durationMin)}, ${billing}`}
        accessibilityHint="Opens the lesson"
        onPress={() => router.push({ pathname: "/lesson/[id]", params: { id: lesson.id } })}
        className="flex-1 flex-row items-stretch active:opacity-60"
      >
        <View className="w-[72px] py-item">
          <Text style={{ fontVariant: ["tabular-nums"] }} className={cn("text-[15px] font-semibold", cancelled ? "text-muted-foreground" : "text-foreground")}>
            {formatTime(start)}
          </Text>
          <Text className="text-[13px] text-muted-foreground">{formatDuration(lesson.durationMin)}</Text>
        </View>
        <View className="w-[20px] items-center">
          <View className={cn("w-hairline flex-1", first ? "bg-transparent" : "bg-border")} style={{ maxHeight: 18 }} />
          <View
            style={{ width: 9, height: 9, borderRadius: 5, borderWidth: done || cancelled ? 0 : 2, borderColor: c.primary, backgroundColor: done ? c.primary : cancelled ? c.border : c.background }}
          />
          <View className={cn("w-hairline flex-1", last ? "bg-transparent" : "bg-border")} />
        </View>
        <View className="flex-1 py-item pl-item">
          <Text className={cn("text-[17px] font-semibold", cancelled ? "text-muted-foreground" : "text-foreground")} style={cancelled ? { textDecorationLine: "line-through" } : undefined}>
            {name}
          </Text>
          <Text className="text-[13px] text-muted-foreground">{detail}</Text>
        </View>
      </Pressable>
      {cancelled ? (
        <View className="min-h-[44px] w-[52px] items-center justify-center">
          <Icon name="xmark.circle" color={c.mutedForeground} size={26} />
        </View>
      ) : (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: done }}
          aria-checked={done}
          accessibilityLabel={done ? `Completed. Undo completion of ${who}'s lesson` : `Mark ${who}'s lesson completed`}
          onPress={() => toggle(lesson)}
          className="min-h-[44px] w-[52px] items-center justify-center active:opacity-50"
        >
          <Icon name={done ? "checkmark.circle.fill" : "circle"} android={done ? "check_circle" : "radio_button_unchecked"} color={done ? c.primary : c.mutedForeground} size={28} />
        </Pressable>
      )}
    </View>
  );
}
