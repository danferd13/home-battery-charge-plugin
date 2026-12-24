// Plays the part of the Stream Deck app: key, dial and settings page.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { WebSocketServer } = require("ws");
const { start } = require("../src/plugin");
const { describe } = require("../src/draw");

test("what the key says", () => {
  assert.deepEqual(describe({ status: "ok", percent: 63.6, time: 1000 }, 1010), { shown: 64, color: "#34c759", note: "", flow: "", kw: null });
  const flow = (watts, age = 0) => describe({ status: "ok", percent: 50, watts, time: 1000 }, 1000 + age).flow;
  assert.deepEqual([flow(-2000), flow(2000), flow(-99), flow(99), flow(null), flow(undefined)], ["charging", "discharging", "", "", "", ""]);
  assert.equal(flow(-2000, 600), ""); // too old to say
  const kw = (watts) => describe({ status: "ok", percent: 50, watts, time: 1000 }, 1000).kw;
  assert.deepEqual([kw(-2345), kw(11520), kw(60), kw(null)], ["2.3", "11.5", "0", null]);
  assert.equal(describe({ status: "offline", percent: 50, time: 0 }, 600).note, "10 min ago");
  assert.equal(describe({ status: "signin", percent: 50 }).word, "Sign in");
  assert.equal(describe({ status: "offline" }).word, "No data");
  assert.equal(describe(null).word, "...");
});

test("key, dial and settings page", async () => {
  const server = new WebSocketServer({ port: 0, host: "127.0.0.1" });
  await once(server, "listening");
  let state = { status: "signin" };
  let opening = "x";
  let closeWindow;
  let outcome = async () => ({ status: "cancelled" });
  const ok = { status: "ok", percent: 64, time: Date.now() / 1000 };
  const reader = {
    read: async () => state,
    signIn: async (open) => outcome(await open("u")),
    signOut: async () => (state = { status: "signin" }),
  };
  const argv = ["-port", String(server.address().port), "-pluginUUID", "P", "-registerEvent", "registerPlugin", "-info", "{}"];
  start(argv, { reader, openWindow: async () => opening, closeWindow: () => closeWindow(), exit: () => {} });
  const [ws] = await once(server, "connection");
  const got = [];
  let wake = () => {};
  ws.on("message", (d) => (got.push(JSON.parse(d)), wake()));
  const until = async (match) => {
    for (;;) {
      const i = got.findIndex(match);
      if (i >= 0) return got.splice(0, i + 1).at(-1);
      await new Promise((r) => (wake = r));
    }
  };
  const tell = (m) => ws.send(JSON.stringify(m));
  const key = (m) => m.event === "setImage" && Buffer.from(m.payload.image.split(",")[1], "base64").toString();
  const page = (check) => (m) => m.event === "sendToPropertyInspector" && m.context === "K" && check(m.payload);

  assert.equal((await until(() => true)).event, "registerPlugin");
  tell({ event: "willAppear", context: "K", payload: { controller: "Keypad" } });
  await until((m) => key(m) && key(m).includes("Sign in"));
  tell({ event: "willAppear", context: "D", payload: { controller: "Encoder" } });
  await until((m) => m.event === "setFeedback" && m.payload.value === "Sign in");
  tell({ event: "sendToPlugin", action: "A", context: "K", payload: { do: "status" } });
  await until(page((p) => p.status === "signin" && !p.signingIn));
  tell({ event: "sendToPlugin", action: "A", context: "K", payload: { do: "signin" } });
  await until(page((p) => p.signingIn));
  await until(page((p) => /closed/.test(p.problem)));
  let close;
  opening = new Promise((r) => (close = r));
  closeWindow = () => close(null);
  tell({ event: "sendToPlugin", action: "A", context: "K", payload: { do: "signin" } });
  await until(page((p) => p.signingIn));
  tell({ event: "sendToPlugin", action: "A", context: "K", payload: { do: "cancel" } });
  await until(page((p) => !p.signingIn && /closed/.test(p.problem)));
  outcome = async () => (state = ok);
  tell({ event: "keyDown", context: "K" }); // pressing a key that says "Sign in" also signs in
  await until((m) => m.event === "setFeedback" && m.payload.value === "64%");
  await until(page((p) => p.status === "ok" && !p.problem));
  const pictures = () => got.filter((m) => m.event === "setImage").map((m) => m.payload.image);
  const pause = () => new Promise((r) => setTimeout(r, 2400));
  got.length = 0;
  await pause();
  assert.equal(got.length, 0, "still while idle");
  state = { ...ok, watts: -2000 };
  tell({ event: "dialDown", context: "D" });
  await until((m) => m.event === "setFeedback" && m.payload.title === "Charging");
  tell({ event: "didReceiveSettings", action: "A", context: "K", payload: { settings: { power: true } } });
  await until((m) => m.context === "K" && key(m) && key(m).includes("2.0 kW"));
  tell({ event: "willAppear", action: "com.danferd13.homebattery.power", context: "PD", payload: { controller: "Encoder" } });
  await until((m) => m.context === "PD" && m.payload.value === "2.0 kW" && m.payload.title === "Charging");
  tell({ event: "willDisappear", context: "PD" });
  tell({ event: "willAppear", action: "com.danferd13.homebattery.power", context: "P", payload: { controller: "Keypad" } });
  await until((m) => m.context === "P" && key(m) && key(m).includes("Charging") && key(m).includes("2.0"));
  tell({ event: "willDisappear", context: "P" });
  await until((m) => m.context === "K");
  await new Promise((r) => setTimeout(r, 200));
  got.length = 0;
  await pause();
  assert.equal(new Set(pictures()).size, 3, "moves while charging");
  assert.ok(got.every((m) => m.event === "setImage" && m.context === "K") && got.length <= 4);
  tell({ event: "sendToPlugin", action: "A", context: "K", payload: { do: "signout" } });
  await until((m) => key(m) && key(m).includes("Sign in"));
  ws.close();
  server.close();
});

test("the settings page asks until the plugin answers", (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const elements = {};
  const sent = [];
  let socket;
  const page = {
    window: {},
    document: { getElementById: (id) => (elements[id] ??= {}) },
    setInterval,
    clearInterval,
    WebSocket: class {
      constructor() {
        socket = this;
      }
      send(text) {
        sent.push(JSON.parse(text));
      }
    },
  };
  const code = fs.readFileSync(path.join(__dirname, "../com.danferd13.homebattery.sdPlugin/ui/settings.js"), "utf8");
  vm.runInNewContext(code, page);
  page.window.connectElgatoStreamDeckSocket("1", "U", "registerPropertyInspector", "{}", '{"action":"A"}');
  socket.onopen();
  t.mock.timers.tick(3000); // the plugin has not connected yet
  assert.deepEqual(sent.map((m) => m.event), ["registerPropertyInspector", ...Array(4).fill("sendToPlugin")]);
  socket.onmessage({ data: JSON.stringify({ event: "sendToPropertyInspector", payload: { status: "signin", signingIn: false } }) });
  t.mock.timers.tick(5000);
  assert.equal(sent.length, 5);
  assert.equal(elements.state.textContent, "Not signed in.");
  assert.equal(elements.signin.hidden, false);
});
