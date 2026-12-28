import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Animated, StyleSheet, useWindowDimensions, View } from "react-native";
import { T } from "@/components/ui";
import { fonts, radius } from "@/theme";
import { FLYER_HEIGHT, FLYER_WIDTH } from "./Flyer";

interface Props {
  visible: boolean;
  color: string;
  contentUri?: string;
  title: string;
}

/**
 * Прицел, пока стена не найдена: контур листовки в центре экрана. Рисуется обычным View поверх камеры,
 * поэтому стоит неподвижно и не дёргается вместе с AR. Как только листовка встаёт на стену, прицел плавно
 * исчезает. В снимок не попадает (снимок делается только с листовкой на стене).
 */
export function AimGhost({ visible, color, contentUri, title }: Props) {
  const { height } = useWindowDimensions();
  const [opacity] = useState(() => new Animated.Value(visible ? 1 : 0));

  useEffect(() => {
    Animated.timing(opacity, { toValue: visible ? 1 : 0, duration: visible ? 200 : 160, useNativeDriver: true }).start();
  }, [visible, opacity]);

  const h = Math.round(height * 0.36);
  const w = Math.round((h * FLYER_WIDTH) / FLYER_HEIGHT);
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center, { opacity }]}>
      <View style={[styles.frame, { width: w, height: h, borderColor: color }]}>
        {contentUri ? (
          <Image source={{ uri: contentUri }} style={[StyleSheet.absoluteFill, styles.content]} contentFit="cover" />
        ) : (
          <T style={styles.title} numberOfLines={6}>
            {title}
          </T>
        )}
        <View style={[styles.cross, { backgroundColor: color }]} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center" },
  frame: { borderWidth: 3, borderStyle: "dashed", borderRadius: radius.md, alignItems: "center", justifyContent: "center", overflow: "hidden", backgroundColor: "rgba(255,255,255,0.12)" },
  content: { opacity: 0.45 },
  title: { color: "rgba(255,255,255,0.85)", fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, textAlign: "center", paddingHorizontal: 12 },
  cross: { position: "absolute", width: 10, height: 10, borderRadius: 5 },
});
