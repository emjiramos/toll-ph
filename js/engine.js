/*
 * Toll fare engine. No UI, no network: give it the rate file (window.RATES)
 * and it answers "what does a trip from place A to place B cost?".
 *
 * Terms
 *   node   - one plaza on one road's table (e.g. "slex.buendia")
 *   place  - what a person picks: one or more nodes that are the same spot on
 *            different roads, joined by rates.links (Buendia is on both the
 *            Skyway 1-2 + SLEX table and the Stage 3 table)
 *   charge - one toll transaction: entry and exit on the same road's table
 *
 * A trip is the cheapest chain of charges from the start place to the end
 * place, never two charges in a row on the same table (one table is one
 * transaction; splitting it isn't a real option).
 */
(function (root) {
  "use strict";

  function TollEngine(rates) {
    this.rates = rates;
    this.nodes = {};      // id -> {id, name, road, line, lat, lng, xp}
    this.systems = {};    // id -> {id, road, fares: {"a>b": [c1,c2,c3]}, status}
    this.outgoing = {};   // node id -> [{to, system, fare}]
    this.incoming = {};   // node id -> count
    this.placeOf = {};    // node id -> place id
    this.places = [];     // [{id, name, nodes: [...], roads: [...], group}]
    this._build();
  }

  TollEngine.prototype._build = function () {
    var self = this;
    Object.keys(this.rates.roads).forEach(function (roadId) {
      var road = self.rates.roads[roadId];
      road.nodes.forEach(function (n) {
        self.nodes[n.id] = {
          id: n.id, name: n.name, road: roadId, line: n.line, order: n.order,
          lat: n.lat, lng: n.lng, xp: n.xp,
          km: typeof n.km === "number" ? n.km : null,
          leadsTo: n.leadsTo || [], note: n.note || "", noteEnter: n.noteEnter || "", noteExit: n.noteExit || ""
        };
        self.outgoing[n.id] = [];
        self.incoming[n.id] = 0;
      });
      road.systems.forEach(function (s) {
        var sys = { id: s.id, road: roadId, fares: {}, status: s.status };
        function add(a, b, fare, key) {
          sys.fares[a + ">" + b] = { fare: fare, key: key };
          self.outgoing[a].push({ to: b, system: s.id, fare: fare, key: key });
          self.incoming[b] += 1;
        }
        Object.keys(s.fares).forEach(function (k) {
          var p = k.split("|");
          add(p[0], p[1], s.fares[k], k);
          add(p[1], p[0], s.fares[k], k);
        });
        Object.keys(s.oneWay).forEach(function (k) {
          var p = k.split(">");
          add(p[0], p[1], s.oneWay[k], k);
        });
        self.systems[s.id] = sys;
      });
    });

    // Merge linked nodes into places.
    var placeIdx = {}, placeMeta = {};
    (this.rates.links || []).forEach(function (l) {
      var pid = placeIdx[l.a] || placeIdx[l.b] || ("place." + l.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"));
      placeIdx[l.a] = pid;
      placeIdx[l.b] = pid;
      placeMeta[pid] = { name: l.name, junction: !!l.junction };
    });
    var byId = {};
    Object.keys(this.nodes).forEach(function (id) {
      var n = self.nodes[id];
      var pid = placeIdx[id] || ("place." + id);
      if (!byId[pid]) {
        var meta = placeMeta[pid] || {};
        byId[pid] = {
          id: pid, name: meta.name || n.name, nodes: [], roads: [], group: groupOf(n),
          // A junction only joins two roads; nobody gets on or off there.
          hidden: !!meta.junction
        };
        self.places.push(byId[pid]);
      }
      byId[pid].nodes.push(id);
      if (byId[pid].roads.indexOf(n.road) < 0) byId[pid].roads.push(n.road);
      self.placeOf[id] = pid;
    });
    this.places.forEach(function (p) {
      p.canEnter = p.nodes.some(function (id) { return self.outgoing[id].length > 0; });
      p.canExit = p.nodes.some(function (id) { return self.incoming[id] > 0; });
    });
    this._placeById = byId;
  };

  // Which heading a place is listed under in the pickers.
  function groupOf(n) {
    if (n.road === "skyway3") return "Skyway Stage 3 (Buendia – Balintawak)";
    if (n.road === "naiax") return "NAIAX (airport)";
    if (n.road === "cavitex") return "CAVITEX (Manila – Cavite)";
    if (n.road === "calax") return "CALAX (Mamplasan – Silang)";
    if (n.road === "nlex") return "NLEX (Balintawak – Sta. Ines)";
    if (n.line === "skyway") return "Skyway (elevated, Buendia – Alabang)";
    if (n.line === "mcx") return "MCX";
    if (n.line === "atgrade") return "SLEX at-grade (Magallanes – Sucat)";
    return "SLEX (Bicutan – Sto. Tomas)";
  }

  TollEngine.prototype.place = function (id) { return this._placeById[id]; };

  /*
   * Cheapest trip from place a to place b for vehicle class cls (1-3).
   * Returns {total, charges: [{road, roadName, from, to, fare, status, rfid}]}
   * or null when there is no way to make that trip.
   */
  TollEngine.prototype.quote = function (fromPlace, toPlace, cls) {
    var self = this, c = cls - 1;
    var from = this._placeById[fromPlace], to = this._placeById[toPlace];
    if (!from || !to || fromPlace === toPlace) return null;
    var goal = {};
    to.nodes.forEach(function (id) { goal[id] = true; });

    // Dijkstra over (node, system of the last charge). Ties go to fewer charges.
    var best = {}, queue = [];
    function push(node, lastSys, cost, steps, prev, edge) {
      var key = node + "#" + (lastSys || "");
      var cur = best[key];
      if (cur && (cur.cost < cost || (cur.cost === cost && cur.steps <= steps))) return;
      best[key] = { cost: cost, steps: steps, prev: prev, edge: edge, node: node, lastSys: lastSys };
      queue.push(key);
    }
    from.nodes.forEach(function (id) { push(id, null, 0, 0, null, null); });
    var found = null;
    while (queue.length) {
      queue.sort(function (x, y) {
        return best[x].cost - best[y].cost || best[x].steps - best[y].steps;
      });
      var key = queue.shift(), st = best[key];
      if (goal[st.node] && st.steps > 0) { found = key; break; }
      // Charges starting here, on a different table than the last one.
      self.outgoing[st.node].forEach(function (e) {
        if (e.system === st.lastSys) return;
        push(e.to, e.system, st.cost + e.fare[c], st.steps + 1, key, e);
      });
      // Walk across to the same place on another road (no cost).
      var pid = self.placeOf[st.node];
      self._placeById[pid].nodes.forEach(function (other) {
        if (other !== st.node) push(other, st.lastSys, st.cost, st.steps, key, null);
      });
    }
    if (!found) return null;

    var charges = [];
    for (var k = found; k; k = best[k].prev) {
      var b = best[k];
      if (!b.edge) continue;
      var prevNode = best[b.prev].node;
      var sys = self.systems[b.edge.system];
      var road = self.rates.roads[sys.road];
      var op = self.rates.operators[road.operator] || {};
      var st = sys.status[b.edge.key] || {};
      charges.unshift({
        road: sys.road,
        roadName: road.name,
        system: b.edge.system,
        fromId: prevNode,
        toId: b.node,
        from: self.nodes[prevNode].name,
        to: self.nodes[b.node].name,
        fare: b.edge.fare[c],
        status: st.s || "unknown",
        since: st.from || road.asOf,
        prevFare: st.prev ? st.prev[c] : null,
        prevFrom: st.prevFrom || null,
        rfid: op.rfid || "",
        tag: op.primary || "",
        operator: op.name || "",
        charging: road.charging || "",
        direction: self.direction(prevNode, b.node),
        km: (self.distance(prevNode, b.node) || {}).km || null,
        kmApprox: !!(self.distance(prevNode, b.node) || {}).approx,
        passing: self.passing(b.edge.system, prevNode, b.node, c)
      });
    }
    var total = charges.reduce(function (t, ch) { return t + ch.fare; }, 0);
    return { total: total, charges: charges };
  };

  /*
   * Travel direction of a charge, as the road's own labels say it
   * (rates.roads[r].directions = {up: "...", down: "..."}, "up" meaning
   * increasing km, or increasing list order when km isn't known).
   */
  TollEngine.prototype.direction = function (a, b) {
    var na = this.nodes[a], nb = this.nodes[b];
    var road = this.rates.roads[na.road], dirs = road.directions || {};
    var byKm = road.directionBy !== "order" && na.km !== null && nb.km !== null;
    var diff = byKm ? nb.km - na.km : nb.order - na.order;
    if (!diff) return "";
    return diff > 0 ? (dirs.up || "") : (dirs.down || "");
  };

  /*
   * Distance between two plazas on the same road: from km posts where both
   * have one, otherwise estimated along the plazas' map positions (straight
   * lines between plazas in road order, +10% for curves). Returns
   * {km, approx} or null when neither works.
   */
  TollEngine.prototype.distance = function (a, b) {
    var na = this.nodes[a], nb = this.nodes[b];
    if (na.km !== null && nb.km !== null) {
      return { km: Math.round(Math.abs(nb.km - na.km) * 10) / 10, approx: false };
    }
    var self = this;
    var path = Object.keys(this.nodes).map(function (id) { return self.nodes[id]; }).filter(function (n) {
      return n.road === na.road && n.line === na.line && n.order > Math.min(na.order, nb.order) && n.order < Math.max(na.order, nb.order);
    }).sort(function (x, y) { return x.order - y.order; });
    path = [na].concat(na.order < nb.order ? path : path.reverse(), [nb]);
    if (path.some(function (n) { return typeof n.lat !== "number"; })) return null;
    var total = 0;
    for (var i = 1; i < path.length; i++) total += haversine(path[i - 1], path[i]);
    return { km: Math.round(total * 1.1 * 10) / 10, approx: true };
  };

  function haversine(p, q) {
    var R = 6371, rad = Math.PI / 180;
    var dLat = (q.lat - p.lat) * rad, dLng = (q.lng - p.lng) * rad;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(p.lat * rad) * Math.cos(q.lat * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  /*
   * Exits you drive past on a charge from a to b, each with what it would
   * cost to leave there instead. Only plazas that really are exits from a on
   * the same table, lying between a and b by km, are listed.
   */
  TollEngine.prototype.passing = function (systemId, a, b, c) {
    var self = this, na = this.nodes[a], nb = this.nodes[b];
    if (na.km === null || nb.km === null) return [];
    var lo = Math.min(na.km, nb.km), hi = Math.max(na.km, nb.km);
    var lines = {};
    lines[na.line] = lines[nb.line] = lines.shared = true;
    var out = [];
    this.outgoing[a].forEach(function (e) {
      if (e.system !== systemId || e.to === b) return;
      var n = self.nodes[e.to];
      if (n.km === null || n.km <= lo || n.km >= hi || !lines[n.line]) return;
      out.push({ id: n.id, name: n.name, km: n.km, fare: e.fare[c], leadsTo: n.leadsTo });
    });
    out.sort(function (x, y) { return na.km < nb.km ? x.km - y.km : y.km - x.km; });
    return out;
  };

  /* Every trip you can make from a place, cheapest route each, for the fare list. */
  TollEngine.prototype.faresFrom = function (fromPlace, cls) {
    var self = this, out = [];
    this.places.forEach(function (p) {
      if (p.id === fromPlace || !p.canExit || p.hidden) return;
      var q = self.quote(fromPlace, p.id, cls);
      if (q) out.push({ place: p, quote: q });
    });
    return out;
  };

  /* Straight-line km between two map points. */
  TollEngine.prototype.kmBetween = function (p, q) { return haversine(p, q); };

  /* Straight-line km from a map point to a place's plaza, or Infinity. */
  TollEngine.prototype.kmTo = function (pt, place) {
    var self = this, best = Infinity;
    place.nodes.forEach(function (id) {
      var n = self.nodes[id];
      if (typeof n.lat === "number") best = Math.min(best, haversine(pt, n));
    });
    return best;
  };

  /*
   * Road data (www/data/roadkm.js, from OpenStreetMap routing): drive km and
   * minutes between each town and its nearest plazas. With it the planner
   * picks entries the way a map app does. Call once after creating the engine.
   */
  TollEngine.prototype.useRoads = function (roadkm, towns) {
    if (!roadkm || !towns || roadkm.towns.length !== towns.length) return;
    var self = this;
    this.roads = {
      towns: towns,
      data: roadkm.towns,
      plazas: roadkm.plazas.map(function (id) { return self._placeById[id] || null; })
    };
  };

  /*
   * Pick toll entry and exit for a trip between two map points (a town, a Plus
   * Code, a Google Maps or Waze link). Either end may be a fixed place id.
   *
   * With road data for at least one end, it keeps the FASTEST WHOLE TRIP: drive
   * to the entry + time on the toll roads + drive from the exit, like a map app
   * (a Quezon town to Taal enters STAR at Ibaan, not Sto. Toribio or Lipa). Only
   * near-exact ties (TIE_MIN) go to the cheaper toll: the aim is to predict what
   * you will pay following your map app, which takes the fastest route.
   *
   * Without road data (places far from any expressway), it falls back to the
   * plazas nearest in a straight line, least driving off the toll roads.
   *
   * Returns {from, to, offFrom, offTo, off, fits, quote} or null. offFrom/offTo
   * are km off the toll roads. fits is false when the toll roads don't help:
   * driving to and from them is about as long as just driving there.
   */
  TollEngine.prototype.plan = function (start, end, cls, opts) {
    var self = this, k = (opts && opts.candidates) || 6;
    var ins = this.roadCandidates(start, "to", "canEnter"), outs = this.roadCandidates(end, "from", "canExit");
    if (ins || outs) {
      ins = ins || this.lineCandidates(start, "canEnter", k);
      outs = outs || this.lineCandidates(end, "canExit", k);
      var best = null;
      ins.forEach(function (a) {
        outs.forEach(function (b) {
          if (a.place.id === b.place.id) return;
          var q = self.quote(a.place.id, b.place.id, cls);
          if (!q) return;
          var mins = a.min + self.tollMinutes(q) + b.min;
          if (!best || mins < best.mins - TIE_MIN || (Math.abs(mins - best.mins) <= TIE_MIN && q.total < best.quote.total)) {
            best = { from: a.place.id, to: b.place.id, offFrom: a.km, offTo: b.km, mins: mins, quote: q };
          }
        });
      });
      if (!best) return null;
      best.off = best.offFrom + best.offTo;
      // Toll roads help when the drive to and from them is clearly shorter than
      // driving there (roads ~1.3x a straight line), or when the toll-road part
      // is at least half as long as that drive. The second test covers trips around
      // Manila Bay, where the straight line crosses water (Bataan to Cavite).
      var tollKm = self.tollKm(best.from, best.to);
      best.fits = !(typeof start === "object" && typeof end === "object") ||
        best.off < ROAD_FACTOR * this.kmBetween(start, end) || tollKm >= TOLL_SHARE * best.off;
      return best;
    }
    return this.planByLine(start, end, cls, k);
  };
  // Roads are about this much longer than a straight line (Quezon to Taal:
  // 105 km by road, 82 km straight). Used to judge whether toll roads help.
  var ROAD_FACTOR = 1.3;
  var TIE_MIN = 1, TOLL_SHARE = 0.5;
  // Speeds for the time comparison. The road data's times assume empty roads,
  // so they are stretched by LOCAL_TRAFFIC; expressways run near their 100 km/h
  // limit outside Metro Manila. Tuned against Google Maps (car) on 2026-11-09.
  var LOCAL_KMH = 40, TOLL_KMH = 95, LOCAL_TRAFFIC = 1.6;

  // Minutes on the toll roads for a quote (km posts, else plaza positions).
  TollEngine.prototype.tollMinutes = function (q) {
    var self = this;
    return q.charges.reduce(function (t, c) {
      var km = c.km || haversine(self.nodes[c.fromId], self.nodes[c.toId]) * 1.1;
      return t + km / TOLL_KMH * 60;
    }, 0);
  };

  // Plazas near a point in a straight line: [{place, km, min}].
  TollEngine.prototype.lineCandidates = function (pt, want, k) {
    var self = this;
    if (typeof pt === "string") return [{ place: this.place(pt), km: 0, min: 0 }];
    return this.places.filter(function (p) { return !p.hidden && p[want]; })
      .map(function (p) { var km = self.kmTo(pt, p); return { place: p, km: km, min: km * ROAD_FACTOR / LOCAL_KMH * 60 }; })
      .filter(function (x) { return isFinite(x.km); })
      .sort(function (a, b) { return a.km - b.km; }).slice(0, k);
  };

  // Plazas near a point by road, via the nearest town with road data (within
  // NEAR_TOWN_KM; the short hop to that town is added as a straight line).
  // Returns null when there is no road data for this point.
  var NEAR_TOWN_KM = 12;
  TollEngine.prototype.roadCandidates = function (pt, dir, want) {
    var r = this.roads;
    if (!r || !pt || typeof pt !== "object") return null;
    var best = -1, bestKm = Infinity;
    for (var i = 0; i < r.towns.length; i++) {
      if (!r.data[i]) continue;
      var t = r.towns[i], km = haversine(pt, { lat: t[2], lng: t[3] });
      if (km < bestKm) { bestKm = km; best = i; }
    }
    if (best < 0 || bestKm > NEAR_TOWN_KM) return null;
    // The road data starts at the town's centre, not at the point itself. Shift
    // each plaza's drive by how much nearer or farther the point is from that
    // plaza than the town centre is, so a point beside one exit picks it (Air
    // Residences, Makati: Buendia, 650 m away, not Magallanes; Google 2026-11-29).
    var self = this, town = { lat: r.towns[best][2], lng: r.towns[best][3] };
    var all = r.data[best][dir === "to" ? 0 : 1].map(function (c) {
      var place = r.plazas[c[0]];
      if (!place) return { place: null };
      var near = self.kmTo(pt, place), shift = (near - self.kmTo(town, place)) * ROAD_FACTOR;
      if (!isFinite(shift)) shift = bestKm * ROAD_FACTOR;
      var km = Math.max(c[1] + shift, near), min = c[2] * LOCAL_TRAFFIC + shift / LOCAL_KMH * 60;
      return { place: place, km: km, min: Math.max(min, near / LOCAL_KMH * 60) };
    }).filter(function (x) { return x.place && !x.place.hidden; });
    // The router was free to use expressways, so some "drives to a plaza" are
    // really another plaza + a ride on the expressway (Lipa City to Mamplasan =
    // Lipa plaza + STAR + SLEX). Drop a plaza when reaching it is about as far
    // as reaching a nearer one and riding the toll road from there.
    var list = all.filter(function (x) {
      if (!x.place[want]) return false;
      return !all.some(function (y) {
        if (y === x) return false;
        var exp = dir === "to" ? self.tollKm(y.place.id, x.place.id) : self.tollKm(x.place.id, y.place.id);
        return exp > 0 && x.km >= y.km + VIA_SHARE * exp;
      });
    });
    return list.length ? list : null;
  };
  // A plaza counts as "reached via the expressway" when its road distance is
  // at least the nearer plaza's plus this share of the toll-road km between them.
  var VIA_SHARE = 0.85;

  // Toll-road km between two places (0 when there's no toll route). Cached.
  TollEngine.prototype.tollKm = function (a, b) {
    var key = a + ">" + b, c = (this._tollKm = this._tollKm || {});
    if (!(key in c)) {
      var q = this.quote(a, b, 1), self = this;
      c[key] = !q ? 0 : q.charges.reduce(function (t, ch) {
        return t + (ch.km || haversine(self.nodes[ch.fromId], self.nodes[ch.toId]) * 1.1);
      }, 0);
    }
    return c[key];
  };

  /*
   * Fallback planner by straight lines: the pair with the least driving off the
   * toll roads; ties go to the cheaper. Then, on roads marked skipShortLeg
   * (STAR), skip a short first or last stretch whose plaza is about as close.
   */
  TollEngine.prototype.planByLine = function (start, end, cls, k) {
    var self = this;
    var ins = this.lineCandidates(start, "canEnter", k), outs = this.lineCandidates(end, "canExit", k), best = null;
    ins.forEach(function (a) {
      outs.forEach(function (b) {
        if (a.place.id === b.place.id) return;
        var q = self.quote(a.place.id, b.place.id, cls);
        if (!q) return;
        var off = a.km + b.km;
        if (!best || off < best.off - 0.5 || (Math.abs(off - best.off) <= 0.5 && q.total < best.quote.total)) {
          best = { from: a.place.id, to: b.place.id, offFrom: a.km, offTo: b.km, off: off, quote: q };
        }
      });
    });
    if (!best) return null;
    // Don't ride a short stretch of another toll road just because its plaza is
    // a little closer (Quezon to Manila entering STAR at Malvar to reach SLEX
    // at Sto. Tomas). The exit end goes first so the entry is judged on the final route.
    var s = typeof start === "string" ? null : start, e = typeof end === "string" ? null : end;
    var q = best.quote, n = q.charges.length;
    if (e && n > 1) {
      var lastStart = self.place(self.placeOf[q.charges[n - 1].fromId]);
      var viaLast = skip(e, best.offTo, lastStart, q.charges[n - 1]);
      var qx = viaLast && self.quote(best.from, lastStart.id, cls);
      if (qx) best = { from: best.from, to: lastStart.id, offFrom: best.offFrom, offTo: viaLast, quote: qx };
    }
    q = best.quote; n = q.charges.length;
    if (s && n > 1) {
      var firstEnd = self.place(self.placeOf[q.charges[0].toId]);
      var viaFirst = skip(s, best.offFrom, firstEnd, q.charges[0]);
      var qy = viaFirst && self.quote(firstEnd.id, best.to, cls);
      if (qy) best = { from: firstEnd.id, to: best.to, offFrom: viaFirst, offTo: best.offTo, quote: qy };
    }
    best.off = best.offFrom + best.offTo;
    best.fits = !(s && e) || best.off < this.kmBetween(s, e);
    return best;

    // km to the other plaza if it's worth going there directly, else 0.
    function skip(pt, km, place, charge) {
      if (place.hidden) return 0;
      var direct = self.kmTo(pt, place);
      var leg = haversine(self.nodes[charge.fromId], self.nodes[charge.toId]);
      if (leg > SKIP_MAX_KM || !self.rates.roads[charge.road].skipShortLeg) return 0;
      return isFinite(direct) && direct <= km + leg * SKIP_SHARE ? direct : 0;
    }
  };
  // Skip only on roads whose data allows it (skipShortLeg, set for STAR in
  // guide.json), only when driving to the other plaza directly adds at most half
  // the stretch you'd ride, and only on stretches up to 20 km.
  var SKIP_SHARE = 0.5, SKIP_MAX_KM = 20;

  /* Places reachable as an exit from fromPlace (for greying out the To list). */
  TollEngine.prototype.reachableFrom = function (fromPlace, cls) {
    var self = this, out = {};
    this.places.forEach(function (p) {
      if (p.id !== fromPlace && p.canExit && !p.hidden && self.quote(fromPlace, p.id, cls)) out[p.id] = true;
    });
    return out;
  };

  /* Roads whose fares were last confirmed more than `months` ago. */
  TollEngine.prototype.staleRoads = function (today, months) {
    var self = this, limit = new Date(today);
    limit.setMonth(limit.getMonth() - (months || 6));
    return Object.keys(this.rates.roads).filter(function (r) {
      var checked = self.rates.roads[r].checked;
      return !checked || new Date(checked) < limit;
    });
  };

  root.TollEngine = TollEngine;
  if (typeof module !== "undefined" && module.exports) module.exports = TollEngine;
})(typeof window !== "undefined" ? window : globalThis);
