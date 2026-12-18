import { router } from "expo-router";
import { useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, Text, View } from "react-native";

import { Empty, Icon } from "@/components/ledger/kit";
import { StudentRow } from "@/components/ledger/StudentRow";
import { HeaderActions } from "@/components/native";
import { Input } from "@/components/ui/Input";
import { readable } from "@/lib/layout";
import { useLedger } from "@/lib/ledger/store";
import type { Student } from "@/lib/ledger/types";
import { useThemeColors } from "@/lib/theme";
import { useTabBottomPadding } from "@/lib/useScreenInsets";

type Item = { key: string; kind: "student"; student: Student; last: boolean } | { key: string; kind: "archived"; count: number };

export default function StudentsScreen() {
  const ledger = useLedger();
  const c = useThemeColors();
  const bottom = useTabBottomPadding();
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);

  const q = query.trim().toLowerCase();
  const matches = (s: Student) => q === "" || `${s.name} ${s.phone} ${s.email}`.toLowerCase().includes(q);
  const sorted = [...ledger.students].sort((a, b) => a.name.localeCompare(b.name));
  const active = sorted.filter((s) => !s.archivedAt && matches(s));
  const archived = sorted.filter((s) => s.archivedAt && matches(s));
  // A search looks through archived students too, so nobody seems to have vanished.
  const archivedOpen = showArchived || q !== "";

  const items: Item[] = active.map((student, i) => ({ key: student.id, kind: "student", student, last: i === active.length - 1 }));
  if (archived.length > 0) {
    items.push({ key: "archived", kind: "archived", count: archived.length });
    if (archivedOpen) archived.forEach((student, i) => items.push({ key: student.id, kind: "student", student, last: i === archived.length - 1 }));
  }
  const none = ledger.students.length === 0;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <HeaderActions actions={[{ icon: "plus", label: "Add student", onPress: () => router.push("/student-form") }]} />
      <FlatList
        data={items}
        keyExtractor={(item) => item.key}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[readable, { paddingBottom: bottom, paddingTop: Platform.OS === "web" ? 4 : 0 }]}
        ListHeaderComponent={
          none ? undefined : (
            <View className="px-margin pb-stack">
              <Input value={query} onChangeText={setQuery} placeholder="Search students" accessibilityLabel="Search students" autoCorrect={false} autoCapitalize="none" clearButtonMode="while-editing" returnKeyType="search" className="min-h-[48px] text-[17px]" />
            </View>
          )
        }
        ListEmptyComponent={
          none ? (
            <Empty title="No students yet" detail="Each student keeps their lessons, packages and payments together." action="Add a student" onAction={() => router.push("/student-form")} />
          ) : (
            <Empty title={q ? "No student matches" : "No active students"} detail={q ? "Check the spelling, or add them as a new student." : undefined} action="Add a student" onAction={() => router.push("/student-form")} />
          )
        }
        renderItem={({ item }) =>
          item.kind === "student" ? (
            <StudentRow student={item.student} last={item.last} />
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: archivedOpen }}
              accessibilityLabel={`Archived students, ${item.count}`}
              onPress={() => setShowArchived((v) => !v)}
              className="mt-section min-h-[44px] flex-row items-center gap-stack px-margin active:opacity-60"
            >
              <Text className="flex-1 text-[15px] font-semibold text-muted-foreground">Archived ({item.count})</Text>
              <Icon name={archivedOpen ? "chevron.up" : "chevron.down"} size={14} color={c.mutedForeground} />
            </Pressable>
          )
        }
      />
    </KeyboardAvoidingView>
  );
}
