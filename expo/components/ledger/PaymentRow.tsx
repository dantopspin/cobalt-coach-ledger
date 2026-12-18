import { Pressable, Text, View } from "react-native";

import { useToast } from "@/components/ui/Toast";
import { confirm } from "@/lib/confirm";
import { formatDate } from "@/lib/ledger/dates";
import { describeTarget } from "@/lib/ledger/exporting";
import * as logic from "@/lib/ledger/logic";
import { formatMoney } from "@/lib/ledger/money";
import { actions, useLedger } from "@/lib/ledger/store";
import type { Payment } from "@/lib/ledger/types";
import { useThemeColors } from "@/lib/theme";

import { Figure, Icon } from "./kit";

/** One recorded payment: who or what it was for, when, and the amount, with a way to remove a mistaken entry. */
export function PaymentRow({ payment, showStudent, last }: { payment: Payment; showStudent?: boolean; last?: boolean }) {
  const ledger = useLedger();
  const c = useThemeColors();
  const toast = useToast();
  const amount = formatMoney(payment.amountMinor, ledger.settings.currency);
  const what = describeTarget(ledger, payment.target);
  const title = showStudent ? (logic.studentById(ledger, payment.studentId)?.name ?? "Unknown student") : what;
  const detail = [formatDate(new Date(payment.paidAt)), showStudent ? what : null, payment.note || null].filter(Boolean).join(", ");
  const remove = async () => {
    const yes = await confirm({ title: `Delete this ${amount} payment?`, message: "It will no longer count as received, and the amount becomes due again.", confirmLabel: "Delete payment", destructive: true });
    if (!yes) return;
    actions.deletePayment(payment.id);
    toast.show({ message: "Payment deleted" });
  };
  return (
    <View>
      <View className="min-h-[56px] flex-row items-center pl-margin pr-stack">
        <View accessible accessibilityLabel={`${amount}, ${title}, ${detail}`} className="flex-1 flex-row items-center gap-item py-stack">
          <View className="flex-1">
            <Text className="text-[17px] text-foreground">{title}</Text>
            <Text className="text-[13px] text-muted-foreground">{detail}</Text>
          </View>
          <Figure className="font-semibold">{amount}</Figure>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${amount} payment`} onPress={remove} className="min-h-[44px] min-w-[44px] items-center justify-center active:opacity-50">
          <Icon name="trash" size={18} color={c.mutedForeground} />
        </Pressable>
      </View>
      {last ? null : <View className="ml-margin h-hairline bg-border" />}
    </View>
  );
}
