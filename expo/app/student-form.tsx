import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";

import { FormScreen } from "@/components/ledger/FormScreen";
import { MoneyField, Notice, PrimaryButton, TextField } from "@/components/ledger/kit";
import { success } from "@/lib/haptics";
import * as logic from "@/lib/ledger/logic";
import { currencySymbol, parseMoney, toInputValue } from "@/lib/ledger/money";
import { actions, useLedger } from "@/lib/ledger/store";
import { useSubmit } from "@/lib/useSubmit";

export default function StudentForm() {
  const params = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const ledger = useLedger();
  const existing = params.id ? logic.studentById(ledger, params.id) : undefined;
  const id = useRef(existing?.id ?? logic.newId()).current;
  const code = ledger.settings.currency;

  const [name, setName] = useState(existing?.name ?? "");
  const [phone, setPhone] = useState(existing?.phone ?? "");
  const [email, setEmail] = useState(existing?.email ?? "");
  const [rate, setRate] = useState(existing && existing.defaultRateMinor > 0 ? toInputValue(existing.defaultRateMinor, code) : "");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [nameError, setNameError] = useState<string | null>(null);
  const [rateError, setRateError] = useState<string | null>(null);
  const { busy, error, submit } = useSubmit();

  const save = () => {
    const rateMinor = rate.trim() === "" ? 0 : parseMoney(rate, code);
    setNameError(name.trim() === "" ? "Enter the student's name." : null);
    setRateError(rateMinor === null ? "Enter an amount such as 60 or 60.50." : null);
    if (name.trim() === "" || rateMinor === null) return;
    submit(
      () => actions.saveStudent({ id, name, phone, email, defaultRateMinor: rateMinor, notes }),
      () => {
        success();
        if (existing) router.back();
        else router.replace({ pathname: "/student/[id]", params: { id } });
      },
    );
  };

  return (
    <FormScreen title={existing ? "Edit student" : "New student"} footer={<PrimaryButton label={existing ? "Save changes" : "Add student"} onPress={save} busy={busy} />}>
      <TextField label="Name" value={name} onChangeText={setName} error={nameError} placeholder="First and last name" autoFocus={!existing} autoCapitalize="words" autoComplete="name" textContentType="name" returnKeyType="next" />
      <TextField label="Phone (optional)" value={phone} onChangeText={setPhone} placeholder="Phone number" keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" />
      <TextField label="Email (optional)" value={email} onChangeText={setEmail} placeholder="name@example.com" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" />
      <MoneyField label="Usual lesson rate (optional)" symbol={currencySymbol(code)} value={rate} onChangeText={setRate} error={rateError} placeholder="0" hint="Fills in the price of new lessons. Lessons already booked keep their own price." />
      <TextField label="Private notes (optional)" value={notes} onChangeText={setNotes} placeholder="Goals, injuries, what to work on" multiline textAlignVertical="top" className="min-h-[96px]" />
      {error ? <Notice tone="error">{error}</Notice> : null}
    </FormScreen>
  );
}
