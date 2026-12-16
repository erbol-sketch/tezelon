/**
 * Словарь один на приложение и сайт. Исходник — mobile/src/i18n/shared, копия — frontend/src/i18n/shared.
 * Копия нужна, потому что EAS собирает только папку mobile, а сайт — только папку frontend.
 *
 *   node scripts/i18n-sync.mjs          обновить копию после правки словаря
 *   node scripts/i18n-sync.mjs --check  ничего не меняя, проверить копию, переводы и непереведённый текст в коде
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const from = path.join(root, "mobile/src/i18n/shared");
const to = path.join(root, "frontend/src/i18n/shared");
const files = fs.readdirSync(from);
const read = (p) => fs.readFileSync(p, "utf8").replaceAll("\r\n", "\n");
const copyOf = (f) => `// КОПИЯ: не редактировать. Исходник — mobile/src/i18n/shared/${f}, обновление — node scripts/i18n-sync.mjs\n${read(path.join(from, f))}`;

if (!process.argv.includes("--check")) {
  fs.mkdirSync(to, { recursive: true });
  for (const f of files) fs.writeFileSync(path.join(to, f), copyOf(f));
  console.log(`Скопировано файлов: ${files.length}`);
  process.exit();
}

const problems = [];
for (const f of files) {
  if (!fs.existsSync(path.join(to, f)) || read(path.join(to, f)) !== copyOf(f)) problems.push(`Копия ${f} на сайте устарела: node scripts/i18n-sync.mjs`);
}

// Переводы: нет пустых, одинаковые параметры, верное число форм, нет чужого алфавита
const { messages } = await import(pathToFileURL(path.join(from, "messages.ts")).href);
const CYRILLIC = /[А-Яа-яЁё]/;
const PLURAL_FORMS = [3, 2, 1];
for (const [key, texts] of Object.entries(messages)) {
  const plural = texts[0].includes("|");
  texts.forEach((text, i) => {
    const lang = ["ru", "en", "uz"][i];
    const forms = text.split("|");
    if (forms.some((form) => !form.trim())) problems.push(`${key}: нет перевода (${lang})`);
    if (forms.length !== (plural ? PLURAL_FORMS[i] : 1)) problems.push(`${key}: неверное число форм (${lang})`);
    if (i > 0 && CYRILLIC.test(text)) problems.push(`${key}: кириллица (${lang})`);
    const params = (s) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort().join();
    if (forms.some((form) => params(form) !== params(texts[0]))) problems.push(`${key}: другие параметры (${lang})`);
  });
}

// Код: русский текст вне словаря и неиспользуемые ключи (разбор кода, комментарии не считаются)
const ts = createRequire(path.join(root, "frontend/package.json"))("typescript");
const SKIP = /[\\/](i18n[\\/]shared|mocks)[\\/]|\.test\.ts$|[\\/]CityMap\.tsx$/;
// Статичные данные сервера: язык пользователя там неизвестен, заголовки переводит DocumentLanguage
const SERVER_ONLY = /[\\/](manifest\.ts|layout\.tsx|page\.tsx)$/;
const sources = ["mobile/src", "frontend/src"].flatMap((dir) =>
  fs
    .readdirSync(path.join(root, dir), { recursive: true })
    .map((f) => path.join(root, dir, f))
    .filter((f) => /\.tsx?$/.test(f) && !SKIP.test(f)),
);
const russian = new Set(Object.values(messages).map((m) => m[0]));
let code = read(path.join(from, "index.ts"));
for (const file of sources) {
  const text = read(file);
  code += text;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = (node) => {
    if ((ts.isStringLiteralLike(node) || ts.isJsxText(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) && CYRILLIC.test(node.text)) {
      const devError = ts.isNewExpression(node.parent) && node.parent.expression.getText() === "Error";
      const metadata = SERVER_ONLY.test(file) && path.basename(file) !== "_layout.tsx";
      if (!devError && !metadata) problems.push(`${path.relative(root, file)}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}: текст не из словаря «${node.text.trim().slice(0, 60)}»`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}
const unused = Object.keys(messages).filter((key) => {
  const dynamic = key.slice(0, key.lastIndexOf(".") + 1);
  return !code.includes(`"${key}"`) && !code.includes(`\`${dynamic}\${`) && !code.includes(`\`${dynamic}$`);
});
if (unused.length) console.log(`Не используются (${unused.length}): ${unused.join(", ")}`);

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`Переводы в порядке: ${russian.size} текстов, ${Object.keys(messages).length} ключей × 3 языка, копия совпадает.`);
