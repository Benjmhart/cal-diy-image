// local-sanitize-display-name, local-auth-hardening, local-intercom-get. REPO=<src with apply.sh run> node check-auth-names-intercom.cjs
const assert = require("node:assert"), fs = require("fs"), path = require("path"), load = require("./load.cjs");
const src = (p) => fs.readFileSync(path.join(process.env.REPO, p), "utf8");
(async () => {
  // a booker name never adds a recipient: nodemailer 10 parses the To the real sanitizer returns
  const { sanitizeDisplayName: clean } = await load("packages/emails/lib/sanitizeDisplayName.ts", {});
  const t = require("nodemailer").createTransport({ jsonTransport: true });
  for (const name of ["Jane Doe", "a > b", "a <b", "", ...[" ", "\n", "\r", "\u2028"].map((c) => `q${c}<x@evil.test>, y`)]) {
    const { envelope } = await t.sendMail({ from: "a@b.c", to: clean(`${name} <v@example.test>`), text: "t" });
    assert.deepEqual(envelope.to, ["v@example.test"], JSON.stringify(name));
  }
  // no session cookie on cross-site requests
  const { defaultCookies } = await load("packages/lib/default-cookies.ts", {});
  for (const [k, c] of Object.entries(defaultCookies(true))) assert.equal(c.options.sameSite, "lax", k);
  // no magic-link sign-in (source text: the file needs the whole app to load)
  assert(!/next-auth\/providers\/(email|nodemailer)|\bEmailProvider\(/.test(src("packages/features/auth/lib/next-auth-options.ts")), "magic-link provider is back");
  // intercom's reflected-XSS handler is not routed
  assert(!/^\s*export .*["']\.\/get["']/m.test(src("packages/app-store/intercom/api/index.ts")), "intercom get is routed");
  console.log("PASS");
})().catch((e) => { console.error("FAIL", e.message); process.exit(1); });
