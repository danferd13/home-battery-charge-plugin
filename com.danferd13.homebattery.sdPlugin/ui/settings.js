// The settings page. It only shows what the plugin tells it, and passes on the two buttons.
const $ = (id) => document.getElementById(id);

function render({ status, percent, flow, time, why, signingIn, problem }) {
  const signedIn = status === "ok" || status === "offline";
  let text = "Checking ...";
  if (signingIn) text = "Finish signing in, in the window that opened. If you can't see it, press Cancel and try again.";
  else if (status === "ok") text = `Signed in. Charge ${Math.round(percent)}%${flow ? `, ${flow}` : ""}.`;
  else if (status === "offline")
    text =
      "No answer from Tesla right now" +
      (why ? ` (${why})` : "") +
      ". It will keep trying." +
      (time ? ` Last reading ${new Date(time * 1000).toLocaleString()}.` : "");
  else if (status === "signin") text = "Not signed in.";
  $("state").textContent = text;
  $("problem").textContent = problem || "";
  $("signin").hidden = signedIn || signingIn;
  $("cancel").hidden = !signingIn;
  $("signout").hidden = !signedIn || signingIn;
}

// Called by the Stream Deck app and by HubDeck once the page has loaded.
window.connectElgatoStreamDeckSocket = (port, uuid, registerEvent, info, actionInfo) => {
  const { action, payload } = JSON.parse(actionInfo);
  $("option").hidden = action !== "com.danferd13.homebattery.level";
  $("power").checked = payload?.settings?.power === true;
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  let asking;
  const ask = (what) => ws.send(JSON.stringify({ event: "sendToPlugin", action, context: uuid, payload: { do: what } }));
  ws.onopen = () => {
    ws.send(JSON.stringify({ event: registerEvent, uuid }));
    ask("status");
    // Right after an install this page can open before the plugin has connected, and then nobody
    // hears the first question. So ask until there is an answer.
    asking = setInterval(() => ask("status"), 1000);
  };
  ws.onclose = () => clearInterval(asking);
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.event !== "sendToPropertyInspector") return;
    clearInterval(asking);
    render(message.payload);
  };
  $("power").onchange = () =>
    ws.send(JSON.stringify({ event: "setSettings", action, context: uuid, payload: { power: $("power").checked } }));
  $("signin").onclick = () => ask("signin");
  $("cancel").onclick = () => ask("cancel");
  $("signout").onclick = () => ask("signout");
};
