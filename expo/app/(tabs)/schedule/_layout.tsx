import { Stack } from "expo-router";

import { useStackOptions } from "@/lib/nav";

export default function ScheduleLayout() {
  const options = useStackOptions();
  return (
    <Stack screenOptions={options}>
      <Stack.Screen name="index" options={{ title: "Schedule", headerLargeTitleEnabled: true }} />
    </Stack>
  );
}
