import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Text, View } from "react-native";

import { FormScreen } from "@/components/ledger/FormScreen";
import { MoneyField, Notice, PrimaryButton, TextField } from "@/components/ledger/kit";
import { DateField } from "@/components/native";
import { useToast } from "@/components/ui/Toast";
import { confirm, notify } from "@/lib/confirm";
import { success } from "@/lib/haptics";
import * as logic from "@/lib/ledger/logic";
import { allocate, currencySymbol, formatMoney, parseMoney, toInputValue } from "@/lib/ledger/money";
import { actions, useLedger } from "@/lib/ledger/store";
import { useSubmit } from "@/lib/useSubmit";

export default function PackageForm() {
  const params = useLocalSearchParams<{ id?: string; studentId?: string }>();
  const router = useRouter();
  const toast = useToast();
  const ledger = useLedger();
  const existing = params.id ? logic.packageById(ledger, params.id) : undefined;
  const id = useRef(existing?.id ?? logic.newId()).current;
  const studentId = existing?.studentId ?? params.studentId ?? "";
  const student = logic.studentById(ledger, studentId);
  const code = ledger.settings.currency;

  const [count, setCount] = useState(existing ? String(existing.lessonCount) : "10");
  const [price, setPrice] = useState(existing ? toInputValue(existing.priceMinor, code) : "");
  const [purchasedAt, setPurchasedAt] = useState(() => (existing ? new Date(existing.purchasedAt) : new Date()));
  const [countError, setCountError] = useState<string | null>(null);
  const [priceError, setPriceError] = useState<string | null>(null);
  const { busy, error, submit } = useSubmit();

  const lessonCount = /^\d+$/.test(count.trim()) ? Number.parseInt(count.trim(), 10) : Number.NaN;
  const priceMinor = parseMoney(price, code);
  const perSession = Number.isInteger(lessonCount) && lessonCount > 0 && lessonCount <= 500 && priceMinor !== null ? allocate(priceMinor, lessonCount) : null;
  const removable = existing ? !ledger.lessons.some((x) => x.packageId === existing.id) && !ledger.payments.some((p) => p.target.kind === "package" && p.target.id === existing.id) : false;

  const save = () => {
    const badCount = !Number.isInteger(lessonCount) || lessonCount < 1 || lessonCount > 500;
    setCountError(badCount ? "Enter a whole number of lessons, from 1 to 500." : null);
    setPriceError(priceMinor === null ? "Enter the total price, such as 800." : null);
    if (badCount || priceMinor === null) return;
    submit(
      () => actions.savePackage({ id, studentId, lessonCount, priceMinor, purchasedAt: purchasedAt.toISOString() }),
      () => {
        success();
        toast.show({ message: existing ? "Package updated" : `${lessonCount}-lesson package added` });
        router.back();
      },
    );
  };

  const remove = async () => {
    const yes = await confirm({ title: "Delete this package?", message: "It has no lessons or payments, so nothing else is affected.", confirmLabel: "Delete package", destructive: true });
    if (!yes) return;
    const result = actions.deletePackage(id);
    if (!result.ok) return notify("Package not deleted", result.error);
    router.back();
  };

  if (!student) {
    return (
      <FormScreen title="Package">
        <Notice tone="error">This student no longer exists.</Notice>
      </FormScreen>
    );
  }

  return (
    <FormScreen
      title={existing ? "Edit package" : "New package"}
      footer={
        <>
          <PrimaryButton label={existing ? "Save changes" : "Add package"} onPress={save} busy={busy} />
          {existing && removable ? <PrimaryButton variant="destructive" label="Delete package" onPress={remove} /> : null}
        </>
      }
    >
      <Text className="text-[15px] text-muted-foreground">For {student.name}</Text>
      <TextField label="Number of lessons" value={count} onChangeText={setCount} error={countError} keyboardType="number-pad" inputMode="numeric" placeholder="10" autoFocus={!existing} style={{ fontVariant: ["tabular-nums"] }} />
      <MoneyField
        label="Total price"
        symbol={currencySymbol(code)}
        value={price}
        onChangeText={setPrice}
        error={priceError}
        placeholder="0"
        hint={perSession ? (perSession[0] === perSession[perSession.length - 1] ? `${formatMoney(perSession[0], code)} earned per lesson taught.` : `About ${formatMoney(perSession[perSession.length - 1], code)} earned per lesson taught.`) : "Earned lesson by lesson as you teach, however it is paid."}
      />
      <View className="min-h-[50px] justify-center">
        <DateField label="Purchased" value={purchasedAt} onChange={setPurchasedAt} />
      </View>
      {existing ? null : <Notice tone="info">Record what has been paid after adding the package. Until then the full price shows as outstanding.</Notice>}
      {error ? <Notice tone="error">{error}</Notice> : null}
    </FormScreen>
  );
}
