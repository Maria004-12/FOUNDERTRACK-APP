import { Stack } from 'expo-router';

export default function RootLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="dashboard" />
      <Stack.Screen name="income" />
      <Stack.Screen name="expenses" />
      <Stack.Screen name="clients" />
      <Stack.Screen name="goals" />
      <Stack.Screen name="tasks" />
      <Stack.Screen name="insights" />
      <Stack.Screen name="employees" />
      <Stack.Screen name="analytics" />
      <Stack.Screen name="support" />
      <Stack.Screen name="reminders" />
    </Stack>
  );
}
