/*
 * Toll PH screens: Trip (find a place or pick From / To, see the route step
 * by step with every toll), Map, History (past trips) and Tips.
 * All fares come from window.RATES through TollEngine; the only network call
 * is the optional "Compare this trip" check against Expressway.PH.
 */
(function () {
  "use strict";

  var COMPARE_API = "https://www.expressway.ph/api/toll-calculator";
  // The public website, for share links made where the page's own address
  // isn't one other people can open (inside a frame, a local file, the app).
  var SHARE_BASE = "https://emjiramos.github.io/toll-ph/";
  var FEEDBACK_ISSUES = "https://github.com/emjiramos/toll-ph/issues/new";
  var FEEDBACK_EMAIL = "markkevinr2026@gmail.com";
  var MAX_STOPS = 3;
  // Follows short Google Maps links (maps.app.goo.gl), which a page can't do itself.
  var LINK_RELAY = "https://tollph-relay.tollph.workers.dev/expand";
  var STORE_KEY = "tollph.trip";
  var HISTORY_KEY = "tollph.history";
  var FUEL_KEY = "tollph.fuel";
  var HISTORY_MAX = 50;
  var HISTORY_DELAY_MS = 2500;  // a trip goes into history once it has been on screen this long
  var AVG_KMH = 70;             // for "about N min with no traffic"
  var DEFAULT_KML = 10;
  // Shown when no road in the app suits a trip. It says what the app knows (none of
  // ITS roads fit), not that the trip has no toll: it may use a road not added yet.
  var NO_ROAD_NOTE = '<span class="warn-text">None of the expressways in this app are on this route.</span> ' +
    "Both places are closer to each other than to any road the app covers. If Google Maps or Waze shows a toll, " +
    "it's on a road this app doesn't have yet.";

  // Clearer names where the rate tables' names are ambiguous.
  var DISPLAY = {
    "Magallanes": "Magallanes (at-grade)",
    "C-5": "C-5 (at-grade)",
    "MCX": "MCX – Daang Hari",
    "NAIAX": "NAIAX (airport link)",
    "NLEX": "Balintawak (NLEX)",
    "Balintawak": "A. Bonifacio (Balintawak)",
    "E. Rodriguez": "G. Araneta (E. Rodriguez)",
    "Nagtahan": "Nagtahan (Plaza Azul)",
    "ABI/Greenfield": "ABI / Greenfield",
    "Silang Interchange": "Silang (Aguinaldo)",
    "Sucat Rd./Dr. A. Santos Ave.": "Sucat (C5 Link)",
    "Greenfield": "Greenfield (CALAX)"
  };
  var CERTAINTY = {
    official: "Officially announced rate",
    source: "Published rate",
    page: "Published rate",
    carried: "Published rate",
    "reverse-confirmed": "Published rate",
    derived: "Worked out from published rates"
  };
  // Words people type that the exit signs say differently.
  // Each value is a list of whole phrases to look for on the exit signs.
  var ALIASES = {
    "moa": ["mall of asia"], "mall of asia": ["mall of asia"], "airport": ["naia"], "terminal": ["naia"],
    "batangas": ["santo tomas"], "lipa": ["santo tomas"], "laguna": ["calamba", "santa rosa", "biñan"],
    "cavite": ["bacoor", "kawit", "dasmariñas", "general trias", "silang"], "qc": ["quezon"],
    "quezon city": ["quezon"], "baguio": ["nlex"], "pampanga": ["nlex"], "bulacan": ["nlex"],
    "uplb": ["los baños"], "los banos": ["los baños"], "pansol": ["calamba"], "sta rosa": ["santa rosa"]
  };
  // One-tap trips, by plaza name. Any that the data can't route are skipped.
  var POPULAR = [
    { label: "Makati → Calamba", from: "Buendia", to: "Calamba" },
    { label: "Makati → Batangas (Sto. Tomas)", from: "Buendia", to: "Sto. Tomas" },
    { label: "QC → Alabang", from: "Quezon Ave.", to: "Alabang" },
    { label: "NLEX → Makati", from: "NLEX", to: "Buendia" },
    { label: "Makati → Pampanga (San Fernando)", from: "Buendia", to: "San Fernando" },
    { label: "Balintawak → Clark (Angeles)", from: "NLEX", to: "Angeles" },
    { label: "Alabang → Tagaytay (CALAX)", from: "Alabang", to: "Sta. Rosa/Tagaytay" },
    { label: "Alabang → Nuvali", from: "Alabang", to: "Laguna Blvd." },
    { label: "Airport (T1) → Calamba", from: "NAIA Terminal 1", to: "Calamba" },
    { label: "Airport (T1) → Kawit", from: "NAIA Terminal 1", to: "Kawit" }
  ];

  var rates = window.RATES;
  var engine = new TollEngine(rates);
  engine.useRoads(window.ROADKM, window.TOWNS);
  var $ = function (id) { return document.getElementById(id); };
  var fromSel = $("from"), toSel = $("to"), roundBox = $("round");
  var vehicleClass = 1;
  // Stops between From and To: plazas where you exit and later get back on.
  // "" is a stop row with nothing picked yet; it's skipped when pricing.
  var stops = [];

  function label(name) { return DISPLAY[name] || name; }
  function peso(n) { return "₱" + Math.round(n).toLocaleString("en-PH"); }
  function fareText(n) { return n === 0 ? "free transfer" : peso(n); }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  function niceDate(s) {
    if (!s) return "unknown";
    var p = s.split("-"), m = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return (p[2] ? Number(p[2]) + " " : "") + m[Number(p[1]) - 1] + " " + p[0];
  }
  function store(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage unavailable */ }
  }
  function recall(key) {
    try { return JSON.parse(localStorage.getItem(key) || "null"); } catch (e) { return null; }
  }
  function placeByName(name) {
    for (var i = 0; i < engine.places.length; i++) {
      var p = engine.places[i];
      if (!p.hidden && (p.name === name || p.nodes.some(function (id) { return engine.nodes[id].name === name; }))) return p;
    }
    return null;
  }
  function quote(a, b) { return engine.quote(a, b, vehicleClass); }

  /* ---------- Tabs ---------- */
  var TABS = ["trip", "map", "history", "vehicles", "tips"];
  function showTab(name) {
    $("view-changelog").hidden = true;
    $("view-support").hidden = true;
    $("view-feedback").hidden = true;
    TABS.forEach(function (t) {
      $("tab-" + t).setAttribute("aria-selected", String(t === name));
      $("view-" + t).hidden = t !== name;
    });
    if (name === "map" && window.TollMap) window.TollMap.show();
    if (name === "history") renderHistory();
    if (name === "vehicles" && window.TollVehicles) window.TollVehicles.show();
    if (name === "tips") renderTips();
    window.scrollTo(0, 0);
  }
  TABS.forEach(function (t) { $("tab-" + t).addEventListener("click", function () { showTab(t); }); });

  /* ---------- Vehicle class ---------- */
  function setClass(c, silent) {
    vehicleClass = c;
    document.querySelectorAll(".classes [data-class]").forEach(function (b) {
      b.setAttribute("aria-checked", String(Number(b.getAttribute("data-class")) === c));
    });
    $("class-desc").textContent = (rates.classes || {})[String(c)] || "";
    if (!silent) update("from");
  }
  document.querySelectorAll(".classes [data-class]").forEach(function (b) {
    b.addEventListener("click", function () {
      var c = Number(b.getAttribute("data-class"));
      setClass(c);
      if (window.TollVehicles) window.TollVehicles.classChanged(c);
    });
  });

  /* ---------- Pickers ---------- */
  function grouped() {
    var groups = [], byName = {};
    engine.places.forEach(function (p) {
      if (p.hidden) return;
      if (!byName[p.group]) { byName[p.group] = { name: p.group, places: [] }; groups.push(byName[p.group]); }
      byName[p.group].places.push(p);
    });
    var rank = function (g) {
      return ["NLEX", "Skyway Stage 3", "Skyway (", "NAIAX", "CAVITEX", "SLEX at-grade", "SLEX (", "MCX", "CALAX"]
        .findIndex(function (k) { return g.name.indexOf(k) === 0; });
    };
    groups.sort(function (a, b) { return rank(a) - rank(b); });
    groups.forEach(function (g) {
      if (g.name.indexOf("Skyway Stage 3") === 0) { g.places.reverse(); return; } // north first
      g.places.sort(function (a, b) {
        var ka = engine.nodes[a.nodes[0]].km, kb = engine.nodes[b.nodes[0]].km;
        return ka === null || kb === null ? 0 : ka - kb;
      });
    });
    return groups;
  }

  // mode: "from" (entries), "to" (exits) or "stop" (exit, then get back on).
  // prevId is the point before this one, which can't be picked again here.
  function fill(sel, mode, reachable, prevId, keepVal) {
    var keep = keepVal !== undefined ? keepVal : sel.value;
    sel.innerHTML = "";
    var ph = document.createElement("option");
    ph.value = ""; ph.textContent = mode === "from" ? "Choose entry…" : mode === "stop" ? "Choose where you stop…" : "Choose exit…";
    sel.appendChild(ph);
    grouped().forEach(function (g) {
      var og = document.createElement("optgroup");
      og.label = g.name;
      g.places.forEach(function (p) {
        var o = document.createElement("option");
        o.value = p.id;
        var text = label(p.name);
        if (mode === "from" && !p.canEnter) { o.disabled = true; text += " (exit only)"; }
        if (mode !== "from" && !p.canExit) { o.disabled = true; text += " (entry only)"; }
        else if (mode !== "from" && reachable && !reachable[p.id]) { o.disabled = true; text += " (can't reach)"; }
        else if (mode === "stop" && !p.canEnter) { o.disabled = true; text += " (can't get back on)"; }
        if (mode !== "from" && p.id === prevId) o.disabled = true;
        o.textContent = text;
        og.appendChild(o);
      });
      sel.appendChild(og);
    });
    var opt = keep && sel.querySelector('option[value="' + CSS.escape(keep) + '"]');
    sel.value = opt && !opt.disabled ? keep : "";
  }

  /* ---------- Stops ---------- */
  function stopSels() { return Array.prototype.slice.call(document.querySelectorAll("#stops select[data-stop]")); }
  function activeStops() { return stops.filter(Boolean); }
  // The plazas the trip runs through, in order: From, each picked stop, To.
  function tripPoints(from, to, list) { return [from].concat(list.filter(Boolean), [to]); }

  function renderStopRows() {
    $("stops").innerHTML = stops.map(function (s, i) {
      return '<div class="stop-row"><label class="field"><span class="field-label">Stop ' + (i + 1) + "</span>" +
        '<select data-stop="' + i + '"></select></label>' +
        '<button type="button" class="stop-x" data-remove="' + i + '" aria-label="Remove stop ' + (i + 1) + '" title="Remove stop">×</button></div>';
    }).join("") +
      (stops.length < MAX_STOPS ? '<button type="button" class="add-stop" id="add-stop">+ Add a stop</button>' : "");
  }

  // Refill every list after From: each stop and To can only be places
  // reachable from the point before them. A pick that no longer works is cleared.
  function refillChain() {
    var prev = fromSel.value;
    stopSels().forEach(function (sel, i) {
      fill(sel, "stop", prev ? engine.reachableFrom(prev, vehicleClass) : null, prev, stops[i] || "");
      stops[i] = sel.value;
      if (sel.value) prev = sel.value;
    });
    fill(toSel, "to", prev ? engine.reachableFrom(prev, vehicleClass) : null, prev);
  }

  $("stops").addEventListener("click", function (e) {
    if (e.target.closest("#add-stop")) {
      stops.push("");
      renderStopRows();
      update("stop");
      var sels = stopSels();
      if (sels.length) sels[sels.length - 1].focus();
      return;
    }
    var x = e.target.closest("button[data-remove]");
    if (!x) return;
    stops.splice(Number(x.getAttribute("data-remove")), 1);
    renderStopRows();
    update("stop");
  });
  $("stops").addEventListener("change", function (e) {
    var sel = e.target.closest("select[data-stop]");
    if (!sel) return;
    stops[Number(sel.getAttribute("data-stop"))] = sel.value;
    update("stop");
  });

  // Price a trip through every point in order. Leaving the expressway at a
  // stop ends that toll; getting back on starts a new one.
  function tripQuote(points, cls) {
    var legs = [], charges = [], total = 0;
    for (var i = 0; i < points.length - 1; i++) {
      var q = engine.quote(points[i], points[i + 1], cls || vehicleClass);
      if (!q) return { failed: i };
      legs.push(q); charges = charges.concat(q.charges); total += q.total;
    }
    return { total: total, charges: charges, legs: legs };
  }

  /* ---------- Find a place ---------- */
  function norm(s) { return String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); }
  var searchIndex = engine.places.filter(function (p) { return !p.hidden; }).map(function (p) {
    var words = [p.name, label(p.name)];
    p.nodes.forEach(function (id) { words = words.concat(engine.nodes[id].leadsTo); });
    return { place: p, name: norm(label(p.name) + " " + p.name), text: norm(words.join(" ")) };
  });

  function search(q) {
    var n = norm(q);
    if (n.length < 2) return [];
    var terms = [];
    Object.keys(ALIASES).forEach(function (k) {
      if (norm(k).indexOf(n) === 0 || n.indexOf(norm(k)) === 0) terms = terms.concat(ALIASES[k].map(norm));
    });
    var out = [];
    searchIndex.forEach(function (e) {
      var score = 0;
      if (e.name.indexOf(n) >= 0) score = 3;
      else if (e.text.indexOf(n) >= 0) score = 2;
      else if (terms.some(function (t) { return t.length > 2 && e.text.indexOf(t) >= 0; })) score = 1;
      if (score) out.push({ e: e, score: score });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out.slice(0, 8).map(function (x) { return x.e.place; });
  }

  // Towns and cities (OpenStreetMap) for places that aren't on an exit sign,
  // like Pagbilao or Lucena. A town is matched by the start of its name or of
  // any word in it.
  var townIndex = (window.TOWNS || []).map(function (t) {
    return { name: t[0], province: t[1], lat: t[2], lng: t[3], key: norm(t[0]) };
  });
  function searchTowns(q) {
    var n = norm(q);
    if (n.length < 3) return [];
    return townIndex.filter(function (t) {
      return t.key.indexOf(n) === 0 || t.key.indexOf(" " + n) >= 0;
    }).sort(function (a, b) { return (a.key.indexOf(n) === 0 ? 0 : 1) - (b.key.indexOf(n) === 0 ? 0 : 1); }).slice(0, 5);
  }
  function nearestPlace(pt, want) {
    var best = null;
    engine.places.forEach(function (p) {
      if (p.hidden || !p[want]) return;
      var d = engine.kmTo(pt, p);
      if (!best || d < best.km) best = { id: p.id, km: d };
    });
    return best;
  }

  // The two ends the user chose by search: a plaza id or a town point.
  var ends = { from: null, to: null };
  function townLabel(t) { return t.name + (t.province ? ", " + t.province : ""); }
  function chooseTown(side, t) {
    var pt = { lat: t.lat, lng: t.lng, name: townLabel(t) };
    ends[side] = pt;
    var other = side === "from" ? "to" : "from";
    // The other end: a town picked earlier, else whatever plaza is selected now.
    var otherEnd = ends[other] || (side === "from" ? toSel.value : fromSel.value) || null;
    var note = $("search-note");
    if (!otherEnd) {
      var near = nearestPlace(pt, side === "from" ? "canEnter" : "canExit");
      if (side === "from") load(near.id, "", roundBox.checked); else load(fromSel.value, near.id, roundBox.checked);
      note.innerHTML = "Nearest toll " + (side === "from" ? "entry" : "exit") + " to <strong>" + esc(pt.name) + "</strong>: <strong>" +
        esc(label(engine.place(near.id).name)) + "</strong> (" + esc(km(near.km)) + " away). Now pick your " +
        (side === "from" ? "destination" : "starting point") + ".";
      return;
    }
    var start = side === "from" ? pt : otherEnd, end = side === "from" ? otherEnd : pt;
    var plan = engine.plan(start, end, vehicleClass);
    var straight = typeof start === "object" && typeof end === "object" ? engine.kmBetween(start, end) : Infinity;
    if (!plan) { note.innerHTML = '<span class="warn-text">No toll route in this app connects those two places.</span>'; return; }
    if (!plan.fits) {
      note.innerHTML = NO_ROAD_NOTE;
      return;
    }
    load(plan.from, plan.to, roundBox.checked);
    ends.from = start; ends.to = end;
    note.innerHTML = pickNote({
      plan: plan, startPt: typeof start === "object", endPt: typeof end === "object",
      startName: typeof start === "object" ? start.name : "", endName: typeof end === "object" ? end.name : ""
    });
  }

  /* ---------- Stops from search ---------- */
  function placePt(id) {
    var p = id && engine.place(id);
    var n = p && p.nodes.map(function (x) { return engine.nodes[x]; }).filter(function (x) { return typeof x.lat === "number"; })[0];
    return n ? { lat: n.lat, lng: n.lng } : null;
  }
  // Add a plaza as a stop (empty stop rows are dropped). Returns false when
  // there are already MAX_STOPS stops.
  function addStop(id) {
    var list = activeStops();
    if (list.length >= MAX_STOPS) return false;
    // Slot it in where it adds the least distance along the trip, so stops
    // stay in driving order however they were added.
    var pts = [fromSel.value].concat(list, [toSel.value]).map(placePt), me = placePt(id), at = list.length, best = Infinity;
    if (me && pts[0] && pts[pts.length - 1]) {
      for (var i = 0; i < pts.length - 1; i++) {
        if (!pts[i] || !pts[i + 1]) continue;
        var extra = engine.kmBetween(pts[i], me) + engine.kmBetween(me, pts[i + 1]) - engine.kmBetween(pts[i], pts[i + 1]);
        if (extra < best) { best = extra; at = i; }
      }
    }
    list.splice(at, 0, id);
    stops = list;
    renderStopRows();
    update("stop");
    return true;
  }
  function stopFromSearch(id, why) {
    var note = $("search-note"), name = esc(label(engine.place(id).name));
    if (!addStop(id)) { note.innerHTML = '<span class="warn-text">You already have ' + MAX_STOPS + " stops.</span> Remove one below first."; return; }
    // refillChain clears a stop that can't be reached from the point before it.
    note.innerHTML = activeStops().indexOf(id) >= 0
      ? "Added a stop at <strong>" + name + "</strong>" + (why || "") + "."
      : '<span class="warn-text">Can\'t stop at ' + name + " on this trip</span> (it can't be reached from where you are before it). Pick another stop.";
  }
  // A stop near a town or map point: the closest plaza you can both leave and
  // rejoin at, preferring one that fits between the points around it.
  function stopNear(pt) {
    var prev = activeStops().length ? activeStops()[activeStops().length - 1] : fromSel.value;
    var cands = engine.places.filter(function (p) { return !p.hidden && p.canExit && p.canEnter; })
      .map(function (p) { return { id: p.id, km: engine.kmTo(pt, p) }; })
      .filter(function (c) { return isFinite(c.km); })
      .sort(function (a, b) { return a.km - b.km; }).slice(0, 6);
    if (!cands.length) return;
    var fits = cands.filter(function (c) {
      return (!prev || (c.id !== prev && quote(prev, c.id))) && (!toSel.value || (c.id !== toSel.value && quote(c.id, toSel.value)));
    })[0] || cands[0];
    stopFromSearch(fits.id, " for " + esc(pt.name) + " (" + esc(km(fits.km)) + " away)");
  }

  /* ---------- Plus Codes ---------- */
  // Google's Plus Codes (e.g. "H268+X3Q, Makati City"). A short code only
  // pins a spot within about 100 km, so it is anchored on the town named next
  // to it, or on Metro Manila when no town is given.
  var MANILA = { lat: 14.5995, lng: 120.9842 };
  function townIn(text) {
    var n = " " + norm(text) + " ", best = null;
    townIndex.forEach(function (t) {
      var at = n.indexOf(" " + t.key + " ");
      if (at < 0) return;
      if (!best || at < best.at || (at === best.at && t.key.length > best.t.key.length)) best = { t: t, at: at };
    });
    return best ? best.t : null;
  }
  function plusCodePoint(q) {
    if (!window.TollPlusCode) return null;
    var pc = TollPlusCode.find(q);
    if (!pc) return null;
    // The town after the code is its locality ("…, Makati City, Metro Manila"); look there first.
    var town = townIn(pc.after) || townIn(pc.before);
    var pt = TollPlusCode.decode(pc.code, town || MANILA);
    if (!pt) return null;
    return {
      lat: pt.lat, lng: pt.lng, name: pc.before.split(",")[0] || pc.code, province: town ? town.name : "",
      sub: "Plus code " + pc.code + (town ? " · " + town.name : " · assumed near Metro Manila; add the town if it's elsewhere")
    };
  }

  var foundTowns = [], linkTimer = null;
  function actions(attr, from, to, stop) {
    return '<div class="sr-actions">' +
      (from ? '<button type="button" ' + attr + ' data-side="from">From</button>' : "") +
      (to ? '<button type="button" ' + attr + ' data-side="to">To</button>' : "") +
      (stop ? '<button type="button" class="sr-stop" ' + attr + ' data-side="stop">+ Stop</button>' : "") + "</div>";
  }
  function pointRow(t, i, kind) {
    var nin = nearestPlace(t, "canEnter"), nout = nearestPlace(t, "canExit");
    return '<li><div class="sr-text"><span class="sr-name">' + esc(t.name) + "</span>" +
      '<span class="leads">' + esc(kind === "code" ? t.sub : "Town or city" + (t.province && t.province !== t.name ? " in " + t.province : "")) + "</span>" +
      '<span class="leads">Nearest toll plaza: ' + esc(label(engine.place(nin.id).name) + ", " + km(Math.min(nin.km, nout.km))) + "</span></div>" +
      actions('data-town="' + i + '"', true, true, true) + "</li>";
  }
  function renderSearch() {
    var list = $("search-results"), q = $("search").value;
    clearTimeout(linkTimer);
    foundTowns = [];
    if (!q.trim()) { list.hidden = true; list.innerHTML = ""; return; }
    // A pasted Google Maps or Waze link fills in the whole trip.
    if (/https?:\/\//i.test(q)) {
      list.hidden = true; list.innerHTML = "";
      linkTimer = setTimeout(function () { useMapLink(q); }, 250);
      return;
    }
    $("search-note").textContent = ""; // a new search: the last result's note is out of date
    list.hidden = false;
    var code = plusCodePoint(q);
    if (code) {
      foundTowns = [code];
      list.innerHTML = pointRow(code, 0, "code");
      return;
    }
    var found = search(q);
    foundTowns = searchTowns(q);
    if (!found.length && !foundTowns.length) {
      list.innerHTML = '<li class="empty">Nothing found for "' + esc(q) + '". Try a town or city in Luzon, a mall, a road name, a Plus Code or a Google Maps link.</li>';
      return;
    }
    list.innerHTML = foundTowns.map(function (t, i) { return pointRow(t, i, "town"); }).join("") + found.map(function (p) {
      var leads = [];
      p.nodes.forEach(function (id) {
        engine.nodes[id].leadsTo.forEach(function (l) { if (leads.indexOf(l) < 0) leads.push(l); });
      });
      return "<li><div class=\"sr-text\"><span class=\"sr-name\">" + esc(label(p.name)) + "</span>" +
        '<span class="leads">' + esc(p.group) + "</span>" +
        (leads.length ? '<span class="leads">Leads to ' + esc(leads.slice(0, 3).join(", ")) + "</span>" : "") + "</div>" +
        actions('data-place="' + esc(p.id) + '"', p.canEnter, p.canExit, p.canEnter && p.canExit) + "</li>";
    }).join("");
  }
  $("search").addEventListener("input", renderSearch);
  $("search-results").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-side]");
    if (!b) return;
    var side = b.getAttribute("data-side");
    if (b.hasAttribute("data-town")) {
      var t = foundTowns[Number(b.getAttribute("data-town"))];
      if (side === "stop") stopNear({ lat: t.lat, lng: t.lng, name: t.province && t.name !== t.province ? t.name + ", " + t.province : t.name });
      else chooseTown(side, t);
    } else {
      var id = b.getAttribute("data-place");
      if (side === "stop") {
        stopFromSearch(id);
      } else {
        ends[side] = id;
        $("search-note").textContent = "";
        if (side === "from") load(id, toSel.value === id ? "" : toSel.value, roundBox.checked);
        else load(fromSel.value, id, roundBox.checked);
      }
    }
    $("search").value = "";
    renderSearch();
  });

  // The picked entry and exit as a short, scannable summary (Find a place).
  // o: {head, plan, startName, endName, startPt, endPt, foot}
  var FAR_KM = 30;
  function pickNote(o) {
    var p = o.plan;
    function row(term, id, off, isPt, whose) {
      return '<div class="pick-row"><dt>' + term + "</dt><dd><strong>" + esc(label(engine.place(id).name)) + "</strong>" +
        (isPt ? '<span class="pick-off">' + esc(km(off)) + " from " + whose + "</span>" : "") + "</dd></div>";
    }
    var far = [];
    if (o.startPt && p.offFrom > FAR_KM) far.push("your start is " + km(p.offFrom) + " from the nearest toll road in this app");
    if (o.endPt && p.offTo > FAR_KM) far.push("your destination is " + km(p.offTo) + " from it");
    return '<div class="pick">' +
      (o.head ? '<p class="pick-head">' + o.head + "</p>" : "") +
      '<dl class="pick-rows">' +
      row("Get on", p.from, p.offFrom, o.startPt, o.startName ? esc(o.startName) : "your start") +
      row("Get off", p.to, p.offTo, o.endPt, o.endName ? esc(o.endName) : "your destination") + "</dl>" +
      (far.length ? '<p class="pick-warn">Heads up: ' + far.join(", and ") + ", so your actual route may join somewhere else.</p>" : "") +
      (o.foot ? '<p class="pick-foot">' + o.foot + "</p>" : "") + "</div>";
  }

  /* ---------- Paste a Google Maps / Waze link ---------- */
  // The link's start and end become the nearest toll entry and exit. The link
  // itself (which may hold a home address) is never stored.
  function km(n) { return n < 1 ? "under 1 km" : "about " + Math.round(n) + " km"; }
  function resolve(pt, want) {
    if (!pt) return null;
    if (pt.lat !== null) return pt;
    var hit = search(pt.name).filter(function (p) { return p[want]; })[0];
    return hit ? hit.id : null;
  }
  // The map link behind the trip on screen, so it can be copied again. Kept in
  // memory only: never saved, never put in the share link (it can hold a home address).
  var usedMapLink = null;
  function useMapLink(text, pasted) {
    var out = $("search-note");
    if (!text.trim()) { out.textContent = ""; return; }
    var r = TollMapLink.parse(text);
    var appName = r.app === "waze" ? "Waze" : "Google Maps";
    if (r.error === "short") {
      // The page can't follow a short link itself; the relay returns the full link.
      var asked = r.short;
      var stale = function () { return $("search").value.indexOf(asked) < 0; }; // box changed while waiting
      out.textContent = "Opening the short link…";
      expandShortLink(asked).then(function (full) {
        if (!stale()) useMapLink(full, asked);
      }, function () {
        if (stale()) return;
        out.innerHTML = '<span class="warn-text">Couldn\'t open that short link right now.</span> ' +
          "Open it in your phone's browser (Chrome or Safari, not the Maps app), copy the full address from the address bar " +
          "(it starts with google.com/maps/dir/), and paste that here instead.";
      });
      return;
    }
    if (r.error) {
      out.innerHTML = '<span class="warn-text">That doesn\'t look like a Google Maps or Waze directions link.</span>';
      return;
    }
    var start = resolve(r.from, "canEnter");
    if (!start && r.from) {
      // The link names a start we can't place: say so rather than quietly
      // keeping whatever entry was picked before.
      out.innerHTML = '<span class="warn-text">Couldn\'t tell where this ' + esc(appName) + " trip starts (" +
        esc(r.from.name.split(",")[0] || "no place name") + ").</span> Search for your start instead, or pick your entry.";
      return;
    }
    if (!start) start = fromSel.value || null;
    var end = resolve(r.to, "canExit");
    if (!end) {
      out.innerHTML = '<span class="warn-text">Couldn\'t tell where this ' + esc(appName) + " trip ends.</span> Try searching for the place instead.";
      return;
    }
    if (!start) {
      // Waze usually shares only the destination.
      var exitOnly = eng_planExit(end);
      if (exitOnly) {
        out.innerHTML = esc(appName) + " shared only the destination. Nearest toll exit: <strong>" +
          esc(label(engine.place(exitOnly.id).name)) + "</strong> (" + esc(km(exitOnly.km)) + " from it). " +
          "Pick where you get on, then choose that exit.";
      }
      return;
    }
    var plan = engine.plan(start, end, vehicleClass);
    if (!plan) {
      out.innerHTML = '<span class="warn-text">No toll route in this app connects those two places.</span>';
      return;
    }
    var straight = typeof start === "object" && typeof end === "object" ? engine.kmBetween(start, end) : Infinity;
    if (!plan.fits) {
      out.innerHTML = NO_ROAD_NOTE;
      return;
    }
    var linkUrl = pasted || (text.match(/https?:\/\/\S+/) || [text.trim()])[0];
    usedMapLink = { url: linkUrl, app: appName, from: plan.from, to: plan.to };
    load(plan.from, plan.to, roundBox.checked, undefined, []);
    $("search").value = "";
    var short = function (pt) { return pt && pt.name ? pt.name.split(",")[0] : ""; };
    out.innerHTML = pickNote({
      head: r.from
        ? "From " + esc(appName) + ": " + (esc(short(r.from)) || "your start") + " → " + (esc(short(r.to)) || "your destination")
        : esc(appName) + " shared only the destination, so your current entry is kept.",
      plan: plan, startPt: typeof start === "object", endPt: typeof end === "object",
      foot: "Check these match the route " + esc(appName) + " gives you."
    });
  }
  // Ask Toll PH's link relay (relay/worker.js, a Cloudflare Worker) for the
  // full Google Maps link behind a short one. It only opens Google short
  // links and keeps nothing. Resolves with the full link or rejects.
  function expandShortLink(short) {
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 8000) : null;
    var link = short.replace(/^http:/i, "https:");
    return fetch(LINK_RELAY + "?url=" + encodeURIComponent(link), ctrl ? { signal: ctrl.signal } : {})
      .then(function (res) { return res.json(); })
      .then(function (d) {
        clearTimeout(timer);
        if (!d || typeof d.url !== "string" || TollMapLink.parse(d.url).error) throw new Error("no full link");
        return d.url;
      }, function (e) { clearTimeout(timer); throw e; });
  }
  // Nearest exit to a destination point (for destination-only links).
  function eng_planExit(end) {
    if (typeof end === "string") return { id: end, km: 0 };
    var best = null;
    engine.places.forEach(function (p) {
      if (p.hidden || !p.canExit) return;
      var d = engine.kmTo(end, p);
      if (!best || d < best.km) best = { id: p.id, km: d };
    });
    return best;
  }

  function renderPopular() {
    $("popular").innerHTML = POPULAR.map(function (r, i) {
      var a = placeByName(r.from), b = placeByName(r.to);
      if (!a || !b || !engine.quote(a.id, b.id, 1)) return "";
      return '<button type="button" class="chip-btn" data-pop="' + i + '">' + esc(r.label) + "</button>";
    }).join("");
  }
  $("popular").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-pop]");
    if (!b) return;
    var r = POPULAR[Number(b.getAttribute("data-pop"))];
    load(placeByName(r.from).id, placeByName(r.to).id, roundBox.checked, undefined, []);
  });

  /* ---------- Trip result ---------- */
  function leadsTo(list) {
    return list && list.length ? '<span class="leads">→ ' + esc(list.join(", ")) + "</span>" : "";
  }
  // role "enter" or "exit": some notes only make sense one way ("SLEX ends
  // here" is news when you exit at Sto. Tomas, not when you get on there).
  function plazaNote(id, role) {
    var n = engine.nodes[id];
    var text = (role === "exit" ? n.noteExit : n.noteEnter) || n.note;
    return text ? '<p class="step-note">' + esc(text) + "</p>" : "";
  }
  function minutes(km) { return Math.max(1, Math.round(km / AVG_KMH * 60)); }

  // One trip (one way) as driving steps, with every toll in place.
  function steps(q) {
    var html = '<ol class="steps">';
    q.charges.forEach(function (c, i) {
      var first = i === 0, last = i === q.charges.length - 1;
      if (first) {
        html += '<li class="step"><span class="dot in"></span><div>' +
          '<p class="step-title">Enter at ' + esc(label(c.from)) + "</p>" +
          '<p class="step-sub">' + esc(c.roadName) + (c.direction ? " · " + esc(c.direction) : "") + "</p>" +
          '<p class="step-sub">Use an RFID lane (' + esc(c.rfid) + ").</p>" +
          plazaNote(c.fromId, "enter") + "</div></li>";
      } else {
        html += '<li class="step"><span class="dot mid"></span><div>' +
          '<p class="step-title">At ' + esc(label(c.from)) + ", carry on onto " + esc(c.roadName) + "</p>" +
          (c.direction ? '<p class="step-sub">' + esc(c.direction) + "</p>" : "") +
          (c.fare ? '<p class="step-sub">This is a new, separate toll.</p>' : "") + "</div></li>";
      }
      if (c.passing.length) {
        html += '<li class="step"><span class="dot pass"></span><div><details class="passing">' +
          "<summary>Drive past " + c.passing.length + (c.passing.length === 1 ? " exit" : " exits") +
          " — don't exit yet</summary><ul>" +
          c.passing.map(function (p) {
            return "<li><span>" + esc(label(p.name)) + leadsTo(p.leadsTo) + '</span><span class="fare">' +
              (p.fare === 0 ? "free transfer + NAIAX toll" : "exit here " + peso(p.fare)) + "</span></li>";
          }).join("") + "</ul></details>" +
          '<p class="step-sub">Your exit comes after ' + esc(label(c.passing[c.passing.length - 1].name)) + ".</p>" +
          "</div></li>";
      }
      if (c.fare === 0) {
        if (last) {
          html += '<li class="step"><span class="dot out"></span><div><p class="step-title">Exit at ' + esc(label(c.to)) +
            '</p><p class="step-sub">No ' + esc(c.roadName) + " toll for this part.</p></div></li>";
        }
        return;
      }
      var dist = c.km ? (c.kmApprox ? "Roughly " : "About ") + c.km + " km · ~" + minutes(c.km) + " min with no traffic" : "";
      var was = c.prevFare !== null && c.prevFare !== c.fare
        ? '<p class="step-sub was">Was ' + peso(c.prevFare) + " before " + esc(niceDate(c.since)) + "</p>" : "";
      // Short by default: road + distance. When it's paid and where the fare
      // comes from fold into "About this toll".
      var cap = function (s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ""; };
      html += '<li class="step"><span class="dot toll"></span><div class="toll-line">' +
        '<p class="step-title">Toll: ' + peso(c.fare) + "</p>" +
        '<p class="step-sub"><span class="chip ' + esc(c.road) + '">' + esc(c.roadName) + "</span></p>" +
        was + (dist ? '<p class="step-sub">' + esc(dist) + "</p>" : "") +
        '<details class="fare-more"><summary>About this toll</summary>' +
        (c.charging ? "<p>" + esc(cap(c.charging)) + ".</p>" : "") +
        "<p>" + esc(CERTAINTY[c.status] || "Rate") + ".</p></details>" +
        "</div></li>";
      if (last) {
        html += '<li class="step"><span class="dot out"></span><div>' +
          '<p class="step-title">Exit at ' + esc(label(c.to)) + "</p>" +
          (engine.nodes[c.toId].leadsTo.length ? '<p class="step-sub">Leads to ' + esc(engine.nodes[c.toId].leadsTo.join(", ")) + "</p>" : "") +
          plazaNote(c.toId, "exit") + "</div></li>";
      }
    });
    return html + "</ol>";
  }

  // How much comes off each operator's sticker. Since Oct 2025 one sticker
  // works everywhere, but people with both like to know which one pays what.
  function stickerSplit(charges) {
    var by = {}, order = [];
    charges.forEach(function (c) {
      if (!c.fare) return;
      if (!(c.tag in by)) { by[c.tag] = { total: 0, roads: [] }; order.push(c.tag); }
      by[c.tag].total += c.fare;
      if (by[c.tag].roads.indexOf(c.roadName) < 0) by[c.tag].roads.push(c.roadName);
    });
    if (!order.length) return "";
    var rows = order.map(function (t) {
      return '<li><span><strong>' + esc(t) + "</strong> roads<span class=\"leads\">" + esc(by[t].roads.join(", ")) +
        '</span></span><span class="fare">' + peso(by[t].total) + "</span></li>";
    }).join("");
    return '<div class="split"><p class="leg-title">By RFID sticker</p><ul>' + rows + "</ul>" +
      '<p class="step-sub">One Autosweep or Easytrip sticker works on all of these since Oct 2025. ' +
      (order.length > 1 ? "If you carry both, this is what each one pays." : "") + "</p></div>";
  }

  function tripKm(q) {
    var km = 0, approx = false, missing = false;
    q.charges.forEach(function (c) {
      if (c.km) { km += c.km; approx = approx || c.kmApprox; } else if (c.fare) { missing = true; }
    });
    return { km: Math.round(km * 10) / 10, approx: approx, missing: missing };
  }

  function prevTotal(q) {
    var changed = q.charges.filter(function (c) { return c.prevFare !== null && c.prevFare !== c.fare; });
    if (!changed.length) return "";
    var before = q.total - changed.reduce(function (t, c) { return t + c.fare - c.prevFare; }, 0);
    return "Price history: " + peso(before) + " before " + niceDate(changed[0].since) + " (+" + peso(q.total - before) + ")";
  }

  function faresFromList(fromId) {
    var list = engine.faresFrom(fromId, vehicleClass);
    var buckets = {};
    list.forEach(function (x) {
      var c = x.quote.charges;
      var paid = c.filter(function (ch) { return ch.fare > 0; }).length;
      var key = paid > 1 ? "Via other roads (" + paid + " tolls)" : (c[c.length - 1].direction || c[c.length - 1].roadName);
      (buckets[key] = buckets[key] || []).push(x);
    });
    var html = '<div class="card"><p class="card-title">Fares from ' + esc(label(engine.place(fromId).name)) +
      " · Class " + vehicleClass + "</p>" + '<p class="step-sub">Tap an exit to see the route.</p>';
    Object.keys(buckets).forEach(function (k) {
      var rows = buckets[k];
      rows.sort(function (a, b) { return a.quote.total - b.quote.total; });
      html += '<p class="leg-title">' + esc(k) + '</p><ul class="fare-list">' + rows.map(function (x) {
        var n = engine.nodes[x.place.nodes[0]];
        return '<li><button type="button" data-to="' + esc(x.place.id) + '"><span>' + esc(label(x.place.name)) +
          leadsTo(n.leadsTo) + '</span><span class="fare">' + fareText(x.quote.total) + "</span></button></li>";
      }).join("") + "</ul>";
    });
    return html + "</div>";
  }

  var historyTimer = null, current = null, current0 = "";
  function render() {
    var out = $("result"), from = fromSel.value, to = toSel.value;
    $("compare-out").textContent = "";
    $("share-out").textContent = "";
    $("maplink-out").textContent = "";
    // Offer the map link only while the trip on screen is still the one it gave.
    var ml = usedMapLink, mlBtn = $("maplink-copy");
    mlBtn.hidden = !(ml && ml.from === from && ml.to === to);
    if (ml) mlBtn.textContent = "Copy " + ml.app + " link";
    clearTimeout(historyTimer);
    current = null;
    $("fuel-card").hidden = true;
    $("compare-card").hidden = true;
    if (!from) {
      out.innerHTML = '<div class="card"><p class="empty">Pick where you enter the expressway, or search for a place above. ' +
        "You'll see the fare to every exit, then the full route once you pick where you exit.</p></div>";
      return;
    }
    var via = activeStops();
    $("compare").hidden = via.length > 0; // Expressway.PH only prices a single entry and exit
    // No exit yet: list fares from the last stop, or from the entry.
    if (!to) { out.innerHTML = faresFromList(via.length ? via[via.length - 1] : from); return; }
    var points = tripPoints(from, to, via);
    var go = tripQuote(points);
    if (go.failed !== undefined) {
      out.innerHTML = '<div class="card"><p class="empty">There\'s no toll route from ' + esc(label(engine.place(points[go.failed]).name)) +
        " to " + esc(label(engine.place(points[go.failed + 1]).name)) + ".</p></div>";
      return;
    }
    var back = roundBox.checked ? quote(to, from) : null;
    var all = go.charges.concat(back ? back.charges : []);
    var total = go.total + (back ? back.total : 0);
    var html = '<div class="card result">';
    html += '<div class="total"><span class="amount">' + peso(total) + '</span><span class="what">' +
      esc((back ? "round trip · " + peso(go.total) + " + " + peso(back.total) : "one way") + " · Class " + vehicleClass) + "</span></div>";
    var hist = back ? "" : prevTotal(go);
    if (hist) html += '<p class="was-total">' + esc(hist) + "</p>";
    html += '<p class="with-fuel" id="with-fuel"></p>';
    if (via.length) html += stopCostNote(from, to, go);
    html += stickerSplit(all);
    if (via.length) {
      go.legs.forEach(function (leg, i) {
        html += '<p class="leg-title leg-head"><span>Part ' + (i + 1) + ": " + esc(label(engine.place(points[i]).name)) + " → " +
          esc(label(engine.place(points[i + 1]).name)) + '</span><span class="fare">' + fareText(leg.total) + "</span></p>" + steps(leg);
        if (i < go.legs.length - 1) {
          html += '<p class="stop-step">Stop ' + (i + 1) + ": " + esc(label(engine.place(points[i + 1]).name)) +
            ". When you're done, get back on here; that starts a new toll.</p>";
        }
      });
    } else {
      html += '<p class="leg-title">' + (back ? "Going" : "Your route") + "</p>" + steps(go);
    }
    if (back) {
      html += '<details class="return"><summary>Coming back' + (via.length ? " (straight, no stops)" : "") + " · " + peso(back.total) + "</summary>" + steps(back) + "</details>";
    } else if (roundBox.checked) {
      html += '<p class="note warn">You can\'t enter at ' + esc(label(engine.place(to).name)) +
        " for the trip back (it's exit-only or one-way). Pick another exit to price the return.</p>";
    }
    var paidCount = go.charges.filter(function (c) { return c.fare > 0; }).length;
    if (paidCount > 1) {
      html += '<p class="note">This trip is ' + paidCount + " separate toll charges. Each one is taken from your " +
        "RFID balance at its own plaza, so keep enough load for all of them.</p>";
    }
    html += "</div>";
    out.innerHTML = html;
    // A typed trip km belongs to one trip; clear it when the trip changes.
    var key = points.join(">");
    if (!current0 || current0 !== key) $("fuel-trip-km").value = "";
    current0 = key;
    current = { from: from, to: to, stops: via, round: roundBox.checked, go: go, back: back, total: total };
    syncHash();
    $("compare-card").hidden = false;
    $("fuel-card").hidden = false;
    renderFuel();
    historyTimer = setTimeout(function () { addHistory(from, to, roundBox.checked, total, via); }, HISTORY_DELAY_MS);
  }

  // What stopping costs compared with driving straight through. Exiting ends
  // a toll and re-entering starts a new one, so a stop usually costs more.
  function stopCostNote(from, to, go) {
    var direct = quote(from, to);
    if (!direct) return "";
    var diff = go.total - direct.total;
    var straight = "Straight through without stopping: " + peso(direct.total) + ". ";
    if (diff > 0) {
      return '<p class="note">' + esc(straight) + "Your " + (go.legs.length > 2 ? "stops add " : "stop adds ") + "<strong>" + esc(peso(diff)) +
        "</strong>, because leaving the expressway ends one toll and getting back on starts another.</p>";
    }
    if (diff < 0) return '<p class="note">' + esc(straight) + "Splitting the trip here happens to cost " + esc(peso(-diff)) + " less.</p>";
    return '<p class="note">' + esc(straight) + "Stopping costs the same.</p>";
  }

  /* ---------- Fuel ---------- */
  function renderFuel() {
    if (!current) return;
    var kml = parseFloat($("fuel-kml").value) || DEFAULT_KML;
    var price = parseFloat($("fuel-price").value);
    var d = tripKm(current.go);
    var ways = current.back ? 2 : 1;
    // Google's door-to-door km, typed in by the user, replaces the toll-road-only estimate.
    var typed = parseFloat($("fuel-trip-km").value);
    var exact = typed > 0;
    var km = exact ? typed * ways : d.km * ways;
    syncHash(); // the trip link carries the fuel figures too
    var out = $("fuel-out");
    if ($("with-fuel")) $("with-fuel").textContent = "";
    if (!km) { out.textContent = "Distance isn't known for this trip yet. Type the trip km from Google Maps above."; return; }
    var distText = exact
      ? Math.round(km) + " km door to door, from Google Maps" + (ways === 2 ? " (both ways)" : "")
      : (d.approx ? "roughly " : "about ") + Math.round(km) + " km on toll roads" + (ways === 2 ? " (both ways)" : "");
    if (!price) {
      out.innerHTML = esc("This trip is " + distText + ". Add the fuel price to see fuel and toll together.");
      return;
    }
    var litres = km / kml, fuel = litres * price;
    out.innerHTML = '<span class="fuel-total">' + peso(fuel + current.total) + "</span> fuel + tolls" +
      '<ul class="fuel-list">' +
      "<li><span>Fuel</span><span>" + peso(fuel) + "</span></li>" +
      '<li class="sub"><span>' + esc(distText.charAt(0).toUpperCase() + distText.slice(1) + ", at " + kml + " km/L") + "</span></li>" +
      '<li class="sub"><span>' + esc(litres.toFixed(1) + " L × " + peso(price) + " per litre") + "</span></li>" +
      "<li><span>Tolls</span><span>" + peso(current.total) + "</span></li>" +
      "</ul>" +
      '<p class="fuel-note">' + (exact
        ? "Uses the whole trip distance you entered, including roads to and from the expressway."
        : "Not included: driving to and from the expressway. For the whole trip, type the km Google Maps shows." +
          (d.missing ? " Part of this route has no distance data, so fuel is a little low." : "")) + "</p>";
    var top = $("with-fuel");
    if (top) top.textContent = "With fuel: " + peso(fuel + current.total) + " (fuel " + peso(fuel) + " + tolls " + peso(current.total) + ")";
  }
  // Saved as this person's own fuel settings only when they type them, so a
  // shared link's figures don't replace theirs.
  ["fuel-kml", "fuel-price", "fuel-trip-km"].forEach(function (id) {
    $(id).addEventListener("input", function () {
      if (id !== "fuel-trip-km") store(FUEL_KEY, { kml: $("fuel-kml").value, price: $("fuel-price").value });
      renderFuel();
    });
  });

  /* ---------- Share ---------- */
  // #t.<from>~<to>~c<class>~<r|o>[~<stop>…][~f<km/L>_<price>_<trip km>]
  // Links made before stops or fuel existed still read; older app versions
  // skip the fuel part because it isn't a place. Saved vehicles, the map link
  // and RFID numbers are never put in a link.
  function num(v) { var n = parseFloat(v); return n > 0 && n < 100000 ? String(Math.round(n * 100) / 100) : ""; }
  function fuelToken() {
    var k = num($("fuel-kml").value), p = num($("fuel-price").value), d = num($("fuel-trip-km").value);
    return k || p || d ? "~f" + k + "_" + p + "_" + d : "";
  }
  // The Google Maps / Waze link the trip came from, while the trip still
  // matches it. Sharing a map link means sharing those places on purpose, so
  // it rides along (Emji, 2026-11-29); feedback links leave it out (public).
  function mapToken(t) {
    var ml = usedMapLink;
    if (!ml || ml.from !== t.from || ml.to !== t.to) return "";
    return "~m" + encodeURIComponent(ml.url).replace(/~/g, "%7E");
  }
  function tripToken(t, noMap) {
    return "t." + t.from + "~" + t.to + "~c" + vehicleClass + "~" + (t.round ? "r" : "o") +
      (t.stops || []).map(function (s) { return "~" + s; }).join("") + fuelToken() + (noMap ? "" : mapToken(t));
  }
  // Only real Google Maps or Waze links are taken from a trip link.
  function safeMapLink(s) {
    var u;
    try { u = new URL(s); } catch (e) { return null; }
    if (u.protocol !== "https:") return null;
    var h = u.hostname.toLowerCase(), p = u.pathname;
    var ok = h === "maps.app.goo.gl" || (h === "goo.gl" && /^\/maps/.test(p)) ||
      (/^(www\.)?google\.[a-z.]+$/.test(h) && /^\/maps/.test(p)) || /^maps\.google\.[a-z.]+$/.test(h) ||
      /^(www\.)?waze\.com$/.test(h);
    if (!ok || !window.TollMapLink || TollMapLink.parse(u.href).error === "unknown") return null;
    return u.href;
  }
  // For whoever opens a trip link with a map link: the same "Get on / Get off"
  // summary the sender saw, plus a link to open the route in the map app.
  function showLinkSummary(link) {
    var out = $("search-note"), from = fromSel.value, to = toSel.value;
    var app = /waze\.com/i.test(link) ? "Waze" : "Google Maps";
    var open = '<a href="' + esc(link) + '" target="_blank" rel="noopener">Open the route in ' + app + "</a>";
    var stale = function () { return fromSel.value !== from || toSel.value !== to; };
    function draw(full) {
      if (stale()) return;
      var r = full ? TollMapLink.parse(full) : null;
      var s = r && !r.error && r.from && r.from.lat !== null ? r.from : null;
      var e = r && !r.error && r.to && r.to.lat !== null ? r.to : null;
      var short = function (pt) { return pt && pt.name ? pt.name.split(",")[0] : ""; };
      // Same road distances the sender saw (straight line × road factor when there's no road data).
      var off = function (pt, id, dir, want) {
        var hit = (engine.roadCandidates(pt, dir, want) || []).filter(function (c) { return c.place.id === id; })[0];
        return hit ? hit.km : engine.kmTo(pt, engine.place(id)) * 1.3;
      };
      out.innerHTML = pickNote({
        head: "Shared from " + app + (r && !r.error && (short(r.from) || short(r.to))
          ? ": " + (esc(short(r.from)) || "start") + " → " + (esc(short(r.to)) || "destination") : ""),
        plan: { from: from, to: to, offFrom: s ? off(s, from, "to", "canEnter") : 0, offTo: e ? off(e, to, "from", "canExit") : 0 },
        startPt: !!s, endPt: !!e, foot: open
      });
    }
    var r0 = TollMapLink.parse(link);
    if (r0.error === "short") expandShortLink(link).then(draw, function () { draw(null); });
    else draw(link);
  }
  // Fill the fuel boxes from a link (after the trip has loaded, which clears
  // the trip km). Not saved as this person's own settings unless they edit.
  function applyLinkFuel(f) {
    if (!f) return;
    if (f.kml) $("fuel-kml").value = f.kml;
    if (f.price) $("fuel-price").value = f.price;
    $("fuel-trip-km").value = f.km || "";
    renderFuel();
  }
  function shareLink(noMap) {
    // Use the page's own address only when it's a real web address other
    // people can open; inside a frame, a local file or the phone app, the
    // public website is the link that works for them.
    var framed = false;
    try { framed = window.self !== window.top; } catch (e) { framed = true; }
    var web = /^https?:$/.test(location.protocol) && !/^(localhost|127\.|10\.|192\.168\.)/.test(location.hostname);
    var base = !framed && web ? location.href.split("#")[0] : SHARE_BASE;
    return base + "#" + tripToken(current, noMap);
  }
  $("share").addEventListener("click", function () { copyOut(current && shareLink(), $("share-out")); });
  $("maplink-copy").addEventListener("click", function () { copyOut(usedMapLink && usedMapLink.url, $("maplink-out")); });
  // Copy a link and show it in a box (selected, for copying by hand when the
  // clipboard isn't allowed).
  function copyOut(link, out) {
    if (!link) return;
    function shown() {
      out.innerHTML = 'Link: <input class="share-link" readonly value="' + esc(link) + '">';
      var inp = out.querySelector("input");
      inp.focus(); inp.select();
    }
    try {
      navigator.clipboard.writeText(link).then(function () {
        shown();
        out.insertAdjacentHTML("afterbegin", "<strong>Copied.</strong> ");
      }, shown);
    } catch (e) { shown(); }
  }
  // A page opened from a trip link keeps that link in the address bar. When the
  // trip changes (a map link, a new exit), update it, or refreshing or copying
  // the address brings the old trip back. replaceState: no history entry and
  // no hashchange.
  function syncHash() {
    if (!/^#t\./.test(location.hash || "") || !current || !history.replaceState) return;
    var h = "#" + tripToken(current);
    if (location.hash !== h) {
      try { history.replaceState(null, "", h); } catch (e) { /* framed or file: leave it */ }
    }
  }
  function readToken() {
    var m = /^#t\.([^~]+)~([^~]+)~c([123])~([ro])((?:~[^~]+)*)$/.exec(location.hash || "");
    if (!m || !engine.place(m[1]) || !engine.place(m[2])) return null;
    var parts = m[5].split("~"), fuel = null, map = null;
    var via = parts.filter(function (s) { return s && engine.place(s); }).slice(0, MAX_STOPS);
    parts.forEach(function (s) {
      var f = /^f([\d.]*)_([\d.]*)_([\d.]*)$/.exec(s);
      if (f) fuel = { kml: num(f[1]), price: num(f[2]), km: num(f[3]) };
      if (/^m./.test(s)) { try { map = safeMapLink(decodeURIComponent(s.slice(1))); } catch (e) { map = null; } }
    });
    return { from: m[1], to: m[2], cls: Number(m[3]), round: m[4] === "r", stops: via, fuel: fuel, map: map };
  }

  /* ---------- State ---------- */
  function update(changed) {
    // Changing From, a stop or the class can change what's reachable after it.
    if (changed !== "to" && changed !== "round") refillChain();
    render();
    store(STORE_KEY, { from: fromSel.value, to: toSel.value, round: roundBox.checked, cls: vehicleClass, stops: activeStops() });
    if (window.TollMap) window.TollMap.refresh();
  }

  // newStops: a list replaces the stops (a whole new trip); leave it out to
  // keep the current stops (only one end changed).
  function load(from, to, round, cls, newStops) {
    if (cls) setClass(cls, true);
    if (newStops) { stops = newStops.slice(0, MAX_STOPS); renderStopRows(); }
    var o = fromSel.querySelector('option[value="' + CSS.escape(from || "") + '"]');
    fromSel.value = o && !o.disabled ? from : "";
    roundBox.checked = !!round;
    update("from");
    var t = toSel.querySelector('option[value="' + CSS.escape(to || "") + '"]');
    toSel.value = t && !t.disabled ? to : "";
    update("to");
  }

  $("result").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-to]");
    if (!b) return;
    toSel.value = b.getAttribute("data-to");
    update("to");
    window.scrollTo(0, 0);
  });

  /* ---------- History ---------- */
  function readHistory() { return recall(HISTORY_KEY) || []; }
  function addHistory(from, to, round, total, via) {
    var key = (via || []).join(">");
    var h = readHistory().filter(function (x) {
      return !(x.from === from && x.to === to && x.round === round && (x.cls || 1) === vehicleClass && (x.stops || []).join(">") === key);
    });
    h.unshift({ from: from, to: to, stops: via || [], round: round, cls: vehicleClass, total: total, at: new Date().toISOString() });
    store(HISTORY_KEY, h.slice(0, HISTORY_MAX));
  }
  function renderHistory() {
    var h = readHistory().filter(function (x) {
      return engine.place(x.from) && engine.place(x.to) && (x.stops || []).every(function (s) { return engine.place(s); });
    });
    var box = $("history");
    if (!h.length) {
      box.innerHTML = '<div class="card"><p class="empty">No trips yet. Trips you look up on the Trip tab are saved here.</p></div>';
      return;
    }
    box.innerHTML = '<div class="card"><ul class="history-list">' + h.map(function (x, i) {
      var cls = x.cls || 1;
      var via = x.stops || [];
      var go = tripQuote(tripPoints(x.from, x.to, via), cls);
      if (go.failed !== undefined) go = null;
      var back = x.round ? engine.quote(x.to, x.from, cls) : null;
      var now = go ? go.total + (back ? back.total : 0) : null;
      var when = new Date(x.at);
      var changed = now !== null && now !== x.total
        ? '<span class="was">was ' + peso(x.total) + " when you checked</span>" : "";
      return '<li><button type="button" data-i="' + i + '">' +
        '<span class="h-route">' + tripPoints(x.from, x.to, via).map(function (id) { return esc(label(engine.place(id).name)); }).join(" → ") +
        (x.round ? " · round trip" : "") + "</span>" +
        '<span class="fare">' + (now !== null ? peso(now) : "—") + "</span>" +
        '<span class="h-meta">Class ' + cls + " · " + esc(when.toLocaleDateString("en-PH", { day: "numeric", month: "short", year: "numeric" })) +
        " " + esc(when.toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" })) + " " + changed + "</span>" +
        "</button></li>";
    }).join("") + '</ul><button id="clear-history" class="btn subtle" type="button">Clear history</button></div>';
    box.querySelectorAll("button[data-i]").forEach(function (b) {
      b.addEventListener("click", function () {
        var x = h[Number(b.getAttribute("data-i"))];
        showTab("trip");
        load(x.from, x.to, x.round, x.cls || 1, x.stops || []);
      });
    });
    // Two taps instead of confirm(): pop-up dialogs don't show inside every viewer.
    $("clear-history").addEventListener("click", function () {
      var b = $("clear-history");
      if (b.getAttribute("data-armed")) { store(HISTORY_KEY, []); renderHistory(); return; }
      b.setAttribute("data-armed", "1");
      b.textContent = "Tap again to clear all " + h.length + " trips";
      setTimeout(function () {
        if (document.body.contains(b)) { b.removeAttribute("data-armed"); b.textContent = "Clear history"; }
      }, 4000);
    });
  }

  /* ---------- Tips ---------- */
  function renderTips() {
    var tips = rates.tips || [];
    if (!tips.length) {
      $("tips").innerHTML = '<div class="card"><p class="empty">Tips are being added.</p></div>';
      return;
    }
    $("tips").innerHTML = tips.map(function (t) {
      return '<div class="card tip"><p class="card-title">' + esc(t.title) + "</p>" +
        "<ul>" + t.points.map(function (p) { return "<li>" + esc(p) + "</li>"; }).join("") + "</ul>" +
        (t.calls ? '<div class="calls">' + t.calls.map(function (c) {
          return '<a class="btn call" href="tel:' + esc(c.number.replace(/[^0-9+]/g, "")) + '">Call ' + esc(c.label) + "</a>";
        }).join("") + "</div>" : "") +
        (t.source ? '<p class="tip-src">Source: ' + esc(t.source) + "</p>" : "") + "</div>";
    }).join("");
  }

  /* ---------- Compare ---------- */
  function compare() {
    if (!current) return;
    var from = engine.place(current.from), to = engine.place(current.to), ours = current.go;
    var btn = $("compare"), out = $("compare-out");
    btn.disabled = true;
    out.textContent = "Asking Expressway.PH…";
    var q = "?origin=" + encodeURIComponent(engine.nodes[from.nodes[0]].xp) +
      "&dest=" + encodeURIComponent(engine.nodes[to.nodes[0]].xp) + "&class=" + vehicleClass;
    var http = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.CapacitorHttp;
    var request = http
      ? http.get({ url: COMPARE_API + q }).then(function (r) { return r.data; })
      : fetch(COMPARE_API + q).then(function (r) { return r.json(); });
    request.then(function (d) {
      if (!d || typeof d.totalToll !== "number") {
        out.textContent = "Expressway.PH has no route for this trip.";
        return;
      }
      var diff = ours.total - d.totalToll;
      if (diff === 0) {
        out.textContent = "Expressway.PH agrees: " + peso(d.totalToll) + ".";
      } else if (diff > 0) {
        out.textContent = "Expressway.PH says " + peso(d.totalToll) + ", " + peso(diff) + " less than ours. " +
          "Their data is from Feb 2026, before the July SLEX increase and the 2026 CALAX and C5 Link changes.";
      } else {
        out.textContent = "Expressway.PH says " + peso(d.totalToll) + ", " + peso(-diff) + " more than ours. " +
          "That's unexpected — worth checking this trip's rate.";
      }
    }).catch(function () {
      out.textContent = "Couldn't reach Expressway.PH from here (no internet, or this viewer blocks outside sites). " +
        "The calculator itself doesn't need it.";
    }).then(function () { btn.disabled = false; });
  }

  function footer() {
    var roads = rates.roads;
    var checked = Object.keys(roads).map(function (k) { return roads[k].checked; }).sort()[0];
    // A fold-out table instead of one long line of road names and dates.
    $("as-of").innerHTML = '<details class="as-of"><summary>Rate dates · last checked ' + esc(niceDate(checked)) + "</summary>" +
      '<table><thead><tr><th scope="col">Road</th><th scope="col">Rates in force from</th></tr></thead><tbody>' +
      Object.keys(roads).map(function (k) {
        return "<tr><td>" + esc(roads[k].name) + "</td><td>" + esc(niceDate(roads[k].asOf)) + "</td></tr>";
      }).join("") + "</tbody></table></details>";
    var stale = engine.staleRoads(new Date().toISOString().slice(0, 10), 6);
    if (stale.length) {
      $("stale").hidden = false;
      $("stale").textContent = "These rates were last checked over 6 months ago and may be out of date: " +
        stale.map(function (k) { return roads[k].name; }).join(", ") + ".";
    }
  }

  /* ---------- Version and What's new ---------- */
  var LOG = window.CHANGELOG || [];
  var VERSION = LOG.length ? LOG[0].version : "";
  function shortVersion(v) { return "v" + v.replace(/\.0$/, ""); }
  // Pages outside the tab bar (What's new, Buy me a coffee): hide every tab view.
  function showPage(id) {
    TABS.forEach(function (t) {
      $("tab-" + t).setAttribute("aria-selected", "false");
      $("view-" + t).hidden = true;
    });
    ["view-changelog", "view-support", "view-feedback"].forEach(function (v) { $(v).hidden = v !== id; });
    window.scrollTo(0, 0);
  }

  /* ---------- Send feedback ---------- */
  // A static site can't file GitHub issues itself (that needs a secret
  // token), so the message opens GitHub's own new-issue form, filled in; the
  // person presses Create there. Email is the fallback for people without a
  // GitHub account. Nothing is sent from the page.
  var fbKind = "Bug";
  function tripSummary() {
    if (!current) return "";
    return tripPoints(current.from, current.to, current.stops || []).map(function (id) { return label(engine.place(id).name); }).join(" → ") +
      " · Class " + vehicleClass + " · " + (current.round ? "round trip" : "one way") + " · app shows " + peso(current.total);
  }
  function feedbackParts() {
    var text = $("fb-text").value.trim();
    if (!text) return null;
    var trip = $("fb-include-trip").checked ? tripSummary() : "";
    var first = text.split("\n")[0];
    var title = "[" + fbKind + "] " + (first.length > 70 ? first.slice(0, 67) + "…" : first);
    var body = text + "\n\n---\n" +
      (trip ? "Trip: " + trip + (current ? "\nLink: " + shareLink(true) : "") + "\n" : "") +
      "App: Toll PH " + (VERSION ? shortVersion(VERSION) : "") + "\nBrowser: " + navigator.userAgent;
    return { title: title, body: body };
  }
  function showFeedback() {
    showPage("view-feedback");
    var trip = tripSummary();
    $("fb-include-trip").parentNode.hidden = !trip;
    $("fb-include-trip").checked = !!trip;
    $("fb-trip-preview").textContent = trip ? "Trip on screen: " + trip : "";
    $("fb-out").textContent = "";
  }
  // A screenshot can't be uploaded from this page (there's no server). It is
  // kept in memory only and goes out through the phone's share menu (email
  // with it attached), or the sender adds it on GitHub or in their email.
  var fbShot = null;
  function canShareShot() {
    try { return !!(fbShot && navigator.canShare && navigator.share && navigator.canShare({ files: [fbShot] })); } catch (e) { return false; }
  }
  function setShot(file) {
    var old = $("fb-shot-img").src;
    if (old && old.indexOf("blob:") === 0) URL.revokeObjectURL(old);
    fbShot = file && /^image\//.test(file.type) ? file : null;
    $("fb-shot-preview").hidden = !fbShot;
    $("fb-shot-label").textContent = fbShot ? "Change screenshot" : "+ Add a screenshot";
    $("fb-shot-img").src = fbShot ? URL.createObjectURL(fbShot) : "";
    $("fb-shot-name").textContent = fbShot ? fbShot.name : "";
    $("fb-email").textContent = fbShot && canShareShot() ? "Email with screenshot" : "No GitHub account? Email instead";
    $("fb-out").textContent = "";
  }
  $("fb-shot").addEventListener("change", function () { setShot(this.files && this.files[0]); this.value = ""; });
  $("fb-shot-remove").addEventListener("click", function () { setShot(null); });
  function sendFeedback(how) {
    var f = feedbackParts(), out = $("fb-out");
    if (!f) { out.innerHTML = '<span class="warn-text">Type your message first.</span>'; $("fb-text").focus(); return; }
    if (fbShot) f.body = f.body.replace("\n---\n", "\n(Screenshot attached)\n---\n");
    var url = how === "github"
      ? FEEDBACK_ISSUES + "?title=" + encodeURIComponent(f.title) + "&body=" + encodeURIComponent(f.body)
      : "mailto:" + FEEDBACK_EMAIL + "?subject=" + encodeURIComponent("Toll PH: " + f.title) + "&body=" + encodeURIComponent(f.body);
    var mail = "<a href=\"mailto:" + esc(FEEDBACK_EMAIL) + "\">" + esc(FEEDBACK_EMAIL) + "</a>";
    if (how === "github") {
      window.open(url, "_blank", "noopener");
      out.innerHTML = "GitHub opened in a new tab with your message. " +
        (fbShot ? "<strong>To add your screenshot:</strong> tap the message box there, then <strong>Paste, drop, or click to add files</strong> under it and pick the picture. " : "") +
        "Press <strong>Create</strong> to send it. " +
        "Didn't open? <a href=\"" + esc(url) + "\" target=\"_blank\" rel=\"noopener\">Open GitHub</a>.";
    } else if (canShareShot()) {
      // The share menu has no "To" field, so the address goes in the message too.
      navigator.share({ files: [fbShot], title: "Toll PH: " + f.title, text: "To: " + FEEDBACK_EMAIL + "\n\n" + f.body }).then(function () {
        out.innerHTML = "Done. If your email app opened, check it's going to " + mail + ".";
      }, function (e) {
        if (e && e.name === "AbortError") { out.textContent = ""; return; }
        location.href = url;
        out.innerHTML = "Your email app should open with the message. Attach your screenshot there, then send it to " + mail + ".";
      });
      out.innerHTML = "Pick your email app (Gmail, for example) and send it to " + mail + ". The screenshot is attached.";
    } else {
      location.href = url;
      out.innerHTML = "Your email app should open with the message ready to send." +
        (fbShot ? " <strong>Attach your screenshot</strong> there before sending (this browser can't attach it for you)." : "") +
        " Nothing happened? Email it to " + mail + ".";
    }
  }
  document.querySelectorAll(".fb-kinds [data-kind]").forEach(function (b) {
    b.addEventListener("click", function () {
      fbKind = b.getAttribute("data-kind");
      document.querySelectorAll(".fb-kinds [data-kind]").forEach(function (x) { x.setAttribute("aria-checked", String(x === b)); });
    });
  });
  $("feedback-foot").addEventListener("click", showFeedback);
  $("feedback-back").addEventListener("click", function () { showTab("trip"); });
  $("fb-github").addEventListener("click", function () { sendFeedback("github"); });
  $("fb-email").addEventListener("click", function () { sendFeedback("email"); });
  function showSupport() { showPage("view-support"); }
  $("support-top").addEventListener("click", showSupport);
  $("support-foot").addEventListener("click", showSupport);
  $("support-back").addEventListener("click", function () { showTab("trip"); });
  function showChangelog() {
    showPage("view-changelog");
    $("changelog-phase").textContent = "Toll PH " + shortVersion(VERSION) + " · " + (window.TOLLPH_PHASE || "") +
      ". Open to everyone, still being checked on real trips. Version 1.0 comes once real drivers have confirmed it.";
    // Newest version open, the rest folded, as in the Calendar app.
    $("changelog").innerHTML = LOG.map(function (e, i) {
      return '<details class="cl-entry"' + (i === 0 ? " open" : "") + "><summary>" +
        '<span class="cl-ver">' + esc(shortVersion(e.version)) + "</span>" +
        '<span class="cl-head">' + esc(e.title) + '<span class="leads">' + esc(niceDate(e.date)) + "</span></span></summary><ul>" +
        e.items.map(function (it) {
          return "<li><strong>" + esc(it[0]) + "</strong>" + (it[1] ? " " + esc(it[1]) : "") + "</li>";
        }).join("") + "</ul></details>";
    }).join("");
    window.scrollTo(0, 0);
  }
  if (VERSION) {
    $("verbadge").textContent = shortVersion(VERSION) + " · BETA";
    $("app-version").innerHTML = "Toll PH " + esc(shortVersion(VERSION)) + " (" + esc((window.TOLLPH_PHASE || "").toLowerCase()) +
      ') · <button type="button" class="linkish" id="foot-whatsnew">What\'s new</button>';
    $("verbadge").addEventListener("click", showChangelog);
    $("foot-whatsnew").addEventListener("click", showChangelog);
  } else {
    $("verbadge").hidden = true;
  }
  $("changelog-back").addEventListener("click", function () { showTab("trip"); });

  // Open a trip link: the trip, its fuel figures and the map link it came from.
  function openLinked(t) {
    usedMapLink = t.map ? { url: t.map, app: /waze\.com/i.test(t.map) ? "Waze" : "Google Maps", from: t.from, to: t.to } : null;
    load(t.from, t.to, t.round, t.cls, t.stops);
    applyLinkFuel(t.fuel);
    $("search-note").textContent = "";
    if (t.map) showLinkSummary(t.map);
  }

  /* ---------- Start-up ---------- */
  fill(fromSel, "from");
  renderPopular();
  var fuel = recall(FUEL_KEY);
  if (fuel) { $("fuel-kml").value = fuel.kml || ""; $("fuel-price").value = fuel.price || ""; }
  var linked = readToken(), saved = recall(STORE_KEY);
  setClass((linked && linked.cls) || (saved && saved.cls) || 1, true);
  renderStopRows();
  if (linked) openLinked(linked);
  else if (saved) load(saved.from, saved.to, saved.round, undefined, saved.stops || []);
  else update("init");
  footer();

  // Picking a plaza by hand replaces any town chosen for that end.
  fromSel.addEventListener("change", function () { ends.from = null; $("search-note").textContent = ""; update("from"); });
  toSel.addEventListener("change", function () { ends.to = null; $("search-note").textContent = ""; update("to"); });
  roundBox.addEventListener("change", function () { update("round"); });
  $("swap").addEventListener("click", function () {
    var a = fromSel.value, b = toSel.value;
    var opt = fromSel.querySelector('option[value="' + CSS.escape(b) + '"]');
    if (!b || !opt || opt.disabled) return; // can't start at an exit-only plaza
    load(b, a, roundBox.checked, undefined, activeStops().reverse()); // stops in reverse order for the way back
  });
  $("compare").addEventListener("click", compare);
  window.addEventListener("hashchange", function () {
    var t = readToken();
    if (t) { showTab("trip"); openLinked(t); }
  });

  // What the map screen uses: it reads and sets the same From / To as the pickers.
  window.TollApp = {
    engine: engine,
    label: label,
    money: peso,
    selection: function () { return { from: fromSel.value, to: toSel.value, stops: activeStops() }; },
    // Tapping a new start on the map begins a fresh trip, so stops are cleared then.
    select: function (fromId, toId) { load(fromId, toId, roundBox.checked, undefined, toId ? undefined : []); },
    reachable: function (fromId) { return engine.reachableFrom(fromId, vehicleClass); },
    quote: quote,
    // The selected trip through its stops: {total, charges, legs} or null.
    trip: function () {
      if (!fromSel.value || !toSel.value) return null;
      var t = tripQuote(tripPoints(fromSel.value, toSel.value, activeStops()));
      return t.failed !== undefined ? null : t;
    },
    showTrip: function () { showTab("trip"); },
    showTab: showTab,
    classes: function () { return rates.classes || {}; },
    // A saved vehicle sets the class and the fuel figure. On start-up a shared
    // trip link wins over the car in use, since the link names its own class.
    applyVehicle: function (v, startup) {
      if (startup && linked) return;
      setClass(Number(v.cls) || 1, true);
      if (v.kml) $("fuel-kml").value = v.kml;
      update("from");
    }
  };
  if (window.TollMap) window.TollMap.init(window.TollApp);
  if (window.TollVehicles) window.TollVehicles.init(window.TollApp);
})();
