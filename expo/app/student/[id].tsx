import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import type { SFSymbol } from "expo-symbols";
import { FlatList, Platform, Pressable, Text, View } from "react-native";

import { Avatar, Empty, Figure, Icon, Notice, SectionTitle, Status, TextButton } from "@/components/ledger/kit";
import { LessonRow } from "@/components/ledger/LessonRow";
import { PackageProgress, SessionsLeft } from "@/components/ledger/PackageProgress";
import { PaymentRow } from "@/components/ledger/PaymentRow";
import { FigureRow, LeadFigure } from "@/components/ledger/Summary";
import { HeaderActions } from "@/components/native";
import { useToast } from "@/components/ui/Toast";
import { confirm, notify } from "@/lib/confirm";
import { readable } from "@/lib/layout";
import { formatDate, formatShortDay } from "@/lib/ledger/dates";
import { studentSummary } from "@/lib/ledger/exporting";
import * as logic from "@/lib/ledger/logic";
import { formatMoney } from "@/lib/ledger/money";
import { shareText } from "@/lib/ledger/share";
import { actions, useLedger } from "@/lib/ledger/store";
import type { Lesson, Payment } from "@/lib/ledger/types";
import { useThemeColors } from "@/lib/theme";
import { useBottomPadding } from "@/lib/useScreenInsets";

type Item =
  | { key: string; kind: "title"; title: string; action?: { label: string; onPress: () => void } }
  | { key: string; kind: "package"; stats: logic.PackageStats }
  | { key: string; kind: "lesson"; lesson: Lesson; first: boolean; last: boolean }
  | { key: string; kind: "payment"; payment: Payment; last: boolean }
  | { key: string; kind: "empty"; title: string; detail?: string }
  | { key: string; kind: "more"; text: string };

const HISTORY_LIMIT = 30;

function QuickAction({ icon, label, onPress }: { icon: SFSymbol; label: string; onPress: () => void }) {
  const c = useThemeColors();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="min-h-[64px] flex-1 items-center justify-center gap-inline rounded-control bg-secondary px-stack py-stack active:opacity-70">
      <Icon name={icon} size={20} color={c.secondaryForeground} />
      <Text className="text-center text-[13px] font-semibold text-secondary-foreground">{label}</Text>
    </Pressable>
  );
}

export default function StudentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const ledger = useLedger();
  const bottom = useBottomPadding();
  const student = logic.studentById(ledger, id);
  const code = ledger.settings.currency;

  if (!student) {
    return (
      <View className="flex-1 bg-background pt-pause">
        <Stack.Screen options={{ title: "Student" }} />
        <Empty title="Student not found" detail="They may have been removed from this ledger." action="Back" onAction={() => router.back()} />
      </View>
    );
  }

  const archived = student.archivedAt !== null;
  const packages = logic.studentPackages(ledger, student.id);
  const open = packages.filter((s) => !s.finished).reverse();
  const past = packages.filter((s) => s.finished);
  const { upcoming, history } = logic.studentLessons(ledger, student.id);
  const payments = logic.studentPayments(ledger, student.id);
  const owed = logic.studentOutstanding(ledger, student.id);
  const paid = payments.reduce((sum, p) => sum + p.amountMinor, 0);
  const completed = history.filter((x) => x.status === "completed").length;

  const pay = (target?: { kind: string; id: string }) => router.push({ pathname: "/payment-form", params: target ? { studentId: student.id, kind: target.kind, targetId: target.id } : { studentId: student.id } });
  const newPackage = () => router.push({ pathname: "/package-form", params: { studentId: student.id } });
  const newLesson = () => router.push({ pathname: "/lesson-form", params: { studentId: student.id } });

  const share = async () => {
    try {
      const outcome = await shareText(studentSummary(ledger, student.id), `Lesson summary for ${student.name}`);
      if (outcome === "copied") toast.show({ message: "Summary copied" });
    } catch {
      notify("Couldn't share the summary", "Try again in a moment.");
    }
  };

  const toggleArchive = async () => {
    if (!archived) {
      const yes = await confirm({
        title: `Archive ${student.name}?`,
        message: "They leave your student list and can't be booked. Their lessons, packages and payments stay in your records and totals, and you can restore them at any time.",
        confirmLabel: "Archive",
      });
      if (!yes) return;
    }
    const result = actions.setStudentArchived(student.id, !archived);
    if (!result.ok) return notify("Couldn't update the student", result.error);
    toast.show({ message: archived ? `${student.name} restored` : `${student.name} archived`, action: { label: "Undo", onPress: () => actions.setStudentArchived(student.id, archived) } });
  };

  const items: Item[] = [];
  items.push({ key: "t-packages", kind: "title", title: "Packages", action: archived ? undefined : { label: "Add", onPress: newPackage } });
  if (open.length === 0) items.push({ key: "e-packages", kind: "empty", title: past.length > 0 ? "No active package" : "No packages yet", detail: "Sell a block of lessons up front and count them down as you teach." });
  for (const stats of open) items.push({ key: stats.pkg.id, kind: "package", stats });
  if (upcoming.length > 0 || !archived) {
    items.push({ key: "t-upcoming", kind: "title", title: "Upcoming lessons", action: archived ? undefined : { label: "Book", onPress: newLesson } });
    if (upcoming.length === 0) items.push({ key: "e-upcoming", kind: "empty", title: "Nothing booked" });
    upcoming.forEach((lesson, i) => items.push({ key: lesson.id, kind: "lesson", lesson, first: i === 0, last: i === upcoming.length - 1 }));
  }
  if (history.length > 0) {
    items.push({ key: "t-history", kind: "title", title: "Lesson history" });
    const shown = history.slice(0, HISTORY_LIMIT);
    shown.forEach((lesson, i) => items.push({ key: lesson.id, kind: "lesson", lesson, first: i === 0, last: i === shown.length - 1 }));
    if (history.length > HISTORY_LIMIT) items.push({ key: "m-history", kind: "more", text: `${history.length - HISTORY_LIMIT} earlier lessons are in the lessons export, in Settings.` });
  }
  items.push({ key: "t-payments", kind: "title", title: "Payments", action: owed > 0 || logic.payableItems(ledger, student.id).length > 0 ? { label: "Record", onPress: () => pay() } : undefined });
  if (payments.length === 0) items.push({ key: "e-payments", kind: "empty", title: "No payments recorded" });
  payments.forEach((payment, i) => items.push({ key: payment.id, kind: "payment", payment, last: i === payments.length - 1 }));
  if (past.length > 0) {
    items.push({ key: "t-past", kind: "title", title: "Past packages" });
    for (const stats of past) items.push({ key: stats.pkg.id, kind: "package", stats });
  }

  const contact = [student.phone, student.email].filter(Boolean);

  return (
    <>
      <Stack.Screen options={{ title: Platform.OS === "web" ? student.name : "" }} />
      <HeaderActions
        actions={[
          { icon: "square.and.arrow.up", label: "Share summary", onPress: share },
          {
            icon: "ellipsis.circle",
            label: "More",
            menu: [
              { label: "Edit student", icon: "pencil", onPress: () => router.push({ pathname: "/student-form", params: { id: student.id } }) },
              { label: archived ? "Restore student" : "Archive student", icon: "archivebox", onPress: toggleArchive },
            ],
          },
        ]}
      />
      <FlatList
        data={items}
        keyExtractor={(item) => item.key}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[readable, { paddingBottom: bottom, paddingTop: 8 }]}
        ListHeaderComponent={
          <View className="gap-section">
            <View className="flex-row items-center gap-inset px-margin">
              <Avatar name={student.name} size={64} dimmed={archived} />
              <View className="flex-1 gap-inline">
                <Text accessibilityRole="header" className="text-[28px] font-bold text-foreground" style={{ lineHeight: 34 }}>
                  {student.name}
                </Text>
                {contact.map((line) => (
                  <Text key={line} selectable className="text-[15px] text-muted-foreground">
                    {line}
                  </Text>
                ))}
              </View>
            </View>
            {archived ? (
              <View className="px-margin">
                <Notice tone="info">Archived. Their records still count in your totals. Restore them from the menu to book lessons again.</Notice>
              </View>
            ) : null}
            <View className="gap-item">
              <LeadFigure label="Outstanding balance" value={formatMoney(owed, code)} detail={owed > 0 ? undefined : "Nothing due."} />
              <FigureRow
                items={[
                  { label: "Paid in all", value: formatMoney(paid, code) },
                  { label: completed === 1 ? "Lesson completed" : "Lessons completed", value: String(completed) },
                  ...(student.defaultRateMinor > 0 ? [{ label: "Usual rate", value: formatMoney(student.defaultRateMinor, code) }] : []),
                ]}
              />
            </View>
            {archived ? null : (
              <View className="flex-row gap-stack px-margin">
                <QuickAction icon="calendar" label="Book lesson" onPress={newLesson} />
                <QuickAction icon="tag" label="Add package" onPress={newPackage} />
                <QuickAction icon="banknote" label="Record payment" onPress={() => pay()} />
              </View>
            )}
            {student.notes ? (
              <View className="gap-inline px-margin">
                <Text className="text-[13px] text-muted-foreground">Private notes</Text>
                <Text className="text-[17px] text-foreground">{student.notes}</Text>
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item }) => {
          switch (item.kind) {
            case "title":
              return <SectionTitle action={item.action ? <TextButton label={item.action.label} onPress={item.action.onPress} /> : undefined}>{item.title}</SectionTitle>;
            case "empty":
              return (
                <View className="gap-inline px-margin">
                  <Text className="text-[17px] text-foreground">{item.title}</Text>
                  {item.detail ? <Text className="text-[15px] text-muted-foreground">{item.detail}</Text> : null}
                </View>
              );
            case "more":
              return <Text className="px-margin pt-stack text-[13px] text-muted-foreground">{item.text}</Text>;
            case "lesson":
              return <LessonRow lesson={item.lesson} first={item.first} last={item.last} showDate={formatShortDay(new Date(item.lesson.startAt))} />;
            case "payment":
              return <PaymentRow payment={item.payment} last={item.last} />;
            case "package": {
              const s = item.stats;
              return (
                <View className="mx-margin mb-item gap-item rounded-card bg-card p-inset">
                  <View className="flex-row items-baseline justify-between gap-item">
                    <Text className="flex-1 text-[17px] font-semibold text-foreground">{s.pkg.lessonCount} lessons</Text>
                    <Figure className="font-semibold">{formatMoney(s.pkg.priceMinor, code)}</Figure>
                  </View>
                  <PackageProgress stats={s} />
                  <View className="flex-row flex-wrap items-center justify-between gap-stack">
                    <SessionsLeft stats={s} />
                    <Text className="text-[13px] text-muted-foreground">Bought {formatDate(new Date(s.pkg.purchasedAt))}</Text>
                  </View>
                  <View className="h-hairline bg-border" />
                  <View className="flex-row flex-wrap items-center justify-between gap-stack">
                    <View className="gap-inline">
                      {s.status === "paid" ? (
                        <Status tone="success" icon="checkmark.circle" label="Paid in full" />
                      ) : s.status === "partial" ? (
                        <Status tone="warning" icon="exclamationmark.triangle" label={`Part paid, ${formatMoney(s.outstanding, code)} due`} />
                      ) : (
                        <Status tone="danger" icon="exclamationmark.triangle" label={`Unpaid, ${formatMoney(s.outstanding, code)} due`} />
                      )}
                      <Text style={{ fontVariant: ["tabular-nums"] }} className="text-[13px] text-muted-foreground">
                        {formatMoney(s.paid, code)} paid, {formatMoney(s.earned, code)} earned
                      </Text>
                    </View>
                    <View className="flex-row items-center gap-inset">
                      <TextButton label="Edit" onPress={() => router.push({ pathname: "/package-form", params: { id: s.pkg.id } })} />
                      {s.outstanding > 0 ? <TextButton label="Record payment" onPress={() => pay({ kind: "package", id: s.pkg.id })} /> : null}
                    </View>
                  </View>
                </View>
              );
            }
          }
        }}
      />
    </>
  );
}
