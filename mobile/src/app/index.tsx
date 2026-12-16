import { Redirect } from "expo-router";

/** Стартовый маршрут: открывает главный экран TezElon — app/(tabs)/index.tsx. */
export default function StartRoute() {
  return <Redirect href="/(tabs)" />;
}
