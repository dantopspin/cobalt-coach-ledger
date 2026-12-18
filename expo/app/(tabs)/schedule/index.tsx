import { router } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, Platform, Pressable, Text, View } from "react-native";

import { Empty, Icon } from "@/components/ledger/kit";
import { LessonRow } from "@/components/ledger/LessonRow";
import { HeaderActions, SegmentedControl, useNow } from "@/components/native";
import { tick } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { addDays, dayKey, formatDay, formatShortDay, sameDay, startOfDay, startOfWeek } from "@/lib/ledger/dates";
import * as logic from "@/lib/ledger/logic";
import { setViewedDay, useLedger } from "@/lib/ledger/store";
import type { Lesson } from "@/lib/ledger/types";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { useTabBottomPadding } from "@/lib/useScreenInsets";

type Mode = "day" | "week";
type Item = { key: string; kind: "heading"; date: Date; count: number } | { key: string; kind: "lesson"; lesson: Lesson; first: boolean; last: boolean } | { key: string; kind: "none"; date: Date };

export default function ScheduleScreen() {
  const ledger = useLedger();
  const c = useThemeColors();
  const now = useNow("minute");
  const bottom = useTabBottomPadding();
  const [mode, setMode] = useState<Mode>("day");
  const [selected, setSelected] = useState(() => startOfDay(new Date()));

  useEffect(() => {
    setViewedDay(selected);
    return () => setViewedDay(null);
  }, [selected]);

  const weekStart = startOfWeek(selected);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const weekLessons = logic.lessonsBetween(ledger, weekStart, addDays(weekStart, 7));
  const byDay = new Map<string, Lesson[]>();
  for (const x of weekLessons) {
    const key = dayKey(new Date(x.startAt));
    byDay.set(key, [...(byDay.get(key) ?? []), x]);
  }

  const items: Item[] = [];
  const shownDays = mode === "day" ? [selected] : days;
  for (const date of shownDays) {
    const list = byDay.get(dayKey(date)) ?? [];
    const live = list.filter((x) => x.status !== "cancelled").length;
    items.push({ key: `h-${dayKey(date)}`, kind: "heading", date, count: live });
    if (list.length === 0) items.push({ key: `n-${dayKey(date)}`, kind: "none", date });
    list.forEach((lesson, i) => items.push({ key: lesson.id, kind: "lesson", lesson, first: i === 0, last: i === list.length - 1 }));
  }

  const move = (weeks: number) => {
    tick();
    setSelected(addDays(selected, weeks * 7));
  };
  const range = `${weekStart.toLocaleDateString(undefined, { month: "short", day: "numeric" })} to ${addDays(weekStart, 6).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
  const newLesson = (date: Date) => router.push({ pathname: "/lesson-form", params: { date: dayKey(date) } });

  return (
    <>
      <HeaderActions
        actions={[
          {
            icon: "calendar",
            label: "Today",
            onPress: () => {
              tick();
              setSelected(startOfDay(new Date()));
            },
          },
        ]}
      />
      <FlatList
        data={items}
        keyExtractor={(item) => item.key}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[readable, { paddingBottom: bottom, paddingTop: Platform.OS === "web" ? 4 : 0 }]}
        ListHeaderComponent={
          <View className="gap-item px-margin">
            <SegmentedControl
              options={[
                { label: "Day", value: "day" },
                { label: "Week", value: "week" },
              ]}
              value={mode}
              onChange={setMode}
            />
            <View className="-mx-stack flex-row items-center">
              <Pressable accessibilityRole="button" accessibilityLabel="Previous week" onPress={() => move(-1)} className="min-h-[44px] min-w-[44px] items-center justify-center active:opacity-50">
                <Icon name="chevron.left" size={18} color={c.primary} />
              </Pressable>
              <Text accessibilityRole="header" className="flex-1 text-center text-[15px] font-semibold text-foreground">
                {range}
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Next week" onPress={() => move(1)} className="min-h-[44px] min-w-[44px] items-center justify-center active:opacity-50">
                <Icon name="chevron.right" size={18} color={c.primary} />
              </Pressable>
            </View>
            <View className="-mx-inline flex-row">
              {days.map((date) => {
                const on = mode === "day" && sameDay(date, selected);
                const isToday = sameDay(date, now);
                const count = (byDay.get(dayKey(date)) ?? []).filter((x) => x.status !== "cancelled").length;
                return (
                  <Pressable
                    key={dayKey(date)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`${formatDay(date)}${isToday ? ", today" : ""}, ${count} ${count === 1 ? "lesson" : "lessons"}`}
                    onPress={() => {
                      tick();
                      setSelected(date);
                      setMode("day");
                    }}
                    className="min-h-[60px] flex-1 items-center justify-center gap-inline active:opacity-60"
                  >
                    <Text className={cn("text-[13px]", isToday ? "font-semibold text-primary" : "text-muted-foreground")}>{date.toLocaleDateString(undefined, { weekday: "short" })}</Text>
                    <View className={cn("h-[34px] w-[34px] items-center justify-center rounded-full", on && "bg-primary")}>
                      <Text style={{ fontVariant: ["tabular-nums"] }} className={cn("text-[17px]", on ? "font-semibold text-primary-foreground" : isToday ? "font-semibold text-primary" : "text-foreground")}>
                        {date.getDate()}
                      </Text>
                    </View>
                    <View className={cn("h-[5px] w-[5px] rounded-full", count > 0 ? "bg-primary" : "bg-transparent")} />
                  </Pressable>
                );
              })}
            </View>
          </View>
        }
        renderItem={({ item }) => {
          if (item.kind === "heading") {
            return (
              <View className="mt-section min-h-[44px] flex-row items-center justify-between pl-margin pr-stack">
                <Text accessibilityRole="header" className="flex-1 text-[17px] font-bold text-foreground">
                  {mode === "day" ? formatDay(item.date) : formatShortDay(item.date)}
                  {sameDay(item.date, now) ? ", today" : ""}
                </Text>
                <Pressable accessibilityRole="button" accessibilityLabel={`New lesson on ${formatDay(item.date)}`} onPress={() => newLesson(item.date)} className="min-h-[44px] min-w-[52px] items-center justify-center active:opacity-50">
                  <Icon name="plus" size={20} color={c.primary} />
                </Pressable>
              </View>
            );
          }
          if (item.kind === "none") {
            return mode === "day" ? (
              <Empty title="Nothing booked" detail="Lessons for this day appear here in time order." action="New lesson" onAction={() => newLesson(item.date)} />
            ) : (
              <Text className="px-margin pb-stack text-[15px] text-muted-foreground">Nothing booked</Text>
            );
          }
          return <LessonRow lesson={item.lesson} first={item.first} last={item.last} />;
        }}
      />
    </>
  );
}
