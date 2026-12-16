// Стандартная конфигурация Expo. Если node_modules — ссылка (junction) на другой диск,
// Metro должен следить и за настоящим расположением пакетов.
const fs = require("fs");
const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

const local = path.join(__dirname, "node_modules");
const real = fs.existsSync(local) ? fs.realpathSync(local) : local;
if (real !== local) {
  config.watchFolders = [...(config.watchFolders ?? []), real];
  config.resolver.nodeModulesPaths = [local, real];
}

// Между разными дисками Windows нет относительного пути: path.relative возвращает абсолютный «D:\…»,
// а Metro приклеивает его к другой папке. Исправляем два места, где это ломает приложение.
// На одном диске (в том числе при сборке EAS) ничего не меняется.
if (path.parse(real).root.toLowerCase() !== path.parse(__dirname).root.toLowerCase()) {
  // 1. Список маршрутов: иначе Expo Router не видит src/app и показывает «Welcome to Expo»
  const routerContext = path.join(__dirname, "router-context.js");
  const resolveRequest = config.resolver.resolveRequest;
  config.resolver.resolveRequest = (context, moduleName, platform) => {
    const result = (resolveRequest ?? context.resolveRequest)(context, moduleName, platform);
    return result.type === "sourceFile" && /[\\/]expo-router[\\/]_ctx[\\/]_ctx(\.\w+)?\.js$/.test(result.filePath)
      ? { type: "sourceFile", filePath: routerContext }
      : result;
  };

  // 2. Картинки из пакетов: «./D:/…» → «D:/…», иначе ENOENT «mobile\D:\…»
  const rewriteRequestUrl = config.server.rewriteRequestUrl;
  config.server.rewriteRequestUrl = (url) =>
    (rewriteRequestUrl ? rewriteRequestUrl(url) : url).replace(/([?&]unstable_path=)\.(?:\/|%2F)(?=[a-z](?::|%3A)(?:\/|%2F))/i, "$1");
}

module.exports = config;
