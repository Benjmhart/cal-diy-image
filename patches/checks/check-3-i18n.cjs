// Item 3: getTranslation's instance cache per booker `language`, on the real packages/i18n/server.ts (i18next counted
// through a wrapper) and the language schema line. REPO=<chain clone with the diff applied> node check-3-i18n.cjs [before]
const load = require("./load.cjs");
const fs = require("fs"), path = require("path");
const before = process.argv[2] === "before";
const stubs = {
  "@calcom/i18n/next-i18next.config": `module.exports = { i18n: { locales: ["en", "fr", "de"] } };`,
  "@calcom/i18n/locales/en/common.json": `module.exports = { hello: "Hello" };`,
  i18next: `const real = require(${JSON.stringify(require.resolve("i18next"))});
    export const createInstance = (...a) => { globalThis.__instances = (globalThis.__instances || 0) + 1; return real.createInstance(...a); };`,
};
(async () => {
  const { getTranslation } = await load("packages/i18n/server.ts", stubs, before);
  for (let i = 0; i < 500; i++) await getTranslation(`x${i}`, "common");
  const en = await getTranslation("en", "common"), fr = await getTranslation("fr", "common");
  const rel = "packages/features/bookings/lib/bookingCreateBodySchema.ts";
  const schemaSrc = before ? require("child_process").execFileSync("git", ["-C", process.env.REPO, "show", `HEAD:${rel}`], { encoding: "utf8" })
    : fs.readFileSync(path.join(process.env.REPO, rel), "utf8");
  const res = { instancesAfter500UniqueLanguages: globalThis.__instances, enT: en("hello"), frT: fr("hello"),
    languageSchemaCapped: /language: z\.string\(\)\.max\(35\)/.test(schemaSrc) };
  console.log(before ? "BEFORE" : "AFTER", res);
  if (!before) {
    const a = (c, m) => { if (!c) { console.error("FAIL", m); process.exit(1); } };
    a(res.instancesAfter500UniqueLanguages <= 3, "cache bounded by the locale allowlist");
    a(res.enT === "Hello", "English still translates");
    a(res.languageSchemaCapped, "language length capped");
    console.log("PASS");
  }
})();
