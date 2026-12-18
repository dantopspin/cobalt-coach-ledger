import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { View } from "react-native";

import { FormScreen } from "@/components/ledger/FormScreen";
import { MoneyField, Notice, PrimaryButton, TextField } from "@/components/ledger/kit";
import { SelectField } from "@/components/ledger/SelectSheet";
import { DateField } from "@/components/native";
import { useToast } from "@/components/ui/Toast";
import { success } from "@/lib/haptics";
import { formatDate } from "@/lib/ledger/dates";
import * as logic from "@/lib/ledger/logic";
import { currencySymbol, formatMoney, parseMoney, toInputValue } from "@/lib/ledger/money";
import { actions, useLedger } from "@/lib/ledger/store";
import type { PaymentTarget } from "@/lib/ledger/types";
import { useSubmit } from "@/lib/useSubmit";

const keyOf = (t: PaymentTarget) => `${t.kind}:${t.id}`;

export default function PaymentForm() {
  const params = useLocalSearchParams<{ studentId?: string; kind?: string; targetId?: string }>();
  const router = useRouter();
  const toast = useToast();
  const ledger = useLedger();
  const id = useRef(logic.newId()).current;
  const code = ledger.settings.currency;

  const [studentId, setStudentId] = useState<string | null>(params.studentId ?? null);
  const items = studentId ? logic.payableItems(ledger, studentId) : [];
  const preset = params.kind && params.targetId ? `${params.kind}:${params.targetId}` : null;
  const [targetKey, setTargetKey] = useState<string | null>(preset);
  // With one thing to pay toward there is nothing to choose.
  const chosen = items.find((i) => keyOf(i.target) === targetKey) ?? (items.length === 1 ? items[0] : undefined);
  const [amount, setAmount] = useState<string | null>(null);
  const [paidAt, setPaidAt] = useState(() => new Date());
  const [note, setNote] = useState("");
  const [amountError, setAmountError] = useState<string | null>(null);
  const [targetError, setTargetError] = useState<string | null>(null);
  const { busy, error, submit } = useSubmit();

  // Until the amount is typed it follows what is due on the chosen item.
  const amountText = amount ?? (chosen ? toInputValue(chosen.due, code) : "");

  const students = ledger.students
    .filter((s) => !s.archivedAt || s.id === studentId)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => {
      const due = logic.studentOutstanding(ledger, s.id);
      return { value: s.id, label: s.name, detail: due > 0 ? `${formatMoney(due, code)} due` : "Nothing due" };
    });

  const options = items.map((i) => ({
    value: keyOf(i.target),
    label: i.stats ? `${i.stats.pkg.lessonCount}-lesson package` : `Lesson on ${formatDate(new Date(i.lesson!.startAt))}`,
    detail: i.lesson && i.lesson.status === "scheduled" ? `${formatMoney(i.due, code)} can be prepaid` : `${formatMoney(i.due, code)} due`,
  }));

  const save = () => {
    const minor = parseMoney(amountText, code);
    setTargetError(chosen ? null : "Choose what this payment is for.");
    let problem: string | null = null;
    if (minor === null || minor <= 0) problem = "Enter the amount received, such as 300.";
    else if (chosen && minor > chosen.due) problem = `That is more than the ${formatMoney(chosen.due, code)} still due.`;
    setAmountError(problem);
    if (!chosen || problem || minor === null) return;
    submit(
      () => actions.recordPayment({ id, target: chosen.target, amountMinor: minor, paidAt: paidAt.toISOString(), note }),
      () => {
        success();
        toast.show({ message: `${formatMoney(minor, code)} received`, symbol: "checkmark.circle" });
        router.back();
      },
    );
  };

  return (
    <FormScreen title="Record payment" footer={<PrimaryButton label="Record payment" onPress={save} busy={busy} disabled={ledger.students.length === 0} />}>
      <SelectField
        label="Student"
        placeholder="Choose a student"
        options={students}
        value={studentId}
        disabled={Boolean(params.studentId)}
        emptyText="Add a student first."
        onChange={(value) => {
          setStudentId(value);
          setTargetKey(null);
          setAmount(null);
        }}
      />
      {studentId && items.length === 0 ? (
        <Notice tone="info">Nothing is waiting to be paid. Payments are recorded against a package or a lesson that isn't part of one.</Notice>
      ) : studentId ? (
        <>
          <SelectField
            label="Payment for"
            placeholder="Choose a package or lesson"
            options={options}
            value={chosen ? keyOf(chosen.target) : null}
            error={targetError}
            onChange={(value) => {
              setTargetKey(value);
              setAmount(null);
              setTargetError(null);
            }}
          />
          <MoneyField label="Amount received" symbol={currencySymbol(code)} value={amountText} onChangeText={setAmount} error={amountError} placeholder="0" hint={chosen ? `${formatMoney(chosen.due, code)} due. Enter less to record a part payment.` : undefined} selectTextOnFocus />
          <View className="min-h-[50px] justify-center">
            <DateField label="Received on" value={paidAt} onChange={setPaidAt} />
          </View>
          <TextField label="Note (optional)" value={note} onChangeText={setNote} placeholder="Cash, bank transfer, reference" />
        </>
      ) : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
    </FormScreen>
  );
}
