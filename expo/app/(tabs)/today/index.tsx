import { router } from "expo-router";
import { FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HeaderLeftAction } from "@/components/ledger/HeaderLeftAction";
import { Avatar, Empty, Notice, SectionTitle } from "@/components/ledger/kit";
import { LessonRow } from "@/components/ledger/LessonRow";
import { PackageProgress, SessionsLeft } from "@/components/ledger/PackageProgress";
import { FigureRow, LeadFigure } from "@/components/ledger/Summary";
import { useNow } from "@/components/native";
import { readable } from "@/lib/layout";
import { addDays, addMonths, formatDay, formatMonthName, startOfDay, startOfMonth } from "@/lib/ledger/dates";
import * as logic from "@/lib/ledger/logic";
import { formatMoney } from "@/lib/ledger/money";
import { useLedger, useStorageProblem } from "@/lib/ledger/store";
import { useTabBottomPadding } from "@/lib/useScreenInsets";
import { Platform } from "react-native";

export default function TodayScreen() {
  const ledger = useLedger();
  const problem = useStorageProblem();
  const now = useNow("minute");
  const bottom = useTabBottomPadding();
  const insets = useSafeAreaInsets();
  const code = ledger.settings.currency;

  const day = startOfDay(now);
  const lessons = logic.lessonsBetween(ledger, day, addDays(day, 1));
  const month = logic.periodSummary(ledger, startOfMonth(now), addMonths(now, 1));
  const outstanding = logic.totalOutstanding(ledger);
  const low = logic.lowPackages(ledger);
  const business = ledger.settings.businessName.trim();
  const open = lessons.filter((x) => x.status === "scheduled").length;

  return (
    <>
      <HeaderLeftAction icon="gearshape" label="Settings" onPress={() => router.push("/settings")} />
      <FlatList
        data={lessons}
        keyExtractor={(x) => x.id}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[readable, { paddingBottom: bottom, paddingTop: Platform.OS === "web" ? 4 : 0, paddingLeft: insets.left, paddingRight: insets.right }]}
        renderItem={({ item, index }) => <LessonRow lesson={item} first={index === 0} last={index === lessons.length - 1} />}
        ListHeaderComponent={
          <View>
            <Text className="px-margin text-[15px] text-muted-foreground">{business ? `${formatDay(now)}, ${business}` : formatDay(now)}</Text>
            {problem ? (
              <View className="px-margin pt-item">
                <Notice tone="error">{problem}</Notice>
              </View>
            ) : null}
            <View className="gap-item pt-section">
              <LeadFigure label={`Received in ${formatMonthName(now)}`} value={formatMoney(month.received, code)} />
              <FigureRow
                items={[
                  { label: "Outstanding", value: formatMoney(outstanding, code) },
                  { label: `Lessons done in ${formatMonthName(now)}`, value: String(month.completedLessons) },
                ]}
              />
            </View>
            <SectionTitle>{lessons.length === 0 ? "Today" : open > 0 ? `${open} to teach today` : "Today, all done"}</SectionTitle>
          </View>
        }
        ListEmptyComponent={
          <Empty
            title="No lessons today"
            detail={ledger.students.length === 0 ? "Add your first student, then book their lessons here." : "Lessons booked for today appear here, ready to tick off."}
            action={ledger.students.length === 0 ? "Add a student" : "New lesson"}
            onAction={() => router.push(ledger.students.length === 0 ? "/student-form" : "/lesson-form")}
          />
        }
        ListFooterComponent={
          low.length > 0 ? (
            <View>
              <SectionTitle>Packages running low</SectionTitle>
              {low.map(({ student, stats }, i) => (
                <Pressable
                  key={stats.pkg.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${student.name}, ${stats.remaining} of ${stats.pkg.lessonCount} sessions left. Opens the student`}
                  onPress={() => router.push({ pathname: "/student/[id]", params: { id: student.id } })}
                  className="active:bg-muted"
                >
                  <View className="min-h-[64px] flex-row items-center gap-item px-margin py-item">
                    <Avatar name={student.name} />
                    <View className="flex-1 gap-inline">
                      <Text className="text-[17px] font-semibold text-foreground">{student.name}</Text>
                      <PackageProgress stats={stats} compact />
                      <SessionsLeft stats={stats} className="text-[13px]" />
                    </View>
                  </View>
                  {i < low.length - 1 ? <View className="ml-[76px] h-hairline bg-border" /> : null}
                </Pressable>
              ))}
            </View>
          ) : undefined
        }
      />
    </>
  );
}
