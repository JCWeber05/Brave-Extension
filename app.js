// =====================================================================
// Home Tab — new tab page for Brave
// Runs as an extension (chrome.* APIs) or as a plain page for preview.
// =====================================================================

const ext = typeof chrome !== "undefined" && !!chrome.storage;
const $ = (id) => document.getElementById(id);

// ---------- Storage (sync for settings, local for caches) ----------
function makeStore(area) {
  const key = "hometab_" + area;
  return {
    async get(defaults) {
      if (ext) return chrome.storage[area].get(defaults);
      try { return { ...defaults, ...JSON.parse(localStorage.getItem(key) || "{}") }; }
      catch { return { ...defaults }; }
    },
    async set(obj) {
      if (ext) return chrome.storage[area].set(obj);
      try { localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) || "{}"), ...obj })); } catch {}
    }
  };
}
const sync = makeStore("sync");
const local = makeStore("local");

// Uploaded backgrounds can be big videos, so they live in IndexedDB.
const fileDB = {
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open("hometab", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("files");
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  },
  async put(blob) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const tx = db.transaction("files", "readwrite");
      tx.objectStore("files").put(blob, "background");
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
  },
  async get() {
    const db = await this.open();
    return new Promise((res) => {
      const r = db.transaction("files").objectStore("files").get("background");
      r.onsuccess = () => res(r.result || null);
      r.onerror = () => res(null);
    });
  }
};

// ---------- Defaults ----------
const THEMES = {
  aurora:   ["#7c3aed", "#06b6d4"],
  midnight: ["#1e3a8a", "#0ea5e9"],
  ember:    ["#dc2626", "#f59e0b"],
  forest:   ["#15803d", "#84cc16"],
  mono:     ["#52525b", "#a1a1aa"]
};

const SOURCES = {
  hn:       { label: "Hacker News",     tag: "HN",    color: "#ff6600" },
  ars:      { label: "Ars Technica",    tag: "ARS",   color: "#ff4e00", rss: "https://feeds.arstechnica.com/arstechnica/index" },
  verge:    { label: "The Verge",       tag: "VERGE", color: "#5200ff", rss: "https://www.theverge.com/rss/index.xml" },
  bleeping: { label: "BleepingComputer",tag: "BLEEP", color: "#1d9bf0", rss: "https://www.bleepingcomputer.com/feed/" },
  thn:      { label: "The Hacker News", tag: "THN",   color: "#e11d48", rss: "https://feeds.feedburner.com/TheHackersNews" }
};

const DEFAULTS = {
  name: "",
  theme: "aurora",
  h24: false,
  funGreetings: true,
  bgMode: "theme",       // theme | color | url | upload
  bgColor: "#1a1a2e",
  bgUrl: "",
  bgDim: 25,
  bgBlur: 0,
  sources: { hn: true, ars: true, verge: true, bleeping: true, thn: true },
  tickerOn: true,
  widgetsOn: true,
  city: "",
  celsius: false,
  servers: [],           // [{ name, url }]
  serversOn: true,
  links: [
    { name: "GitHub", url: "https://github.com" },
    { name: "Proton Mail", url: "https://mail.proton.me" },
    { name: "YouTube", url: "https://youtube.com" },
    { name: "Reddit", url: "https://reddit.com" },
    { name: "TryHackMe", url: "https://tryhackme.com" },
    { name: "Hack The Box", url: "https://hackthebox.com" }
  ]
};

let S = { ...DEFAULTS };
const save = (obj) => { Object.assign(S, obj); return sync.set(obj); };

// =====================================================================
// Clock, greeting, "Today" card
// =====================================================================
function tick() {
  const now = new Date();
  $("clock").textContent = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: !S.h24 })
    .replace(/\s?[AP]M$/i, "");
  $("date").textContent = now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
  const h = now.getHours();
  if (!S.funGreetings) {
    const part = h < 5 ? "Up late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
    $("greeting").textContent = S.name ? `${part}, ${S.name}` : part;
  } else if (!currentGreeting) {
    shuffleGreeting();
  }

  // Day progress
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const pct = Math.floor(((now - start) / 864e5) * 100);
  $("dayPct").textContent = pct + "%";
  $("dayArc").style.strokeDasharray = `${pct} 100`;

  const yearStart = new Date(now.getFullYear(), 0, 1);
  const dayOfYear = Math.floor((now - yearStart) / 864e5) + 1;
  const daysInYear = new Date(now.getFullYear(), 1, 29).getMonth() === 1 ? 366 : 365;
  const week = isoWeek(now);
  $("dayInfo").textContent = `Day ${dayOfYear} of ${daysInYear} · Week ${week} · ${daysInYear - dayOfYear} days left in ${now.getFullYear()}`;
}

// ---------- Random greetings ----------
// {name} is replaced with your name (or "friend" if none is set).
const GREETINGS = {
  any: [
    "Hello there, {name}",
    "Welcome back, {name}. The internet missed you",
    "Ah, {name}. We've been expecting you",
    "Have you tried turning it off and on again, {name}?",
    "{name} has entered the chat",
    "Access granted. Welcome, {name}",
    "sudo make me a sandwich, {name}",
    "There's no place like 127.0.0.1, {name}",
    "Hey {name}, your tabs called. They want a break",
    "It's not a bug, {name}, it's a feature",
    "Nice to see you, {name}. Stay hydrated",
    "Another tab? Bold move, {name}",
    "Ping {name}… 64 bytes received. You're alive",
    "Loading motivation… 42% complete",
    "{name}, your firewall says hi",
    "Remember to commit your changes, {name}",
    "Hi {name}. No cookies here, just vibes",
    "Zero-day? More like zero-worries, {name}",
    "Ready when you are, {name}",
    "May your packets never drop, {name}",
    "Today's forecast: 100% chance of {name}",
    "Your password is strong. Your coffee should be too",
    "Status: {name} is online and looking sharp",
    "Welcome back, Agent {name}",
    "Somewhere, a server is running just for you, {name}",
    "Hydrate. Lift. Patch your systems. In that order",
    "Roger that, {name}. Proceed to objective",
    "Hooah, {name}",
    "Error 404: Bad mood not found",
    "Keep calm and check the logs, {name}"
  ],
  morning: [
    "Rise and grind, {name}",
    "Good morning, {name}. Coffee first, then the world",
    "Morning, {name}. PT doesn't do itself",
    "The early bird gets the root shell, {name}",
    "Booting up {name}.exe…",
    "Morning, {name}. Today's a fresh git branch"
  ],
  afternoon: [
    "Good afternoon, {name}. Halfway there",
    "Post-lunch slump detected. Deploying motivation, {name}",
    "Afternoon, {name}. Keep the uptime going",
    "Still grinding, {name}? Respect"
  ],
  evening: [
    "Good evening, {name}. Time to close some tabs",
    "Evening, {name}. Did you push your commits?",
    "Sun's down, terminals up, {name}",
    "Evening, {name}. The homelab never sleeps"
  ],
  night: [
    "It's late, {name}. The bugs come out at night",
    "Go to sleep, {name}. The servers will still be here",
    "Night shift activated, {name}",
    "Insomnia mode: enabled, {name}",
    "Up late hacking, {name}?"
  ]
};

let currentGreeting = "";
function shuffleGreeting() {
  const h = new Date().getHours();
  const slot = h < 5 ? "night" : h < 12 ? "morning" : h < 17 ? "afternoon" : h < 22 ? "evening" : "night";
  // Mix time-of-day lines in with the general ones.
  const pool = [...GREETINGS.any, ...GREETINGS[slot], ...GREETINGS[slot]];
  let next;
  do { next = pool[Math.floor(Math.random() * pool.length)]; } while (next === currentGreeting && pool.length > 1);
  currentGreeting = next;
  $("greeting").textContent = next.replace(/\{name\}/g, S.name || "friend");
}

function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  return Math.ceil(((t - new Date(Date.UTC(t.getUTCFullYear(), 0, 1))) / 864e5 + 1) / 7);
}

function updateNet() {
  const c = navigator.connection;
  let txt = navigator.onLine ? "● Online" : "○ Offline";
  if (c && c.effectiveType) txt += ` · ${c.effectiveType.toUpperCase()}${c.downlink ? ` · ~${c.downlink} Mbps` : ""}`;
  $("netInfo").textContent = txt;
}

// =====================================================================
// Quick links
// =====================================================================
function faviconUrl(url) {
  if (!ext || !chrome.runtime?.id) return null;
  return `chrome-extension://${chrome.runtime.id}/_favicon/?pageUrl=${encodeURIComponent(url)}&size=64`;
}

function renderLinks() {
  const wrap = $("links");
  wrap.innerHTML = "";
  S.links.forEach((link, i) => {
    const a = document.createElement("a");
    a.className = "tile";
    a.href = link.url;

    const letter = document.createElement("div");
    letter.className = "letter";
    letter.textContent = (link.name || "?").charAt(0).toUpperCase();

    const fav = faviconUrl(link.url);
    if (fav) {
      const img = document.createElement("img");
      img.src = fav; img.alt = "";
      img.onerror = () => img.replaceWith(letter);
      a.append(img);
    } else a.append(letter);

    const label = document.createElement("span");
    label.className = "name";
    label.textContent = link.name;
    a.append(label);

    a.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      if (window.confirm(`Remove "${link.name}" from quick links?`)) {
        S.links.splice(i, 1);
        save({ links: S.links });
        renderLinks();
      }
    });
    wrap.append(a);
  });
}

// =====================================================================
// Background
// =====================================================================
let currentObjectUrl = null;

async function applyBackground() {
  document.body.dataset.theme = S.theme;
  const custom = $("bgCustom");
  const themeLayer = $("bgTheme");
  custom.innerHTML = "";
  custom.style.backgroundImage = "";
  custom.style.backgroundColor = "";
  if (currentObjectUrl) { URL.revokeObjectURL(currentObjectUrl); currentObjectUrl = null; }

  themeLayer.style.display = S.bgMode === "theme" ? "" : "none";

  if (S.bgMode === "color") {
    custom.style.backgroundColor = S.bgColor;
  } else if (S.bgMode === "url" && S.bgUrl) {
    setMedia(custom, S.bgUrl, /\.(mp4|webm|mov)(\?|$)/i.test(S.bgUrl));
  } else if (S.bgMode === "upload") {
    const blob = await fileDB.get().catch(() => null);
    if (blob) {
      currentObjectUrl = URL.createObjectURL(blob);
      setMedia(custom, currentObjectUrl, blob.type.startsWith("video/"));
      $("bgFileName").textContent = blob.name ? `Current: ${blob.name}` : "Custom file set";
    }
  }

  custom.style.filter = S.bgBlur ? `blur(${S.bgBlur}px)` : "";
  $("bgDim").style.opacity = S.bgMode === "theme" ? 0 : S.bgDim / 100;

  document.querySelectorAll("#bgMode button").forEach((b) => b.classList.toggle("active", b.dataset.mode === S.bgMode));
  document.querySelectorAll(".bg-opt").forEach((o) => o.classList.toggle("show", o.dataset.for === S.bgMode));
  document.querySelectorAll(".swatch").forEach((s) => s.classList.toggle("active", s.dataset.theme === S.theme));
}

function setMedia(el, src, isVideo) {
  if (isVideo) {
    const v = document.createElement("video");
    Object.assign(v, { src, autoplay: true, muted: true, loop: true, playsInline: true });
    el.append(v);
  } else {
    el.style.backgroundImage = `url("${src.replace(/"/g, "%22")}")`;
  }
}

// =====================================================================
// News ticker
// =====================================================================
const NEWS_TTL = 15 * 60 * 1000; // refresh every 15 minutes

async function fetchHN() {
  const ids = await (await fetch("https://hacker-news.firebaseio.com/v0/topstories.json")).json();
  const items = await Promise.all(ids.slice(0, 12).map((id) =>
    fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`).then((r) => r.json()).catch(() => null)));
  return items.filter(Boolean).map((it) => ({
    title: it.title,
    url: it.url || `https://news.ycombinator.com/item?id=${it.id}`,
    time: it.time * 1000,
    src: "hn"
  }));
}

async function fetchRSS(key) {
  const text = await (await fetch(SOURCES[key].rss)).text();
  const xml = new DOMParser().parseFromString(text, "text/xml");
  return [...xml.querySelectorAll("item, entry")].slice(0, 12).map((n) => {
    const linkEl = n.querySelector("link");
    const link = linkEl ? (linkEl.getAttribute("href") || linkEl.textContent) : "#";
    const date = n.querySelector("pubDate, published, updated")?.textContent;
    return {
      title: (n.querySelector("title")?.textContent || "").trim(),
      url: link.trim(),
      time: date ? Date.parse(date) : Date.now(),
      src: key
    };
  }).filter((i) => i.title);
}

async function loadNews(force = false) {
  const cache = await local.get({ news: [], newsAt: 0, newsKey: "" });
  const key = Object.keys(S.sources).filter((k) => S.sources[k]).join(",");
  if (!force && cache.news.length && cache.newsKey === key && Date.now() - cache.newsAt < NEWS_TTL) {
    renderTicker(cache.news);
    return;
  }
  if (cache.news.length && cache.newsKey === key) renderTicker(cache.news); // show stale while refreshing

  const jobs = Object.keys(SOURCES).filter((k) => S.sources[k])
    .map((k) => (k === "hn" ? fetchHN() : fetchRSS(k)).catch(() => []));
  const results = await Promise.all(jobs);

  // Interleave sources so one feed doesn't dominate, newest first within each.
  const lists = results.map((r) => r.sort((a, b) => b.time - a.time).slice(0, 8));
  const merged = [];
  for (let i = 0; i < 8; i++) lists.forEach((l) => l[i] && merged.push(l[i]));

  if (merged.length) {
    await local.set({ news: merged, newsAt: Date.now(), newsKey: key });
    renderTicker(merged);
  } else if (!cache.news.length) {
    renderTicker([], ext ? "Couldn't reach news sources — check your connection." : "Headlines load once this is installed in Brave.");
  }
}

function ago(t) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 60) return `${Math.max(m, 1)}m`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h}h` : `${Math.round(h / 24)}d`;
}

function renderTicker(items, emptyMsg) {
  const track = $("tickerTrack");
  track.innerHTML = "";
  if (!items.length) {
    const s = document.createElement("span");
    s.className = "ticker-item muted";
    s.textContent = emptyMsg || "No headlines";
    track.append(s);
    track.style.animation = "none";
    return;
  }
  const build = () => items.map((it) => {
    const a = document.createElement("a");
    a.className = "ticker-item";
    a.href = it.url;
    const tag = document.createElement("span");
    tag.className = "src";
    tag.textContent = SOURCES[it.src].tag;
    tag.style.background = SOURCES[it.src].color;
    const title = document.createElement("span");
    title.textContent = it.title;
    const when = document.createElement("span");
    when.className = "ago";
    when.textContent = ago(it.time);
    a.append(tag, title, when);
    return a;
  });
  // Two copies back-to-back make the scroll loop seamless.
  track.append(...build(), ...build());
  track.style.animation = "";
  requestAnimationFrame(() => {
    const px = track.scrollWidth / 2;
    track.style.setProperty("--dur", `${Math.max(px / 70, 30)}s`); // ~70 px/sec
  });
}

// =====================================================================
// Weather (Open-Meteo, no API key, no tracking)
// =====================================================================
const WX = {
  0: ["☀️", "Clear"], 1: ["🌤️", "Mostly clear"], 2: ["⛅", "Partly cloudy"], 3: ["☁️", "Overcast"],
  45: ["🌫️", "Fog"], 48: ["🌫️", "Freezing fog"],
  51: ["🌦️", "Light drizzle"], 53: ["🌦️", "Drizzle"], 55: ["🌧️", "Heavy drizzle"],
  56: ["🌧️", "Freezing drizzle"], 57: ["🌧️", "Freezing drizzle"],
  61: ["🌧️", "Light rain"], 63: ["🌧️", "Rain"], 65: ["🌧️", "Heavy rain"],
  66: ["🌧️", "Freezing rain"], 67: ["🌧️", "Freezing rain"],
  71: ["🌨️", "Light snow"], 73: ["🌨️", "Snow"], 75: ["❄️", "Heavy snow"], 77: ["🌨️", "Snow grains"],
  80: ["🌦️", "Showers"], 81: ["🌧️", "Showers"], 82: ["⛈️", "Violent showers"],
  85: ["🌨️", "Snow showers"], 86: ["❄️", "Snow showers"],
  95: ["⛈️", "Thunderstorm"], 96: ["⛈️", "Thunderstorm, hail"], 99: ["⛈️", "Thunderstorm, hail"]
};

async function loadWeather(force = false) {
  if (!S.city) { $("wxDesc").textContent = "Set your city in settings ⚙"; return; }
  const cache = await local.get({ wx: null, wxAt: 0, wxKey: "" });
  const key = `${S.city}|${S.celsius}`;
  if (!force && cache.wx && cache.wxKey === key && Date.now() - cache.wxAt < 20 * 60 * 1000) {
    return renderWeather(cache.wx);
  }
  try {
    const geo = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(S.city)}`)).json();
    const place = geo.results?.[0];
    if (!place) throw new Error("City not found");
    const u = S.celsius ? "celsius" : "fahrenheit";
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
      `&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m` +
      `&daily=temperature_2m_max,temperature_2m_min&temperature_unit=${u}&wind_speed_unit=${S.celsius ? "kmh" : "mph"}&timezone=auto&forecast_days=1`;
    const d = await (await fetch(url)).json();
    const wx = {
      place: `${place.name}${place.admin1 ? ", " + place.admin1 : ""}`,
      temp: Math.round(d.current.temperature_2m),
      feels: Math.round(d.current.apparent_temperature),
      code: d.current.weather_code,
      hum: d.current.relative_humidity_2m,
      wind: Math.round(d.current.wind_speed_10m),
      hi: Math.round(d.daily.temperature_2m_max[0]),
      lo: Math.round(d.daily.temperature_2m_min[0]),
      windUnit: S.celsius ? "km/h" : "mph"
    };
    await local.set({ wx, wxAt: Date.now(), wxKey: key });
    renderWeather(wx);
  } catch (e) {
    if (cache.wx) return renderWeather(cache.wx);
    $("wxDesc").textContent = ext ? `Weather unavailable (${e.message})` : "Weather loads once installed in Brave.";
  }
}

function renderWeather(w) {
  const [icon, desc] = WX[w.code] || ["🌡️", "—"];
  $("wxIcon").textContent = icon;
  $("wxTemp").textContent = `${w.temp}°`;
  $("wxDesc").textContent = `${desc} · feels like ${w.feels}°`;
  $("wxPlace").textContent = "· " + w.place;
  $("wxHL").textContent = `${w.hi}° / ${w.lo}°`;
  $("wxWind").textContent = `${w.wind} ${w.windUnit}`;
  $("wxHum").textContent = `${w.hum}%`;
}

// =====================================================================
// System stats (CPU, RAM, battery)
// =====================================================================
let prevCpu = null;

function setMeter(bar, val, pct, text) {
  $(bar).style.width = `${Math.min(100, Math.max(0, pct))}%`;
  $(val).textContent = text;
}

async function updateSystem() {
  if (ext && chrome.system?.cpu) {
    try {
      const info = await chrome.system.cpu.getInfo();
      const tot = info.processors.reduce((a, p) => ({ used: a.used + p.usage.total - p.usage.idle, total: a.total + p.usage.total }), { used: 0, total: 0 });
      if (prevCpu) {
        const pct = ((tot.used - prevCpu.used) / (tot.total - prevCpu.total)) * 100 || 0;
        setMeter("cpuBar", "cpuVal", pct, `${Math.round(pct)}%`);
      }
      prevCpu = tot;
      $("sysInfo").textContent = `${info.modelName.replace(/\s+/g, " ").trim()} · ${info.numOfProcessors} threads`;
    } catch {}
  }
  if (ext && chrome.system?.memory) {
    try {
      const m = await chrome.system.memory.getInfo();
      const used = m.capacity - m.availableCapacity;
      setMeter("ramBar", "ramVal", (used / m.capacity) * 100, `${(used / 1073741824).toFixed(1)}G`);
    } catch {}
  }
  if (!ext) $("sysInfo").textContent = "CPU and RAM show once installed in Brave.";
}

async function initBattery() {
  if (!navigator.getBattery) { $("batVal").textContent = "n/a"; return; }
  try {
    const b = await navigator.getBattery();
    const draw = () => setMeter("batBar", "batVal", b.level * 100, `${Math.round(b.level * 100)}%${b.charging ? "⚡" : ""}`);
    draw();
    b.addEventListener("levelchange", draw);
    b.addEventListener("chargingchange", draw);
  } catch { $("batVal").textContent = "n/a"; }
}

// =====================================================================
// Server status (homelab uptime checks)
// =====================================================================
const SRV_INTERVAL = 60 * 1000;
const SRV_TIMEOUT = 5000;
let srvLive = {}; // url -> { up, ms, checking }

function normalizeUrl(raw) {
  let url = raw.trim();
  if (!/^https?:\/\//i.test(url)) {
    // Guess the scheme: well-known HTTPS ports (Proxmox 8006, 443, 8443, 9443) get https.
    const port = (url.match(/:(\d+)/) || [])[1];
    url = (["8006", "443", "8443", "9443"].includes(port) ? "https://" : "http://") + url;
  }
  return new URL(url).href;
}

// Private IPs and .local names are "local network" targets. Telling the browser up front
// lets Chromium's Local Network Access rules allow the request instead of blocking it.
function isLocalHost(host) {
  return /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(host) ||
         /\.(local|lan|home\.arpa|internal)$/i.test(host) || host === "localhost";
}

async function probe(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), SRV_TIMEOUT);
  const t0 = performance.now();
  const opts = { mode: "no-cors", cache: "no-store", signal: ctrl.signal };
  const host = new URL(url).hostname;
  if (isLocalHost(host)) opts.targetAddressSpace = host.startsWith("127.") || host === "localhost" ? "loopback" : "local";
  try {
    // no-cors: any HTTP response (even 401/404) means the box is up.
    await fetch(url, opts);
    return { up: true, ms: Math.round(performance.now() - t0) };
  } catch (err) {
    const timedOut = ctrl.signal.aborted;
    console.warn(`[Home Tab] ${url} failed:`, timedOut ? "timed out" : err);
    return { up: false, ms: null, reason: timedOut ? "timed out" : "refused / blocked" };
  } finally {
    clearTimeout(timer);
  }
}

async function checkServer(srv) {
  let r = await probe(srv.url);
  if (r.up) return r;
  // Wrong scheme is the most common mistake (e.g. http:// to Proxmox), so try the other one.
  const alt = srv.url.startsWith("https://") ? srv.url.replace(/^https:/, "http:") : srv.url.replace(/^http:/, "https:");
  const r2 = await probe(alt);
  if (r2.up) {
    srvLive[alt] = r2;
    srv.url = alt;
    save({ servers: S.servers });
    return r2;
  }
  // https that fails fast (not a timeout) on a reachable network is usually an untrusted certificate.
  if (srv.url.startsWith("https://") && r.reason !== "timed out") r.reason = "cert not trusted?";
  return r;
}

async function checkAllServers() {
  if (!S.servers.length || !S.serversOn) return;
  const { srvSince = {} } = await local.get({ srvSince: {} });
  await Promise.all(S.servers.map(async (srv) => {
    const r = await checkServer(srv);
    const prev = srvSince[srv.url];
    if (!prev || prev.up !== r.up) srvSince[srv.url] = { up: r.up, since: Date.now() };
    srvLive[srv.url] = r;
  }));
  await local.set({ srvSince });
  renderServers(srvSince);
}

function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h}h ${m % 60}m` : `${Math.floor(h / 24)}d ${h % 24}h`;
}

function renderServers(since = {}) {
  const wrap = $("servers");
  wrap.innerHTML = "";
  if (!S.servers.length) {
    const p = document.createElement("p");
    p.className = "srv-empty";
    p.textContent = "No servers yet. Add your Proxmox, AdGuard, NAS… in settings ⚙";
    wrap.append(p);
    $("srvSummary").textContent = "";
    return;
  }
  let upCount = 0;
  S.servers.forEach((srv, i) => {
    const live = srvLive[srv.url];
    const a = document.createElement("a");
    a.href = srv.url;
    a.className = "srv " + (live ? (live.up ? "up" : "down") : "");
    if (live?.up) upCount++;

    const dot = document.createElement("span"); dot.className = "dot";
    const n = document.createElement("span"); n.className = "n"; n.textContent = srv.name;
    const m = document.createElement("span"); m.className = "m"; m.textContent = new URL(srv.url).host;
    const st = document.createElement("span"); st.className = "s";
    const s = since[srv.url];
    if (!live) st.textContent = "checking…";
    else if (live.up) st.textContent = `${live.ms} ms${s ? " · up " + duration(Date.now() - s.since) : ""}`;
    else st.textContent = `${live.reason || "unreachable"}${s ? " · " + duration(Date.now() - s.since) : ""}`;
    a.title = srv.url;
    a.append(dot, n, m, st);

    a.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      if (window.confirm(`Remove "${srv.name}" from servers?`)) {
        S.servers.splice(i, 1);
        save({ servers: S.servers });
        renderServers(since);
      }
    });
    wrap.append(a);
  });
  $("srvSummary").textContent = `· ${upCount}/${S.servers.length} online`;
}

// =====================================================================
// Settings panel
// =====================================================================
function buildSettings() {
  // Themes
  Object.entries(THEMES).forEach(([key, [a, b]]) => {
    const s = document.createElement("button");
    s.className = "swatch"; s.dataset.theme = key; s.title = key;
    s.style.background = `linear-gradient(135deg, ${a}, ${b})`;
    s.onclick = () => { save({ theme: key, bgMode: "theme" }); applyBackground(); };
    $("themes").append(s);
  });

  // Background mode tabs
  document.querySelectorAll("#bgMode button").forEach((b) => {
    b.onclick = () => { save({ bgMode: b.dataset.mode }); applyBackground(); };
  });
  $("bgColor").value = S.bgColor;
  $("bgColor").oninput = (e) => { save({ bgColor: e.target.value, bgMode: "color" }); applyBackground(); };
  $("bgUrl").value = S.bgUrl;
  $("bgUrlForm").onsubmit = (e) => { e.preventDefault(); save({ bgUrl: $("bgUrl").value.trim(), bgMode: "url" }); applyBackground(); };
  $("bgFile").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    await fileDB.put(f);
    await save({ bgMode: "upload" });
    applyBackground();
  };
  $("bgDimInput").value = S.bgDim;
  $("bgDimInput").oninput = (e) => { save({ bgDim: +e.target.value }); applyBackground(); };
  $("bgBlurInput").value = S.bgBlur;
  $("bgBlurInput").oninput = (e) => { save({ bgBlur: +e.target.value }); applyBackground(); };

  // News sources
  Object.entries(SOURCES).forEach(([key, src]) => {
    const l = document.createElement("label");
    const c = document.createElement("input");
    c.type = "checkbox"; c.checked = !!S.sources[key];
    c.onchange = () => { save({ sources: { ...S.sources, [key]: c.checked } }); loadNews(true); };
    l.append(c, document.createTextNode(src.label));
    $("sources").append(l);
  });
  $("tickerOn").checked = S.tickerOn;
  $("tickerOn").onchange = (e) => { save({ tickerOn: e.target.checked }); applyVisibility(); };

  // Weather
  $("cityInput").value = S.city;
  $("cityForm").onsubmit = (e) => { e.preventDefault(); save({ city: $("cityInput").value.trim() || DEFAULTS.city }); loadWeather(true); };
  $("celsiusInput").checked = S.celsius;
  $("celsiusInput").onchange = (e) => { save({ celsius: e.target.checked }); loadWeather(true); };
  $("widgetsOn").checked = S.widgetsOn;
  $("widgetsOn").onchange = (e) => { save({ widgetsOn: e.target.checked }); applyVisibility(); };

  // General
  $("nameInput").value = S.name;
  $("nameInput").oninput = (e) => { save({ name: e.target.value.trim() }); currentGreeting && ($("greeting").textContent = currentGreeting.replace(/\{name\}/g, S.name || "friend")); tick(); };
  $("funInput").checked = S.funGreetings;
  $("funInput").onchange = (e) => { save({ funGreetings: e.target.checked }); currentGreeting = ""; tick(); };
  $("greeting").onclick = () => { if (S.funGreetings) shuffleGreeting(); };
  $("h24Input").checked = S.h24;
  $("h24Input").onchange = (e) => { save({ h24: e.target.checked }); tick(); };

  // Servers — the extension asks for permission to reach each host as it's added.
  $("addServer").onsubmit = (e) => {
    e.preventDefault();
    let url;
    try { url = normalizeUrl($("srvUrl").value); }
    catch { $("srvHint").textContent = "That address doesn't look right."; return; }
    const name = $("srvName").value.trim();
    const add = () => {
      S.servers.push({ name, url });
      save({ servers: S.servers });
      e.target.reset();
      $("srvHint").textContent = "Checked every minute. Right-click a server to remove it.";
      renderServers();
      checkAllServers();
    };
    if (ext && chrome.permissions) {
      const u = new URL(url);
      // Must be called directly in the click/submit handler (user gesture).
      chrome.permissions.request({ origins: [`http://${u.hostname}/*`, `https://${u.hostname}/*`] }).then((ok) => {
        if (ok) add();
        else $("srvHint").textContent = "Permission denied — the extension can't check that host without it.";
      });
    } else add();
  };
  $("serversOn").checked = S.serversOn;
  $("serversOn").onchange = (e) => { save({ serversOn: e.target.checked }); applyVisibility(); checkAllServers(); };

  // Links
  $("addLink").onsubmit = (e) => {
    e.preventDefault();
    let url = $("linkUrl").value.trim();
    if (!/^https?:\/\//i.test(url)) url = "https://" + url;
    S.links.push({ name: $("linkName").value.trim(), url });
    save({ links: S.links });
    renderLinks();
    e.target.reset();
  };

  $("settingsBtn").onclick = () => { $("panel").hidden = !$("panel").hidden; };
  $("closePanel").onclick = () => { $("panel").hidden = true; };
}

function applyVisibility() {
  $("ticker").hidden = !S.tickerOn;
  $("widgets").hidden = !S.widgetsOn;
  $("serversWrap").hidden = !S.serversOn;
}

// =====================================================================
// Boot
// =====================================================================
(async () => {
  S = await sync.get(DEFAULTS);
  S.sources = { ...DEFAULTS.sources, ...S.sources };
  buildSettings();
  applyVisibility();
  applyBackground();
  renderLinks();
  tick();
  updateNet();
  setInterval(tick, 1000);
  window.addEventListener("online", updateNet);
  window.addEventListener("offline", updateNet);

  loadNews();
  loadWeather();
  initBattery();
  updateSystem();
  setInterval(updateSystem, 2000);
  setInterval(() => loadNews(true), NEWS_TTL);
  setInterval(() => loadWeather(true), 20 * 60 * 1000);

  const { srvSince } = await local.get({ srvSince: {} });
  renderServers(srvSince);
  checkAllServers();
  setInterval(checkAllServers, SRV_INTERVAL);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) checkAllServers(); });
})();
