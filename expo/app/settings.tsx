import Constants from "expo-constants";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";

import { NavRow, Notice, SectionTitle, TextField } from "@/components/ledger/kit";
import { SelectField } from "@/components/ledger/SelectSheet";
import { SegmentedControl } from "@/components/native";
import { useToast } from "@/components/ui/Toast";
import { confirm, notify } from "@/lib/confirm";
import { readable } from "@/lib/layout";
import { backupJson, exportStamp, lessonsCsv, paymentsCsv } from "@/lib/ledger/exporting";
import * as logic from "@/lib/ledger/logic";
import { currencies, currencyOf, currencySymbol, formatMoney } from "@/lib/ledger/money";
import { shareFile } from "@/lib/ledger/share";
import { actions, useLedger, useStorageProblem } from "@/lib/ledger/store";
import type { Appearance } from "@/lib/ledger/types";
import { useThemeColors } from "@/lib/theme";
import { useBottomPadding } from "@/lib/useScreenInsets";

const version = Constants.expoConfig?.version ?? "1.0.0";

export default function SettingsScreen() {
  const ledger = useLedger();
  const problem = useStorageProblem();
  const toast = useToast();
  const c = useThemeColors();
  const bottom = useBottomPadding();
  const [name, setName] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const code = ledger.settings.currency;

  const saveName = () => {
    if (name === null) return;
    actions.setBusinessName(name);
    setName(null);
  };

  const pickCurrency = async (next: string) => {
    if (next === code) return;
    if (logic.hasMoneyRecords(ledger)) {
      const sample = ledger.packages[0]?.priceMinor ?? ledger.payments[0]?.amountMinor ?? ledger.lessons.find((x) => x.priceMinor > 0)?.priceMinor ?? ledger.students.find((s) => s.defaultRateMinor > 0)?.defaultRateMinor;
      const preview = logic.changeCurrency(ledger, next);
      if (!preview.ok) return notify("Currency not changed", preview.error);
      const scale = 10 ** (currencyOf(next).exponent - currencyOf(code).exponent);
      const yes = await confirm({
        title: `Change currency to ${currencyOf(next).name}?`,
        message: `Amounts already recorded are not converted. They keep their figures and only the currency shown changes${sample ? `: ${formatMoney(sample, code)} becomes ${formatMoney(Math.round(sample * scale), next)}` : ""}.`,
        confirmLabel: "Change currency",
      });
      if (!yes) return;
    }
    const result = actions.changeCurrency(next);
    if (!result.ok) return notify("Currency not changed", result.error);
    toast.show({ message: `Currency set to ${next}` });
  };

  const exportFile = async (file: string, content: () => string, mime: string) => {
    if (exporting) return;
    setExporting(true);
    try {
      const outcome = await shareFile(`coach-ledger-${file}-${exportStamp()}.${mime === "application/json" ? "json" : "csv"}`, content(), mime);
      if (outcome === "saved") toast.show({ message: "Export downloaded" });
    } catch {
      notify("Export didn't finish", "The file couldn't be prepared. Check that this phone has free storage and try again.");
    } finally {
      setExporting(false);
    }
  };

  const records = `${ledger.students.length} ${ledger.students.length === 1 ? "student" : "students"}, ${ledger.lessons.length} ${ledger.lessons.length === 1 ? "lesson" : "lessons"}, ${ledger.packages.length} ${ledger.packages.length === 1 ? "package" : "packages"}, ${ledger.payments.length} ${ledger.payments.length === 1 ? "payment" : "payments"}`;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.background }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"} contentContainerStyle={[readable, { paddingTop: 16, paddingBottom: bottom }]}>
        <Pressable accessible={false}>
          <View className="gap-section px-margin">
            {problem ? <Notice tone="error">{problem}</Notice> : null}
            <TextField label="Business or coach name" value={name ?? ledger.settings.businessName} onChangeText={setName} onBlur={saveName} onSubmitEditing={saveName} placeholder="Shown on summaries you share" autoCapitalize="words" returnKeyType="done" maxLength={80} />
            <SelectField
              label="Currency"
              placeholder="Choose a currency"
              options={currencies.map((cur) => ({ value: cur.code, label: `${cur.name} (${cur.code})`, detail: currencySymbol(cur.code) }))}
              value={code}
              onChange={pickCurrency}
            />
            <View className="gap-stack">
              <Text className="text-[15px] font-medium text-foreground">Appearance</Text>
              <SegmentedControl<Appearance>
                options={[
                  { label: "System", value: "system" },
                  { label: "Light", value: "light" },
                  { label: "Dark", value: "dark" },
                ]}
                value={ledger.settings.appearance}
                onChange={(value) => actions.setAppearance(value)}
              />
            </View>
          </View>
          <SectionTitle>Export</SectionTitle>
          <NavRow icon="square.and.arrow.up" label="Full backup" value="JSON" onPress={() => exportFile("backup", () => backupJson(ledger, version), "application/json")} />
          <NavRow icon="banknote" label="Payments" value="CSV" onPress={() => exportFile("payments", () => paymentsCsv(ledger), "text/csv")} />
          <NavRow icon="calendar" label="Lessons" value="CSV" last onPress={() => exportFile("lessons", () => lessonsCsv(ledger), "text/csv")} />
          <Text className="px-margin pt-stack text-[13px] text-muted-foreground">Opens the share sheet so you can save the file or send it. The backup holds every record; the CSV files open in any spreadsheet.</Text>
          <SectionTitle>About</SectionTitle>
          <View className="gap-stack px-margin">
            <Text className="text-[17px] text-foreground">Coach Ledger {version}</Text>
            <Text className="text-[15px] text-muted-foreground">Everything is stored on this phone only: no account, no sync. Export a backup from time to time, and before changing phones.</Text>
            <Text className="text-[15px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
              {records}
            </Text>
          </View>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
