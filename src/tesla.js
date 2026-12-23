// The Tesla requests: sign-in, renewal, and two that read data. Nothing here can change a setting.
// This is the unofficial "Owner API" that community projects use, not Tesla's developer programme.
const crypto = require("node:crypto");
const http2 = require("node:http2");

const CLIENT_ID = "ownerapi";
const REDIRECT = "tesla://auth/callback";
const TIMEOUT_MS = 20_000;
// Tesla answers these requests over HTTP/2. On Windows the community libraries found that tokens
// fetched over TLS 1.3 are refused later: https://github.com/jasonacox/pypowerwall/issues/350
const TLS = { minVersion: "TLSv1.2", maxVersion: "TLSv1.2" };

class SignInNeeded extends Error {}
class HttpError extends Error {
  constructor(status) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

function request(origin, method, path, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const session = http2.connect(origin, TLS);
    const timer = setTimeout(() => done(new Error("timeout")), TIMEOUT_MS);
    function done(error, value) {
      clearTimeout(timer);
      session.destroy();
      if (error) reject(error);
      else resolve(value);
    }
    session.on("error", done);
    const stream = session.request({
      ":method": method,
      ":path": path,
      ":authority": new URL(origin).host, // Node adds ":443", which Tesla answers with 404
      accept: "application/json",
      "user-agent": "home-battery-charge",
      ...headers,
    });
    let status = 0;
    let text = "";
    stream.setEncoding("utf8");
    stream.on("response", (h) => (status = h[":status"]));
    stream.on("data", (chunk) => (text += chunk));
    stream.on("error", done);
    stream.on("end", () => {
      if (!status) return done(new Error("no answer"));
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {}
      done(null, { status, json });
    });
    stream.end(body);
  });
}

function createTesla({ auth = "https://auth.tesla.com", api = "https://owner-api.teslamotors.com" } = {}) {
  function newSignIn() {
    const verifier = crypto.randomBytes(32).toString("base64url");
    const state = crypto.randomBytes(16).toString("base64url");
    const query = new URLSearchParams({
      client_id: CLIENT_ID,
      code_challenge: crypto.createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      redirect_uri: REDIRECT,
      response_type: "code",
      scope: "openid email offline_access",
      state,
    });
    return { url: `${auth}/oauth2/v3/authorize?${query}`, verifier, state };
  }

  /** The one-time code in the address Tesla sends the window to when sign-in is done. */
  function codeFrom(address, state) {
    const url = new URL(address);
    if (!address.startsWith(REDIRECT) || url.searchParams.get("state") !== state) throw new Error("unexpected answer");
    const code = url.searchParams.get("code");
    if (!code) throw new Error("sign-in refused");
    return code;
  }

  function token({ status, json }, before) {
    if (status !== 200) {
      if (["invalid_grant", "login_required", "invalid_token"].includes(json?.error)) throw new SignInNeeded("signed out");
      throw new HttpError(status);
    }
    if (!json?.access_token) throw new Error("no token in the answer");
    const refresh = json.refresh_token || before;
    if (!refresh) throw new Error("no renewal token in the answer");
    return { access: json.access_token, refresh, expires: Date.now() / 1000 + (Number(json.expires_in) || 28800) };
  }

  async function exchange(code, verifier) {
    const body = JSON.stringify({
      grant_type: "authorization_code",
      client_id: CLIENT_ID,
      code,
      code_verifier: verifier,
      redirect_uri: REDIRECT,
    });
    return token(await request(auth, "POST", "/oauth2/v3/token", { headers: { "content-type": "application/json" }, body }));
  }

  async function renew(refresh) {
    const body = new URLSearchParams({ grant_type: "refresh_token", client_id: CLIENT_ID, refresh_token: refresh }).toString();
    const headers = { "content-type": "application/x-www-form-urlencoded" };
    return token(await request(auth, "POST", "/oauth2/v3/token", { headers, body }), refresh);
  }

  async function get(path, access) {
    const { status, json } = await request(api, "GET", path, { headers: { authorization: `Bearer ${access}` } });
    if (status !== 200) throw new HttpError(status);
    return json?.response;
  }

  /** The id of the first home battery on the account, or null. */
  async function findSite(access) {
    const products = (await get("/api/1/products", access)) || [];
    return products.find((p) => p.resource_type === "battery" && p.energy_site_id)?.energy_site_id ?? null;
  }

  /** percent: 0 to 100, as the Tesla app shows it. watts: above 0 while the battery discharges, below 0 while it charges. */
  async function charge(site, access) {
    const live = await get(`/api/1/energy_sites/${encodeURIComponent(site)}/live_status`, access);
    const percent = live?.percentage_charged;
    if (typeof percent !== "number" || !Number.isFinite(percent)) throw new Error("no charge level in the answer");
    const watts = Number.isFinite(live.battery_power) ? Math.round(live.battery_power) : null;
    return { percent: Math.round(percent * 10) / 10, watts };
  }

  return { newSignIn, codeFrom, exchange, renew, findSite, charge };
}

module.exports = { createTesla, SignInNeeded, HttpError };
