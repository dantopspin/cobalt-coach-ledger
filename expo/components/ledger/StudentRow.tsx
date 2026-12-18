import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";

import * as logic from "@/lib/ledger/logic";
import { formatMoney } from "@/lib/ledger/money";
import { useLedger } from "@/lib/ledger/store";
import type { Student } from "@/lib/ledger/types";

import { Avatar, Figure } from "./kit";
import { PackageProgress, SessionsLeft } from "./PackageProgress";

/** A student at a glance: initials, name, where their package stands and what they owe. */
export function StudentRow({ student, last }: { student: Student; last?: boolean }) {
  const ledger = useLedger();
  const active = logic.activePackage(ledger, student.id);
  const owed = logic.studentOutstanding(ledger, student.id);
  const archived = student.archivedAt !== null;
  const status = archived ? "Archived" : active ? `${active.remaining} of ${active.pkg.lessonCount} sessions left` : "No active package";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${student.name}. ${status}. ${owed > 0 ? `Owes ${formatMoney(owed, ledger.settings.currency)}` : "Nothing due"}`}
      onPress={() => router.push({ pathname: "/student/[id]", params: { id: student.id } })}
      className="active:bg-muted"
    >
      <View className="min-h-[64px] flex-row items-center gap-item px-margin py-item">
        <Avatar name={student.name} dimmed={archived} />
        <View className="flex-1 gap-inline">
          <Text className="text-[17px] font-semibold text-foreground">{student.name}</Text>
          {active && !archived ? (
            <View className="gap-inline">
              <View className="max-w-[160px]">
                <PackageProgress stats={active} compact />
              </View>
              <SessionsLeft stats={active} className="text-[13px]" />
            </View>
          ) : (
            <Text className="text-[13px] text-muted-foreground">{status}</Text>
          )}
        </View>
        {owed > 0 ? (
          <View className="items-end">
            <Figure className="text-[17px] font-semibold">{formatMoney(owed, ledger.settings.currency)}</Figure>
            <Text className="text-[13px] text-muted-foreground">due</Text>
          </View>
        ) : null}
      </View>
      {last ? null : <View className="ml-[76px] h-hairline bg-border" />}
    </Pressable>
  );
}
