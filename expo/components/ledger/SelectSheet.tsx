import { useState } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Input } from "@/components/ui/Input";
import { tick } from "@/lib/haptics";
import { useThemeColors } from "@/lib/theme";

import { Field, Icon } from "./kit";

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  detail?: string;
}

/**
 * A form row that shows the current choice and opens the system's page sheet with the options to pick from.
 * Lists longer than seven can be searched.
 */
export function SelectField<T extends string>({ label, placeholder, options, value, onChange, error, emptyText, disabled }: { label: string; placeholder: string; options: SelectOption<T>[]; value: T | null; onChange: (value: T) => void; error?: string | null; emptyText?: string; disabled?: boolean }) {
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = options.find((o) => o.value === value);
  const q = query.trim().toLowerCase();
  const shown = q ? options.filter((o) => `${o.label} ${o.detail ?? ""}`.toLowerCase().includes(q)) : options;
  const close = () => {
    setOpen(false);
    setQuery("");
  };
  return (
    <Field label={label} error={error}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${selected ? selected.label : placeholder}`}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        className="min-h-[50px] flex-row items-center gap-stack rounded-control bg-input px-inset py-stack active:opacity-70"
        style={disabled ? { opacity: 0.6 } : undefined}
      >
        <View className="flex-1">
          <Text className={selected ? "text-[17px] text-foreground" : "text-[17px] text-muted-foreground"}>{selected ? selected.label : placeholder}</Text>
          {selected?.detail ? <Text className="text-[13px] text-muted-foreground">{selected.detail}</Text> : null}
        </View>
        {disabled ? null : <Icon name="chevron.down" size={14} color={c.mutedForeground} />}
      </Pressable>
      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
        <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.background }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <View style={{ paddingTop: Platform.OS === "ios" ? 8 : Math.max(insets.top, 8) }} className="flex-row items-center justify-between pl-margin pr-stack">
            <Text accessibilityRole="header" className="flex-1 text-[17px] font-semibold text-foreground">
              {label}
            </Text>
            <Pressable accessibilityRole="button" onPress={close} className="min-h-[44px] min-w-[64px] items-center justify-center active:opacity-60">
              <Text className="text-[17px] text-primary">Cancel</Text>
            </Pressable>
          </View>
          {options.length > 7 ? (
            <View className="px-margin pb-stack">
              <Input value={query} onChangeText={setQuery} placeholder="Search" accessibilityLabel={`Search ${label}`} autoCorrect={false} clearButtonMode="while-editing" returnKeyType="search" />
            </View>
          ) : null}
          <FlatList
            data={shown}
            keyExtractor={(o) => o.value}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
            ListEmptyComponent={<Text className="px-margin py-inset text-[15px] text-muted-foreground">{q ? "Nothing matches." : (emptyText ?? "Nothing to choose yet.")}</Text>}
            renderItem={({ item, index }) => {
              const on = item.value === value;
              return (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    tick();
                    onChange(item.value);
                    close();
                  }}
                  className="active:bg-muted"
                >
                  <View className="ml-margin min-h-[56px] flex-row items-center gap-item py-stack pr-margin">
                    <View className="flex-1">
                      <Text className="text-[17px] text-foreground">{item.label}</Text>
                      {item.detail ? <Text className="text-[13px] text-muted-foreground">{item.detail}</Text> : null}
                    </View>
                    {on ? <Icon name="checkmark" size={18} color={c.primary} /> : null}
                  </View>
                  {index < shown.length - 1 ? <View className="ml-margin h-hairline bg-border" /> : null}
                </Pressable>
              );
            }}
          />
        </KeyboardAvoidingView>
      </Modal>
    </Field>
  );
}
