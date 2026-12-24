// Home battery charge on a Stream Deck key or dial. Also runs in HubDeck on a MasterHUB.
const path = require("node:path");
const WebSocket = require("ws");
const { describe, svg, powerSvg, COLORS, FRAMES, FLOW } = require("./draw");
const { createTesla } = require("./tesla");
const { createReader, reason } = require("./reader");
const { createWindows } = require("./windows");

const POLL_MS = 60_000;
// Connecting within a moment of being started, right after an install, can make the Stream Deck app
// refuse the plugin as unexpected and restart it 30 seconds later.
const START_MS = 500;
const FRAME_MS = 700;
const POWER = "com.danferd13.homebattery.power"; // the action that shows kilowatts

const PROBLEMS = {
  cancelled: "The window was closed before sign-in finished.",
  nobattery: "This Tesla account shows no Powerwall.",
  webview2: "Windows is missing the WebView2 Runtime. Install it from Microsoft, then try again.",
  window: "The sign-in window could not open.",
  "Windows helper gave no answer": "The sign-in window could not open. Security software may be blocking Windows PowerShell.",
};

function start(argv, { reader, openWindow, closeWindow, exit = process.exit }) {
  const arg = (name) => argv[argv.indexOf(name) + 1];
  const ws = new WebSocket(`ws://127.0.0.1:${arg("-port")}`);
  const shown = new Map(); // context -> { dial, power, withPower }
  const pages = new Map(); // context -> action, for each open settings page
  let last = null;
  let running = false;
  let frame = 0;
  let motion = null; // the timer, only while an arrow has to move
  let signingIn = false;
  let problem = "";

  const send = (message) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
  };

  const draw = (context) => {
    const view = describe(last);
    const { dial, power, withPower } = shown.get(context);
    if (dial) {
      const flow = FLOW[view.flow];
      const kw = view.word || view.kw === null ? "No data" : `${view.kw} kW`;
      const payload = {
        title: view.note || (flow && withPower ? `${flow} ${kw}` : flow) || (power ? "Idle" : "Home battery"),
        value: view.word || (power ? kw : `${view.shown}%`),
        indicator: { value: view.shown || 0, bar_fill_c: view.color || COLORS.old },
      };
      send({ event: "setFeedback", context, payload });
    } else {
      const image = "data:image/svg+xml;base64," + Buffer.from(power ? powerSvg(view, frame) : svg(view, frame, withPower)).toString("base64");
      send({ event: "setImage", context, payload: { image, target: 0 } });
    }
  };

  const move = () => {
    const moving = [...shown.values()].some((key) => !key.dial) && Boolean(describe(last).flow);
    if (moving && !motion) {
      motion = setInterval(() => {
        frame = (frame + 1) % FRAMES;
        for (const [context, key] of shown) if (!key.dial) draw(context);
        move(); // stops when the reading gets old
      }, FRAME_MS);
      motion.unref();
    } else if (!moving && motion) {
      clearInterval(motion);
      motion = null;
    }
  };

  const tellPages = () => {
    const { status, percent, time, why } = last || {};
    const payload = { status: status || "loading", percent, flow: describe(last).flow, time, why, signingIn, problem };
    for (const [context, action] of pages) send({ event: "sendToPropertyInspector", action, context, payload });
  };

  const show = (reading) => {
    last = reading;
    for (const context of shown.keys()) draw(context);
    move();
    tellPages();
  };

  const poll = async () => {
    if (running || signingIn || (shown.size === 0 && pages.size === 0)) return;
    running = true;
    let reading;
    try {
      reading = await reader.read();
    } catch (error) {
      reading = { ...last, status: "offline", why: reason(error) };
    } finally {
      running = false;
    }
    if (!signingIn) show(reading);
  };

  const signIn = async () => {
    if (signingIn) return;
    signingIn = true;
    problem = "";
    tellPages();
    let result = null;
    try {
      result = await reader.signIn(openWindow);
      problem = PROBLEMS[result.status] || "";
    } catch (error) {
      const why = reason(error);
      problem = PROBLEMS[why] || `Tesla sign-in did not finish (${why}).`;
    }
    signingIn = false;
    if (result?.status === "ok") show(result);
    else {
      tellPages();
      poll();
    }
  };

  const signOut = async () => {
    if (signingIn) return;
    problem = "";
    try {
      await reader.signOut();
      show({ status: "signin" });
    } catch (error) {
      problem = `Sign-out did not finish (${reason(error)}). Try again.`;
      tellPages();
    }
  };

  ws.on("open", () => send({ event: arg("-registerEvent"), uuid: arg("-pluginUUID") }));
  ws.on("message", (data) => {
    const { event, action, context, payload } = JSON.parse(data);
    if (event === "willAppear") {
      shown.set(context, {
        dial: payload?.controller === "Encoder",
        power: action === POWER,
        withPower: action !== POWER && payload?.settings?.power === true,
      });
      draw(context);
      move();
      poll();
    } else if (event === "didReceiveSettings" && shown.has(context)) {
      const key = shown.get(context);
      key.withPower = !key.power && payload?.settings?.power === true;
      draw(context);
    } else if (event === "willDisappear") {
      shown.delete(context);
      move();
    } else if (event === "keyDown" || event === "dialDown") {
      if (last?.status === "signin") signIn();
      else poll();
    } else if (event === "systemDidWakeUp") {
      poll();
    } else if (event === "propertyInspectorDidDisappear") {
      pages.delete(context);
    } else if (event === "sendToPlugin") {
      pages.set(context, action);
      if (payload?.do === "signin") signIn();
      else if (payload?.do === "cancel") closeWindow();
      else if (payload?.do === "signout") signOut();
      else {
        tellPages();
        poll();
      }
    }
  });
  ws.on("close", () => exit(0));
  ws.on("error", () => exit(1));
  setInterval(poll, POLL_MS).unref(); // the connection keeps the plugin running
}

if (require.main === module) {
  const windows = createWindows(path.join(__dirname, "..", "helper"));
  const dir = path.join(process.env.LOCALAPPDATA, "HomeBatteryCharge");
  const reader = createReader({ dir, tesla: createTesla(), vault: windows });
  setTimeout(() => start(process.argv, { reader, openWindow: windows.openWindow, closeWindow: windows.closeWindow }), START_MS);
}

module.exports = { start };
