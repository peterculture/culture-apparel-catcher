/* The Catch -- DEMO DATA for previews (2026-12-04, Anthony: "Put some mock data on the preview").
 *
 * ON only when BOTH hold:
 *   - the address is a PREVIEW copy (<branch>.culture-apparel-catcher.pages.dev / <id>.culture-apparel-catcher.pages.dev)
 *     or this computer (localhost) -- never the live app's own address;
 *   - the link has ?demo=1 (remembered for this tab; ?demo=0 turns it off).
 * Then every /api/ call is answered HERE, in the tablet's browser, with sample orders: nothing reaches Salesforce,
 * nothing is saved. Any PIN signs in. Saving a box / misprint / finish answers "demo: nothing saved".
 * A red DEMO DATA strip sits across the top so nobody mistakes it for the real board.
 * Loaded before app.js; when it's off it does nothing at all.
 */
(function () {
  "use strict";
  var host = location.hostname;
  var preview = /^[a-z0-9-]+\.culture-apparel-catcher\.pages\.dev$/i.test(host) || host === "localhost" || host === "127.0.0.1";
  var q = /[?&]demo=([01])/.exec(location.search);
  try {
    if (q) sessionStorage.setItem("catchDemo", q[1]);
    if (!preview || sessionStorage.getItem("catchDemo") !== "1") return;
  } catch (e) { if (!preview || !q || q[1] !== "1") return; }
  window.CATCH_DEMO = true;

  var DAY = 86400000, now = Date.now();
  var iso = function (ms) { return new Date(ms).toISOString(); };
  var SIZE_ORDER = ["YXS", "YS", "YM", "YL", "YXL", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL", "OSFA"];

  /** line: [product, color, family, {size: qty}]; box: [name, type, [[lineIndex, size, qty, extra?], ...]] */
  function order(id, num, customer, orderName, delivery, daysAgo, lineDefs, boxDefs, opts) {
    opts = opts || {};
    var lines = lineDefs.map(function (l) {
      var sizes = Object.keys(l[3]).sort(function (a, b) { return SIZE_ORDER.indexOf(a) - SIZE_ORDER.indexOf(b); })
        .map(function (s) { return { size: s, qty: l[3][s], boxed: 0, misprinted: 0, damaged: 0 }; });
      return { product: l[0], color: l[1], family: l[2], sizes: sizes, extras: [], total: sizes.reduce(function (a, s) { return a + s.qty; }, 0) };
    });
    var extraBoxed = 0;
    var boxes = boxDefs.map(function (b, i) {
      var counts = b[2].map(function (c) { return { line: c[0], size: c[1], qty: c[2], extra: !!c[3] }; });
      counts.forEach(function (c) {
        var l = lines[c.line];
        if (c.extra) { var e = l.extras.filter(function (x) { return x.size === c.size; })[0]; if (!e) l.extras.push(e = { size: c.size, boxed: 0 }); e.boxed += c.qty; extraBoxed += c.qty; }
        else { var s = l.sizes.filter(function (x) { return x.size === c.size; })[0]; if (s) s.boxed += c.qty; }
      });
      var qty = counts.reduce(function (a, c) { return a + c.qty; }, 0);
      var text = lines.length > 1
        ? counts.map(function (c) { return lines[c.line].product + ": " + c.size + " " + c.qty + (c.extra ? " (extra)" : ""); }).join(" | ") + " = " + qty
        : counts.map(function (c) { return c.size + " " + c.qty + (c.extra ? " (extra)" : ""); }).join(" · ") + " = " + qty;
      var at = now - daysAgo * DAY + i * 600000;
      return { id: id + "-B" + (i + 1), name: b[0], type: b[1], qty: qty, sizes: text, counts: counts, at: iso(at), by: "Demo Catcher", countedBy: "Demo Catcher",
        lastModified: iso(at), editableUntil: iso(at + 7 * DAY), editable: true };
    });
    var total = lines.reduce(function (a, l) { return a + l.total; }, 0);
    return { id: id, num: num, orderNumber: "000" + id.slice(-5), customer: customer, orderName: orderName,
      printDate: iso(now - daysAgo * DAY), printer: "Culture Apparel", delivery: delivery, specs: opts.specs || "",
      misprintTotal: 0, misprintDetails: "", artworkUrl: null, lastModified: iso(now - daysAgo * DAY),
      inProduction: !opts.done, status: opts.done ? "Post-Production" : "Production",
      finished: !!opts.done, finishedCount: opts.done ? boxes.length : null, activated: false,
      lines: lines, sizeChangesText: "", sizeSwapAnswer: "", total: total, extraBoxed: extraBoxed, boxes: boxes };
  }
  var SHIP = { key: "shipping", label: "SHIPPING" }, PICK = { key: "pickup", label: "PICKUP" }, DELIV = { key: "delivery", label: "DELIVERY" };
  var STD = "Standard Culture Box", SMALL = "Small Box", LARGE = "Large Box";

  var bigBoxes = [];
  for (var i = 0; i < 22; i++) bigBoxes.push(i < 20 ? ["Tees " + (i + 1), STD, [[0, "M", 15], [0, "L", 15], [0, "XL", 10]]] : ["Tees " + (i + 1), SMALL, [[0, "S", 10]]]);

  var BOARD = [
    order("801DEMO00000000001", "18392", "The Urban Juicer", "Urban Juicer - Fall T's 18392", SHIP, 0,
      [["Cotton Collective Oversized Box S/S Tee", "Vintage Wood Camo", "T-Shirts", { S: 10, M: 24, L: 24, XL: 12, "2XL": 2 }],
       ["LA Apparel 1801GD", "Vintage Black", "T-Shirts", { S: 12, M: 24, L: 24, XL: 12 }]],
      [["Tees 1", STD, [[0, "S", 10], [0, "M", 24], [0, "L", 24], [0, "XL", 12], [0, "2XL", 2]]],
       ["Tees 2", STD, [[1, "S", 12], [1, "M", 24], [1, "L", 24], [1, "XL", 12], [1, "3XL", 2, true]]]],
      { specs: "3 colors front, 1 color back" }),
    order("801DEMO00000000002", "18394-1", "Generation Church", "Generation Church - Mosaic Hoodie 18394", PICK, 0,
      [["Independent Trading Co. IND280SL", "Black", "Hoodies", { S: 6, M: 14, L: 16, XL: 8, "2XL": 4 }]],
      [["Hoodies 1", LARGE, [[0, "S", 6], [0, "M", 14], [0, "L", 4]]],
       ["Hoodies 2", LARGE, [[0, "L", 12], [0, "XL", 8], [0, "2XL", 4]]]]),
    order("801DEMO00000000003", "18391-2", "RGRDLSS", "RGRDLSS - Friends Merch 18391", DELIV, 1,
      [["Cotton Collective Heavy Crew 15oz", "Vintage Red", "Crewnecks", { S: 4, M: 8, L: 8, XL: 4 }],
       ["Cotton Collective Oversized Box S/S Tee", "Slub Cream", "T-Shirts", { S: 6, M: 12, L: 12, XL: 6 }],
       ["Cotton Collective Special Hoodie 14oz", "Vintage Wood Camo", "Hoodies", { M: 6, L: 6, XL: 4 }]],
      [["Crews 1", STD, [[0, "S", 4], [0, "M", 8], [0, "L", 8], [0, "XL", 4]]],
       ["Tees 2", STD, [[1, "S", 6], [1, "M", 12], [1, "L", 12], [1, "XL", 6]]],
       ["Hoodies 3", LARGE, [[2, "M", 6], [2, "L", 6]]],
       ["Mixed 4", SMALL, [[2, "XL", 4], [1, "2XL", 1, true]]]]),
    order("801DEMO00000000004", "17511-892", "Lane Seven Apparel", "Lane Seven - Program Tees 17511", SHIP, 1,
      [["Lane Seven LS14001", "Heather Grey", "T-Shirts", { S: 20, M: 300, L: 300, XL: 200 }]], bigBoxes),
    order("801DEMO00000000005", "18390-2", "Padel Social", "Padel Social - Logo Hoodies 18390", SHIP, 0,
      [["Independent Trading Co. IND280SL", "Classic Navy", "Hoodies", { S: 8, M: 16, L: 16, XL: 10 }]],
      [["Hoodies 1", LARGE, [[0, "S", 8], [0, "M", 16]]]]),
  ];
  var PAST = [
    order("801DEMO00000000006", "18388-2", "Franktown Open Hearts", "Franktown Open Hearts - Share Your Gift Tees 18388", PICK, 3,
      [["Comfort Colors 1717", "Ivory", "T-Shirts", { S: 8, M: 14, L: 12, XL: 6 }]],
      [["Tees 1", STD, [[0, "S", 8], [0, "M", 14], [0, "L", 12], [0, "XL", 6]]]], { done: true }),
  ];

  function reply(status, data) {
    return Promise.resolve(new Response(JSON.stringify(data), { status: status, headers: { "Content-Type": "application/json" } }));
  }
  var realFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var url = typeof input === "string" ? input : (input && input.url) || "";
    var path = url.replace(/^https?:\/\/[^/]+/, "");
    if (!/^\/api\//.test(path)) return realFetch(input, init);
    var method = ((init && init.method) || "GET").toUpperCase();
    var p = path.split("?")[0];
    if (p === "/api/login") return reply(200, { ok: true, name: "Demo Catcher", expiresIn: 8 * 3600 });
    if (p === "/api/logout") return reply(200, { ok: true });
    if (p === "/api/me") return reply(200, { name: "Demo Catcher", reasons: ["Stained", "Off-center", "Crooked", "Ink smear", "Wrong color", "Burned", "Hole / damaged", "Other"], expiresIn: 8 * 3600 });
    if (p === "/api/box-types") return reply(200, { types: [STD, SMALL, LARGE].map(function (t, i) { return { value: t, label: t, isDefault: i === 0 }; }) });
    if (p === "/api/orders") return reply(200, { orders: BOARD, at: iso(Date.now()) });
    if (p === "/api/past-orders") return reply(200, { orders: PAST, days: 30, at: iso(Date.now()) });
    if (p === "/api/mockup") {
      var id = (/orderId=([^&]+)/.exec(path) || [])[1] || "";
      if (/[?&]n=[1-9]/.test(path)) return reply(404, { error: "no_mockup" });   // one sample picture per order
      var pic = /0[24]$/.test(id) ? "/demo/mockup-hoodie.png" : "/demo/mockup-tee.png";
      return realFetch(pic);
    }
    if (method !== "GET") return reply(409, { error: "demo", message: "Demo data: nothing is saved to Salesforce on this preview." });
    return reply(404, { error: "demo", message: "Not available in demo data." });
  };

  function strip() {
    if (document.getElementById("demo-strip")) return;
    var s = document.createElement("div");
    s.id = "demo-strip";
    s.textContent = "DEMO DATA · sample orders · nothing is saved to Salesforce";
    s.setAttribute("style", "position:fixed;left:0;right:0;top:0;z-index:2147483000;background:#B3261E;color:#fff;text-align:center;" +
      "font:700 12px/1 'Barlow Condensed','Oswald',Arial,sans-serif;letter-spacing:.14em;padding:6px 8px;pointer-events:none");
    document.body.appendChild(s);
    var st = document.createElement("style");
    st.textContent = "@media print{#demo-strip{display:none!important}}";
    document.head.appendChild(st);
  }
  if (document.body) strip(); else document.addEventListener("DOMContentLoaded", strip);
})();
