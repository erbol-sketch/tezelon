// Замена expo-router/_ctx для случая, когда node_modules лежит на другом диске (см. metro.config.js).
// Путь задан относительно этого файла, поэтому Metro находит маршруты на диске проекта.
export const ctx = require.context("./src/app", true, /^(?:\.\/)(?!(?:(?:.*\+api)|(?:\+html)|(?:\+middleware))\.[tj]sx?$).*\.[tj]sx?$/);
