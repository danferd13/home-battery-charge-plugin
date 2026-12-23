// Turns a reading into what the key or dial shows.
const OLD_SECONDS = 5 * 60; // after this, show the reading as out of date
const COLORS = { high: "#34c759", mid: "#ffb020", low: "#ff453a", old: "#7d838c" };

function describe(reading, now = Date.now() / 1000) {
  const { status, percent, time } = reading || {};
  if (status === "signin") return { word: "Sign in" };
  if (typeof percent !== "number") return { word: status ? "No data" : "..." };
  const shown = Math.round(Math.min(100, Math.max(0, percent)));
  const age = Math.max(0, now - (time || 0));
  const old = age > OLD_SECONDS;
  const color = old ? COLORS.old : shown >= 40 ? COLORS.high : shown >= 15 ? COLORS.mid : COLORS.low;
  const mins = Math.floor(age / 60);
  const ago =
    mins < 60 ? `${mins} min ago` : mins < 2880 ? `${Math.floor(mins / 60)} h ago` : `${Math.floor(mins / 1440)} days ago`;
  return { shown, color, note: old ? ago : "" };
}

function svg({ word, shown, color, note }) {
  const text = (y, size, fill, s) =>
    `<text x="72" y="${y}" font-family="Segoe UI, Arial, sans-serif" font-weight="700" font-size="${size}" fill="${fill}" text-anchor="middle">${s}</text>`;
  const width = word ? 0 : Math.round((shown / 100) * 92);
  const body = word
    ? text(112, 24, "#ffffff", word)
    : text(note ? 106 : 116, note ? 36 : 42, note ? "#b5bac2" : "#ffffff", `${shown}%`) +
      (note ? text(131, 18, "#b5bac2", note) : "");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">` +
    `<rect width="144" height="144" fill="#14171c"/>` +
    `<rect x="18" y="20" width="102" height="44" rx="9" fill="none" stroke="#e8eaed" stroke-width="4"/>` +
    `<rect x="123" y="33" width="7" height="18" rx="3" fill="#e8eaed"/>` +
    (width ? `<rect x="23" y="25" width="${width}" height="34" rx="5" fill="${color}"/>` : "") +
    body +
    `</svg>`
  );
}

module.exports = { describe, svg, COLORS };
