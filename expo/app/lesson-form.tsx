import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { View } from "react-native";

import { FormScreen } from "@/components/ledger/FormScreen";
import { Chips, Field, MoneyField, Notice, PrimaryButton, TextField } from "@/components/ledger/kit";
import { SelectField } from "@/components/ledger/SelectSheet";
import { DateField, Stepper, Toggle } from "@/components/native";
import { useToast } from "@/components/ui/Toast";
import { success } from "@/lib/haptics";
import { addDays, formatDuration, formatShortDay, formatTime, startOfDay } from "@/lib/ledger/dates";
import * as logic from "@/lib/ledger/logic";
import { currencySymbol, formatMoney, parseMoney, toInputValue } from "@/lib/ledger/money";
import { actions, getViewedDay, useLedger } from "@/lib/ledger/store";
import { useSubmit } from "@/lib/useSubmit";

const DURATIONS = [30, 45, 60, 90, 120];
const STANDALONE = "standalone";

/** The day asked for (a "YYYY-MM-DD" param or the day the Schedule tab shows), at the next full hour today or 9:00 otherwise. */
function defaultStart(param?: string): Date {
  const now = new Date();
  let day = getViewedDay() ?? startOfDay(now);
  const parts = param?.split("-").map(Number);
  if (parts && parts.length === 3 && parts.every((n) => Number.isInteger(n))) day = new Date(parts[0], parts[1] - 1, parts[2]);
  const start = new Date(day);
  if (startOfDay(day).getTime() === startOfDay(now).getTime()) start.setHours(Math.min(now.getHours() + 1, 23), 0, 0, 0);
  else start.setHours(9, 0, 0, 0);
  return start;
}

export default function LessonForm() {
  const params = useLocalSearchParams<{ id?: string; studentId?: string; date?: string }>();
  const router = useRouter();
  const toast = useToast();
  const ledger = useLedger();
  const existing = params.id ? logic.lessonById(ledger, params.id) : undefined;
  const id = useRef(existing?.id ?? logic.newId()).current;
  const code = ledger.settings.currency;

  const [studentId, setStudentId] = useState<string | null>(existing?.studentId ?? params.studentId ?? null);
  const [start, setStart] = useState(() => (existing ? new Date(existing.startAt) : defaultStart(params.date)));
  const [duration, setDuration] = useState(existing?.durationMin ?? 60);
  const [location, setLocation] = useState(existing?.location ?? "");
  const [billing, setBilling] = useState<string | null>(existing ? (existing.packageId ?? STANDALONE) : null);
  const [price, setPrice] = useState<string | null>(existing && !existing.packageId ? toInputValue(existing.priceMinor, code) : null);
  const [repeat, setRepeat] = useState(false);
  const [occurrences, setOccurrences] = useState(4);
  const [studentError, setStudentError] = useState<string | null>(null);
  const [priceError, setPriceError] = useState<string | null>(null);
  const { busy, error, submit } = useSubmit();

  const student = studentId ? logic.studentById(ledger, studentId) : undefined;
  const count = !existing && repeat ? occurrences : 1;

  // Packages this lesson can draw on: the student's, with a free session (or the one it is already on).
  const packages = studentId ? logic.studentPackages(ledger, studentId).filter((s) => s.unbooked > 0 || s.pkg.id === existing?.packageId) : [];
  const billingOptions = [
    ...[...packages].reverse().map((s) => ({ value: s.pkg.id, label: `${s.pkg.lessonCount}-lesson package`, detail: `${s.remaining} of ${s.pkg.lessonCount} sessions left${s.booked > 0 ? `, ${s.booked} booked` : ""}` })),
    { value: STANDALONE, label: "Charge on its own", detail: "Billed as a single lesson when completed" },
  ];
  // Until chosen, a lesson draws on the student's open package when there is one.
  const bill = billing && billingOptions.some((o) => o.value === billing) ? billing : packages.length > 0 ? packages[packages.length - 1].pkg.id : STANDALONE;
  const standalone = bill === STANDALONE;
  const priceText = price ?? (student && student.defaultRateMinor > 0 ? toInputValue(student.defaultRateMinor, code) : "");

  const durations = DURATIONS.includes(duration) ? DURATIONS : [...DURATIONS, duration].sort((a, b) => a - b);

  let clashes = 0;
  let firstClash: string | null = null;
  for (let i = 0; i < count; i += 1) {
    const found = logic.overlapping(ledger, addDays(start, i * 7).toISOString(), duration, existing?.id);
    if (found.length === 0) continue;
    clashes += 1;
    if (!firstClash) {
      const other = found[0];
      const when = new Date(other.startAt);
      firstClash = `${logic.studentById(ledger, other.studentId)?.name ?? "another lesson"} at ${formatTime(when)}${count > 1 ? ` on ${formatShortDay(when)}` : ""}`;
    }
  }

  const setDay = (day: Date) => {
    const next = new Date(start);
    next.setFullYear(day.getFullYear(), day.getMonth(), day.getDate());
    setStart(next);
  };
  const setTime = (time: Date) => {
    const next = new Date(start);
    next.setHours(time.getHours(), time.getMinutes(), 0, 0);
    setStart(next);
  };

  const save = () => {
    const priceMinor = standalone ? (priceText.trim() === "" ? null : parseMoney(priceText, code)) : (existing?.priceMinor ?? student?.defaultRateMinor ?? 0);
    setStudentError(studentId ? null : "Choose a student.");
    setPriceError(priceMinor === null ? "Enter the lesson's price, such as 60. Use 0 for a free lesson." : null);
    if (!studentId || priceMinor === null) return;
    submit(
      () => actions.saveLesson({ id, studentId, startAt: start.toISOString(), durationMin: duration, location, priceMinor, packageId: standalone ? null : bill, occurrences: count }),
      () => {
        success();
        toast.show({ message: existing ? "Lesson updated" : count > 1 ? `${count} weekly lessons booked` : `Lesson booked for ${formatShortDay(start)}` });
        router.back();
      },
    );
  };

  const students = ledger.students
    .filter((s) => !s.archivedAt || s.id === studentId)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => ({ value: s.id, label: s.name }));

  if (ledger.students.length === 0) {
    return (
      <FormScreen title="New lesson" footer={<PrimaryButton label="Add a student" onPress={() => router.replace("/student-form")} />}>
        <Notice tone="info">Lessons are booked for a student. Add your first student to start.</Notice>
      </FormScreen>
    );
  }

  return (
    <FormScreen title={existing ? "Edit lesson" : "New lesson"} footer={<PrimaryButton label={existing ? "Save changes" : count > 1 ? `Book ${count} lessons` : "Book lesson"} onPress={save} busy={busy} />}>
      <SelectField
        label="Student"
        placeholder="Choose a student"
        options={students}
        value={studentId}
        disabled={Boolean(existing)}
        error={studentError}
        onChange={(value) => {
          setStudentId(value);
          setBilling(null);
          setPrice(null);
          setStudentError(null);
        }}
      />
      <View className="gap-stack">
        <View className="min-h-[50px] justify-center">
          <DateField label="Date" value={start} onChange={setDay} />
        </View>
        <View className="min-h-[50px] justify-center">
          <DateField label="Starts" value={start} onChange={setTime} mode="time" />
        </View>
      </View>
      <Field label="Length">
        <Chips label="Length" options={durations.map((d) => ({ label: formatDuration(d), value: d }))} value={duration} onChange={setDuration} />
      </Field>
      {clashes > 0 && firstClash ? <Notice>{count > 1 ? `${clashes} of these ${count} lessons overlap others, starting with ${firstClash}. You can still book them.` : `This overlaps ${firstClash}. You can still book it.`}</Notice> : null}
      <TextField label="Location (optional)" value={location} onChangeText={setLocation} placeholder="Court, studio, address" autoCapitalize="sentences" />
      {studentId ? <SelectField label="Billing" placeholder="Choose how this lesson is billed" options={billingOptions} value={bill} onChange={setBilling} /> : null}
      {studentId && standalone ? (
        <MoneyField label="Price" symbol={currencySymbol(code)} value={priceText} onChangeText={setPrice} error={priceError} placeholder="0" hint={student && student.defaultRateMinor > 0 ? `${student.name}'s usual rate is ${formatMoney(student.defaultRateMinor, code)}.` : undefined} />
      ) : null}
      {existing ? null : (
        <View className="gap-stack">
          <Toggle label="Repeat weekly" detail="Same day and time each week" value={repeat} onChange={setRepeat} />
          {repeat ? <Stepper label="Lessons to book" value={occurrences} min={2} max={52} onChange={setOccurrences} format={(n) => `${n} weeks`} /> : null}
        </View>
      )}
      {error ? <Notice tone="error">{error}</Notice> : null}
    </FormScreen>
  );
}
