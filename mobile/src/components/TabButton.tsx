import type { BottomTabBarButtonProps } from "expo-router/js-tabs";
import { useState } from "react";
import { Animated, Pressable, StyleSheet } from "react-native";
import { themed } from "@/theme";

/**
 * Кнопка нижней навигации. Стандартная рисует безграничный ripple, который обрезается краями панели,
 * поэтому нажатие показываем сами: подсветка фиксированного размера под иконкой и лёгкое сжатие.
 */
export function TabButton({ children, style, onPress, onLongPress, testID, highlight = true, ...a11y }: BottomTabBarButtonProps & { highlight?: boolean }) {
  const styles = useStyles();
  const [press] = useState(() => new Animated.Value(0));
  const animate = (toValue: number) => Animated.spring(press, { toValue, speed: toValue ? 60 : 18, bounciness: toValue ? 0 : 6, useNativeDriver: true }).start();

  return (
    <Pressable
      role={a11y.role}
      aria-label={a11y["aria-label"]}
      aria-selected={a11y["aria-selected"]}
      testID={testID}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => animate(1)}
      onPressOut={() => animate(0)}
      style={style}
    >
      {highlight && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.highlight,
            {
              opacity: press.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: "clamp" }),
              transform: [{ scale: press.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }],
            },
          ]}
        />
      )}
      <Animated.View style={[styles.content, { transform: [{ scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.93] }) }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

const useStyles = themed(({ colors }) =>
  StyleSheet.create({
    // Иконка занимает 28 dp с отступом 5 dp сверху; на экране 320 dp ширина вкладки — 64 dp, подсветка помещается целиком
    highlight: { position: "absolute", top: 4, alignSelf: "center", width: 52, height: 30, borderRadius: 15, backgroundColor: colors.brand100 },
    content: { alignItems: "center" },
  }),
);
