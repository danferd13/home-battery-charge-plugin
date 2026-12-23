// Keeps the sign-in and the latest reading in one folder, shared by every app that runs the plugin.
const fs = require("node:fs");
const path = require("node:path");
const { SignInNeeded, HttpError } = require("./tesla");

const FRESH = 50; // seconds; two apps can both ask, Tesla is asked once
const RENEW_BEFORE = 15 * 60; // renew the sign-in this long before it runs out
const MAX_WAIT = 15 * 60; // longest pause between tries after errors
const LOCK_STALE_MS = 3 * 60_000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The kind of error only: full messages can hold private ids. */
function reason(error) {
  if (error instanceof HttpError) return error.message;
  return error.code || error.message.slice(0, 80);
}

function createReader({ dir, tesla, vault }) {
  const files = { signin: path.join(dir, "signin.dat"), reading: path.join(dir, "reading.json"), lock: path.join(dir, "lock") };
  let opened = null; // { bytes, signin }: Windows is asked to decrypt only when the file changes

  /** Replace a file in one step, so a crash never leaves half a file. */
  async function write(file, data) {
    fs.mkdirSync(dir, { recursive: true });
    const temp = `${file}.${process.pid}.new`;
    fs.writeFileSync(temp, data);
    for (let attempt = 0; ; attempt++) {
      try {
        return fs.renameSync(temp, file);
      } catch (error) {
        // Windows refuses while another program reads the file
        if (attempt === 9) {
          fs.rmSync(temp, { force: true });
          throw error;
        }
        await sleep(100);
      }
    }
  }

  function lastReading() {
    try {
      return JSON.parse(fs.readFileSync(files.reading, "utf8")) || {};
    } catch {
      return {};
    }
  }

  /** Only one process may talk to Tesla: a renewal replaces the saved sign-in. */
  async function oneAtATime(work, wait = 45_000) {
    fs.mkdirSync(dir, { recursive: true });
    const mine = `${process.pid}-${Math.random()}`;
    const deadline = Date.now() + wait;
    for (;;) {
      try {
        fs.writeFileSync(files.lock, mine, { flag: "wx" });
        break;
      } catch (error) {
        if (!["EEXIST", "EPERM", "EACCES", "EBUSY"].includes(error.code)) throw error;
        try {
          if (Date.now() - fs.statSync(files.lock).mtimeMs > LOCK_STALE_MS) fs.rmSync(files.lock, { force: true });
        } catch {}
        if (Date.now() > deadline) throw new Error("another reading is still running");
        await sleep(200);
      }
    }
    try {
      return await work();
    } finally {
      try {
        if (fs.readFileSync(files.lock, "utf8") === mine) fs.rmSync(files.lock, { force: true });
      } catch {}
    }
  }

  async function loadSignIn() {
    let bytes;
    try {
      bytes = fs.readFileSync(files.signin);
    } catch (error) {
      opened = null;
      if (error.code === "ENOENT") return null;
      throw error;
    }
    if (!opened || !opened.bytes.equals(bytes)) {
      const text = await vault.unprotect(bytes);
      if (text === null) return null; // made by another Windows user or PC
      opened = { bytes, signin: JSON.parse(text) };
    }
    return opened.signin;
  }

  async function saveSignIn(signin) {
    const bytes = await vault.protect(JSON.stringify(signin));
    await write(files.signin, bytes);
    opened = { bytes, signin };
  }

  async function fetchCharge(signin) {
    const renew = async () => {
      signin = { ...signin, token: await tesla.renew(signin.token.refresh) };
      await saveSignIn(signin); // at once, or the old sign-in may stop working
    };
    let renewed = false;
    if (signin.token.expires < Date.now() / 1000 + RENEW_BEFORE) {
      await renew();
      renewed = true;
    }
    try {
      return await tesla.charge(signin.site, signin.token.access);
    } catch (error) {
      if (error.status !== 401) throw error;
      if (renewed) throw new SignInNeeded("signed out");
    }
    await renew();
    try {
      return await tesla.charge(signin.site, signin.token.access);
    } catch (error) {
      throw error.status === 401 ? new SignInNeeded("signed out") : error;
    }
  }

  const waiting = (last, now) => last.next > now && last.next - now <= MAX_WAIT;

  /** { status: "ok" | "offline" | "signin", percent, watts, time, why } */
  async function read(now = Date.now() / 1000) {
    let last = lastReading();
    if (waiting(last, now)) return last;
    return oneAtATime(async () => {
      last = lastReading(); // the other app may have just asked
      if (waiting(last, now)) return last;
      let result;
      try {
        const signin = await loadSignIn();
        if (!signin) return { status: "signin" };
        const charge = await fetchCharge(signin);
        result = { status: "ok", ...charge, time: Math.floor(now), fails: 0, next: now + FRESH };
      } catch (error) {
        const fails = (last.fails || 0) + 1;
        result = {
          status: error instanceof SignInNeeded ? "signin" : "offline",
          percent: last.percent,
          watts: last.watts,
          time: last.time,
          fails,
          next: now + Math.min(FRESH * 2 ** (fails - 1), MAX_WAIT),
          why: reason(error),
        };
      }
      await write(files.reading, JSON.stringify(result));
      return result;
    });
  }

  /** openWindow(url) resolves to the address Tesla ends on, or null when the window was closed. */
  async function signIn(openWindow) {
    const attempt = tesla.newSignIn();
    const address = await openWindow(attempt.url);
    if (!address) return { status: "cancelled" };
    const code = tesla.codeFrom(address, attempt.state);
    return oneAtATime(async () => {
      let token = await tesla.exchange(code, attempt.verifier);
      const site = await tesla.findSite(token.access);
      if (site === null) return { status: "nobattery" };
      // Renew once now, so a renewal Tesla refuses shows here and not hours later.
      token = await tesla.renew(token.refresh);
      const charge = await tesla.charge(site, token.access);
      await saveSignIn({ token, site });
      const now = Date.now() / 1000;
      const result = { status: "ok", ...charge, time: Math.floor(now), fails: 0, next: now + FRESH };
      await write(files.reading, JSON.stringify(result));
      return result;
    });
  }

  async function signOut() {
    await oneAtATime(async () => {
      opened = null;
      for (const name of fs.readdirSync(dir)) {
        if (name !== "lock") fs.rmSync(path.join(dir, name), { recursive: true, force: true, maxRetries: 5 });
      }
    });
  }

  return { read, signIn, signOut };
}

module.exports = { createReader, reason };
