import { router } from "expo-router";
import { useState } from "react";
import { FlatList, Platform, Pressable, Text, View } from "react-native";

import { Empty, Icon, SectionTitle, TextButton } from "@/components/ledger/kit";
import { PaymentRow } from "@/components/ledger/PaymentRow";
import { FigureRow, LeadFigure } from "@/components/ledger/Summary";
import { useNow } from "@/components/native";
import { tick } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { addMonths, formatHours, formatMonth, sameMonth, startOfMonth } from "@/lib/ledger/dates";
import * as logic from "@/lib/ledger/logic";
import { formatMoney } from "@/lib/ledger/money";
import { useLedger } from "@/lib/ledger/store";
import { useThemeColors } from "@/lib/theme";
import { useTabBottomPadding } from "@/lib/useScreenInsets";

export default function IncomeScreen() {
  const ledger = useLedger();
  const c = useThemeColors();
  const now = useNow("minute");
  const bottom = useTabBottomPadding();
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const code = ledger.settings.currency;
  const summary = logic.periodSummary(ledger, month, addMonths(month, 1));
  const outstanding = logic.totalOutstanding(ledger);
  const current = sameMonth(month, now);
  const step = (by: number) => {
    tick();
    setMonth(addMonths(month, by));
  };

  return (
    <FlatList
      data={summary.payments}
      keyExtractor={(p) => p.id}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[readable, { paddingBottom: bottom, paddingTop: Platform.OS === "web" ? 4 : 0 }]}
      renderItem={({ item, index }) => <PaymentRow payment={item} showStudent last={index === summary.payments.length - 1} />}
      ListHeaderComponent={
        <View>
          <View className="flex-row items-center px-stack">
            <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => step(-1)} className="min-h-[44px] min-w-[44px] items-center justify-center active:opacity-50">
              <Icon name="chevron.left" size={18} color={c.primary} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={current ? formatMonth(month) : `${formatMonth(month)}. Returns to this month`} disabled={current} onPress={() => setMonth(startOfMonth(new Date()))} className="min-h-[44px] flex-1 items-center justify-center active:opacity-60">
              <Text className="text-[17px] font-semibold text-foreground">{formatMonth(month)}</Text>
              {current ? null : <Text className="text-[13px] text-primary">Back to this month</Text>}
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => step(1)} className="min-h-[44px] min-w-[44px] items-center justify-center active:opacity-50">
              <Icon name="chevron.right" size={18} color={c.primary} />
            </Pressable>
          </View>
          <View className="gap-item pt-inset">
            <LeadFigure label="Payments received" value={formatMoney(summary.received, code)} detail="Money you recorded as paid this month." />
            <FigureRow
              className="pt-stack"
              items={[
                { label: "Earned from lessons taught", value: formatMoney(summary.earned, code) },
                { label: "Outstanding today", value: formatMoney(outstanding, code) },
              ]}
            />
            <FigureRow
              items={[
                { label: summary.completedLessons === 1 ? "Lesson completed" : "Lessons completed", value: String(summary.completedLessons) },
                { label: "Teaching hours", value: formatHours(summary.teachingMinutes), spoken: `Teaching hours: ${formatHours(summary.teachingMinutes)}` },
              ]}
            />
          </View>
          <SectionTitle action={<TextButton label="Record" onPress={() => router.push("/payment-form")} />}>Payments</SectionTitle>
        </View>
      }
      ListEmptyComponent={<Empty title="No payments this month" detail="Record money as it comes in, in full or in part, against a package or a lesson." action="Record a payment" onAction={() => router.push("/payment-form")} />}
    />
  );
}
