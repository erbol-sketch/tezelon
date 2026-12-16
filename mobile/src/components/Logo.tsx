import { Image } from "expo-image";
import { View } from "react-native";

/** Логотип TezElon: знак и надпись из оригинальных файлов, пропорции заданы размерами исходников. */
export function Logo({ height = 34 }: { height?: number }) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="TezElon" style={{ flexDirection: "row", alignItems: "center", gap: height * 0.28 }}>
      <Image source={require("../../assets/brand/logo-mark.png")} style={{ height, aspectRatio: 461 / 384 }} contentFit="contain" />
      <Image source={require("../../assets/brand/logo-wordmark.png")} style={{ height: height * 0.56, aspectRatio: 530 / 79 }} contentFit="contain" />
    </View>
  );
}
