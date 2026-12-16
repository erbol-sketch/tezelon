import { Image } from "expo-image";
import { View } from "react-native";
import { useTheme } from "@/theme";

/** Логотип TezElon: знак и надпись из оригинальных файлов, пропорции заданы размерами исходников. */
export function Logo({ height = 34 }: { height?: number }) {
  const dark = useTheme().scheme === "dark";
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="TezElon" style={{ flexDirection: "row", alignItems: "center", gap: height * 0.28 }}>
      <Image source={require("../../assets/brand/logo-mark.png")} style={{ height, aspectRatio: 461 / 384 }} contentFit="contain" />
      {/* В тёмной теме — тот же вариант со светлыми буквами «TEZ», что и на сайте */}
      <Image
        source={dark ? require("../../assets/brand/logo-wordmark-dark.png") : require("../../assets/brand/logo-wordmark.png")}
        style={{ height: height * 0.56, aspectRatio: dark ? 528 / 78 : 530 / 79 }}
        contentFit="contain"
      />
    </View>
  );
}
