// Watch time on phone vs computer: sends this device's minutes and shows everyone's.
// Without a sync code nothing is sent.
(() => {
  "use strict";
  const get = (k, f) => { try { return JSON.parse(localStorage.getItem(k)) ?? f; } catch { return f; } };
  const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  const ua = navigator.userAgent;
  const kind = /iPhone|iPad|iPod|Android|Mobile/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? "phone" : "computer";

  function parseCode(text) {
    try {
      const u = new URL(text.trim());
      const code = u.hash.slice(1);
      return u.protocol === "https:" && code ? { url: u.origin + u.pathname, code } : null;
    } catch { return null; }
  }

  // This device's own seconds per date, from what the player already records.
  function ownDays() {
    const days = {};
    for (let i = 0; i < localStorage.length; i++) {
      const m = localStorage.key(i).match(/^watch:(\d{4}-\d{2}-\d{2})$/);
      if (m) days[m[1]] = Math.round(get(m[0], 0));
    }
    return Object.fromEntries(Object.entries(days).sort().slice(-70));
  }

  let last = 0;
  let status = "";
  async function sync(minGapSeconds) {
    const link = get("sync", null);
    if (!link || Date.now() - last < minGapSeconds * 1000) return;
    last = Date.now();
    try {
      const res = await fetch(link.url, {
        method: "POST", keepalive: true,
        headers: { Authorization: `Bearer ${link.code}`, "Content-Type": "application/json" },
        body: JSON.stringify({ id: link.id, kind, days: ownDays() }),
      });
      if (res.status === 401) throw new Error("That code was not accepted.");
      if (!res.ok) throw new Error();
      set("syncDevices", (await res.json()).devices);
      status = "";
    } catch (e) {
      status = e.message.startsWith("That code") ? e.message : "Couldn't update. Showing the last numbers received.";
    }
    window.dispatchEvent(new Event("feedstats"));
  }

  const fmt = (s) => {
    const m = Math.round(s / 60);
    return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
  };

  function totals(date) {
    const link = get("sync", null); // not connected: just this device
    const devices = { ...(link ? get("syncDevices", {}) : {}), [link ? link.id : "own"]: { kind, days: ownDays() } };
    const t = { phone: 0, computer: 0 };
    for (const d of Object.values(devices)) t[d.kind] += d.days[date] || 0;
    return t;
  }

  function el(tag, props = {}, ...kids) {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids);
    return e;
  }

  let entering = false;
  function render(box, today) {
    if (box.contains(document.activeElement) && document.activeElement.tagName === "INPUT") return; // don't wipe what's being typed
    box.textContent = "";
    box.append(el("h2", { textContent: "Time watched" }));

    if (!get("sync", null)) {
      if (!entering) {
        box.append(el("button", { type: "button", textContent: "Show phone and computer together", onclick: () => { entering = true; render(box, today); box.querySelector("input").focus(); } }));
        return;
      }
      const input = el("input", { type: "text", placeholder: "Paste your sync code", autocomplete: "off", spellcheck: false });
      input.setAttribute("aria-label", "Sync code");
      input.setAttribute("autocapitalize", "off");
      const note = el("p", { textContent: "You only do this once on each device." });
      const form = el("form", { className: "connect" }, input, el("button", { type: "submit", textContent: "Connect" }));
      form.onsubmit = (e) => {
        e.preventDefault();
        const link = parseCode(input.value);
        if (!link) { note.textContent = "That isn't a sync code. It starts with https:// and has a # in it."; return; }
        set("sync", { ...link, id: get("deviceId", null) || newId() });
        entering = false;
        last = 0;
        input.blur();
        render(box, today);
        sync(0);
      };
      box.append(form, note);
      return;
    }

    summary(box, today, today, "Total today");
    if (status) box.append(el("p", { textContent: status }));
    box.append(el("button", { type: "button", className: "link", textContent: "Disconnect this device", onclick: () => { localStorage.removeItem("sync"); localStorage.removeItem("syncDevices"); status = ""; render(box, today); } }));
  }

  // One day's split, then a chart of the 7 days up to today.
  function summary(box, today, day, totalLabel) {
    const now = totals(day);
    const part = (cls, name, s) => el("div", {}, el("dt", {}, ...(cls ? [el("span", { className: `key ${cls}` })] : []), name), el("dd", { textContent: fmt(s) }));
    box.append(el("dl", { className: "split" }, part("phone", "Phone", now.phone), part("computer", "Computer", now.computer), part("", totalLabel, now.phone + now.computer)));

    const [y, m, d] = today.split("-").map(Number);
    const week = [];
    for (let i = 6; i >= 0; i--) {
      const day = new Date(y, m - 1, d - i, 12);
      const p = (n) => String(n).padStart(2, "0");
      week.push({ name: day.toLocaleDateString(undefined, { weekday: "short" }), ...totals(`${day.getFullYear()}-${p(day.getMonth() + 1)}-${p(day.getDate())}`) });
    }
    const max = Math.max(60, ...week.map((w) => w.phone + w.computer));
    const chart = el("div", { className: "week" });
    for (const w of week) {
      const bar = (cls) => { const i = el("i", { className: cls }); i.style.height = `${Math.max(2, Math.round((w[cls] / max) * 84))}px`; return i; };
      const sum = w.phone + w.computer;
      const col = el("div", {}, el("span", { textContent: sum ? fmt(sum) : "" }), el("div", { className: "col" }, ...["computer", "phone"].filter((c) => w[c]).map(bar)), el("span", { textContent: w.name }));
      col.setAttribute("role", "img");
      col.title = `${w.name}: phone ${fmt(w.phone)}, computer ${fmt(w.computer)}`;
      col.setAttribute("aria-label", col.title);
      chart.append(col);
    }
    box.append(chart);
    const week7 = (k) => week.reduce((n, w) => n + w[k], 0);
    box.append(el("p", { textContent: `Last 7 days: ${fmt(week7("phone"))} on phone, ${fmt(week7("computer"))} on computer. Phone counts Feed only. Computer counts Feed and YouTube.` }));
  }

  // The card that pops up twice a day: the first time Feed is opened, and once the day's total reaches 1h 30m.
  const LIMIT = 90 * 60;
  const shownKey = (today) => `statsCard:${today}`;
  const before = (today) => {
    const [y, m, d] = today.split("-").map(Number);
    const x = new Date(y, m - 1, d - 1, 12);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  };
  let card = null; // { box, today, kind }

  function drawCard() {
    const { box, today, kind } = card;
    const limit = kind === "limit";
    box.textContent = "";
    box.append(el("h2", { id: "stats-card-title", textContent: limit ? "You've hit 1h 30m today" : "Your time so far" }));
    summary(box, today, limit ? today : before(today), limit ? "Total today" : "Yesterday");
    if (!get("sync", null)) box.append(el("p", { textContent: "This device only, until you connect the others." }));
    box.append(el("button", { type: "button", className: "go", textContent: "Continue", onclick: () => {
      // Seeing the 1h 30m card covers the first one too.
      set(shownKey(today), { ...get(shownKey(today), {}), first: true, ...(limit ? { limit: true } : {}) });
      card.wrap.remove();
      card = null;
    } }));
  }

  // Returns true if a card is showing.
  function maybeCard(today) {
    if (card) return true;
    const shown = get(shownKey(today), {});
    const t = totals(today);
    const kindDue = t.phone + t.computer >= LIMIT && !shown.limit ? "limit" : !shown.first ? "first" : null;
    if (!kindDue) return false;
    const box = el("div", { className: "stats" });
    const wrap = el("div", { className: "stats-card" }, box);
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.setAttribute("aria-labelledby", "stats-card-title");
    card = { box, wrap, today, kind: kindDue };
    drawCard();
    document.body.append(wrap);
    box.querySelector(".go").focus();
    return true;
  }
  // Fresh numbers from the other device arrived.
  window.addEventListener("feedstats", () => { if (card) { drawCard(); card.box.querySelector(".go").focus(); } });

  // Kept after a disconnect, so reconnecting doesn't count this device twice.
  function newId() {
    const id = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, "0")).join("");
    set("deviceId", id);
    return id;
  }

  window.FeedStats = { sync, render, maybeCard };
})();
