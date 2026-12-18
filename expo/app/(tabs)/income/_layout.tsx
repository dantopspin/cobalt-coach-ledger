import { Stack } from "expo-router";

import { useStackOptions } from "@/lib/nav";

export default function IncomeLayout() {
  const options = useStackOptions();
  return (
    <Stack screenOptions={options}>
      <Stack.Screen name="index" options={{ title: "Income", headerLargeTitleEnabled: true }} />
    </Stack>
  );
}
