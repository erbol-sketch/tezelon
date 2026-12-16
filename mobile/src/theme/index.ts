import { useScheme } from "@/lib/preferences";

/**
 * Дизайн-система TezElon для мобильного приложения.
 * Цвета обеих тем совпадают с сайтом (frontend/src/app/globals.css), компоненты адаптированы под мобильные паттерны.
 * Компоненты берут цвета через useTheme, стили с цветами создаются через themed.
 */
const light = {
  canvas: "#f2f8f4",
  surface: "#ffffff",
  brand50: "#ecf8f0",
  brand100: "#d5f0de",
  brand600: "#0f7a42",
  brand700: "#0e6f3c",
  /** Зелёные иконки и подписи. brand600 — только заливка под белым текстом */
  brandFg: "#0f7a42",
  ink900: "#1b211f",
  ink700: "#3d4743",
  ink500: "#5f6a66",
  ink300: "#c4ccc8",
  placeholder: "#c4ccc8",
  ink100: "#eef2f0",
  ink50: "#f6f8f7",
  danger600: "#dc3d43",
  danger50: "#fdecec",
  warning600: "#c77700",
  warning50: "#fff5e0",
  /** AR-контур: размещение разрешено / пока невозможно */
  arOk: "#22c55e",
  arBad: "#ef4444",
  overlay: "rgba(15, 24, 19, 0.55)",
  /** Полупрозрачная подложка поверх фото и карты */
  glass: "rgba(255, 255, 255, 0.92)",
};

export type Colors = typeof light;

const dark: Colors = {
  canvas: "#0e1311",
  surface: "#161c19",
  brand50: "#10291b",
  brand100: "#143823",
  brand600: "#15803d",
  brand700: "#4ade80",
  brandFg: "#4ade80",
  ink900: "#eef3f0",
  ink700: "#c6cfca",
  ink500: "#9aa59f",
  ink300: "#3e4944",
  placeholder: "#7b8681",
  ink100: "#2c3531",
  ink50: "#1a211e",
  danger600: "#f0555b",
  danger50: "#3b1c1e",
  warning600: "#f5d36b",
  warning50: "#3a3012",
  arOk: light.arOk,
  arBad: light.arBad,
  overlay: "rgba(0, 0, 0, 0.6)",
  glass: "rgba(22, 28, 25, 0.92)",
};

/**
 * Onest: основной текст 500, кнопки и навигация 600, названия 700, заголовки 800.
 * В React Native вес задаётся отдельным начертанием (fontFamily), а не fontWeight.
 */
export const fonts = {
  medium: "Onest_500Medium",
  semibold: "Onest_600SemiBold",
  bold: "Onest_700Bold",
  extrabold: "Onest_800ExtraBold",
} as const;

export const radius = { sm: 10, md: 14, lg: 18, xl: 24, full: 999 } as const;

export const space = (n: number) => n * 4;

export const shadow = {
  card: {
    shadowColor: "#0f2a1b",
    shadowOpacity: 0.07,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
} as const;

/** Роли текста: начертание, размер и цвет. */
const makeType = (colors: Colors) => ({
  h1: { fontFamily: fonts.extrabold, fontSize: 26, lineHeight: 32, letterSpacing: -0.4, color: colors.ink900 },
  h2: { fontFamily: fonts.extrabold, fontSize: 20, lineHeight: 26, letterSpacing: -0.2, color: colors.ink900 },
  title: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 21, color: colors.ink900 },
  body: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 21, color: colors.ink900 },
  caption: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.ink500 },
  button: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 20 },
  label: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 17, color: colors.ink700 },
});

const makeTheme = (scheme: "light" | "dark", colors: Colors) => ({ scheme, colors, type: makeType(colors) });
export type Theme = ReturnType<typeof makeTheme>;
const THEMES: Record<"light" | "dark", Theme> = { light: makeTheme("light", light), dark: makeTheme("dark", dark) };

/** Текущая тема. Компонент перерисовывается при её смене в настройках или в системе. */
export const useTheme = () => THEMES[useScheme()];

/** Стили, зависящие от темы: создаются один раз на тему, а не на каждый рендер. */
export function themed<T>(create: (theme: Theme) => T) {
  const cache = new Map<Theme, T>();
  return function useThemedStyles(): T {
    const theme = useTheme();
    let styles = cache.get(theme);
    if (!styles) cache.set(theme, (styles = create(theme)));
    return styles;
  };
}
