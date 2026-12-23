const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createTesla } = require("../src/tesla");
const { createReader } = require("../src/reader");
const { fakeTesla, fakeVault } = require("./fake");

let s, dir, reader;
const make = () => createReader({ dir, tesla: createTesla({ auth: s.origin, api: s.origin }), vault: fakeVault });
const seed = async (seconds = 28800) => {
  const signin = { site: 999, token: { access: "AT1", refresh: "RT1", expires: Date.now() / 1000 + seconds } };
  fs.writeFileSync(path.join(dir, "signin.dat"), await fakeVault.protect(JSON.stringify(signin)));
};
const saved = async () => JSON.parse(await fakeVault.unprotect(fs.readFileSync(path.join(dir, "signin.dat"))));
const tokens = () => s.log.filter((p) => p.includes("token")).length;
const window = (edit = (x) => x) => async (url) => {
  const q = new URL(url).searchParams;
  return edit(`tesla://auth/callback?code=CODE&state=${q.get("state")}&issuer=x`);
};

beforeEach(async () => {
  s = await fakeTesla();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "hbc-"));
  reader = make();
});
afterEach(() => {
  s.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("reads, then answers from the saved reading", async () => {
  await seed();
  const r = await reader.read();
  assert.deepEqual([r.status, r.percent, r.watts], ["ok", 64.3, -2346]);
  const n = s.log.length;
  await make().read();
  assert.equal(s.log.length, n);
});
test("renews before the sign-in runs out, and saves it", async () => {
  await seed(60);
  assert.equal((await reader.read()).status, "ok");
  assert.equal((await saved()).token.refresh, "RT2");
});
test("two apps ask Tesla once", async () => {
  await seed(60);
  const all = await Promise.all([reader, make(), make(), make()].map((r) => r.read()));
  assert.ok(all.every((r) => r.status === "ok"));
  assert.equal(tokens(), 1);
});
test("an app uses the sign-in another app renewed", async () => {
  await seed();
  const now = Date.now() / 1000;
  await reader.read(now);
  s.n = 5; // AT1 no longer works
  await make().read(now + 60);
  assert.equal((await reader.read(now + 120)).status, "ok");
  assert.equal(tokens(), 1);
});
test("asks to sign in again when Tesla ended the sign-in", async () => {
  await seed(60);
  s.dead = true;
  assert.equal((await reader.read()).status, "signin");
});
test("keeps the last reading when offline, and waits longer each time", async () => {
  await seed();
  const now = Date.now() / 1000;
  await reader.read(now);
  s.code = 503;
  let r = await reader.read(now + 60);
  assert.deepEqual([r.status, r.percent, r.time, r.why], ["offline", 64.3, Math.floor(now), "HTTP 503"]);
  for (let i = 0; i < 8; i++) r = await reader.read(r.next + 1);
  assert.ok(r.next - now < 8000 && r.fails === 9);
  s.code = 0;
  assert.equal((await reader.read(r.next + 1)).status, "ok");
});
test("no sign-in saved", async () => assert.deepEqual(await reader.read(), { status: "signin" }));
test("a lock left by a crash does not block for ever", async () => {
  await seed();
  const lock = path.join(dir, "lock");
  fs.writeFileSync(lock, "x");
  fs.utimesSync(lock, 1, 1);
  assert.equal((await reader.read()).status, "ok");
});
test("signs in, checks a renewal, reads, and signs out", async () => {
  const r = await reader.signIn(window());
  assert.deepEqual([r.status, r.percent], ["ok", 64.3]);
  assert.equal((await saved()).token.refresh, "RT3");
  assert.equal((await reader.read()).percent, 64.3);
  for (const name of fs.readdirSync(dir)) {
    const text = fs.readFileSync(path.join(dir, name), "latin1");
    assert.ok(!/RT\d|AT\d|999/.test(text), name);
  }
  await reader.signOut();
  assert.deepEqual(fs.readdirSync(dir), []);
  assert.equal((await reader.read()).status, "signin");
});
test("sign-in sends the matching verifier", async () => {
  let challenge;
  await reader.signIn((url) => ((challenge = new URL(url).searchParams.get("code_challenge")), window()(url)));
  // the last body is the renewal, so exchange again to look at one
  const tesla = createTesla({ auth: s.origin, api: s.origin });
  const a = tesla.newSignIn();
  await tesla.exchange("C", a.verifier);
  const hash = require("node:crypto").createHash("sha256").update(JSON.parse(s.body).code_verifier).digest("base64url");
  assert.equal(new URL(a.url).searchParams.get("code_challenge"), hash);
  assert.equal(challenge.length, 43);
});
test("sign-in that is closed, forged, refused, or has no battery saves nothing", async () => {
  assert.equal((await reader.signIn(async () => null)).status, "cancelled");
  await assert.rejects(reader.signIn(window((a) => a.replace("state=", "state=x"))), /unexpected/);
  await assert.rejects(reader.signIn(window((a) => a.replace("code=CODE", "error=access_denied"))), /refused/);
  s.products = [];
  assert.equal((await reader.signIn(window())).status, "nobattery");
  assert.ok(!fs.existsSync(path.join(dir, "signin.dat")));
});
