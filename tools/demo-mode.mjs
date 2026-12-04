// Demo data (demo.js): only on preview addresses with ?demo=1, answers /api/ locally, never saves.
// Run: node tools/demo-mode.mjs
import fs from "node:fs";
import vm from "node:vm";

const src = fs.readFileSync(new URL("../demo.js", import.meta.url), "utf8");
let failed = 0;
const ok = (c, m) => { if (!c) { failed++; console.log("FAIL", m); } else console.log("ok  ", m); };

function load(hostname, search) {
  const realCalls = [];
  const store = {};
  const win = {
    fetch: (u) => { realCalls.push(u); return Promise.resolve(new Response("png", { status: 200, headers: { "Content-Type": "image/png" } })); },
  };
  const ctx = {
    window: win, location: { hostname, search },
    sessionStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } },
    document: { body: null, getElementById: () => null, addEventListener: () => {} },
    Response, Promise, JSON, Date, Object, Math,
  };
  vm.runInNewContext(src, ctx);
  return { win, realCalls };
}

const live = load("culture-apparel-catcher.pages.dev", "?demo=1");
ok(!live.win.CATCH_DEMO, "live address ignores ?demo=1");
const noFlag = load("packing-slips.culture-apparel-catcher.pages.dev", "");
ok(!noFlag.win.CATCH_DEMO, "preview without ?demo=1 stays real");
const other = load("evil.example.com", "?demo=1");
ok(!other.win.CATCH_DEMO, "other sites ignore it");

const d = load("packing-slips.culture-apparel-catcher.pages.dev", "?demo=1");
ok(d.win.CATCH_DEMO === true, "preview + ?demo=1 turns demo on");
const get = async (p, init) => { const r = await d.win.fetch(p, init); return { status: r.status, data: await r.json() }; };

const orders = await get("/api/orders");
ok(orders.status === 200 && orders.data.orders.length >= 4, "sample orders on the board");
const o = orders.data.orders.find((x) => x.num === "18392");
ok(o && o.boxes.length === 2 && o.total === 144, "18392 Urban Juicer: 2 boxes, 144 pieces");
const full = orders.data.orders.filter((x) => x.lines.every((l) => l.sizes.every((s) => s.boxed >= s.qty)));
ok(full.length >= 3, "several fully boxed orders (print buttons show)");
const big = orders.data.orders.find((x) => x.boxes.length === 22);
ok(big && big.lines[0].sizes.every((s) => s.boxed === s.qty), "22-box order is fully boxed (slip fits test)");
ok((await get("/api/past-orders")).data.orders.length === 1, "one past order");
ok((await get("/api/login", { method: "POST", body: "{}" })).data.name === "Demo Catcher", "any PIN signs in");
ok((await get("/api/box-types")).data.types.some((t) => t.isDefault), "box types with a default");
const save = await get("/api/boxes", { method: "POST", body: "{}" });
ok(save.status === 409 && save.data.error === "demo", "saves are refused, nothing sent");
ok((await get("/api/mockup?orderId=x&n=1")).status === 404, "only one sample mockup per order");
await d.win.fetch("/api/mockup?orderId=801DEMO00000000001&n=0");
ok(d.realCalls.length === 1 && d.realCalls[0] === "/demo/mockup-tee.png", "mockup comes from the sample picture, not Salesforce");
ok(d.realCalls.every((u) => !String(u).startsWith("/api/")), "no /api/ call ever reaches the server");

console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
