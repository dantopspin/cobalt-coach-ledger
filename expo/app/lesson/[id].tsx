import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { FlatList, Text, View } from "react-native";

import { HeaderActions } from "@/components/native";
import { Empty, Notice, PrimaryButton, SectionTitle, Status } from "@/components/ledger/kit";
import { PackageProgress, SessionsLeft } from "@/components/ledger/PackageProgress";
import { PaymentRow } from "@/components/ledger/PaymentRow";
import { useLessonActions } from "@/components/ledger/useLessonActions";
import { useToast } from "@/components/ui/Toast";
import { confirm, notify } from "@/lib/confirm";
import { impact } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { formatDay, formatDuration, formatTime } from "@/lib/ledger/dates";
import * as logic from "@/lib/ledger/logic";
import { formatMoney } from "@/lib/ledger/money";
import { actions, useLedger } from "@/lib/ledger/store";
import { useThemeColors } from "@/lib/theme";
import { useBottomPadding } from "@/lib/useScreenInsets";

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} className="ml-margin min-h-[48px] flex-row items-center justify-between gap-inset border-b-hairline border-border py-stack pr-margin">
      <Text className="text-[17px] text-muted-foreground">{label}</Text>
      <Text className="flex-1 text-right text-[17px] text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
        {value}
      </Text>
    </View>
  );
}

export default function LessonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const c = useThemeColors();
  const ledger = useLedger();
  const bottom = useBottomPadding();
  const { complete, undo } = useLessonActions();
  const lesson = logic.lessonById(ledger, id);
  const close = [{ icon: "xmark" as const, label: "Close", onPress: () => router.back() }];

  if (!lesson) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background }} className="pt-pause">
        <HeaderActions actions={close} />
        <Empty title="Lesson not found" detail="It may have been deleted." action="Close" onAction={() => router.back()} />
      </View>
    );
  }

  const code = ledger.settings.currency;
  const student = logic.studentById(ledger, lesson.studentId);
  const name = student?.name ?? "Unknown student";
  const start = new Date(lesson.startAt);
  const money = logic.lessonMoney(ledger, lesson);
  const pkg = lesson.packageId ? logic.packageById(ledger, lesson.packageId) : undefined;
  const stats = pkg ? logic.packageStats(ledger, pkg) : undefined;
  const payments = ledger.payments.filter((p) => p.target.kind === "lesson" && p.target.id === lesson.id).sort((a, b) => b.paidAt.localeCompare(a.paidAt));
  const { status } = lesson;

  const cancel = async () => {
    const yes = await confirm({
      title: "Cancel this lesson?",
      message: lesson.packageId ? "It stays on the schedule as cancelled and uses no package session." : `It stays on the schedule as cancelled and nothing is charged.${payments.length > 0 ? " Payments already recorded on it are kept." : ""}`,
      confirmLabel: "Cancel lesson",
      destructive: true,
    });
    if (!yes) return;
    const result = actions.cancelLesson(lesson.id);
    if (!result.ok) return notify("Lesson not cancelled", result.error);
    impact();
    toast.show({ message: "Lesson cancelled" });
    router.back();
  };

  const restore = () => {
    const result = actions.restoreLesson(lesson.id);
    if (!result.ok) return notify("Lesson not restored", result.error);
    toast.show({ message: "Lesson restored" });
  };

  const remove = async () => {
    const yes = await confirm({ title: "Delete this lesson?", message: "It is removed from the schedule and the student's history. This can't be undone.", confirmLabel: "Delete lesson", destructive: true });
    if (!yes) return;
    const result = actions.deleteLesson(lesson.id);
    if (!result.ok) return notify("Lesson not deleted", result.error);
    router.back();
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Stack.Screen options={{ title: "Lesson" }} />
      <HeaderActions actions={close} />
      <FlatList
        data={payments}
        keyExtractor={(p) => p.id}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[readable, { paddingTop: 16, paddingBottom: bottom }]}
        renderItem={({ item, index }) => <PaymentRow payment={item} last={index === payments.length - 1} />}
        ListHeaderComponent={
          <View>
            <View className="gap-stack px-margin pb-inset">
              <Text accessibilityRole="header" className="text-[28px] font-bold text-foreground" style={{ lineHeight: 34 }}>
                {name}
              </Text>
              {status === "completed" ? (
                <Status tone="success" icon="checkmark.circle" label="Completed" />
              ) : status === "cancelled" ? (
                <Status tone="neutral" icon="xmark.circle" label="Cancelled" />
              ) : (
                <Status tone="accent" icon="clock" label="Scheduled" />
              )}
            </View>
            <Line label="Date" value={formatDay(start)} />
            <Line label="Time" value={`${formatTime(start)}, ${formatDuration(lesson.durationMin)}`} />
            {lesson.location ? <Line label="Location" value={lesson.location} /> : null}
            {stats ? (
              <View className="gap-stack px-margin pt-inset">
                <Text className="text-[15px] text-muted-foreground">{status === "cancelled" ? "Was booked on a package; no session is used" : status === "completed" ? "Used one session of the package" : "Uses one package session when completed"}</Text>
                <PackageProgress stats={stats} />
                <SessionsLeft stats={stats} />
              </View>
            ) : (
              <>
                <Line label="Price" value={formatMoney(lesson.priceMinor, code)} />
                <Line label="Paid" value={formatMoney(money.paid, code)} />
                {status === "completed" ? <Line label="Outstanding" value={formatMoney(money.outstanding, code)} /> : null}
              </>
            )}
            {status === "cancelled" && money.paid > 0 ? (
              <View className="px-margin pt-inset">
                <Notice tone="info">{`${formatMoney(money.paid, code)} was paid for this cancelled lesson and still counts as received. Delete the payment below if you refunded it.`}</Notice>
              </View>
            ) : null}
            <View className="gap-item px-margin pt-section">
              {status === "scheduled" ? <PrimaryButton label="Mark completed" onPress={() => complete(lesson)} /> : null}
              {status === "completed" ? <PrimaryButton variant="tinted" label="Undo completion" onPress={() => undo(lesson)} /> : null}
              {status !== "cancelled" && !lesson.packageId && money.payable > 0 ? (
                <PrimaryButton variant={status === "completed" ? "filled" : "tinted"} label={status === "completed" ? "Record payment" : "Record prepayment"} onPress={() => router.push({ pathname: "/payment-form", params: { studentId: lesson.studentId, kind: "lesson", targetId: lesson.id } })} />
              ) : null}
              {status === "cancelled" ? <PrimaryButton variant="tinted" label="Restore lesson" onPress={restore} /> : <PrimaryButton variant="tinted" label={status === "scheduled" ? "Edit or reschedule" : "Edit lesson"} onPress={() => router.push({ pathname: "/lesson-form", params: { id: lesson.id } })} />}
              {status === "scheduled" ? <PrimaryButton variant="destructive" label="Cancel lesson" onPress={cancel} /> : null}
              {status === "cancelled" && payments.length === 0 ? <PrimaryButton variant="destructive" label="Delete lesson" onPress={remove} /> : null}
            </View>
            {payments.length > 0 ? <SectionTitle>Payments</SectionTitle> : null}
          </View>
        }
        ListFooterComponent={lesson.seriesId ? <Text className="px-margin pt-section text-[13px] text-muted-foreground">Part of a weekly series. Changes apply to this lesson only.</Text> : undefined}
      />
    </View>
  );
}
