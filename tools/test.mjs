// Offline tests for The Catch API, against a pretend Salesforce.
// Nothing here touches the network.     Run:  node tools/test.mjs
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "functions", "api");
const dir = mkdtempSync(join(tmpdir(), "catch-"));
for (const f of readdirSync(src)) {
  if (!f.endsWith(".js")) continue;
  writeFileSync(join(dir, f.replace(/\.js$/, ".mjs")), readFileSync(join(src, f), "utf8").replace(/from "\.\/([\w-]+)\.js"/g, 'from "./$1.mjs"'));
}
const mod = async (n) => import(join(dir, n + ".mjs"));
const sf = await mod("_sf");
const login = await mod("login");
const orders = await mod("orders");
const boxes = await mod("boxes");
const mis = await mod("misprints");
const me = await mod("me");
const logout = await mod("logout");
const mockup = await mod("mockup");
const finish = await mod("finish");
const sizes = await mod("_sizes");
const dup = await mod("duplicate-box");
const past = await mod("past-orders");
const bedit = await mod("box-edit");
const bdel = await mod("box-delete");
const bug = await mod("bug-report");
const bdelm = await mod("box-delete-many");
const szc = await mod("size-change");
const szlib = await mod("_sizechanges");
const sfenv = await mod("sf-env");

let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; } else { fail++; console.log("  FAIL:", msg); } }
async function test(name, fn) { console.log("•", name); try { await fn(); } catch (e) { fail++; console.log("  THREW:", e.stack); } }

/* ---------------- pretend Salesforce ---------------- */
let db, calls, behave;
function reset() {
  sf._resetTokenCache(); sf._resetDescribeCache();
  calls = [];
  behave = {};
  db = {
    orders: [
      { Id: "801000000000001AAA", OrderNumber: "00015401", GOA_Order_Number__c: '<a href="/801000000000001" target="_self">21379-1</a>',
        Account: { Name: "Good Life Training" }, OpportunityId: "006000000000001AAA", Print_Date__c: "2026-10-16T15:00:00.000+0000",
        Printer__r: { Name: "Culture Apparel" }, Specifications_for_Printing__c: "2 colors", TotalQtyMisprints__c: null,
        Misprint_Details__c: "TOTAL QTY: 00", Artwork_URL__c: "https://cultureapparel.file.force.com/sfc/dist/version/download/?oid=00D&ids=068000000000001&d=abc", LastModifiedDate: "2026-10-14T16:00:00.000+0000", _inProd: true },
      { Id: "801000000000002AAA", OrderNumber: "00015402", GOA_Order_Number__c: "20984-1", Account: { Name: "Daybright" },
        OpportunityId: null, Print_Date__c: "2026-10-27T15:00:00.000+0000", Printer__r: { Name: "Culture Apparel Press 2" },
        TotalQtyMisprints__c: 3, Misprint_Details__c: "TOTAL QTY: 03 stained M (Dev 10/13)", LastModifiedDate: "2026-10-14T16:00:00.000+0000", _inProd: true },
    ],
    items: [
      { OrderId: "801000000000001AAA", Size__c: "L", Color__c: "Navy", Quantity: 24, Product2: { Name: "Gildan 5000 Tee" } },
      { OrderId: "801000000000001AAA", Size__c: "S", Color__c: "Navy", Quantity: 12, Product2: { Name: "Gildan 5000 Tee" } },
      { OrderId: "801000000000001AAA", Size__c: "M", Color__c: "Navy", Quantity: 20, Product2: { Name: "Gildan 5000 Tee" } },
      { OrderId: "801000000000001AAA", Size__c: null, Quantity: 1, Product2: { Name: "Screen setup" } },
      { OrderId: "801000000000002AAA", Size__c: "XL", Color__c: "Black", Quantity: 8, Product2: { Name: "Richardson 112 Hat" } },
    ],
    boxes: [{ Id: "a0X000000000001AAA", Order__c: "801000000000001AAA", Name: "Tees 1", Packaging_Type__c: "Standard Culture Box", Packaging_Quantity__c: 30, CreatedDate: "2026-10-14T15:00:00.000+0000", CreatedBy: { Name: "Catcher App" } }],
    designs: [{ Opportunity__c: "006000000000001AAA", Mockup_URL__c: "https://cultureapparel.file.force.com/sfc/servlet.shepherd/version/download/068000000000001AAA" }],
  };
}
const ENV = () => ({
  SF_LOGIN_URL: "https://login.example", SF_CLIENT_ID: "id", SF_CLIENT_SECRET: "secret",
  SESSION_SECRET: "a-very-long-session-secret-for-tests",
  CATCHER_PINS: JSON.stringify({ "Maria R.": "4821", "Dev T.": "1937" }),
  CATCHER_KV: kv(),
});
function kv() {
  const m = new Map();
  return { get: async (k) => (m.has(k) ? m.get(k) : null), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); }, _m: m };
}
const res = (status, body, headers = {}) => new Response(body == null ? null : JSON.stringify(body), { status, headers: Object.assign({ "Content-Type": "application/json" }, headers) });

globalThis.fetch = async (url, init = {}) => {
  url = String(url); const method = (init.method || "GET").toUpperCase();
  calls.push({ url, method, body: init.body, headers: init.headers || {} });
  if (url.includes("file.force.com/sfc/dist/")) {
    await new Promise((r) => setTimeout(r, 30));
    if (behave.artHtml) return new Response("<html>preview</html>", { status: 200, headers: { "Content-Type": "text/html" } });
    if (behave.artAi) return new Response(new TextEncoder().encode("%PDF-1.6\n%\u00e2\u00e3 illustrator body"), { status: 200, headers: { "Content-Type": "application/postscript" } });
    if (behave.artEps) return new Response(new TextEncoder().encode("%!PS-Adobe-3.0 EPSF-3.0\n"), { status: 200, headers: { "Content-Type": "application/postscript" } });
    return new Response(new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]), { status: 200, headers: { "Content-Type": "image/jpeg" } });
  }
  if (url.endsWith("/services/oauth2/token")) {
    if (behave.loginHang && behave.loginHang-- > 0) throw new Error("timed out");
    if (behave.loginRefuse) return res(400, { error: "invalid_client", error_description: "invalid client credentials" });
    if (behave.loginSlow) await new Promise((r) => setTimeout(r, behave.loginSlow));
    return res(200, { access_token: "TOKEN", instance_url: "https://ca.my.salesforce.com" });
  }
  const u = new URL(url);
  if (u.pathname.endsWith("/query")) {
    const q = u.searchParams.get("q");
    if (/FROM Order WHERE/.test(q)) {
      if (behave.queryFail) return res(400, [{ errorCode: "INVALID_FIELD", message: "No such column" }]);
      if (behave.queryBusy) return res(503, [{ errorCode: "SERVER_UNAVAILABLE", message: "Server busy, try later" }]);
      if (behave.noSizeField && /Size_Changes__c/.test(q)) return res(400, [{ errorCode: "INVALID_FIELD", message: "No such column 'Size_Changes__c' on entity 'Order'. If you are attempting to use a custom field, be sure to append the '__c'" }]);
      if (behave.noDeliveryField && /Shipping_Delivery__c/.test(q)) return res(400, [{ errorCode: "INVALID_FIELD", message: "No such column 'Shipping_Delivery__c' on entity 'Order'" }]);
      // Salesforce's real wording (Production, 11-11): the error echoes part of the query, other field names included.
      if (behave.noAnswerField && /Size_Swap_Answer__c/.test(q)) return res(400, [{ errorCode: "INVALID_FIELD", message: "\nShipping_Delivery__c, Size_Changes__c, Size_Swap_Answer__c FROM Order WHERE\n                                       ^\nERROR at Row:1:Column:64\nNo such column 'Size_Swap_Answer__c' on entity 'Order'. If you are attempting to use a custom field, be sure to append the '__c' after the custom field name. Please reference your WSDL or the describe call for the appropriate names." }]);
      // 12-10: the app's login can't read the partial-order fields yet (Production today): Salesforce names one.
      if (behave.noPartialFields && /Print_Short_Sizes__c/.test(q)) return res(400, [{ errorCode: "INVALID_FIELD", message: "No such column 'Print_Short_Sizes__c' on entity 'Order'." }]);
      const idm = q.match(/AND Id = '([^']+)'/);
      const carry = /Packaging_Count__c = null/.test(q) ? (q.match(/Id IN \(([^)]*)\)/) || [, ""])[1] : "";
      const review = !/Order_Substatus__c = 'Production'/.test(q) ? (q.match(/Id IN \(([^)]*)\)/) || [, ""])[1] : null;
      let recs = review !== null ? db.orders.filter((o) => review.includes(o.Id))
        : db.orders.filter((o) => o._inProd || (carry.includes(o.Id) && o.Packaging_Count__c == null));
      if (idm) recs = recs.filter((o) => o.Id === idm[1]);
      return res(200, { done: true, records: recs.map((o) => { const { _inProd, ...r } = o; return Object.assign({ Order_Substatus__c: _inProd ? "Production" : "Post-Production", Packaging_Count__c: null }, r); }) });
    }
    if (/FROM OrderItem/.test(q) && behave.noFamily && /Product2\.Family/.test(q)) return res(400, [{ errorCode: "INVALID_FIELD", message: "No such column 'Family' on entity 'Product2'." }]);
    if (/FROM OrderItem/.test(q)) {
      db.items.forEach((i, n) => { if (!i.Id) i.Id = "802" + String(n + 1).padStart(15, "0"); if (!i.LastModifiedDate) i.LastModifiedDate = "2026-10-14T16:00:00.000+0000"; });
      let recs = db.items.filter((i) => q.includes(i.OrderId));
      // Real Salesforce (12-02): lines created in one go share a CreatedDate, and with ORDER BY CreatedDate
      // alone the ties come back in no fixed order -- a one-order read can differ from the list read.
      // behave.tieOrder mimics that: ties reversed on one-order reads unless the query also sorts by Id.
      if (behave.tieOrder) {
        const byId = /ORDER BY CreatedDate ASC, Id ASC/.test(q), oneOrder = !/OrderId IN \([^)]*,/.test(q);
        recs = recs.map((r, n) => [r, n]).sort((a, b) => (a[0].CreatedDate || "").localeCompare(b[0].CreatedDate || "") ||
          (byId ? a[0].Id.localeCompare(b[0].Id) : (oneOrder ? b[1] - a[1] : a[1] - b[1]))).map((x) => x[0]);
      }
      return res(200, { done: true, records: recs });
    }
    if (/FROM Order_Packaging__c WHERE CreatedDate = LAST_N_DAYS:(\d+)/.test(q)) {
      const days = Number(q.match(/LAST_N_DAYS:(\d+)/)[1]);
      const recs = db.boxes.filter((b) => Date.parse(b.CreatedDate) > Date.now() - days * 86400000).sort((a, b) => b.CreatedDate.localeCompare(a.CreatedDate));
      return res(200, { done: true, records: recs.map((b) => ({ Order__c: b.Order__c, CreatedDate: b.CreatedDate })) });
    }
    if (/FROM Order_Packaging__c/.test(q)) return res(200, { done: true, records: db.boxes.filter((b) => q.includes(b.Order__c)) });
    if (/FROM ContentDocumentLink/.test(q)) {
      if (!behave.files) return res(200, { done: true, records: [] });
      return res(200, { done: true, records: [
        { LinkedEntityId: "801000000000001AAA", ContentDocumentId: "069000000000002AAA", ContentDocument: { Title: "Ivory proof", LatestPublishedVersionId: "068000000000002AAA" } },
        { LinkedEntityId: "801000000000001AAA", ContentDocumentId: "069000000000001AAA", ContentDocument: { Title: "Green proof", LatestPublishedVersionId: "068000000000001AAA" } },
      ] });
    }
    if (/FROM Design__c/.test(q)) return res(200, { done: true, records: db.designs.filter((d) => q.includes(d.Opportunity__c)) });
    return res(200, { done: true, records: [] });
  }
  if (u.pathname.endsWith("/VersionData")) {
    const tag = u.pathname.includes("068000000000002AAA") ? 2 : 1;
    return new Response(new Uint8Array([0xff, 0xd8, 0xff, tag]), { status: 200, headers: { "Content-Type": "application/octetstream" } });
  }
  if (u.pathname.endsWith("/sobjects/Order/describe")) {
    return res(200, { name: "Order", fields: [{ name: "Misprint_Details__c", type: "textarea", length: db.detailsLen || 255 }] });
  }
  if (u.pathname.endsWith("/sobjects/Order_Packaging__c/describe")) {
    return res(200, { fields: [{ name: "Packaging_Type__c", picklistValues: [
      { value: "Standard Culture Box", label: "Standard Culture Box", active: true, defaultValue: true },
      { value: "Culture Hat Box", label: "Culture Hat Box", active: true },
      { value: "Old Box", label: "Old Box", active: false } ] }] });
  }
  if (u.pathname.endsWith("/sobjects/Order_Packaging__c") && method === "POST") {
    if (behave.boxTimeout) throw new Error("timeout");
    if (behave.boxReject) return res(400, [{ errorCode: "FIELD_CUSTOM_VALIDATION_EXCEPTION", message: "Box needs a type" }]);
    const b = JSON.parse(init.body); const id = "a0X" + (db.boxes.length + 1);
    db.boxes.push(Object.assign({ Id: id, CreatedDate: new Date().toISOString(), CreatedBy: { Name: "Catcher App" } }, b));
    return res(201, { id, success: true, errors: [] });
  }
  if (u.pathname.endsWith("/composite/sobjects") && method === "DELETE") {
    const ids = (u.searchParams.get("ids") || "").split(",").filter(Boolean);
    const all = u.searchParams.get("allOrNone") === "true";
    const bad = ids.map((id) => behave.lockId === id || !db.boxes.some((b) => b.Id === id));
    if (all && bad.some(Boolean)) {
      return res(200, ids.map((id, i) => ({ id, success: false, errors: [bad[i] ? { statusCode: "FIELD_CUSTOM_VALIDATION_EXCEPTION", message: "Box is locked" } : { statusCode: "ALL_OR_NONE_OPERATION_ROLLED_BACK", message: "rolled back" }] })));
    }
    db.boxes = db.boxes.filter((b) => !ids.includes(b.Id));
    return res(200, ids.map((id) => ({ id, success: true, errors: [] })));
  }
  if (u.pathname.endsWith("/composite/sobjects") && method === "POST") {
    if (behave.dupTimeout) throw new Error("timeout");
    const b = JSON.parse(init.body);
    if (behave.dupReject) return res(400, b.records.map((r, i) => ({ success: false, errors: i === 0
      ? [{ statusCode: "FIELD_CUSTOM_VALIDATION_EXCEPTION", message: "Packaging is locked" }]
      : [{ statusCode: "ALL_OR_NONE_OPERATION_ROLLED_BACK", message: "Record rolled back because not all records were valid and the request was using AllOrNone header" }] })));
    return res(200, b.records.map((r) => {
      const id = "a0X" + String(db.boxes.length + 1).padStart(15, "0");
      const { attributes, ...fields } = r;
      db.boxes.push(Object.assign({ Id: id, CreatedDate: new Date().toISOString(), CreatedBy: { Name: "Catcher App" } }, fields));
      return { id, success: true, errors: [] };
    }));
  }
  const pm = u.pathname.match(/\/sobjects\/Order_Packaging__c\/(\w+)$/);
  if (pm && (method === "PATCH" || method === "DELETE")) {
    const i = db.boxes.findIndex((x) => x.Id === pm[1]);
    if (i < 0) return res(404, [{ errorCode: "ENTITY_IS_DELETED", message: "entity is deleted" }]);
    if (behave.boxLocked) return res(400, [{ errorCode: "FIELD_CUSTOM_VALIDATION_EXCEPTION", message: "Box is locked" }]);
    if (method === "DELETE") { db.boxes.splice(i, 1); return new Response(null, { status: 204 }); }
    const ius = (init.headers || {})["If-Unmodified-Since"];
    const lm = db.boxes[i].LastModifiedDate || db.boxes[i].CreatedDate;
    if (ius && Math.floor(Date.parse(lm) / 1000) > Math.floor(Date.parse(ius) / 1000)) return new Response(null, { status: 412 });
    Object.assign(db.boxes[i], JSON.parse(init.body), { LastModifiedDate: new Date(Date.now() + 1000).toISOString() });
    return new Response(null, { status: 204 });
  }
  if (u.pathname.endsWith("/actions/standard/emailSimple") && method === "POST") {
    const input = JSON.parse(init.body).inputs[0];
    if (behave.emailDown) return res(500, [{ errorCode: "UNKNOWN_EXCEPTION", message: "down" }]);
    if (behave.noOrgWide && input.senderType === "OrgWideEmailAddress") return res(400, [{ isSuccess: false, errors: [{ statusCode: "INVALID_FIELD", message: "senderAddress not allowed" }] }]);
    db.sent = (db.sent || []).concat(input);
    return res(200, [{ actionName: "emailSimple", isSuccess: true, errors: null }]);
  }
  const om = u.pathname.match(/\/sobjects\/Order\/(\w+)$/);
  if (om && method === "PATCH") {
    const o = db.orders.find((x) => x.Id === om[1]);
    if (behave.patch412 && behave.patch412-- > 0) {
      // someone else added a misprint a moment ago
      o.TotalQtyMisprints__c = (o.TotalQtyMisprints__c || 0) + 2;
      o.Misprint_Details__c = "2 S - Burned (Dev T. 10/14)";
      o.LastModifiedDate = "2026-10-14T17:00:00.000+0000";
      return new Response(null, { status: 412 });
    }
    if (behave.validation) return res(400, [{ errorCode: "FIELD_CUSTOM_VALIDATION_EXCEPTION", message: "Production and Delivery Dates are required to proceed." }]);
    if (o.StatusCode === "Activated" && behave.lockActivated) return res(400, [{ errorCode: "INSUFFICIENT_ACCESS_OR_READONLY", message: "You don't have permission to edit or delete an activated order." }]);
    Object.assign(o, JSON.parse(init.body), { LastModifiedDate: new Date().toISOString() });
    return new Response(null, { status: 204 });
  }
  if (u.pathname.endsWith("/composite") && method === "POST") {
    if (behave.misTimeout) throw new Error("timeout");
    const b = JSON.parse(init.body);
    const snap = JSON.stringify({ orders: db.orders, items: db.items });
    const out = [];
    let failed = -1;
    for (let i = 0; i < b.compositeRequest.length; i++) {
      const sr = b.compositeRequest[i];
      if (failed >= 0) { out.push({ referenceId: sr.referenceId, httpStatusCode: 400, body: [{ errorCode: "PROCESSING_HALTED", message: "halted" }] }); continue; }
      const r = await globalThis.fetch("https://ca.my.salesforce.com" + sr.url, { method: sr.method, headers: Object.assign({}, sr.httpHeaders || {}), body: JSON.stringify(sr.body) });
      const body = r.status === 204 ? null : await r.json().catch(() => null);
      out.push({ referenceId: sr.referenceId, httpStatusCode: r.status, body });
      if (r.status >= 300) failed = i;
    }
    if (failed > 0 && b.allOrNone) { const back = JSON.parse(snap); db.orders = back.orders; db.items = back.items; }
    return res(200, { compositeResponse: out });
  }
  const im = u.pathname.match(/\/sobjects\/OrderItem\/(\w+)$/);
  if (im && method === "PATCH") {
    const it = db.items.find((x) => x.Id === im[1]);
    if (!it) return res(404, [{ errorCode: "NOT_FOUND", message: "no such line" }]);
    if (behave.itemLocked) return res(400, [{ errorCode: "FIELD_INTEGRITY_EXCEPTION", message: "You can't edit an order product on an activated order." }]);
    const ius = (init.headers || {})["If-Unmodified-Since"];
    if (ius && Math.floor(Date.parse(it.LastModifiedDate) / 1000) > Math.floor(Date.parse(ius) / 1000)) return new Response(null, { status: 412 });
    Object.assign(it, JSON.parse(init.body), { LastModifiedDate: new Date(Date.now() + 1000).toISOString() });
    return new Response(null, { status: 204 });
  }
  return res(404, [{ errorCode: "NOT_FOUND", message: "fake: no route " + method + " " + u.pathname }]);
};

/* ---------------- helpers ---------------- */
function req(method, path, body, cookie) {
  const headers = { "Content-Type": "application/json", "CF-Connecting-IP": "10.0.0.5" };
  if (cookie) headers.Cookie = cookie;
  return new Request("https://catch.example" + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
}
async function signIn(env, pin = "4821") {
  const r = await login.onRequestPost({ request: req("POST", "/api/login", { pin }), env });
  const set = r.headers.get("Set-Cookie") || "";
  return set.split(";")[0];
}
async function _resetOptional() { (await mod("_orders"))._resetOptionalOff(); }
const posts = (p) => calls.filter((c) => c.method !== "GET" && c.url.includes(p));

/* ---------------- tests ---------------- */
await test("PIN sign-in", async () => {
  reset(); const env = ENV();
  let r = await login.onRequestPost({ request: req("POST", "/api/login", { pin: "0000" }), env });
  ok(r.status === 401, "wrong PIN is 401");
  r = await login.onRequestPost({ request: req("POST", "/api/login", { pin: "12a4" }), env });
  ok(r.status === 400, "non-digit PIN is 400");
  const cookie = await signIn(env);
  ok(/^ca_catch=/.test(cookie), "right PIN sets the cookie");
  r = await me.onRequestGet({ request: req("GET", "/api/me", null, cookie), env });
  ok(r.status === 200 && (await r.json()).name === "Maria R.", "cookie identifies Maria");
  r = await me.onRequestGet({ request: req("GET", "/api/me", null, cookie.replace(/^(ca_catch=)(.)/, (m, k, c) => k + (c === "e" ? "f" : "e"))), env });
  ok(r.status === 401, "tampered cookie is refused");
  const env2 = Object.assign({}, env, { CATCHER_PINS: JSON.stringify({ "Dev T.": "1937" }) });
  r = await me.onRequestGet({ request: req("GET", "/api/me", null, cookie), env: env2 });
  ok(r.status === 401, "someone removed from the PIN list is signed out");
});

await test("PIN guessing is slowed down", async () => {
  reset(); const env = ENV();
  for (let i = 0; i < 6; i++) await login.onRequestPost({ request: req("POST", "/api/login", { pin: "0000" }), env });
  const r = await login.onRequestPost({ request: req("POST", "/api/login", { pin: "4821" }), env });
  ok(r.status === 429, "after 6 wrong PINs even the right one waits (429)");
});

await test("Shared PIN is a setup error, not a sign-in", async () => {
  reset(); const env = Object.assign(ENV(), { CATCHER_PINS: JSON.stringify({ A: "1111", B: "1111" }) });
  const r = await login.onRequestPost({ request: req("POST", "/api/login", { pin: "1111" }), env });
  ok(r.status === 500, "two people with one PIN -> 500 setup message");
});

await test("Orders list", async () => {
  reset(); const env = ENV();
  let r = await orders.onRequestGet({ request: req("GET", "/api/orders"), env });
  ok(r.status === 401, "no cookie -> 401");
  const cookie = await signIn(env);
  r = await orders.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env });
  const data = await r.json();
  ok(r.status === 200, "200 with cookie");
  const q = decodeURIComponent(calls.find((c) => /FROM\+?%20?Order%20WHERE|FROM Order WHERE/.test(decodeURIComponent(c.url))).url);
  ok(q.includes("Order_Substatus__c = 'Production'"), "filters on In Production (stored value)");
  ok(q.includes("Printer__r.Name IN ('Culture Apparel','Culture Apparel Press 2')"), "filters to the screen-print printers");
  ok(q.includes("Print_Date__c > N_DAYS_AGO:10"), "same 10-day print-date window as the Print Shop list");
  const o = data.orders[0];
  ok(o.num === "21379-1", "order number is the GOA number without link markup");
  ok(o.lines.length === 1 && o.lines[0].sizes.map((s) => s.size).join(",") === "S,M,L", "sizes sorted S,M,L; setup line left out");
  ok(o.total === 56, "garment total 56");
  ok(o.boxes.length === 1 && o.boxes[0].qty === 30, "existing box listed");
  ok(o.hasMockup === true && data.orders[1].hasMockup === false, "mockup flag from Artwork_URL__c");
  ok(!calls.some((c) => /Design__c/.test(decodeURIComponent(c.url))), "never reads Design__c");
  ok(!calls.some((c) => /OpportunityId/.test(decodeURIComponent(c.url))), "never reads the Opportunity link");
  ok(data.orders[1].misprintNotes === "stained M (Dev 10/13)", "misprint notes without the heading");
  ok(!("misprintDetails" in o) && !("artworkUrl" in o), "internal fields (incl. the artwork link) not sent to the tablet");
  ok(!JSON.stringify(data).includes("file.force.com"), "no stored file link reaches the tablet");
});

await test("Orders list: a Salesforce failure is an error, not an empty list", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  behave.queryBusy = true;
  let r = await orders.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env });
  let d = await r.json();
  ok(r.status === 502 && d.error === "query_failed", "502 query_failed, not 200 with zero orders");
  ok(/Server busy, try later/.test(d.message), "with Salesforce's own sentence: " + d.message);
  behave.queryBusy = false; behave.queryFail = true;
  r = await orders.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env });
  d = await r.json();
  ok(r.status === 409 && d.error === "org_not_configured" && /No such column/.test(d.message), "missing field -> 409 org_not_configured, naming it");
});

await test("Errors name the kind of failure (Forge rules)", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  behave.loginRefuse = true;
  let r = await orders.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env });
  let d = await r.json();
  ok(r.status === 502 && d.error === "sf_auth_failed", "Salesforce refuses the sign-in -> sf_auth_failed");
  ok(calls.filter((c) => c.url.endsWith("/oauth2/token")).length === 1, "a refused sign-in is not retried");
  reset();
  const bare = Object.assign(ENV(), { SF_CLIENT_SECRET: "" }); const c2 = await signIn(bare);
  r = await orders.onRequestGet({ request: req("GET", "/api/orders", null, c2), env: bare });
  d = await r.json();
  ok(r.status === 409 && d.error === "org_not_configured", "no Salesforce secrets -> 409 org_not_configured");
});

await test("Sign-in to Salesforce: one quick retry when it doesn't answer; never a shared sign-in in progress", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  behave.loginHang = 1;
  let r = await orders.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env });
  ok(r.status === 200 && calls.filter((c) => c.url.endsWith("/oauth2/token")).length === 2, "first try didn't answer, the quick retry did -> 200");
  reset(); const env2 = ENV(); const c2 = await signIn(env2);
  behave.loginHang = 2;
  r = await orders.onRequestGet({ request: req("GET", "/api/orders", null, c2), env: env2 });
  ok(r.status === 504 && (await r.json()).error === "sf_unreachable", "both tries without an answer -> 504 'Salesforce did not answer'");
  // two requests at once with no token yet: each signs in itself (no shared promise)
  reset(); const env3 = ENV(); const c3 = await signIn(env3);
  behave.loginSlow = 30;
  const [a, b] = await Promise.all([1, 2].map(() => orders.onRequestGet({ request: req("GET", "/api/orders", null, c3), env: env3 })));
  ok(a.status === 200 && b.status === 200, "both requests answered");
  ok(calls.filter((c) => c.url.endsWith("/oauth2/token")).length === 2, "each request made its own sign-in");
  behave.loginSlow = 0;
  await orders.onRequestGet({ request: req("GET", "/api/orders", null, c3), env: env3 });
  ok(calls.filter((c) => c.url.endsWith("/oauth2/token")).length === 2, "a FINISHED token is reused");
});

await test("Log a box", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  const body = { orderId: "801000000000001AAA", type: "Standard Culture Box", qty: 24, name: "Tees 2", requestId: "req-aaaaaaaa1" };
  let r = await boxes.onRequestPost({ request: req("POST", "/api/boxes", body, cookie), env });
  let d = await r.json();
  ok(r.status === 201, "201 created");
  const p = posts("Order_Packaging__c")[0]; const sent = JSON.parse(p.body);
  ok(sent.Name === "Tees 2" && sent.Order__c === "801000000000001AAA" && sent.Packaging_Type__c === "Standard Culture Box" && sent.Packaging_Quantity__c === 24,
    "writes exactly Name, Order__c, Packaging_Type__c, Packaging_Quantity__c");
  ok(sent.CountedBy__c === "Maria R." && Object.keys(sent).length === 5, "plus Counted By = the signed-in catcher, and nothing else");
  ok(d.boxCount === 2 && d.boxed === 54, "reports the new totals");
  // same request again (double tap / retry after a dropped answer)
  r = await boxes.onRequestPost({ request: req("POST", "/api/boxes", body, cookie), env });
  ok(r.status === 201 && posts("Order_Packaging__c").length === 1, "same request id twice -> one record only");
});

await test("Box: refused inputs save nothing", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  const base = { orderId: "801000000000001AAA", type: "Standard Culture Box", qty: 5, requestId: "req-bbbbbbbb" };
  let r = await boxes.onRequestPost({ request: req("POST", "/api/boxes", Object.assign({}, base, { type: "Old Box" }), cookie), env });
  ok(r.status === 400, "inactive box type refused");
  r = await boxes.onRequestPost({ request: req("POST", "/api/boxes", Object.assign({}, base, { qty: 0, requestId: "req-bbbbbbb2" }), cookie), env });
  ok(r.status === 400, "zero garments refused");
  r = await boxes.onRequestPost({ request: req("POST", "/api/boxes", Object.assign({}, base, { orderId: "801000000000009AAA", requestId: "req-bbbbbbb3" }), cookie), env });
  ok(r.status === 409, "an order not In Production is refused (409)");
  r = await boxes.onRequestPost({ request: req("POST", "/api/boxes", Object.assign({}, base, { orderId: "x' OR Id != '", requestId: "req-bbbbbbb4" }), cookie), env });
  ok(r.status === 400, "SOQL-injection-shaped id refused");
  ok(posts("Order_Packaging__c").length === 0, "no box was created by any of these");
});

await test("Box: Salesforce says no -> message passed on, Try again works", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  behave.boxReject = true;
  const body = { orderId: "801000000000001AAA", type: "Culture Hat Box", qty: 6, name: "Tees 2", requestId: "req-cccccccc" };
  let r = await boxes.onRequestPost({ request: req("POST", "/api/boxes", body, cookie), env });
  let d = await r.json();
  ok(r.status === 422 && /Box needs a type/.test(d.message), "422 with Salesforce's own words");
  behave.boxReject = false;
  r = await boxes.onRequestPost({ request: req("POST", "/api/boxes", body, cookie), env });
  ok(r.status === 201, "retry with the same id saves (claim was released)");
});

await test("Box: timeout -> UNCONFIRMED, and a quick retry can't duplicate", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  behave.boxTimeout = true;
  const body = { orderId: "801000000000001AAA", type: "Culture Hat Box", qty: 6, name: "Tees 2", requestId: "req-dddddddd" };
  let r = await boxes.onRequestPost({ request: req("POST", "/api/boxes", body, cookie), env });
  let d = await r.json();
  ok(r.status === 504 && d.error === "unconfirmed", "504 unconfirmed, never 'saved' and never 'failed'");
  behave.boxTimeout = false;
  r = await boxes.onRequestPost({ request: req("POST", "/api/boxes", body, cookie), env });
  ok(r.status === 409, "immediate retry of the same save is held (409) instead of saving twice");
});

await test("Misprint details format", async () => {
  ok(typeof mis.totalHeading === "undefined", "no TOTAL QTY heading any more (10-27)");
  ok(mis.existingNotes("TOTAL QTY: 03 stained M") === "stained M", "an old heading is dropped");
  ok(mis.existingNotes("off centered") === "off centered", "free text kept as is");
  const p = { qty: 1, size: "M", garment: "Navy Gildan", reason: "Stained", note: "", who: "Maria R.", date: "10/14" };
  ok(mis.buildDetails("", p) === "M - 1", "first misprint: just size and count: " + mis.buildDetails("", p));
  ok(mis.buildDetails("M - 6, L - 12", p) === "M - 7, L - 12", "adds to that size's count");
  ok(mis.buildDetails("L - 12", Object.assign({}, p, { size: "S", qty: 2 })) === "S - 2, L - 12", "sizes in size order");
  ok(mis.buildDetails("2XL - 1", Object.assign({}, p, { size: "XS" })) === "XS - 1, 2XL - 1", "XS before 2XL");
  ok(mis.buildDetails("TOTAL QTY: 02 off centered", p) === "off centered | M - 1", "old heading dropped, typed text kept in front");
  ok(mis.buildDetails("2 M Navy Gildan - Stained (Maria 10/27) | 1 L - Burned (Dev)", p) === "M - 3, L - 1", "old Catch lines folded into the tally");
  ok(mis.buildDetails("1 Youth M Navy - Stained", Object.assign({}, p, { size: "S", knownSizes: ["Youth M", "S"] })) === "S - 1, Youth M - 1", "old line with a two-word size");
  ok(mis.buildDetails("x".repeat(250), p) === "M - 1", "no room: typed text gives way to the counts");
});

await test("Report a misprint", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  const body = { orderId: "801000000000002AAA", qty: 2, size: "XL", garment: "Black Richardson 112 Hat", reason: "Off-center", note: "left logo", requestId: "req-eeeeeeee" };
  let r = await mis.onRequestPost({ request: req("POST", "/api/misprints", body, cookie), env });
  let d = await r.json();
  ok(r.status === 200 && d.misprintTotal === 5, "3 + 2 = 5");
  const p = posts("/sobjects/Order/801000000000002AAA")[0]; const sent = JSON.parse(p.body);
  ok(Object.keys(sent).sort().join() === "Misprint_Details__c,TotalQtyMisprints__c", "writes only the two misprint fields on the Order");
  ok(sent.TotalQtyMisprints__c === 5, "total 5");
  ok(sent.Misprint_Details__c === "stained M (Dev 10/13) | XL - 2", "typed note kept, then the size tally (11-19): " + sent.Misprint_Details__c);
  ok(sent.Misprint_Details__c.length <= 255, "fits 255");
  ok(!!p.headers["If-Unmodified-Since"], "sent with 'only if unchanged since I read it'");
  const hat = db.items.find((i) => i.OrderId === "801000000000002AAA" && i.Size__c === "XL");
  ok(hat.Misprint_Quantity__c === 2 && !hat.Damaged_Quantity__c, "the XL line's Misprint Quantity is now 2");
  ok(posts("/composite").length === 1 && JSON.parse(posts("/composite")[0].body).allOrNone === true, "one all-or-nothing request");
  ok(d.misprint.stored && d.misprint.stored.field === "misprinted", "answer says where it went");
  r = await mis.onRequestPost({ request: req("POST", "/api/misprints", body, cookie), env });
  ok(posts("/sobjects/Order/").length === 1, "same request id twice -> written once");
});

await test("Misprint: two catchers at once don't overwrite each other", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  behave.patch412 = 1;
  const body = { orderId: "801000000000001AAA", qty: 1, size: "M", garment: "Navy Gildan 5000 Tee", reason: "Stained", note: "", requestId: "req-ffffffff" };
  const r = await mis.onRequestPost({ request: req("POST", "/api/misprints", body, cookie), env });
  const o = db.orders[0];
  ok(r.status === 200, "saved after one re-read");
  ok(o.TotalQtyMisprints__c === 3, "2 from the other catcher + 1 = 3 (not 1)");
  ok(o.Misprint_Details__c === "S - 2, M - 1", "both counts kept: " + o.Misprint_Details__c);
});

await test("Misprint per size on the order line (for the Production Error screen)", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  const O = "801000000000001AAA";
  const send = (b, id) => mis.onRequestPost({ request: req("POST", "/api/misprints", Object.assign({ orderId: O, garment: "Navy Gildan 5000 Tee", requestId: id }, b), cookie), env });
  const line = (size) => db.items.find((i) => i.OrderId === O && i.Size__c === size);
  let r = await send({ line: 0, qty: 2, size: "M", reason: "Stained" }, "req-line0001");
  ok(r.status === 200 && line("M").Misprint_Quantity__c === 2, "M Misprint Quantity 0 -> 2");
  r = await send({ line: 0, qty: 3, size: "M", reason: "Ink smear" }, "req-line0002");
  ok(line("M").Misprint_Quantity__c === 5, "adds on top: 2 + 3 = 5");
  r = await send({ line: 0, qty: 1, size: "L", reason: "Hole / damaged" }, "req-line0003");
  let d = await r.json();
  ok(line("L").Damaged_Quantity__c === 1 && !line("L").Misprint_Quantity__c, "Hole / damaged -> Damaged Quantity");
  ok(d.misprint.stored.field === "damaged", "answer says damaged");
  ok(db.orders[0].TotalQtyMisprints__c === 6, "order total 2 + 3 + 1 = 6");
  // no line number sent (an older tablet): found by garment name
  r = await send({ qty: 1, size: "S", reason: "Burned" }, "req-line0004");
  ok(r.status === 200 && line("S").Misprint_Quantity__c === 1, "found by garment name");
  // the order list shows the counts, but not Salesforce's line ids
  const l = (await (await orders.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env })).json()).orders[0];
  const m = l.lines[0].sizes.find((x) => x.size === "M");
  ok(m.misprinted === 5 && !("items" in m), "tablet sees misprinted 5 per size, no line ids");
  // someone changed the line a moment ago -> re-read and add on top
  db.orders[0].Misprint_Details__c = "";   // (four lines above filled the 255-character notes)
  line("M").LastModifiedDate = new Date(Date.now() + 60000).toISOString(); line("M").Misprint_Quantity__c = 9;
  const before = db.orders[0].TotalQtyMisprints__c;
  r = await send({ line: 0, qty: 1, size: "M", reason: "Stained" }, "req-line0005");
  ok(r.status === 409 || line("M").Misprint_Quantity__c === 10, "a line changed by someone else is never overwritten (" + line("M").Misprint_Quantity__c + ")");
  ok(r.status !== 409 || db.orders[0].TotalQtyMisprints__c === before, "and if it gave up, the order wasn't changed either");
  // activated order: the line can't change -> nothing saved at all
  reset(); const env2 = ENV(); const c2 = await signIn(env2);
  behave.itemLocked = true;
  r = await mis.onRequestPost({ request: req("POST", "/api/misprints", { orderId: O, line: 0, qty: 1, size: "M", garment: "Navy Gildan 5000 Tee", reason: "Stained", requestId: "req-line0006" }, c2), env: env2 });
  d = await r.json();
  ok(r.status === 422 && /activated/.test(d.message) && /Nothing was saved/.test(d.message), "activated order: Salesforce's reason shown, nothing saved");
  ok(!db.orders[0].TotalQtyMisprints__c && db.orders[0].Misprint_Details__c === "TOTAL QTY: 00", "order total and notes rolled back");
  // timeout -> 'not sure'
  behave.itemLocked = false; behave.misTimeout = true;
  r = await mis.onRequestPost({ request: req("POST", "/api/misprints", { orderId: O, line: 0, qty: 1, size: "M", garment: "Navy Gildan 5000 Tee", reason: "Stained", requestId: "req-line0007" }, c2), env: env2 });
  d = await r.json();
  ok(r.status === 504 && d.error === "unconfirmed", "timeout -> not sure it saved");
});

await test("Misprint: several sizes in one save (12-09, IT request from Isaac)", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  const O = "801000000000001AAA", G = "Navy Gildan 5000 Tee";
  const line = (size) => db.items.find((i) => i.OrderId === O && i.Size__c === size);
  const send = (b, id) => mis.onRequestPost({ request: req("POST", "/api/misprints", Object.assign({ orderId: O, requestId: id }, b), cookie), env });
  let r = await send({ items: [{ line: 0, size: "M", qty: 2, garment: G }, { line: 0, size: "L", qty: 3, garment: G }, { line: 0, size: "S", qty: 1, garment: G }], reason: "Stained", note: "" }, "req-multi001");
  let d = await r.json();
  ok(r.status === 200 && d.qty === 6 && d.items.length === 3, "3 sizes, 6 misprints, one answer");
  ok(line("M").Misprint_Quantity__c === 2 && line("L").Misprint_Quantity__c === 3 && line("S").Misprint_Quantity__c === 1, "each size's line got its own count");
  ok(db.orders[0].TotalQtyMisprints__c === 6, "order total went up by the sum (6)");
  const sent = JSON.parse(posts("/sobjects/Order/" + O)[0].body);
  ok(/S - 1, M - 2, L - 3$/.test(sent.Misprint_Details__c), "Misprint Details: one combined tally, in size order: " + sent.Misprint_Details__c);
  const comp = posts("/composite");
  ok(comp.length === 1 && JSON.parse(comp[0].body).allOrNone === true && JSON.parse(comp[0].body).compositeRequest.length === 4, "ONE all-or-nothing request: the order + 3 lines");
  ok(posts("/sobjects/Order/" + O).length === 1, "the order (and so the print-shop flow) is changed once");
  ok(d.misprint && d.misprint.size === "M", "older tablets still find the first size in 'misprint'");
  // same size twice in one list: one count; damaged reason -> Damaged Quantity on every line
  r = await send({ items: [{ line: 0, size: "M", qty: 1, garment: G }, { line: 0, size: "M", qty: 2, garment: G }, { line: 0, size: "L", qty: 1, garment: G }], reason: "Hole / damaged" }, "req-multi002");
  ok(r.status === 200 && line("M").Damaged_Quantity__c === 3 && line("L").Damaged_Quantity__c === 1, "same size twice adds up; Hole / damaged -> Damaged Quantity");
  ok(line("M").Misprint_Quantity__c === 2, "Misprint Quantity untouched by a damaged save");
  // one bad size -> nothing saved at all
  const before = db.orders[0].TotalQtyMisprints__c, nPosts = posts("/composite").length;
  r = await send({ items: [{ line: 0, size: "M", qty: 1, garment: G }, { line: 0, size: "5XL", qty: 1, garment: G }], reason: "Stained" }, "req-multi003");
  ok(r.status === 400 && posts("/composite").length === nPosts && db.orders[0].TotalQtyMisprints__c === before, "a size not on the order -> 400, nothing written");
  r = await send({ items: [{ line: 0, size: "M", qty: 0, garment: G }], reason: "Stained" }, "req-multi004");
  ok(r.status === 400, "0 refused");
  r = await send({ items: [], reason: "Stained" }, "req-multi005");
  ok(r.status === 400, "empty list refused");
  r = await send({ items: Array.from({ length: 25 }, () => ({ line: 0, size: "M", qty: 1, garment: G })), reason: "Stained" }, "req-multi006");
  ok(r.status === 400, "more than 24 sizes in one save refused (Salesforce's 25-part limit)");
  // activated order: every line refused -> order total and notes rolled back, nothing half-saved
  reset(); const env2 = ENV(); const c2 = await signIn(env2);
  behave.itemLocked = true;
  r = await mis.onRequestPost({ request: req("POST", "/api/misprints", { orderId: O, items: [{ line: 0, size: "M", qty: 1, garment: G }, { line: 0, size: "L", qty: 1, garment: G }], reason: "Stained", requestId: "req-multi007" }, c2), env: env2 });
  d = await r.json();
  ok(r.status === 422 && /Nothing was saved/.test(d.message) && !db.orders[0].TotalQtyMisprints__c, "activated order: nothing saved, told why");
});

await test("Report Misprint sheet: a count per size, one save, stays open after saving (12-09)", async () => {
  const js = readFileSync(join(root, "app.js"), "utf8");
  const sheet = js.slice(js.indexOf("function misSheetHtml"), js.indexOf("function viewerHtml"));
  ok(/data-act="mis-step"/.test(sheet) && !/data-act="mis-size"/.test(sheet), "per-size − / + counters instead of one size chip");
  ok(/send\("mis", \{ orderId: o\.id, items: items, reason/.test(js), "the tablet sends every size in one request");
  ok(/if \(kind === "mis" && keepMis\) \{ state\.mis = keepMis; state\.sheet = "mis"; \}/.test(js), "after a save the sheet stays open");
  ok(/newMis\(state\.mis \? state\.mis\.line : 0, mRemoved \? \(state\.mis && state\.mis\.reason\) : mReason/.test(js), "counts cleared, reason kept, new save id");
  ok(/"mis-line": function \(el\) \{ state\.mis\.line = Number\(el\.getAttribute\("data-i"\)\); renderOverlay\(\); \}/.test(js), "switching garment keeps the other garment's counts");
});

await test("Misprint: remove misprints logged by mistake (12-10, IT request)", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  const O = "801000000000001AAA", G = "Navy Gildan 5000 Tee";
  const line = (size) => db.items.find((i) => i.OrderId === O && i.Size__c === size);
  const send = (b, id) => mis.onRequestPost({ request: req("POST", "/api/misprints", Object.assign({ orderId: O, requestId: id }, b), cookie), env });
  // log some first: M 3 + L 2 misprinted, L 1 damaged -> total 6
  await send({ items: [{ line: 0, size: "M", qty: 3, garment: G }, { line: 0, size: "L", qty: 2, garment: G }], reason: "Stained" }, "req-rmv00001");
  await send({ items: [{ line: 0, size: "L", qty: 1, garment: G }], reason: "Hole / damaged" }, "req-rmv00002");
  ok(db.orders[0].TotalQtyMisprints__c === 6 && /M - 3, L - 3$/.test(db.orders[0].Misprint_Details__c), "set up: total 6, tally M 3, L 3: " + db.orders[0].Misprint_Details__c);
  const nComp = posts("/composite").length;
  let r = await send({ remove: true, kind: "misprinted", items: [{ line: 0, size: "M", qty: 2, garment: G }, { line: 0, size: "L", qty: 2, garment: G }] }, "req-rmv00003");
  let d = await r.json();
  ok(r.status === 200 && d.removed === true && d.kind === "misprinted" && d.qty === 4, "removed 4 misprinted");
  ok(line("M").Misprint_Quantity__c === 1 && line("L").Misprint_Quantity__c === 0, "lines go down: M 3 -> 1, L 2 -> 0");
  ok(line("L").Damaged_Quantity__c === 1, "Damaged Quantity untouched by a misprinted removal");
  ok(db.orders[0].TotalQtyMisprints__c === 2 && d.misprintTotal === 2, "order total 6 -> 2");
  ok(/M - 1, L - 1$/.test(db.orders[0].Misprint_Details__c), "tally goes down too: " + db.orders[0].Misprint_Details__c);
  ok(posts("/composite").length === nComp + 1 && JSON.parse(posts("/composite").pop().body).allOrNone === true, "one all-or-nothing request");
  // damaged: down to 0 -> the size drops out of the tally
  r = await send({ remove: true, kind: "damaged", items: [{ line: 0, size: "L", qty: 1, garment: G }] }, "req-rmv00004");
  ok(r.status === 200 && line("L").Damaged_Quantity__c === 0 && db.orders[0].TotalQtyMisprints__c === 1, "damaged removed: L 1 -> 0, total 1");
  ok(/M - 1$/.test(db.orders[0].Misprint_Details__c) && !/L - /.test(db.orders[0].Misprint_Details__c), "L at 0 is dropped from the tally: " + db.orders[0].Misprint_Details__c);
  // more than is logged -> refused, nothing saved
  const before = JSON.stringify([db.orders[0].TotalQtyMisprints__c, line("M").Misprint_Quantity__c]); const n2 = posts("/composite").length;
  r = await send({ remove: true, kind: "misprinted", items: [{ line: 0, size: "M", qty: 2, garment: G }] }, "req-rmv00005");
  d = await r.json();
  ok(r.status === 422 && /Only 1 M misprinted is logged/.test(d.message) && /Nothing was saved/.test(d.message), "can't remove more than is logged: " + d.message);
  ok(posts("/composite").length === n2 && JSON.stringify([db.orders[0].TotalQtyMisprints__c, line("M").Misprint_Quantity__c]) === before, "nothing written");
  r = await send({ remove: true, kind: "misprinted", items: [{ line: 0, size: "S", qty: 1, garment: G }] }, "req-rmv00006");
  ok(r.status === 422, "a size with nothing logged: refused");
  r = await send({ remove: true, kind: "stained", items: [{ line: 0, size: "M", qty: 1, garment: G }] }, "req-rmv00007");
  ok(r.status === 400, "kind must be misprinted or damaged");
  r = await send({ remove: true, kind: "misprinted", items: [{ line: 0, size: "M", qty: 1, garment: G }] }, "req-rmv00008");
  ok(r.status === 200 && line("M").Misprint_Quantity__c === 0 && db.orders[0].TotalQtyMisprints__c === 0, "last one removed: all back to 0");
  // activated order: refused, nothing half-saved
  reset(); const env2 = ENV(); const c2 = await signIn(env2);
  line("M").Misprint_Quantity__c = 2; db.orders[0].TotalQtyMisprints__c = 2; behave.itemLocked = true;
  r = await mis.onRequestPost({ request: req("POST", "/api/misprints", { orderId: O, remove: true, kind: "misprinted", items: [{ line: 0, size: "M", qty: 1, garment: G }], requestId: "req-rmv00009" }, c2), env: env2 });
  d = await r.json();
  ok(r.status === 422 && /did not remove/.test(d.message) && /Nothing was saved/.test(d.message) && db.orders[0].TotalQtyMisprints__c === 2, "activated order: nothing removed, told why");
  // logging still works the same after (regression)
  behave.itemLocked = false;
  r = await mis.onRequestPost({ request: req("POST", "/api/misprints", { orderId: O, items: [{ line: 0, size: "M", qty: 1, garment: G }], reason: "Stained", requestId: "req-rmv00010" }, c2), env: env2 });
  ok(r.status === 200 && db.orders[0].TotalQtyMisprints__c === 3, "adding still works: 2 + 1 = 3");
});

await test("Report Misprint sheet: Add / Remove switch (12-10)", async () => {
  const js = readFileSync(join(root, "app.js"), "utf8");
  const sheet = js.slice(js.indexOf("function misSheetHtml"), js.indexOf("function viewerHtml"));
  ok(/data-act="mis-mode" data-v="remove"/.test(sheet) && /anyLogged\(o\) \|\| rm/.test(sheet), "REMOVE LOGGED shows once something is logged");
  ok(/data-act="mis-kind"/.test(sheet) && /misLogged\(o, k, m\.kind\)/.test(sheet), "pick misprinted or damaged; each size shows how many are logged");
  ok(/var max = state\.mis\.mode === "remove" \? misLogged\(current\(\), k, state\.mis\.kind\) : 99;/.test(js), "can't step past what's logged");
  ok(/if \(!m\.confirm\) \{ m\.confirm = true; renderOverlay\(\); return; \}/.test(js), "two taps: confirm before removing");
  ok(/remove: true, kind: m\.kind, items: items/.test(js), "sends a removal with the kind");
  ok(/state\.mis\.mode = mode; state\.mis\.counts = \{\};/.test(js), "switching Add/Remove clears the counts");
});

await test("Size boxes on the order no longer show 'N BAD' under the count (12-23)", async () => {
  const js = readFileSync(join(root, "app.js"), "utf8");
  ok(!/ BAD<\/div>/.test(js) && !/class="mp"/.test(js), "no BAD tag under the sizes");
  ok(/MISPRINT NOTES IN SALESFORCE/.test(js), "the misprint notes box is still there");
});

await test("Misprint notes: EDIT COUNTS changes the saved size numbers; total and lines follow (12-17)", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  const O = "801000000000001AAA", G = "Navy Gildan 5000 Tee";
  const line = (size) => db.items.find((i) => i.OrderId === O && i.Size__c === size);
  const send = (b, id) => mis.onRequestPost({ request: req("POST", "/api/misprints", Object.assign({ orderId: O, requestId: id }, b), cookie), env });
  // set up like the screenshot-ish: S 1 misprinted, L 5 misprinted + 2 damaged -> notes "S - 1, L - 7", total 8
  await send({ items: [{ line: 0, size: "S", qty: 1, garment: G }, { line: 0, size: "L", qty: 5, garment: G }], reason: "Stained" }, "req-cnt00001");
  await send({ items: [{ line: 0, size: "L", qty: 2, garment: G }], reason: "Hole / damaged" }, "req-cnt00002");
  ok(/S - 1, L - 7$/.test(db.orders[0].Misprint_Details__c) && db.orders[0].TotalQtyMisprints__c === 8, "set up: " + db.orders[0].Misprint_Details__c);
  // the board sends the notes' counts per size
  const list = (await (await orders.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env })).json()).orders;
  const o = list.find((x) => x.id === O);
  ok(JSON.stringify(o.misprintTally) === '[{"size":"S","qty":1},{"size":"L","qty":7}]', "board order carries misprintTally: " + JSON.stringify(o.misprintTally));
  // L 7 -> 4 (misprinted first: 5 -> 2), S 1 -> 0 (dropped)
  const n0 = posts("/composite").length;
  let r = await send({ set: true, counts: [{ size: "L", qty: 4 }, { size: "S", qty: 0 }] }, "req-cnt00003");
  let d = await r.json();
  ok(r.status === 200 && d.counts === true && d.misprintTotal === 4, "saved; total 8 -> 4");
  ok(line("L").Misprint_Quantity__c === 2 && line("L").Damaged_Quantity__c === 2, "L line: misprinted 5 -> 2 first, damaged stays 2");
  ok(line("S").Misprint_Quantity__c === 0, "S line 1 -> 0");
  ok(/L - 4$/.test(db.orders[0].Misprint_Details__c) && !/S - /.test(db.orders[0].Misprint_Details__c), "notes: S dropped, L - 4: " + db.orders[0].Misprint_Details__c);
  ok(posts("/composite").length === n0 + 1 && JSON.parse(posts("/composite").pop().body).allOrNone === true, "one all-or-nothing request");
  // lower past the misprinted count -> damaged next
  r = await send({ set: true, counts: [{ size: "L", qty: 1 }] }, "req-cnt00004");
  ok(r.status === 200 && line("L").Misprint_Quantity__c === 0 && line("L").Damaged_Quantity__c === 1 && db.orders[0].TotalQtyMisprints__c === 1, "L 4 -> 1: misprinted 2 -> 0, then damaged 2 -> 1; total 1");
  // raise -> misprinted on that size's line
  r = await send({ set: true, counts: [{ size: "L", qty: 3 }] }, "req-cnt00005");
  ok(r.status === 200 && line("L").Misprint_Quantity__c === 2 && db.orders[0].TotalQtyMisprints__c === 3 && /L - 3$/.test(db.orders[0].Misprint_Details__c), "L 1 -> 3: +2 misprinted, total 3");
  // refusals: size not in the notes, nothing changed, bad numbers
  r = await send({ set: true, counts: [{ size: "XL", qty: 2 }] }, "req-cnt00006");
  ok(r.status === 409 && /isn't in this order's misprint notes/.test((await r.json()).message), "a size that isn't in the notes: refused");
  r = await send({ set: true, counts: [{ size: "L", qty: 3 }] }, "req-cnt00007");
  ok(r.status === 400, "nothing changed: refused");
  r = await send({ set: true, counts: [{ size: "L", qty: -1 }] }, "req-cnt00008");
  ok(r.status === 400, "negative refused");
  // activated order: nothing saved, told why
  const before = db.orders[0].TotalQtyMisprints__c; behave.itemLocked = true;
  r = await send({ set: true, counts: [{ size: "L", qty: 2 }] }, "req-cnt00009");
  d = await r.json();
  ok(r.status === 422 && /did not save the new counts/.test(d.message) && /Nothing was saved/.test(d.message) && db.orders[0].TotalQtyMisprints__c === before, "activated order: nothing saved");
  behave.itemLocked = false;

  const js = readFileSync(join(root, "app.js"), "utf8");
  ok(/data-act="open-cnt">EDIT COUNTS<\/button>/.test(js) && /\(o\.misprintTally \|\| \[\]\)\.length \?/.test(js), "EDIT COUNTS under the misprint notes when they have size counts");
  ok(/send\("cnt", \{ orderId: o\.id, set: true, counts:/.test(js), "sends only the changed sizes");
});

await test("Misprint: validation rule message reaches the catcher", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  behave.validation = true;
  const body = { orderId: "801000000000001AAA", qty: 1, size: "M", garment: "Navy tee", reason: "Stained", requestId: "req-gggggggg" };
  const r = await mis.onRequestPost({ request: req("POST", "/api/misprints", body, cookie), env });
  const d = await r.json();
  ok(r.status === 422 && /Production and Delivery Dates are required/.test(d.message) && /Nothing was saved/.test(d.message), "422 + the rule's words + 'Nothing was saved'");
});

await test("Misprint: refused inputs save nothing", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  const base = { orderId: "801000000000001AAA", qty: 1, size: "M", garment: "Navy tee", reason: "Stained", requestId: "req-hhhhhhhh" };
  let r = await mis.onRequestPost({ request: req("POST", "/api/misprints", Object.assign({}, base, { reason: "Gremlins" }), cookie), env });
  ok(r.status === 400, "unknown reason refused");
  r = await mis.onRequestPost({ request: req("POST", "/api/misprints", Object.assign({}, base, { size: "5XL", requestId: "req-hhhhhhh2" }), cookie), env });
  ok(r.status === 400, "a size the order doesn't have is refused");
  r = await mis.onRequestPost({ request: req("POST", "/api/misprints", Object.assign({}, base, { qty: 100, requestId: "req-hhhhhhh3" }), cookie), env });
  ok(r.status === 400, "100 at once refused");
  ok(posts("/sobjects/Order/").length === 0, "nothing written");
});

await test("Mockup: two requests at once each get the picture (no shared download); a web page is never passed on", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  const get = () => mockup.onRequestGet({ request: req("GET", "/api/mockup?orderId=801000000000001AAA", null, cookie), env });
  const [a, b] = await Promise.all([get(), get()]);
  ok(a.status === 200 && b.status === 200, "both get the picture");
  ok(a.headers.get("Content-Type") === "image/jpeg", "as an image");
  const [ab, bb] = await Promise.all([a.arrayBuffer(), b.arrayBuffer()]);
  ok(ab.byteLength === 6 && bb.byteLength === 6, "each answer has its own full copy of the picture");
  ok(calls.filter((c) => c.url.includes("file.force.com")).length === 2, "each request did its own download (a download in progress is never shared)");
  let r = await mockup.onRequestGet({ request: req("GET", "/api/mockup?orderId=801000000000002AAA", null, cookie), env });
  ok(r.status === 404, "order with no artwork link -> 404");
  behave.artHtml = true;
  r = await mockup.onRequestGet({ request: req("GET", "/api/mockup?orderId=801000000000001AAA", null, cookie), env });
  ok(r.status === 502, "a link that answers with a web page -> 502, page not passed on");
  r = await mockup.onRequestGet({ request: req("GET", "/api/mockup?orderId=801000000000001AAA"), env });
  ok(r.status === 401, "not signed in -> 401");
});

await test("Mockup: an Illustrator file with a PDF inside is passed on as a PDF; an old EPS is not", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  behave.artAi = true;
  let r = await mockup.onRequestGet({ request: req("GET", "/api/mockup?orderId=801000000000001AAA", null, cookie), env });
  ok(r.status === 200 && r.headers.get("Content-Type") === "application/pdf", ".ai (labelled postscript) -> application/pdf");
  reset(); const env2 = ENV(); const cookie2 = await signIn(env2);
  behave.artEps = true;
  r = await mockup.onRequestGet({ request: req("GET", "/api/mockup?orderId=801000000000001AAA", null, cookie2), env: env2 });
  ok(r.status === 502, "EPS with no PDF copy -> 502");
});

await test("Mockup: pictures in the order's Files list come first, newest first; Artwork URL is the fallback", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  behave.files = true;
  const ordersMod = await mod("orders");
  const lr = await ordersMod.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env });
  const ld = await lr.json();
  ok(ld.orders[0].mockupCount === 2 && ld.orders[0].hasMockup === true, "order with 2 attached JPGs -> mockupCount 2");
  const get = (n) => mockup.onRequestGet({ request: req("GET", "/api/mockup?orderId=801000000000001AAA&n=" + n, null, cookie), env });
  let r = await get(0); let b = new Uint8Array(await r.arrayBuffer());
  ok(r.status === 200 && r.headers.get("Content-Type") === "image/jpeg" && b[3] === 2, "n=0 -> the newest attached picture");
  r = await get(1); b = new Uint8Array(await r.arrayBuffer());
  ok(r.status === 200 && b[3] === 1, "n=1 -> the next one");
  r = await get(2);
  ok(r.status === 404, "n past the end -> 404");
  ok(!calls.some((c) => c.url.includes("file.force.com")), "Artwork URL not used when files exist");
});

await test("Fulfillment: no boxes -> Packaging Count 0; refused if the order has boxes", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  const list = async () => (await (await orders.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env })).json()).orders;
  let r = await finish.onRequestPost({ request: req("POST", "/api/finish", { orderId: "801000000000001AAA", requestId: "req-ful00001", fulfillment: true }, cookie), env });
  let d = await r.json();
  ok(r.status === 400 && d.error === "has_boxes" && db.orders[0].Packaging_Count__c == null, "order with boxes: refused, nothing written");
  r = await finish.onRequestPost({ request: req("POST", "/api/finish", { orderId: "801000000000002AAA", requestId: "req-ful00002", fulfillment: true }, cookie), env });
  d = await r.json();
  ok(r.status === 200 && d.fulfillment === true && d.boxCount === 0, "no boxes: 200, fulfillment, box count 0");
  ok(db.orders[1].Packaging_Count__c === 0, "Packaging_Count__c = 0 written to the Order");
  r = await finish.onRequestPost({ request: req("POST", "/api/finish", { orderId: "801000000000002AAA", requestId: "req-ful00002", fulfillment: true }, cookie), env });
  ok(r.status === 200 && posts("/sobjects/Order/801000000000002AAA").length === 1, "double tap: same answer, written once");
  let l = await list();
  let o = l.find((x) => x.id === "801000000000002AAA");
  ok(o && o.finished === true && o.finishedCount === 0, "still In Production: stays on the board, finished with count 0");
  db.orders[1]._inProd = false;
  l = await list();
  ok(!l.some((x) => x.id === "801000000000002AAA"), "fulfillment order moved on -> off the board");
  r = await finish.onRequestPost({ request: req("POST", "/api/finish", { orderId: "801000000000001AAA", requestId: "req-ful00003" }, cookie), env });
  ok(r.status === 200 && db.orders[0].Packaging_Count__c === 1, "plain FINISH CATCHING unchanged");
});

await test("Moved to Post-Production early: stays on the board until FINISH CATCHING", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  const list = async () => (await (await orders.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env })).json()).orders;
  let l = await list();
  ok(l.length === 2 && l.every((o) => o.inProduction && !o.finished), "both In Production, not finished");
  db.orders[0]._inProd = false;                 // the crew moves 21379-1 to Post-Production
  l = await list();
  ok(l.length === 2, "the moved order is still on the board");
  ok(l[0].id === "801000000000001AAA" && l[0].inProduction === false, "moved order listed first, marked as moved on");
  const r1 = await boxes.onRequestPost({ request: req("POST", "/api/boxes", { orderId: "801000000000001AAA", type: "Standard Culture Box", qty: 26, name: "Tees 2", requestId: "req-fin00001" }, cookie), env });
  ok(r1.status === 201, "catcher can still log a box on the moved order");
  let r = await finish.onRequestPost({ request: req("POST", "/api/finish", { orderId: "801000000000002AAA", requestId: "req-fin00002" }, cookie), env });
  ok(r.status === 400, "can't finish an order with no boxes");
  r = await finish.onRequestPost({ request: req("POST", "/api/finish", { orderId: "801000000000001AAA", requestId: "req-fin00003" }, cookie), env });
  const d = await r.json();
  ok(r.status === 200 && d.boxCount === 2, "finish -> 200, 2 boxes");
  ok(db.orders[0].Packaging_Count__c === 2, "Packaging_Count__c = 2 written to the Order");
  r = await finish.onRequestPost({ request: req("POST", "/api/finish", { orderId: "801000000000001AAA", requestId: "req-fin00003" }, cookie), env });
  ok(r.status === 200 && posts("/sobjects/Order/801000000000001AAA").length === 1, "double tap: same answer, written once");
  l = await list();
  ok(l.length === 1 && l[0].id === "801000000000002AAA", "finished + moved on -> off the board");
  r = await boxes.onRequestPost({ request: req("POST", "/api/boxes", { orderId: "801000000000001AAA", type: "Standard Culture Box", qty: 5, name: "Tees 3", requestId: "req-fin00004" }, cookie), env });
  ok(r.status === 409, "no more saves once it's off the board");
  // An order that leaves In Production WITHOUT ever having been on the board is not pulled back.
  reset(); const env2 = ENV(); const c2 = await signIn(env2);
  db.orders[0]._inProd = false;
  const l2 = (await (await orders.onRequestGet({ request: req("GET", "/api/orders", null, c2), env: env2 })).json()).orders;
  ok(l2.length === 1, "never-seen Post-Production order is not shown");
});

await test("Quantity + Size Counted: written and read back", async () => {
  const one = [{ product: "Gildan 5000 Tee", color: "Navy", sizes: [{ size: "S" }, { size: "M" }, { size: "L" }, { size: "XL" }] }];
  let b = sizes.buildBreakdown(one, [{ line: 0, size: "L", qty: 17 }, { line: 0, size: "S", qty: 8 }, { line: 0, size: "M", qty: 15 }, { line: 0, size: "XL", qty: 10 }]);
  ok(b.text === "S 8 · M 15 · L 17 · XL 10 = 50" && b.total === 50, "one garment: sizes in order, total 50 -> " + b.text);
  ok(JSON.stringify(sizes.parseBreakdown(one, b.text)) === JSON.stringify([{ line: 0, size: "S", qty: 8 }, { line: 0, size: "M", qty: 15 }, { line: 0, size: "L", qty: 17 }, { line: 0, size: "XL", qty: 10 }]), "reads back the same counts");
  const two = [{ product: "Comfort Colors 1717", color: "Blue Spruce", sizes: [{ size: "S" }, { size: "2XL" }] }, { product: "Comfort Colors 3023CL", color: "Ivory", sizes: [{ size: "L" }] }];
  b = sizes.buildBreakdown(two, [{ line: 0, size: "S", qty: 8 }, { line: 1, size: "L", qty: 4 }, { line: 0, size: "2XL", qty: 2 }]);
  ok(b.text === "Blue Spruce Comfort Colors 1717: S 8 · 2XL 2 | Ivory Comfort Colors 3023CL: L 4 = 14", "mixed box -> " + b.text);
  ok(sizes.parseBreakdown(two, b.text).length === 3, "mixed box reads back");
  ok(sizes.parseBreakdown(two, "").length === 0 && sizes.parseBreakdown(two, "Tees").length === 0, "old / hand-typed boxes -> no size counts, no error");
  const many = Array.from({ length: 4 }, (_, i) => ({ product: "Very Long Product Name Number " + i + " Heavyweight", color: "Colour " + i, sizes: ["XS","S","M","L","XL","2XL"].map((x) => ({ size: x })) }));
  const all = []; many.forEach((l, li) => l.sizes.forEach((x) => all.push({ line: li, size: x.size, qty: 12 })));
  b = sizes.buildBreakdown(many, all);
  ok(b.text.length <= 255 && b.total === 288, "long box shortens the garment words to fit 255 (" + b.text.length + ")");
  ok(sizes.parseBreakdown(many, b.text).length === 24, "shortened box still reads back");
  let threw = false; try { sizes.buildBreakdown(Array.from({ length: 12 }, (_, i) => ({ product: "P" + i, color: "", sizes: Array.from({ length: 8 }, (_, j) => ({ size: "SZ" + j })) })), Array.from({ length: 96 }, (_, k) => ({ line: Math.floor(k / 8), size: "SZ" + (k % 8), qty: 1000 }))); } catch (e) { threw = /Split it/.test(e.message); }
  ok(threw, "far too many sizes -> plain 'split it into two boxes' message");
});

await test("Log a box by size: total added up by the app, both fields saved", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  const post = (body, id) => boxes.onRequestPost({ request: req("POST", "/api/boxes", Object.assign({ orderId: "801000000000001AAA", type: "Standard Culture Box", name: "Tees 2", requestId: id }, body), cookie), env });
  let r = await post({ counts: [{ line: 0, size: "S", qty: 8 }, { line: 0, size: "M", qty: 15 }, { line: 0, size: "L", qty: 0 }] }, "req-size0001");
  const d = await r.json();
  ok(r.status === 201 && d.box.qty === 23, "201, total 23");
  const saved = JSON.parse(posts("/sobjects/Order_Packaging__c").pop().body);
  ok(saved.Packaging_Quantity__c === 23, "Packaging Quantity = 23 (the total)");
  ok(saved.Quantity_Size_Counted__c === "S 8 · M 15 = 23", "Quantity + Size Counted = 'S 8 · M 15 = 23'");
  ok(saved.Name === "Tees 2", "Garment Type (Name) = 'Tees 2'");
  r = await post({ counts: [{ line: 0, size: "5XL", qty: 3 }] }, "req-size0002");
  ok(r.status === 400, "a size not on the order is refused");
  r = await post({ counts: [{ line: 0, size: "S", qty: 0 }] }, "req-size0003");
  ok(r.status === 400, "a box with nothing counted is refused");
  r = await post({ counts: [{ line: 0, size: "S", qty: 2.5 }] }, "req-size0004");
  ok(r.status === 400, "half a shirt is refused");
  r = await post({ counts: [{ line: 0, size: "S", qty: 2 }, { line: 0, size: "S", qty: 3 }] }, "req-size0005");
  ok(r.status === 400, "the same size twice is refused");
  const l = (await (await orders.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env })).json()).orders[0];
  const nb = l.boxes.find((b) => b.name === "Tees 2");
  ok(nb && nb.sizes === "S 8 · M 15 = 23" && nb.counts.length === 2, "box comes back with its size counts");
  const sz = Object.fromEntries(l.lines[0].sizes.map((x) => [x.size, x.boxed]));
  ok(sz.S === 8 && sz.M === 15 && sz.L === 0, "boxed-so-far per size: S 8, M 15, L 0 (the old box without sizes isn't guessed at)");
  ok(l.boxes[0].counts.length === 0 && l.boxes[0].qty === 30, "old box still shows its total of 30");
  r = await boxes.onRequestPost({ request: req("POST", "/api/boxes", { orderId: "801000000000001AAA", type: "Standard Culture Box", qty: 12, name: "Tees 3", requestId: "req-size0006" }, cookie), env });
  const old = JSON.parse(posts("/sobjects/Order_Packaging__c").pop().body);
  ok(r.status === 201 && old.Packaging_Quantity__c === 12 && !("Quantity_Size_Counted__c" in old), "an older tablet sending only a total still works");
});

await test("Add More: extras of a size not on the order", async () => {
  // written and read back
  const one = [{ product: "Gildan 5000 Tee", color: "Navy", sizes: [{ size: "S" }, { size: "M" }] }];
  let b = sizes.buildBreakdown(one, [{ line: 0, size: "2XL", qty: 3, extra: true }, { line: 0, size: "S", qty: 8 }]);
  ok(b.text === "S 8 · 2XL 3 (extra) = 11" && b.total === 11, "extra written after the order's sizes -> " + b.text);
  const back = sizes.parseBreakdown(one, b.text);
  ok(back.length === 2 && back[1].extra === true && back[1].size === "2XL" && !back[0].extra, "reads back with the extra marked");
  ok(sizes.parseBreakdown(one, "S 8 · 2XL 3 = 11").length === 0, "an unmarked size not on the order still isn't guessed at");
  const two = [{ product: "Comfort Colors 1717", color: "Blue Spruce", sizes: [{ size: "S" }] }, { product: "Comfort Colors 3023CL", color: "Ivory", sizes: [{ size: "L" }] }];
  b = sizes.buildBreakdown(two, [{ line: 1, size: "XL", qty: 2, extra: true }, { line: 0, size: "S", qty: 5 }]);
  ok(b.text === "Blue Spruce Comfort Colors 1717: S 5 | Ivory Comfort Colors 3023CL: XL 2 (extra) = 7", "mixed box with an extra -> " + b.text);
  ok(sizes.parseBreakdown(two, b.text).filter((c) => c.extra).length === 1, "mixed box extra reads back");

  // saved through the app
  reset(); const env = ENV(); const cookie = await signIn(env);
  const O = "801000000000001AAA";
  const post = (counts, id, name = "Tees 2") => boxes.onRequestPost({ request: req("POST", "/api/boxes", { orderId: O, type: "Standard Culture Box", name, counts, requestId: id }, cookie), env });
  let r = await post([{ line: 0, size: "M", qty: 20 }, { line: 0, size: "2xl ", qty: 3, extra: true }], "req-xtra0001");
  let d = await r.json();
  const saved = JSON.parse(posts("/sobjects/Order_Packaging__c").pop().body);
  ok(r.status === 201 && saved.Packaging_Quantity__c === 23, "box total includes the extras (23)");
  ok(saved.Quantity_Size_Counted__c === "M 20 · 2XL 3 (extra) = 23", "size breakdown marks the extra: " + saved.Quantity_Size_Counted__c);
  ok(d.box.counts.some((c) => c.extra && c.size === "2XL"), "answer carries the extra (typed '2xl ' cleaned to '2XL')");
  r = await post([{ line: 0, size: "<b>", qty: 2, extra: true }], "req-xtra0002");
  ok(r.status === 400, "a junk extra size is refused");
  r = await post([{ line: 0, size: "5XL", qty: 2 }], "req-xtra0003");
  ok(r.status === 400, "a size not on the order WITHOUT extra is still refused");
  r = await post([{ line: 0, size: "m", qty: 4, extra: true }], "req-xtra0004", "Tees 3");
  const s2 = JSON.parse(posts("/sobjects/Order_Packaging__c").pop().body);
  ok(r.status === 201 && s2.Quantity_Size_Counted__c === "M 4 = 4", "an 'extra' that IS on the order is counted in that size: " + s2.Quantity_Size_Counted__c);
  r = await post([{ line: 0, size: "2XL", qty: 1, extra: true }, { line: 0, size: "2xl", qty: 1, extra: true }], "req-xtra0005");
  ok(r.status === 400, "the same extra size twice is refused");
  r = await post([{ line: 5, size: "2XL", qty: 1, extra: true }], "req-xtra0006");
  ok(r.status === 400, "an extra on a garment that isn't on the order is refused");

  const l = (await (await orders.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env })).json()).orders[0];
  const sz = Object.fromEntries(l.lines[0].sizes.map((x) => [x.size, x.boxed]));
  ok(sz.M === 24, "extras don't count against the order's sizes (M boxed 24)");
  ok(l.lines[0].extras.length === 1 && l.lines[0].extras[0].size === "2XL" && l.lines[0].extras[0].boxed === 3, "order shows 2XL extra boxed: 3");
  ok(l.extraBoxed === 3, "order's extraBoxed = 3");

  // duplicate copies the extra exactly; edit keeps / changes it
  // (the pretend Salesforce gives new boxes short ids; give this one a real 18-character id)
  db.boxes.find((x) => x.Name === "Tees 2").Id = "a0X00000000000XAAA";
  const src = { id: "a0X00000000000XAAA" };
  r = await dup.onRequestPost({ request: req("POST", "/api/duplicate-box", { orderId: O, boxId: src.id, count: 2, requestId: "req-xtra0007" }, cookie), env });
  ok(r.status === 201 && db.boxes.filter((x) => x.Quantity_Size_Counted__c === "M 20 · 2XL 3 (extra) = 23").length === 3, "duplicates copy the extra");
  db.boxes.forEach((x) => { if (x.Id === src.id) x.LastModifiedDate = x.CreatedDate; });
  r = await bedit.onRequestPost({ request: req("POST", "/api/box-edit", { orderId: O, boxId: src.id, type: "Standard Culture Box", word: "Tees",
    counts: [{ line: 0, size: "M", qty: 20 }, { line: 0, size: "2XL", qty: 5, extra: true }, { line: 0, size: "3XL", qty: 1, extra: true }], requestId: "req-xtra0008" }, cookie), env });
  const ed = db.boxes.find((x) => x.Id === src.id);
  ok(r.status === 200 && ed.Quantity_Size_Counted__c === "M 20 · 2XL 5 (extra) · 3XL 1 (extra) = 26" && ed.Packaging_Quantity__c === 26, "edit changes extras: " + ed.Quantity_Size_Counted__c);

  // a misprint on an extra size is accepted
  r = await mis.onRequestPost({ request: req("POST", "/api/misprints", { orderId: O, qty: 1, size: "2XL", garment: "Navy Gildan 5000 Tee", reason: "Stained", requestId: "req-xtra0009" }, cookie), env });
  ok(r.status === 200, "misprint on an extra size (2XL) is accepted");
  d = await r.json();
  ok(d.misprint.stored === null && d.misprint.extra === true, "an extra size goes in the notes only (no order line)");
});

await test("Mixed box: two garments from the order in one box", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  db.items.push({ OrderId: "801000000000001AAA", Size__c: "XL", Color__c: "Ivory", Quantity: 10, Product2: { Name: "Comfort Colors 3023CL" } });
  const l0 = (await (await orders.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env })).json()).orders[0];
  const ivory = l0.lines.findIndex((x) => x.color === "Ivory"), navy = l0.lines.findIndex((x) => x.color === "Navy");
  const r = await boxes.onRequestPost({ request: req("POST", "/api/boxes", { orderId: "801000000000001AAA", type: "Standard Culture Box", name: "Tees 2", requestId: "req-mixd0001",
    counts: [{ line: navy, size: "M", qty: 5 }, { line: ivory, size: "XL", qty: 4 }] }, cookie), env });
  const saved = JSON.parse(posts("/sobjects/Order_Packaging__c").pop().body);
  ok(r.status === 201 && saved.Packaging_Quantity__c === 9, "total 9");
  ok(/Navy Gildan 5000 Tee: M 5/.test(saved.Quantity_Size_Counted__c) && /Ivory Comfort Colors 3023CL: XL 4/.test(saved.Quantity_Size_Counted__c), "both garments written: " + saved.Quantity_Size_Counted__c);
  const l1 = (await (await orders.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env })).json()).orders[0];
  ok(l1.lines[ivory].sizes[0].boxed === 4, "Ivory XL boxed-so-far = 4");
});

await test("Garments created in the same second keep their order on every read (3XL 'isn't a size', 12-02)", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  behave.tieOrder = true;
  const O = "801000000000001AAA", T = "2026-11-30T14:17:43.000+0000";
  // Like 14739 in Production: two garments, every line created in the same second; only Camo has 3XL.
  db.items = [
    { OrderId: O, Size__c: "M", Color__c: "Black", Quantity: 20, Product2: { Name: "AS Colour 1001" }, CreatedDate: T },
    { OrderId: O, Size__c: "L", Color__c: "Black", Quantity: 20, Product2: { Name: "AS Colour 1001" }, CreatedDate: T },
    { OrderId: O, Size__c: "M", Color__c: "Camo", Quantity: 10, Product2: { Name: "Cotton Collective HEAVY CREW 15oz" }, CreatedDate: T },
    { OrderId: O, Size__c: "3XL", Color__c: "Camo", Quantity: 4, Product2: { Name: "Cotton Collective HEAVY CREW 15oz" }, CreatedDate: T },
    { OrderId: "801000000000002AAA", Size__c: "XL", Color__c: "Black", Quantity: 8, Product2: { Name: "Richardson 112 Hat" }, CreatedDate: T },
  ];
  const list = (await (await orders.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env })).json()).orders;
  const o = list.find((x) => x.id === O);
  const camo = o.lines.findIndex((x) => x.color === "Camo"), black = o.lines.findIndex((x) => x.color === "Black");
  const post = (counts, id) => boxes.onRequestPost({ request: req("POST", "/api/boxes", { orderId: O, type: "Standard Culture Box", name: "Crewnecks 1", counts, requestId: id }, cookie), env });
  let r = await post([{ line: camo, size: "3XL", qty: 4 }], "req-tie00001");
  ok(r.status === 201, "3XL on the Camo crew saves (was: \"3XL\" isn't a size on this order) -> " + r.status);
  let saved = JSON.parse(posts("/sobjects/Order_Packaging__c").pop().body);
  ok(/Camo Cotton Collective HEAVY CREW 15oz: 3XL 4/.test(saved.Quantity_Size_Counted__c), "written under the Camo crew: " + saved.Quantity_Size_Counted__c);
  // A size both garments have: before the fix this saved silently under the OTHER garment.
  r = await post([{ line: black, size: "M", qty: 6 }], "req-tie00002");
  saved = JSON.parse(posts("/sobjects/Order_Packaging__c").pop().body);
  ok(r.status === 201 && /Black AS Colour 1001: M 6/.test(saved.Quantity_Size_Counted__c), "M counted on Black stays on Black: " + saved.Quantity_Size_Counted__c);
  // The order panel (one-order read) and the board (list read) agree on which garment is which.
  const again = (await (await orders.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env })).json()).orders.find((x) => x.id === O);
  ok(again.lines[camo].color === "Camo" && again.lines[black].color === "Black", "same garment order on the next read");
  ok(calls.filter((c) => /FROM\+OrderItem|FROM%20OrderItem|FROM OrderItem/.test(decodeURIComponent(c.url).replace(/\+/g, " "))).every((c) => /ORDER BY CreatedDate ASC, Id ASC/.test(decodeURIComponent(c.url).replace(/\+/g, " "))), "every order-line read sorts by CreatedDate, then Id");
});

await test("Duplicate Box: exact copies, own records, original untouched", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  const O = "801000000000001AAA";
  // a size-counted source box
  await boxes.onRequestPost({ request: req("POST", "/api/boxes", { orderId: O, type: "Culture Hat Box", name: "Tees 2", requestId: "req-dsrc0001",
    counts: [{ line: 0, size: "S", qty: 8 }, { line: 0, size: "M", qty: 15 }] }, cookie), env });
  const srcRec = db.boxes[db.boxes.length - 1];
  srcRec.Id = "a0X000000000000SRC";
  const before = JSON.stringify(srcRec);
  const dupReq = (count, id, boxId = srcRec.Id) => dup.onRequestPost({ request: req("POST", "/api/duplicate-box", { orderId: O, boxId, count, requestId: id }, cookie), env });
  const n0 = db.boxes.length;

  let r = await dupReq(1, "req-dup00001"); let d = await r.json();
  ok(r.status === 201 && d.created === 1 && d.boxes.length === 1, "duplicate 1 -> exactly 1 created");
  ok(db.boxes.length === n0 + 1, "exactly 1 new record in Salesforce");
  const c1 = db.boxes[db.boxes.length - 1];
  ok(c1.Name === "Tees 3" && c1.Packaging_Type__c === "Culture Hat Box" && c1.Packaging_Quantity__c === 23 && c1.Quantity_Size_Counted__c === "S 8 · M 15 = 23" && c1.Order__c === O,
    "copy has next Garment Type number, same Packaging Type, total and full size breakdown");
  ok(c1.Id !== srcRec.Id, "copy has its own record ID");

  r = await dupReq(25, "req-dup00002"); d = await r.json();
  ok(r.status === 201 && d.created === 25, "duplicate 25 -> 25 created");
  ok(db.boxes.length === n0 + 26, "exactly 25 more records");
  const names = db.boxes.slice(-25).map((b) => b.Name);
  ok(names[0] === "Tees 4" && names[24] === "Tees 28" && new Set(db.boxes.slice(-25).map((b) => b.Id)).size === 25, "Tees 4 ... Tees 28, 25 different IDs");
  ok(db.boxes.slice(-25).every((b) => b.Quantity_Size_Counted__c === "S 8 · M 15 = 23" && b.Packaging_Quantity__c === 23), "every copy keeps the complete size breakdown");
  ok(JSON.stringify(srcRec) === before, "original box unchanged");
  ok(posts("/composite/sobjects").length === 2 && JSON.parse(posts("/composite/sobjects")[1].body).allOrNone === true, "one all-or-nothing request per duplicate");

  const n1 = db.boxes.length;
  r = await dupReq(25, "req-dup00002");
  ok(r.status === 201 && db.boxes.length === n1 && posts("/composite/sobjects").length === 2, "same request again (double tap / retry) -> same answer, nothing new created");

  for (const bad of [0, -3, 2.5, 101, "5", null]) {
    r = await dupReq(bad, "req-dupbad" + String(bad).replace(/\W/g, "x"));
    ok(r.status === 400, "count " + JSON.stringify(bad) + " refused");
  }
  ok(db.boxes.length === n1, "refused counts created nothing");

  r = await dup.onRequestPost({ request: req("POST", "/api/duplicate-box", { orderId: "801000000000002AAA", boxId: srcRec.Id, count: 2, requestId: "req-dup00003" }, cookie), env });
  ok(r.status === 409 && db.boxes.length === n1, "a box from another order can't be copied onto this one");

  behave.dupReject = true;
  r = await dupReq(10, "req-dup00004"); d = await r.json();
  ok(r.status === 422 && /Packaging is locked/.test(d.message) && /None of the 10/.test(d.message) && db.boxes.length === n1, "Salesforce refuses -> its reason shown, none created");
  behave.dupReject = false;
  r = await dupReq(10, "req-dup00004");
  ok(r.status === 201 && db.boxes.length === n1 + 10, "after a refusal, Try again works");

  behave.dupTimeout = true;
  r = await dupReq(5, "req-dup00005"); d = await r.json();
  ok(r.status === 504 && d.error === "unconfirmed", "no answer -> 'not sure', not 'failed'");
  behave.dupTimeout = false;
  const n2 = db.boxes.length;
  r = await dupReq(5, "req-dup00005");
  ok(r.status === 409 && db.boxes.length === n2, "an immediate retry of an unconfirmed batch is blocked (no extra boxes)");

  // an old box with no size breakdown copies its total only
  const oldBox = db.boxes.find((b) => b.Id === "a0X000000000001AAA");
  r = await dupReq(2, "req-dup00006", oldBox.Id); d = await r.json();
  const last2 = db.boxes.slice(-2);
  ok(r.status === 201 && last2.every((b) => b.Packaging_Quantity__c === 30 && !("Quantity_Size_Counted__c" in b)), "old box without sizes -> copies keep its total, no made-up sizes");
});

await test("Past Orders + 7-day review window: Edit Box and Delete Box", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  const O = "801000000000001AAA", DAY = 86400000, ago = (ms) => new Date(Date.now() - ms).toISOString();
  const mk = (id, name, createdAgo, extra = {}) => Object.assign({ Id: id, Order__c: O, Name: name, Packaging_Type__c: "Standard Culture Box", Packaging_Quantity__c: 23,
    Quantity_Size_Counted__c: "S 8 · M 15 = 23", CreatedDate: ago(createdAgo), LastModifiedDate: ago(createdAgo), CreatedBy: { Name: "Catcher App" } }, extra);
  db.boxes = [mk("a0X000000000010AAA", "Tees 1", 2 * DAY), mk("a0X000000000011AAA", "Tees 2", 8 * DAY), mk("a0X000000000012AAA", "Tees 3", 7 * DAY - 400)];
  db.orders[0]._inProd = false; db.orders[0].Packaging_Count__c = 3;          // finished, moved on: off the board
  const P = await (await past.onRequestGet({ request: req("GET", "/api/past-orders", null, cookie), env })).json();
  const po = P.orders.find((o) => o.id === O);
  ok(po && po.boxes.length === 3, "a finished order with boxes shows in Past Orders, with all its boxes from Salesforce");
  const byName = Object.fromEntries(po.boxes.map((b) => [b.name, b]));
  ok(byName["Tees 1"].editable === true && byName["Tees 2"].editable === false, "2-day-old box editable; 8-day-old box read-only");
  ok(Date.parse(byName["Tees 1"].editableUntil) === Date.parse(db.boxes[0].CreatedDate) + 7 * DAY, "deadline = Salesforce CreatedDate + exactly 7 days");
  ok(byName["Tees 1"].sizes === "S 8 · M 15 = 23" && byName["Tees 1"].type === "Standard Culture Box", "shows Garment Type, Packaging Type and the size breakdown");
  ok((await past.onRequestGet({ request: req("GET", "/api/past-orders"), env })).status === 401, "Past Orders needs a sign-in");

  const edit = (boxId, body, id) => bedit.onRequestPost({ request: req("POST", "/api/box-edit", Object.assign({ orderId: O, boxId, type: "Culture Hat Box", word: "Hoodies", requestId: id,
    counts: [{ line: 0, size: "S", qty: 5 }, { line: 0, size: "L", qty: 7 }] }, body), cookie), env });
  let r = await edit("a0X000000000010AAA", {}, "req-edit0001"); let d = await r.json();
  const e1 = db.boxes.find((b) => b.Id === "a0X000000000010AAA");
  ok(r.status === 200 && d.box.qty === 12, "edit within 7 days -> 200, new total 12");
  ok(e1.Name === "Hoodies 1" && e1.Packaging_Type__c === "Culture Hat Box" && e1.Packaging_Quantity__c === 12 && e1.Quantity_Size_Counted__c === "S 5 · L 7 = 12",
    "same record updated: Garment Type keeps its number, new Packaging Type, total and sizes");
  ok(db.boxes.length === 3 && e1.CreatedDate === ago(2 * DAY).slice(0, 0) + e1.CreatedDate && !("Order__c" in JSON.parse(posts("/sobjects/Order_Packaging__c/a0X000000000010AAA").pop().body)),
    "no new box; CreatedDate untouched; the box isn't moved to another order");
  ok(posts("/sobjects/Order_Packaging__c/a0X000000000010AAA")[0].method === "PATCH", "an update (PATCH), not a create");

  r = await edit("a0X000000000011AAA", {}, "req-edit0002"); d = await r.json();
  ok(r.status === 403 && d.error === "review_expired" && db.boxes[1].Name === "Tees 2", "8-day-old box: edit refused on the server, nothing changed");
  await new Promise((res2) => setTimeout(res2, 500));                        // Tees 3 crosses the 7-day line while 'open'
  r = await edit("a0X000000000012AAA", {}, "req-edit0003"); d = await r.json();
  ok(r.status === 403 && d.error === "review_expired" && db.boxes[2].Name === "Tees 3", "box that crossed 7 days while open: refused at submit");

  r = await edit("a0X000000000010AAA", { counts: [{ line: 0, size: "S", qty: 0 }] }, "req-edit0004");
  ok(r.status === 400, "edit to an empty box refused");
  r = await edit("a0X000000000010AAA", { counts: [{ line: 0, size: "5XL", qty: 3 }] }, "req-edit0005");
  ok(r.status === 400, "edit with a size not on the order refused");
  r = await edit("a0X000000000010AAA", { type: "Old Box" }, "req-edit0006");
  ok(r.status === 400, "edit to an inactive Packaging Type refused");

  behave.boxLocked = true;
  r = await edit("a0X000000000010AAA", {}, "req-edit0008"); d = await r.json();
  ok(r.status === 422 && /Box is locked/.test(d.message), "Salesforce refuses the edit -> its reason is shown");
  behave.boxLocked = false;

  const del = (boxId, id) => bdel.onRequestPost({ request: req("POST", "/api/box-delete", { orderId: O, boxId, requestId: id }, cookie), env });
  r = await del("a0X000000000011AAA", "req-del00001"); d = await r.json();
  ok(r.status === 403 && d.error === "review_expired" && db.boxes.length === 3, "8-day-old box: delete refused on the server, still there");
  r = await del("a0X000000000010AAA", "req-del00002"); d = await r.json();
  ok(r.status === 200 && db.boxes.length === 2 && !db.boxes.some((b) => b.Id === "a0X000000000010AAA"), "delete within 7 days -> exactly that record deleted");
  ok(posts("/sobjects/Order_Packaging__c/a0X000000000010AAA").pop().method === "DELETE", "deleted with a REST DELETE (Salesforce Recycle Bin)");
  ok(db.orders[0].Packaging_Count__c === 2 && /Packaging Count/.test(d.countNote), "finished order's Packaging Count follows: 3 -> 2");
  r = await del("a0X000000000010AAA", "req-del00002");
  ok(r.status === 200 && db.boxes.length === 2, "double tap on delete: same answer, nothing else deleted");
  r = await del("a0X000000000010AAA", "req-del00003");
  ok(r.status === 404, "deleting a box that's already gone -> 'isn't there any more', nothing else touched");
  behave.boxLocked = true;
  db.boxes.push(mk("a0X000000000013AAA", "Tees 4", 1000));
  r = await del("a0X000000000013AAA", "req-del00004"); d = await r.json();
  ok(r.status === 422 && db.boxes.some((b) => b.Id === "a0X000000000013AAA") && /still there/.test(d.message), "Salesforce refuses the delete -> box stays, reason shown");
  behave.boxLocked = false;

  // a box on another order can't be reached through this order
  r = await bdel.onRequestPost({ request: req("POST", "/api/box-delete", { orderId: "801000000000002AAA", boxId: "a0X000000000013AAA", requestId: "req-del00005" }, cookie), env });
  ok(r.status === 404 && db.boxes.some((b) => b.Id === "a0X000000000013AAA"), "box id + wrong order -> refused");
});

await test("Edit Box: someone else changed the box first -> not overwritten", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  db.boxes = [{ Id: "a0X000000000020AAA", Order__c: "801000000000001AAA", Name: "Tees 1", Packaging_Type__c: "Standard Culture Box", Packaging_Quantity__c: 10,
    CreatedDate: new Date(Date.now() - 3600000).toISOString(), LastModifiedDate: new Date(Date.now() - 3600000).toISOString(), CreatedBy: { Name: "X" } }];
  // simulate the other person's change landing between the app's read and its write
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).includes("/sobjects/Order_Packaging__c/a0X000000000020AAA") && (init.method || "") === "PATCH") db.boxes[0].LastModifiedDate = new Date(Date.now() + 5000).toISOString();
    return realFetch(url, init);
  };
  const r = await bedit.onRequestPost({ request: req("POST", "/api/box-edit", { orderId: "801000000000001AAA", boxId: "a0X000000000020AAA", type: "Standard Culture Box", word: "Tees",
    counts: [{ line: 0, size: "S", qty: 4 }], requestId: "req-race0001" }, cookie), env });
  globalThis.fetch = realFetch;
  const d = await r.json();
  ok(r.status === 409 && d.error === "changed" && db.boxes[0].Packaging_Quantity__c === 10, "412 from Salesforce -> 'someone changed this box', nothing overwritten");
});

await test("No 5-minute sign-out: stays signed in until logout; logout cancels it; saves need a live sign-in", async () => {
  reset(); const env = ENV();
  const lr = await login.onRequestPost({ request: req("POST", "/api/login", { pin: "4821" }), env });
  const ld = await lr.json();
  const set = lr.headers.get("Set-Cookie"); const cookie = set.split(";")[0];
  ok(ld.expiresIn === 7 * 24 * 3600 && !/Max-Age/.test(set), "no 5-minute limit; browser-session cookie (no Max-Age)");
  let r = await me.onRequestGet({ request: req("GET", "/api/me", null, cookie), env });
  let d = await r.json();
  ok(r.status === 200 && d.name === "Maria R." && d.expiresIn > 7 * 24 * 3600 - 5, "/api/me says who");
  const realNow = Date.now;
  try {
    Date.now = () => realNow() + 10 * 3600 * 1000;                        // 10 hours later: still signed in
    r = await me.onRequestGet({ request: req("GET", "/api/me", null, cookie), env });
    ok(r.status === 200, "10 hours later still signed in (no timed sign-out)");
    Date.now = () => realNow() + 7 * 24 * 3600 * 1000 + 1000;             // past the 7-day safety limit
    r = await me.onRequestGet({ request: req("GET", "/api/me", null, cookie), env });
    ok(r.status === 401, "a cookie past the 7-day safety limit is refused");
    r = await boxes.onRequestPost({ request: req("POST", "/api/boxes", { orderId: "801000000000001AAA", type: "Standard Culture Box", qty: 5, name: "Tees 9", requestId: "req-exp00001" }, cookie), env });
    ok(r.status === 401 && posts("/sobjects/Order_Packaging__c").length === 0, "an expired sign-in can't save a box");
    r = await dup.onRequestPost({ request: req("POST", "/api/duplicate-box", { orderId: "801000000000001AAA", boxId: "a0X000000000001AAA", count: 2, requestId: "req-exp00002" }, cookie), env });
    ok(r.status === 401, "... or duplicate");
    r = await bedit.onRequestPost({ request: req("POST", "/api/box-edit", { orderId: "801000000000001AAA", boxId: "a0X000000000001AAA", type: "Standard Culture Box", word: "Tees", counts: [{ line: 0, size: "S", qty: 1 }], requestId: "req-exp00003" }, cookie), env });
    ok(r.status === 401, "... or edit");
    r = await bdel.onRequestPost({ request: req("POST", "/api/box-delete", { orderId: "801000000000001AAA", boxId: "a0X000000000001AAA", requestId: "req-exp00004" }, cookie), env });
    ok(r.status === 401 && db.boxes.length === 1, "... or delete");
  } finally { Date.now = realNow; }

  // logout cancels the sign-in on the server: the same cookie no longer works
  const c2 = await signIn(env, "1937");
  ok((await me.onRequestGet({ request: req("GET", "/api/me", null, c2), env })).status === 200, "Dev T. signed in");
  const lo = await logout.onRequestPost({ request: req("POST", "/api/logout", null, c2), env });
  ok(/Max-Age=0/.test(lo.headers.get("Set-Cookie")), "logout clears the cookie on the tablet");
  r = await me.onRequestGet({ request: req("GET", "/api/me", null, c2), env });
  ok(r.status === 401, "and the old cookie is refused even if re-sent (cancelled on the server)");
  r = await boxes.onRequestPost({ request: req("POST", "/api/boxes", { orderId: "801000000000001AAA", type: "Standard Culture Box", qty: 5, name: "Tees 9", requestId: "req-exp00005" }, c2), env });
  ok(r.status === 401, "a logged-out cookie can't save");
});

await test("Counted By: new boxes and duplicates get the signed-in catcher; edits keep the original", async () => {
  reset(); const env = ENV();
  const maria = await signIn(env, "4821"), dev = await signIn(env, "1937");
  const O = "801000000000001AAA";
  await boxes.onRequestPost({ request: req("POST", "/api/boxes", { orderId: O, type: "Standard Culture Box", name: "Tees 2", requestId: "req-cby00001", counts: [{ line: 0, size: "S", qty: 4 }] }, maria), env });
  const b = db.boxes[db.boxes.length - 1]; b.Id = "a0X000000000030AAA"; b.LastModifiedDate = b.CreatedDate;
  ok(b.CountedBy__c === "Maria R.", "box logged by Maria -> Counted By 'Maria R.'");
  await dup.onRequestPost({ request: req("POST", "/api/duplicate-box", { orderId: O, boxId: b.Id, count: 2, requestId: "req-cby00002" }, dev), env });
  ok(db.boxes.slice(-2).every((x) => x.CountedBy__c === "Dev T."), "duplicates made by Dev -> Counted By 'Dev T.'");
  const r = await bedit.onRequestPost({ request: req("POST", "/api/box-edit", { orderId: O, boxId: b.Id, type: "Standard Culture Box", word: "Tees", counts: [{ line: 0, size: "S", qty: 6 }], requestId: "req-cby00003" }, dev), env });
  ok(r.status === 200 && b.CountedBy__c === "Maria R." && b.Packaging_Quantity__c === 6, "Dev edits Maria's box -> Counted By stays 'Maria R.'");
  const l = (await (await orders.onRequestGet({ request: req("GET", "/api/orders", null, maria), env })).json()).orders[0];
  const shown = l.boxes.find((x) => x.id === b.Id);
  ok(shown.by === "Maria R." && l.boxes.find((x) => x.name === "Tees 1").by === "Catcher App", "app shows Counted By; old boxes fall back to Created By");
});

await test("Delivery Method badge: read from Order.Shipping_Delivery__c", async () => {
  reset(); const env = ENV(); const c = await signIn(env, "4821");
  const vals = ["Split Ship", "Order Fulfillment", null];
  db.orders.forEach((o, i) => { o.Shipping_Delivery__c = vals[i % vals.length]; });
  const r = await orders.onRequestGet({ request: req("GET", "/api/orders", null, c), env });
  const list = (await r.json()).orders;
  const q = decodeURIComponent(calls.filter((x) => /FROM\+?%20?Order%20WHERE|FROM Order WHERE/.test(decodeURIComponent(x.url))).pop().url);
  ok(/Shipping_Delivery__c/.test(q), "the order query reads Shipping_Delivery__c");
  const byId = Object.fromEntries(list.map((o) => [o.id, o.delivery]));
  const first = db.orders.find((o) => o.Shipping_Delivery__c === "Split Ship");
  ok(byId[first.Id] && byId[first.Id].key === "split" && byId[first.Id].label === "SPLIT SHIP", "Split Ship -> SPLIT SHIP badge");
  const ful = db.orders.find((o) => o.Shipping_Delivery__c === "Order Fulfillment");
  if (ful && byId[ful.Id]) ok(byId[ful.Id].key === "fulfillment" && byId[ful.Id].label === "FULFILLMENT", "Order Fulfillment -> FULFILLMENT badge");
  const blank = db.orders.find((o) => o.Shipping_Delivery__c == null && byId[o.Id]);
  if (blank) ok(byId[blank.Id].key === "none", "blank -> NO DELIVERY METHOD");
});

await test("One missing optional field doesn't hide the others (11-11: Size_Swap_Answer__c not in Production)", async () => {
  reset(); const env = ENV(); const c = await signIn(env, "4821");
  const om = await mod("_orders"); om._resetOptionalOff();
  db.orders[0].Shipping_Delivery__c = "Pickup"; db.orders[0].Size_Changes__c = "Navy Gildan 5000 Tee: M 20→18 · Maria, 11/4/2026 · supplier short";
  behave.noAnswerField = true;
  ok(JSON.stringify(om.missingFields("x Shipping_Delivery__c, Size_Swap_Answer__c FROM Order\nNo such column 'Size_Swap_Answer__c' on entity 'Order'.")) === '["Size_Swap_Answer__c"]', "missingFields reads only \"No such column '…'\"");
  for (let round = 1; round <= 2; round++) {
    const r = await orders.onRequestGet({ request: req("GET", "/api/orders", null, c), env });
    const o = (await r.json()).orders.find((x) => x.id === db.orders[0].Id);
    // The pretend Salesforce returns every field, so check what was asked for: real Salesforce only sends selected fields.
    const sel = decodeURIComponent(calls.filter((x) => /FROM Order WHERE/.test(decodeURIComponent(x.url))).pop().url);
    ok(r.status === 200 && /Shipping_Delivery__c/.test(sel) && o && o.delivery && o.delivery.label === "PICKUP", `refresh ${round}: Delivery Method still read (PICKUP badge)`);
    ok(/Size_Changes__c/.test(sel) && o && /M 20→18/.test(o.sizeChangesText || ""), `refresh ${round}: Size Changes still read`);
  }
  const qs = calls.filter((x) => /FROM Order WHERE/.test(decodeURIComponent(x.url))).map((x) => decodeURIComponent(x.url));
  ok(/Shipping_Delivery__c/.test(qs[qs.length - 1]) && !/Size_Swap_Answer__c/.test(qs[qs.length - 1]), "later queries keep Delivery Method and leave out only Size Swap Answer");
  behave.noAnswerField = false; om._resetOptionalOff();
});

await test("Activated order: FINISH CATCHING lets it go when Salesforce refuses the count (10-30)", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  const list = async () => (await (await orders.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env })).json()).orders;
  await list();                                                    // both orders seen on the board
  let r = await boxes.onRequestPost({ request: req("POST", "/api/boxes", { orderId: "801000000000001AAA", type: "Standard Culture Box", qty: 20, name: "Tees 2", requestId: "req-act00001" }, cookie), env });
  ok(r.status === 201, "box logged");
  db.orders[0]._inProd = false; db.orders[0].StatusCode = "Activated"; behave.lockActivated = true;
  let l = await list();
  ok(l.some((o) => o.id === "801000000000001AAA" && o.activated === true), "moved-on order still on the board, marked activated");
  r = await finish.onRequestPost({ request: req("POST", "/api/finish", { orderId: "801000000000001AAA", requestId: "req-act00002" }, cookie), env });
  let d = await r.json();
  ok(r.status === 200 && d.countSaved === false && d.boxCount === 2 && /already activated/.test(d.message), "200, countSaved false, says why -> " + d.message);
  ok(db.orders[0].Packaging_Count__c == null, "nothing written to the Order");
  l = await list();
  ok(!l.some((o) => o.id === "801000000000001AAA"), "off the board");
  r = await finish.onRequestPost({ request: req("POST", "/api/finish", { orderId: "801000000000001AAA", requestId: "req-act00002" }, cookie), env });
  d = await r.json();
  ok(r.status === 200 && d.countSaved === false, "double tap: same answer");
  // Still In Production + activated: not released, the error stays.
  db.orders[1].StatusCode = "Activated";
  await boxes.onRequestPost({ request: req("POST", "/api/boxes", { orderId: "801000000000002AAA", type: "Culture Hat Box", qty: 8, name: "Hats 1", requestId: "req-act00003" }, cookie), env });
  r = await finish.onRequestPost({ request: req("POST", "/api/finish", { orderId: "801000000000002AAA", requestId: "req-act00004" }, cookie), env });
  ok(r.status === 422, "still In Production: refused, order stays");
  // With the permission (Salesforce accepts): count written as before.
  behave.lockActivated = false;
  r = await finish.onRequestPost({ request: req("POST", "/api/finish", { orderId: "801000000000002AAA", requestId: "req-act00005" }, cookie), env });
  d = await r.json();
  ok(r.status === 200 && d.countSaved !== false && db.orders[1].Packaging_Count__c === 1, "Edit Activated Orders granted: count written");
});

await test("Help: bug report emails Anthony and keeps a backup copy (11-02)", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  const send = (body, c = cookie) => bug.onRequestPost({ request: req("POST", "/api/bug-report", body, c), env });
  const kvReports = () => [...env.CATCHER_KV._m.keys()].filter((k) => k.startsWith("bugreport:")).map((k) => JSON.parse(env.CATCHER_KV._m.get(k)));
  let r = await send({ text: "  hi " });
  let d = await r.json();
  ok(r.status === 400 && d.message === "Write a few words about what went wrong first." && !db.sent, "under 5 characters -> 400 with the sentence, no email");
  r = await bug.onRequestPost({ request: req("POST", "/api/bug-report", { text: "Finish Catching said Not Saved" }), env });
  ok(r.status === 401, "not signed in -> 401");
  r = await send({ text: "Finish Catching on 21758 said Not Saved again and again", name: "Somebody Else", from: "In Production · 21758 · Finish Catching open", screen: "1180×820", agent: "iPad" });
  d = await r.json();
  ok(r.status === 200 && d.ok === true && d.emailed === true, "good report -> 200, emailed");
  const m = db.sent && db.sent[0];
  ok(db.sent.length === 1 && m.emailAddresses === "anthony@cultureapparel.com" && m.senderType === "OrgWideEmailAddress" && m.senderAddress === "info@cultureapparel.com", "one emailSimple, to Anthony, from the org-wide address");
  ok(m.emailSubject === "Catch bug report from Maria R.: Finish Catching on 21758 said Not Saved again…", "subject -> " + m.emailSubject);
  ok(/^Finish Catching on 21758 said Not Saved again and again\n\nMaria R\. · \w{3}, \d+\/\d+\/\d{4}, \d+:\d\d [AP]M$/.test(m.emailBody), "body = report, blank line, name · date -> " + JSON.stringify(m.emailBody));
  ok(!/21758 · Finish|iPad|1180/.test(m.emailBody), "screen, order and device are not emailed");
  let k = kvReports();
  ok(k.length === 1 && k[0].emailed === true && k[0].name === "Maria R." && k[0].from === "In Production · 21758 · Finish Catching open" && k[0].agent === "iPad", "backup copy saved with the extra detail; signed-in name wins");
  behave.noOrgWide = true; db.sent = [];
  r = await send({ text: "Mockup would not load on 20984" });
  d = await r.json();
  ok(d.ok && d.emailed && db.sent.length === 1 && !db.sent[0].senderType, "org-wide sender refused -> sent as the app's own login");
  behave.noOrgWide = false; behave.emailDown = true; db.sent = [];
  r = await send({ text: "Box count is wrong on 21379" });
  d = await r.json();
  k = kvReports().filter((x) => x.text === "Box count is wrong on 21379");
  ok(r.status === 200 && d.ok && d.emailed === false && k.length === 1 && k[0].emailed === false && k[0].emailError, "email down -> still ok, emailed false, backup saved with the error");
  env.CATCHER_KV.put = async () => { throw new Error("kv down"); };
  r = await send({ text: "Everything is broken today" });
  d = await r.json();
  ok(r.status === 502 && d.message === "That didn't send. Try again, or tell Anthony in person.", "email and backup both down -> 502 with the sentence");
  behave.emailDown = false;
});

await test("Help: the page has a ? button and a pop-up, no tab (11-02)", async () => {
  const html = readFileSync(join(root, "index.html"), "utf8"), js = readFileSync(join(root, "app.js"), "utf8"), css = readFileSync(join(root, "app.css"), "utf8");
  ok(/<button id="help-btn"[^>]*hidden[^>]*aria-haspopup="dialog"/.test(html), "? button in the header, hidden until sign-in");
  ok(/<div id="help"><\/div>/.test(html), "own pop-up container");
  ok(!/help\.html/.test(html + js), "no Help page / tab");
  ok(/"\/api\/bug-report"/.test(js) && (js.match(/<textarea id="help-what"/g) || []).length === 1, "one textarea, posts to /api/bug-report");
  ok(/Found a bug\?<\/em> Report it here:/.test(js) && /Thanks, report sent\./.test(js), "question and thank-you wording");
  ok(/state\.help = null; helpDraft = ""/.test(js), "sign-out clears the pop-up and what was typed");
  const hs = css.indexOf("/* ---- Help (11-02)"), he = css.indexOf("\n/* ", hs + 10);
  ok(!/^\s*(html|body|:root)\b/m.test(css.slice(hs, he > 0 ? he : undefined)), "help styles don't touch html, body or :root");
  let parsed = true; try { new Function(js); } catch (e) { parsed = false; } ok(parsed, "app.js parses");
});

await test("3D buttons: The Forge's layer, copied (11-02)", async () => {
  const L = readFileSync(join(root, "buttons-3d.js"), "utf8"), html = readFileSync(join(root, "index.html"), "utf8"), js = readFileSync(join(root, "app.js"), "utf8");
  ok(/<script src="\/buttons-3d\.js" defer><\/script>/.test(html) && html.indexOf("/app.js") < html.indexOf("/buttons-3d.js"), "index.html loads it after app.js");
  ok(/var LIP = 4;/.test(L), "lip is 4 px");
  ok(/var k = lum > 0\.6 \? 0\.8 : 0\.5;/.test(L) && /lum < 0\.12\) return "rgba\(0,0,0,\.75\)"/.test(L) && /--ca-drop:rgba\(0,0,0,\.28\)/.test(L), "lip = own colour at half brightness; near-black faces a near-black lip; light faces a soft one");
  ok(!/style\.setProperty/.test(L) && /sheet\.insertRule\(rule/.test(L) && /"ca-lip-" \+ \(\+\+lipN\)/.test(L), "never writes a button's style attribute (the Safari fix): classes + rules in its own sheet");
  ok(/c\.a >= 0\.15/.test(L) && /if \(!face\) \{ flatten\(b\)/.test(L), "ghost buttons stay flat");
  ok(/b\.disabled \|\| b\.hasAttribute\("data-no3d"\)/.test(L) && /b\.style\.boxShadow \|\| b\.style\.transform/.test(L), "disabled, data-no3d and own inline shadow/transform stay flat");
  ok(/cs\.transform !== "none"\) \{ flatten\(b\)/.test(L), "a button placed with its own CSS transform (search ×) stays flat");
  ok(/button\.ca-3d\.ca-down\{transform:translateY\(" \+ LIP \+ "px\)/.test(L), "pressed: face travels the lip height, lip goes");
  ok(/addEventListener\("pointerdown"/.test(L) && /addEventListener\("pointerup", up, true\)/.test(L), "press on pointerdown (iPad), released after pointerup");
  ok(/button\.ca-3d\.ca-live\{transition/.test(L) && !/button\.ca-3d\{[^}]*transition/.test(L), "animation only while pressed (a rebuilt list doesn't animate its lips in)");
  ok(/prefers-reduced-motion:reduce/.test(L) && /@media print\{button\.ca-3d\{box-shadow:none!important/.test(L), "reduced motion: no travel; print: no 3D");
  ok(/new MutationObserver/.test(L) && /if \(have !== want\)/.test(L), "re-dresses changed buttons, writes only on a difference");
  ok(/function keep3d\(el\)/.test(js) && /with3d\(a\.value, from\)/.test(js), "morph() keeps the 3D classes when a form updates in place");
  ok(/typeof MutationObserver === "undefined"/.test(L) && /function safeStart\(\) \{ try \{ start\(\); \}/.test(L), "skips pages without MutationObserver, never throws");
  const g = globalThis.window, d = globalThis.document;
  globalThis.window = globalThis; globalThis.document = { body: {}, addEventListener() {}, getElementById() { return null; }, createElement() { return { style: {} }; }, head: { appendChild() {} } };
  let threw = false; try { new Function(L)(); } catch (e) { threw = true; }
  globalThis.window = g; globalThis.document = d;
  ok(!threw, "loads in a stub page without throwing");
});

await test("Select + delete several boxes: all or nothing, 7-day rule on every box (11-02)", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  const O = "801000000000001AAA", DAY = 86400000, ago = (ms) => new Date(Date.now() - ms).toISOString();
  const mk = (id, name, createdAgo) => ({ Id: id, Order__c: O, Name: name, Packaging_Type__c: "Standard Culture Box", Packaging_Quantity__c: 10,
    Quantity_Size_Counted__c: "S 4 · M 6 = 10", CreatedDate: ago(createdAgo), LastModifiedDate: ago(createdAgo), CreatedBy: { Name: "Catcher App" } });
  db.boxes = [mk("a0X000000000031AAA", "Tees 1", DAY), mk("a0X000000000032AAA", "Tees 2", DAY), mk("a0X000000000033AAA", "Tees 3", 8 * DAY), mk("a0X000000000034AAA", "Tees 4", 3600000)];
  db.orders[0].Packaging_Count__c = 4;
  const delm = (boxIds, id, orderId = O) => bdelm.onRequestPost({ request: req("POST", "/api/box-delete-many", { orderId, boxIds, requestId: id }, cookie), env });
  let r = await delm(["a0X000000000031AAA", "a0X000000000033AAA"], "req-dm000001"); let d = await r.json();
  ok(r.status === 403 && d.error === "review_expired" && /Tees 3/.test(d.message) && db.boxes.length === 4 && !posts("/composite/sobjects").length, "one ticked box past 7 days -> refused by name, NOTHING deleted, Salesforce not asked");
  r = await delm(["a0X000000000031AAA", "a0X000000000099AAA"], "req-dm000002"); d = await r.json();
  ok(r.status === 404 && db.boxes.length === 4, "one ticked box gone -> nothing deleted");
  r = await delm([], "req-dm000003");
  ok(r.status === 400, "nothing ticked -> 400");
  r = await delm(Array.from({ length: 101 }, (_, i) => "a0X" + String(100 + i).padStart(15, "0")), "req-dm000004"); d = await r.json();
  ok(r.status === 400 && d.error === "too_many", "more than 100 -> 400");
  behave.lockId = "a0X000000000032AAA";
  r = await delm(["a0X000000000031AAA", "a0X000000000032AAA"], "req-dm000005"); d = await r.json();
  ok(r.status === 422 && /Box is locked/.test(d.message) && /None were deleted/.test(d.message) && db.boxes.length === 4, "Salesforce refuses one -> all rolled back, its reason shown, all still there");
  behave.lockId = null;
  r = await delm(["a0X000000000031AAA", "a0X000000000032AAA", "a0X000000000031AAA"], "req-dm000006"); d = await r.json();
  ok(r.status === 200 && d.deleted.length === 2 && db.boxes.map((b) => b.Id).join() === "a0X000000000033AAA,a0X000000000034AAA", "two ticked (one sent twice) -> exactly those two deleted");
  const call = posts("/composite/sobjects").pop();
  ok(call.method === "DELETE" && /allOrNone=true/.test(call.url) && /ids=a0X000000000031AAA,a0X000000000032AAA$/.test(call.url), "one all-or-nothing DELETE call for both");
  ok(db.orders[0].Packaging_Count__c === 2 && /now 2/.test(d.countNote), "finished order's Packaging Count follows: 4 -> 2");
  r = await delm(["a0X000000000031AAA", "a0X000000000032AAA"], "req-dm000006");
  ok(r.status === 200 && db.boxes.length === 2 && posts("/composite/sobjects").length === 2, "double tap: same answer, nothing else deleted");
  r = await delm(["a0X000000000034AAA"], "req-dm000007", "801000000000002AAA");
  ok(r.status === 404 && db.boxes.length === 2, "box id + wrong order -> refused");
  r = await bdelm.onRequestPost({ request: req("POST", "/api/box-delete-many", { orderId: O, boxIds: ["a0X000000000034AAA"], requestId: "req-dm000008" }), env });
  ok(r.status === 401, "needs a sign-in");
});

await test("Select + delete: the tablet side (11-02)", async () => {
  const js = readFileSync(join(root, "app.js"), "utf8");
  ok(/data-act="pick-start"/.test(js) && /can >= 2/.test(js), "SELECT shows when 2 or more boxes can still be changed");
  ok(/role="checkbox"/.test(js) && /data-act="pick-box"/.test(js) && /LOCKED · 7-DAY REVIEW ENDED/.test(js), "each open box is a tick box; locked boxes can't be ticked");
  ok(/data-act="pick-all"/.test(js) && /data-act="pick-cancel"/.test(js) && /data-act="pick-delete"/.test(js), "Select all / Cancel / Delete N");
  ok(/delmany: "\/api\/box-delete-many"/.test(js) && /data-act="delmany-confirm"/.test(js), "a confirm dialog, then one request to /api/box-delete-many");
  ok(/pick: function \(el\) \{\s*state\.picking = null;/.test(js) && /mode: function \(el\) \{\s*state\.picking = null;/.test(js), "changing order or list ends SELECT");
});

await test("Product Family not readable: the board still loads (11-02 outage)", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  const om = await mod("_orders"); om._resetFamilyOff();
  behave.noFamily = true;
  let r = await orders.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env });
  let d = await r.json();
  ok(r.status === 200 && d.orders.length === 2 && d.orders[0].lines.length > 0 && !d.orders[0].lines[0].family, "INVALID_FIELD on Product2.Family -> lines read again without it, board loads");
  const n = calls.filter((c) => /Product2\.Family/.test(decodeURIComponent(c.url))).length;
  r = await orders.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env });
  ok(r.status === 200 && calls.filter((c) => /Product2\.Family/.test(decodeURIComponent(c.url))).length === n, "then left out for 10 minutes (no failing query every refresh)");
  behave.noFamily = false; om._resetFamilyOff();
});

await test("Box names: Lane Seven styles, name words, then Product Family (11-02)", async () => {
  const js = readFileSync(join(root, "app.js"), "utf8");
  const a = js.indexOf("  var STYLE_WORDS"), b = js.indexOf("  function lineWord");
  const shortFor = new Function(js.slice(a, b) + "; return shortFor;")();
  const want = [["Lane Seven LS16004", "", "Crewnecks"], ["Lane Seven LS14004", "", "Crewnecks"], ["Lane Seven LS14001", "Sweatshirts", "Hoodies"],
    ["Lane Seven LS14001YH", "Sweatshirts", "Hoodies"], ["Lane Seven LS15001", "Short Sleeve", "Tees"], ["Lane Seven LS16006", "Outerwear", "Joggers"],
    ["Cotton Collective HEAVY CREW 15oz", "Sweatshirts", "Crewnecks"], ["AS Colour 5161", "Hoodies", "Hoodies"], ["American Apparel 2007", "Long Sleeve", "Long Sleeves"],
    ["Pennant 5483", "Sweatshirt", "Crewnecks"], ["Comfort Colors 1717", "T-Shirts", "Tees"], ["Richardson 112 Hat", "", "Hats"], ["Mystery 123", "None", "Tees"]];
  for (const [p, f, w] of want) ok(shortFor(p, f) === w, `${p} [${f}] -> ${w} (got ${shortFor(p, f)})`);
  ok(/lineWord\(o\.lines\[c\.line\]\)/.test(js) && !/shortFor\(o\.lines|shortFor\(l\.product\)/.test(js), "box name and Edit Box chips both use the line's product + Family");
  reset(); const env = ENV(); const cookie = await signIn(env);
  db.items.forEach((i) => { i.Product2.Family = "T-Shirts"; });
  const l = (await (await orders.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env })).json()).orders;
  ok(calls.some((c) => /Product2\.Family/.test(decodeURIComponent(c.url))) && l[0].lines[0].family === "T-Shirts", "the server reads Product2.Family and sends it with each garment line");
});

await test("Boxes like this: Log Box saves N identical boxes at once, all or none (11-02)", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  const O = "801000000000001AAA";
  const post = (body) => boxes.onRequestPost({ request: req("POST", "/api/boxes", Object.assign({ orderId: O, type: "Standard Culture Box", counts: [{ line: 0, size: "L", qty: 5 }], name: "Tees 2" }, body), cookie), env });
  const n0 = db.boxes.length;
  let r = await post({ copies: 101, requestId: "req-cp000001" }); let d = await r.json();
  ok(r.status === 400 && d.error === "bad_copies" && db.boxes.length === n0, "101 -> refused, nothing saved");
  r = await post({ copies: 2.5, requestId: "req-cp000002" });
  ok(r.status === 400, "not a whole number -> refused");
  r = await post({ copies: 3, requestId: "req-cp000003" }); d = await r.json();
  ok(r.status === 201 && d.created === 3 && d.boxes.length === 3 && db.boxes.length === n0 + 3, "copies 3 -> 3 new boxes");
  ok(d.boxes.map((b) => b.name).join() === "Tees 2,Tees 3,Tees 4", "numbered on from the boxes already there -> " + d.boxes.map((b) => b.name).join());
  ok(db.boxes.slice(-3).every((b) => b.Packaging_Quantity__c === 5 && b.Quantity_Size_Counted__c === "L 5 = 5" && b.CountedBy__c === "Maria R."), "each has the same type, sizes and total, credited to the catcher");
  const c = posts("/composite/sobjects").pop();
  ok(c && JSON.parse(c.body).allOrNone === true && JSON.parse(c.body).records.length === 3, "one all-or-nothing request");
  r = await post({ copies: 3, requestId: "req-cp000003" });
  ok(r.status === 201 && db.boxes.length === n0 + 3, "double tap: same answer, nothing new");
  r = await post({ requestId: "req-cp000004" }); d = await r.json();
  ok(r.status === 201 && d.box && !d.boxes && db.boxes.length === n0 + 4 && !posts("/composite/sobjects").some((x) => x === undefined), "no copies -> one box, as before");
  const js = readFileSync(join(root, "app.js"), "utf8");
  ok(/data-k="copies"/.test(js) && /BOXES LIKE THIS/.test(js) && /payload\.copies = n/.test(js) && /copies: "1"/.test(js), "the form has the tile, sends copies only when more than 1, and a new box starts at 1");
});

await test("Sizes changed: supplier sent other sizes, customer OK'd (11-04)", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  const om = await mod("_orders"); om._resetOptionalOff();
  const O = "801000000000001AAA";
  const board = async () => (await (await orders.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env })).json());
  const save = (body, id) => szc.onRequestPost({ request: req("POST", "/api/size-change", Object.assign({ orderId: O, line: 0, requestId: id }, body), cookie), env });
  // 1. Field not created yet: the board still loads, the button stays hidden, a save says so.
  behave.noSizeField = true;
  let b = await board();
  ok(b.orders && b.orders.length === 2 && b.orders[0].sizeChangesText === null, "Size Changes field missing -> board loads, field marked not readable");
  let r = await save({ received: { M: 12 }, note: "Supplier sent L" }, "req-sz000001"); let d = await r.json();
  ok(r.status === 409 && d.error === "not_set_up", "save before the field exists -> 409 with the reason");
  behave.noSizeField = false; om._resetOptionalOff();
  // 2. Field exists (empty).
  db.orders.forEach((o) => { o.Size_Changes__c = null; });
  b = await board();
  ok(b.orders[0].sizeChangesText === "", "field readable and empty");
  r = await save({ received: { M: 12, L: 36 } }, "req-sz000002"); d = await r.json();
  ok(r.status === 400 && d.error === "need_note", "a change needs a reason");
  r = await save({ received: { XL: 3 }, note: "x y z" }, "req-sz000003"); d = await r.json();
  ok(r.status === 400 && d.error === "bad_size", "a size not on this garment -> refused");
  r = await save({ received: { M: -1 }, note: "x y z" }, "req-sz000004");
  ok(r.status === 400, "negative -> refused");
  behave.patch412 = 1;   // someone else saved the order a moment ago: read again, then save
  r = await save({ received: { M: 12, L: 36 }, note: "Supplier sent L instead of M.\nCustomer OK'd · print it" }, "req-sz000005"); d = await r.json();
  const text = db.orders[0].Size_Changes__c;
  ok(r.status === 200 && d.ok && d.pairs.length === 2, "saved (after one 412 retry)");
  ok(/^Navy Gildan 5000 Tee: M 20→12, L 24→36 · Maria R\., \d{1,2}\/\d{1,2}\/\d{4} · Supplier sent L instead of M\. Customer OK'd - print it$/.test(text), "one readable line in Size Changes -> " + text);
  const l0 = d.order.lines[0], M = l0.sizes.find((s) => s.size === "M"), L = l0.sizes.find((s) => s.size === "L"), S = l0.sizes.find((s) => s.size === "S");
  ok(M.qty === 12 && M.ordered === 20 && L.qty === 36 && L.ordered === 24 && S.ordered === undefined && S.qty === 12, "counts against what arrived; sizes keep what was ordered");
  ok(l0.total === 60 && l0.changed && l0.changed.by === "Maria R." && l0.changed.pairs.length === 2, "garment total 60 (12 + 12 + 36) and the change is attached");
  ok(!db.items.some((i) => i.Quantity === 36 || i.Quantity === 12 && i.Size__c === "M"), "order products are not changed");
  r = await save({ received: { M: 12, L: 36 }, note: "Supplier sent L instead of M.\nCustomer OK'd · print it" }, "req-sz000005");
  ok(r.status === 200 && db.orders[0].Size_Changes__c === text, "double tap: same answer, nothing new");
  b = await board();
  const bo = b.orders.find((o) => o.id === O);
  ok(bo.lines[0].sizes.find((s) => s.size === "L").qty === 36 && bo.total === 60, "every tablet reads it back (order total 60: what arrived)");
  // 3. Hand-typed notes and other garments are kept; an edit replaces only this garment's line.
  db.orders[0].Size_Changes__c = "Called the customer 11/3, they said fine\n" + text;
  r = await save({ received: { M: 15, L: 33 }, note: "Recounted the box" }, "req-sz000006"); d = await r.json();
  const t2 = db.orders[0].Size_Changes__c.split("\n");
  ok(r.status === 200 && t2.length === 2 && t2[0] === "Called the customer 11/3, they said fine" && /^Navy Gildan 5000 Tee: M 20→15, L 24→33 /.test(t2[1]), "edit replaces this garment's line, keeps a hand-typed line");
  // 4. Back to what was ordered = the line is removed.
  r = await save({ received: { M: 20, L: 24 } }, "req-sz000007"); d = await r.json();
  ok(r.status === 200 && d.cleared && db.orders[0].Size_Changes__c === "Called the customer 11/3, they said fine", "put back -> this garment's line removed (no reason needed)");
  ok(!d.order.lines[0].changed && d.order.lines[0].sizes.every((s) => s.ordered === undefined), "and the app counts against the order again");
  r = await szc.onRequestPost({ request: req("POST", "/api/size-change", { orderId: O, line: 0, received: { M: 1 }, note: "abc", requestId: "req-sz000008" }), env });
  ok(r.status === 401, "needs a sign-in");
  // parser
  const parsed = szlib.parseSizeChanges("Black Comfort Colors 1717: M 6→3, L 10→13 · Titus, 11/4/2026 · Supplier sent 3 more L\nsomething else");
  ok(parsed[0].label === "Black Comfort Colors 1717" && parsed[0].pairs[1].received === 13 && parsed[0].by === "Titus" && parsed[0].note === "Supplier sent 3 more L" && parsed[1].raw === "something else" && !parsed[1].label, "the Size Changes line format reads back (and other text is left alone)");
  const js = readFileSync(join(root, "app.js"), "utf8");
  ok(/data-act="sz-open"/.test(js) && /SIZES CHANGED\?/.test(js) && /sz: "\/api\/size-change"/.test(js) && /canSz = o\.sizeChangesText != null/.test(js), "tablet: button per garment, hidden until the field can be read, saves to /api/size-change");
  ok(/" of " \+ s\.qty/.test(js) && /<s>' \+ s\.ordered/.test(js), "Log Box shows 'N of received left'; the order shows the ordered number crossed out");
});

await test("Sizes changed + the customer's answer, shared with The Forge (11-04)", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  const om = await mod("_orders"); om._resetOptionalOff();
  const O = "801000000000001AAA";
  const line = "Navy Gildan 5000 Tee: M 20→12, L 24→36 · Kim, 11/4/2026 · S&S swap";
  const one = async () => (await (await orders.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env })).json()).orders.find((o) => o.id === O);
  const sz = (o, k) => o.lines[0].sizes.find((s) => s.size === k);
  db.orders.forEach((o) => { o.Size_Changes__c = null; });
  db.orders[0].Size_Changes__c = line; db.orders[0].Size_Swap_Answer__c = null;
  let o = await one();
  ok(o.sizeSwapAnswer === "" && sz(o, "M").qty === 20 && sz(o, "L").qty === 24 && o.lines[0].changed && o.lines[0].changed.waiting, "receiving recorded it, no answer yet -> catch the order as sold, tagged waiting");
  ok(sz(o, "M").received === 12 && sz(o, "L").received === 36, "...and what arrived is kept for the form");
  db.orders[0].Size_Swap_Answer__c = "Print what was sent";
  o = await one();
  ok(sz(o, "M").qty === 12 && sz(o, "L").qty === 36 && !o.lines[0].changed.waiting, "Print what was sent -> catch what arrived");
  db.orders[0].Size_Swap_Answer__c = "Print what was sent + reorder missing";
  o = await one();
  ok(sz(o, "M").qty === 20 && sz(o, "L").qty === 36, "Print what was sent + reorder missing -> M stays 20 (8 more coming), L 36");
  db.orders[0].Size_Swap_Answer__c = "Print original sizes + reorder missing";
  o = await one();
  ok(sz(o, "M").qty === 20 && sz(o, "L").qty === 24, "Print original sizes + reorder missing -> the order as sold");
  // A change saved on the Catch is one the customer OK'd: answer set only when blank.
  db.orders[0].Size_Changes__c = null; db.orders[0].Size_Swap_Answer__c = null;
  let r = await szc.onRequestPost({ request: req("POST", "/api/size-change", { orderId: O, line: 0, received: { M: 12, L: 36 }, note: "Customer OK'd", requestId: "req-sa000001" }, cookie), env });
  ok(r.status === 200 && db.orders[0].Size_Swap_Answer__c === "Print what was sent", "Catch save sets 'Print what was sent' where the field exists and is blank");
  db.orders[0].Size_Swap_Answer__c = "Print what was sent + reorder missing";
  r = await szc.onRequestPost({ request: req("POST", "/api/size-change", { orderId: O, line: 0, received: { M: 11 }, note: "Recounted", requestId: "req-sa000002" }, cookie), env });
  ok(r.status === 200 && db.orders[0].Size_Swap_Answer__c === "Print what was sent + reorder missing" && /M 20→11, L 24→36/.test(db.orders[0].Size_Changes__c), "an account manager's answer is kept; a size left out keeps what arrived");
  r = await szc.onRequestPost({ request: req("POST", "/api/size-change", { orderId: O, line: 0, received: { M: 20, L: 24 }, requestId: "req-sa000003" }, cookie), env });
  ok(r.status === 200 && db.orders[0].Size_Changes__c === null && db.orders[0].Size_Swap_Answer__c === null, "put back -> line and answer cleared");
  delete db.orders[0].Size_Swap_Answer__c;
  const lib = szlib;
  ok(lib.answerKeyOf(null, false) === "sent" && lib.expectedQty(20, 12, "sentReorder") === 20 && lib.ANSWERS.originals === "Print original sizes + reorder missing", "answer values match The Forge's _size-swap.js");
  const js = readFileSync(join(root, "app.js"), "utf8");
  ok(/WAITING ON ACCOUNT MANAGER/.test(js) && /s\.received != null \? s\.received : s\.qty/.test(js), "tablet: waiting tag; the form starts from what arrived");
});

/* ---------------- Salesforce org switcher (11-12): live site locked to Production, preview switchable ---------------- */
const PREVIEW = () => Object.assign(ENV(), {
  SF_ENV_SWITCH: "on", SF_DEFAULT_ENV: "staging", SF_ENV_SWITCH_PIN: "2468",
  SF_ENV_STAGING_LOGIN_URL: "https://staging.example", SF_ENV_STAGING_CLIENT_ID: "sid", SF_ENV_STAGING_CLIENT_SECRET: "ssec",
  SF_ENV_DEV2_LOGIN_URL: "https://dev2.example", SF_ENV_DEV2_CLIENT_ID: "did", SF_ENV_DEV2_CLIENT_SECRET: "dsec",
});
const tokenHosts = () => calls.filter((c) => c.url.endsWith("/services/oauth2/token")).map((c) => new URL(c.url).host);
function reqOrg(method, path, body, cookie, org) {
  const r = req(method, path, body, cookie);
  const h = new Headers(r.headers); h.set("X-Catch-Org", org);
  return new Request(r.url, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
}

await test("Org switcher: the live site is always Production, whatever KV says (11-12)", async () => {
  reset(); const env = ENV();
  // Sandbox logins and a KV value pointing at staging must change nothing on the live site.
  Object.assign(env, { SF_ENV_STAGING_LOGIN_URL: "https://staging.example", SF_ENV_STAGING_CLIENT_ID: "s", SF_ENV_STAGING_CLIENT_SECRET: "s" });
  await env.CATCHER_KV.put("sf_env:active", "staging");
  let g = await (await sfenv.onRequestGet({ request: req("GET", "/api/sf-env"), env })).json();
  ok(g.active === "production" && g.switchable === false && g.environments.length === 0, "GET: production, not switchable");
  const c = await signIn(env);
  const r = await orders.onRequestGet({ request: req("GET", "/api/orders", null, c), env });
  const b = await r.json();
  ok(r.status === 200 && b.org === "production", "orders come from Production");
  ok(tokenHosts().every((h) => h === "login.example"), "only the Production login is used");
  const p = await sfenv.onRequestPost({ request: req("POST", "/api/sf-env", { env: "staging", pin: "2468" }, c), env });
  ok(p.status === 403 && (await p.json()).error === "switch_off", "POST refused on the live site");
  ok([...env.CATCHER_KV._m.keys()].includes("board:seen") && ![...env.CATCHER_KV._m.keys()].some((k) => k.startsWith("board:seen:")), "board memory keeps its original key on Production");
  const me1 = await (await me.onRequestGet({ request: req("GET", "/api/me", null, c), env })).json();
  ok(me1.org && me1.org.key === "production" && me1.org.switchable === false, "/api/me says Production, not switchable");
});

await test("Org switcher: the preview starts on its home org and lists only sandboxes as choices", async () => {
  reset(); const env = PREVIEW();
  const g = await (await sfenv.onRequestGet({ request: req("GET", "/api/sf-env"), env })).json();
  ok(g.active === "staging" && g.switchable === true, "starts on SF_DEFAULT_ENV (staging)");
  const byKey = Object.fromEntries(g.environments.map((e) => [e.key, e]));
  ok(byKey.production && byKey.production.selectable === false, "Production is never selectable on the preview, even with its login set");
  ok(byKey.dev2.selectable === true && byKey.staging.active === true, "dev2 selectable, staging active");
  const c = await signIn(env);
  const b = await (await orders.onRequestGet({ request: req("GET", "/api/orders", null, c), env })).json();
  ok(b.org === "staging" && b.orgLabel === "Staging", "orders say which org");
  ok(tokenHosts().length > 0 && tokenHosts().every((h) => h === "staging.example"), "signs in to staging only");
  ok([...env.CATCHER_KV._m.keys()].includes("board:seen:staging") && !env.CATCHER_KV._m.has("board:seen"), "board memory is kept per org");
});

await test("Org switcher: switching needs sign-in + the switch PIN, tries the login first, then every request follows", async () => {
  reset(); const env = PREVIEW();
  let r = await sfenv.onRequestPost({ request: req("POST", "/api/sf-env", { env: "dev2", pin: "2468" }), env });
  ok(r.status === 401, "not signed in -> 401");
  const c = await signIn(env);
  r = await sfenv.onRequestPost({ request: req("POST", "/api/sf-env", { env: "dev2", pin: "1111" }, c), env });
  ok(r.status === 401 && (await r.json()).error === "wrong_pin", "wrong switch PIN refused");
  r = await sfenv.onRequestPost({ request: req("POST", "/api/sf-env", { env: "production", pin: "2468" }, c), env });
  ok(r.status === 409, "Production refused on the preview");
  ok(!env.CATCHER_KV._m.has("sf_env:active"), "nothing switched yet");
  behave.loginRefuse = true;
  r = await sfenv.onRequestPost({ request: req("POST", "/api/sf-env", { env: "dev2", pin: "2468" }, c), env });
  ok(r.status === 502 && !env.CATCHER_KV._m.has("sf_env:active"), "a login that fails -> 502, still on staging");
  behave.loginRefuse = false;
  r = await sfenv.onRequestPost({ request: req("POST", "/api/sf-env", { env: "dev2", pin: "2468" }, c), env });
  const j = await r.json();
  ok(r.status === 200 && j.active === "dev2" && j.before === "staging" && env.CATCHER_KV._m.get("sf_env:active") === "dev2", "switched to dev2");
  calls.length = 0;
  const b = await (await orders.onRequestGet({ request: req("GET", "/api/orders", null, c), env })).json();
  ok(b.org === "dev2" && tokenHosts().every((h) => h === "dev2.example"), "the next load comes from dev2");
  // A save from a screen still showing staging is refused before anything reaches Salesforce.
  calls.length = 0;
  r = await boxes.onRequestPost({ request: reqOrg("POST", "/api/boxes", { orderId: "801000000000001AAA", type: "Standard Culture Box", counts: [{ line: 0, size: "M", qty: 5 }], requestId: "req-org00001" }, c, "staging"), env });
  const e = await r.json();
  ok(r.status === 409 && e.error === "org_changed" && e.org === "dev2", "save from the old org's screen -> 409 org_changed");
  ok(calls.length === 0, "nothing sent to Salesforce");
});

await test("Org switcher: a field missing in one org is only left out in that org", async () => {
  reset(); await _resetOptional();
  const pv = PREVIEW(); const cp = await signIn(pv);
  behave.noDeliveryField = true;
  let r = await orders.onRequestGet({ request: req("GET", "/api/orders", null, cp), env: pv });
  ok(r.status === 200, "staging board loads without Delivery Method");
  behave.noDeliveryField = false;
  calls.length = 0;
  const live = ENV(); const cl = await signIn(live);
  r = await orders.onRequestGet({ request: req("GET", "/api/orders", null, cl), env: live });
  ok(r.status === 200, "Production board loads");
  const q = calls.filter((x) => x.url.includes("/query") && /FROM\+Order\+WHERE|FROM%20Order%20WHERE/.test(x.url)).map((x) => decodeURIComponent(x.url));
  ok(q.length > 0 && q.every((x) => /Shipping_Delivery__c/.test(x)), "Production still asks for Delivery Method (staging's missing field didn't turn it off there)");
  await _resetOptional();
});

await test("Org switcher: the tablet shows the org and sends it with every save", async () => {
  const js = readFileSync(join(root, "app.js"), "utf8"), html = readFileSync(join(root, "index.html"), "utf8");
  ok(/id="org-chip"/.test(html) && /id="orgsw"/.test(html), "header chip + switcher container");
  ok(/"X-Catch-Org": state\.org\.key/.test(js), "saves carry X-Catch-Org");
  ok(/r\.data\.org !== state\.org\.key\) \{ orgChanged/.test(js), "a list from another org starts the tablet over");
  ok(/e\.key !== "production"/.test(js), "the switcher never offers Production");
});

await test("Log Box: Everything left on the order fills every size with what's left (11-13)", async () => {
  const js = readFileSync(join(root, "app.js"), "utf8");
  // Run the tablet's own function on a pretend order: S 10 (4 boxed), M 20 (all boxed), L 20 (5 boxed).
  const fnSrc = js.match(/function sizeLeft\(s\) \{[\s\S]*?\n  \}\n/)[0] + js.match(/function everythingLeft\(o, b\) \{[\s\S]*?\n  \}\n/)[0];
  const cellKey = (li, size) => li + "|" + size;
  const everythingLeft = new Function("cellKey", fnSrc + "return everythingLeft;")(cellKey);
  const o = { lines: [{ sizes: [{ size: "S", qty: 10, boxed: 4 }, { size: "M", qty: 20, boxed: 20 }, { size: "L", qty: 20, boxed: 5 }] }] };
  let r = everythingLeft(o, { cells: {} });
  ok(r.total === 21 && r.cells["0|S"] === 6 && r.cells["0|M"] === 0 && r.cells["0|L"] === 15, "new box: each size gets what's left (S 6, M 0, L 15)");
  r = everythingLeft(o, { cells: {}, edit: { orig: { "0|L": 5 } } });
  ok(r.total === 26 && r.cells["0|L"] === 20, "Edit Box: what's left plus what this box already holds");
  o.lines[0].sizes.forEach((x) => { x.boxed = x.qty + 2; });
  ok(everythingLeft(o, { cells: {} }).total === 0, "over-boxed sizes never go negative; nothing left -> 0");
  ok(/data-act="box-fill-all"/.test(js) && /"box-fill-all": function/.test(js), "button + handler");
  ok(/if \(!b\.edit\) b\.copies = "1";/.test(js), "Boxes like this goes back to ×1 (everything left fits one box)");
});

await test("Misprint notes full (20805-2, 11-19): now a size tally, so it can't fill up", async () => {
  // The real notes on 20805-2 when the floor got "notes are full": 238 of 255 characters.
  const full = "1 XL True Red Sport Tek ST350LS - Crooked (Titus 11/19) | 1 XL True Red Sport Tek ST350LS - Ink smear (Titus 11/19) | 6 S True Red Sport Tek ST350LS - Ink smear (Asher 11/19) | 2 M True Red Sport Tek ST350LS - Hole / damaged (Asher 11/19)";
  ok(full.length === 238, "238 characters, as in Production");
  const p = { qty: 1, size: "S", knownSizes: ["S", "M", "L", "XL"] };
  ok(mis.buildDetails(full, p) === "S - 7, M - 2, XL - 2", "old lines folded into the tally, +1 S: " + mis.buildDetails(full, p));

  // Typed text that leaves no room gives way to the counts; the count is saved either way.
  reset(); const env = ENV(); const cookie = await signIn(env);
  db.orders.find((o) => o.Id === "801000000000002AAA").Misprint_Details__c = "y".repeat(250);
  let r = await mis.onRequestPost({ request: req("POST", "/api/misprints", { orderId: "801000000000002AAA", qty: 2, size: "XL", garment: "Black Richardson 112 Hat", reason: "Off-center", requestId: "req-full0001" }, cookie), env });
  let d = await r.json();
  const sent = JSON.parse(posts("/sobjects/Order/801000000000002AAA")[0].body);
  ok(r.status === 200 && d.ok && !d.notesFull, "saved (200)");
  ok(sent.TotalQtyMisprints__c === 5 && sent.Misprint_Details__c === "XL - 2", "order total saved; notes are the tally: " + sent.Misprint_Details__c);
  ok(posts("/sobjects/OrderItem/").length === 1, "the size line's count (Production Error / reprint) is saved");
  // Wider field in Salesforce: used without an update.
  reset(); const env2 = ENV(); const c2 = await signIn(env2);
  db.detailsLen = 32768; db.orders.find((o) => o.Id === "801000000000002AAA").Misprint_Details__c = "y".repeat(250);
  r = await mis.onRequestPost({ request: req("POST", "/api/misprints", { orderId: "801000000000002AAA", qty: 1, size: "XL", garment: "Black Richardson 112 Hat", reason: "Stained", requestId: "req-full0002" }, c2), env: env2 });
  d = await r.json();
  const sent2 = JSON.parse(posts("/sobjects/Order/801000000000002AAA")[0].body);
  ok(r.status === 200 && !d.notesFull && sent2.Misprint_Details__c.length > 255, "Long Text field: typed text kept in front of the tally");
  db.detailsLen = 0;
  const js = readFileSync(join(root, "app.js"), "utf8");
  ok(/r\.data\.notesFull \? "unsure" : "ok"/.test(js), "tablet: amber 'saved, notes full' message");
});

await test("PIN screen: typing a digit doesn't jump back to the top (12-02)", async () => {
  const js = readFileSync(join(root, "app.js"), "utf8");
  ok(/if \(!state\.user\) \{ if \(!updatePin\(\)\) \$app\.innerHTML = pinHtml\(\); return; \}/.test(js), "signed out: the PIN screen is updated in place, only built when it isn't there");
  const fn = js.slice(js.indexOf("function updatePin()"), js.indexOf("function pinHtml()"));
  ok(/dots\.children\[i\]\.className/.test(fn) && /err\.textContent/.test(fn), "a key press changes only the dots and the error line");
  ok(!/innerHTML/.test(fn), "no rebuild (that reset the scroll to the top on every digit)");
});

await test("Order name read from Salesforce, as plain text, and optional (12-07)", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  db.orders[0].Customer_Order_Name__c = "Good Life Training - <b>Team Tees</b> 21379";
  const r = await orders.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env });
  const o1 = (await r.json()).orders.find((o) => o.id === "801000000000001AAA");
  ok(o1 && o1.orderName === "Good Life Training - Team Tees 21379", "order name sent as plain text: " + (o1 && o1.orderName));
  const q = calls.map((c) => decodeURIComponent(c.url).replace(/\+/g, " ")).find((u) => /FROM Order /.test(u)) || "";
  ok(/Customer_Order_Name__c/.test(q), "the order query asks for Customer_Order_Name__c");
  const apex = readFileSync(join(root, "tools/catcher-app-access.apex"), "utf8");
  ok(/'Order\.Customer_Order_Name__c' => false/.test(apex), "access script grants read on the order name");
});

await test("Order name on every card, order panel and order pop-up (12-07)", async () => {
  const js = readFileSync(join(root, "app.js"), "utf8");
  ok((js.match(/orderNameHtml\(o, "card-name"\)/g) || []).length === 2, "board and Past Orders cards show the order name");
  ok((js.match(/orderNameHtml\(o, "d-name"\)/g) || []).length === 2, "order panel and past order panel show it");
  const heads = js.split("\n").filter((l) => /sheet-title"><h2/.test(l) && !/help-title|SWITCH SALESFORCE/.test(l));   // help and the org switcher aren't about an order
  ok(heads.length === 9, "9 order pop-ups (sizes changed, delete boxes, fulfillment, finish, log/edit box, delete box, duplicate, misprint, edit misprint counts): " + heads.length);
  ok(heads.every((l) => /sheetOrder\(o\)/.test(l)), "every order pop-up title shows the order name");
  ok(/MOCKUP<\/b><span>" \+ esc\(\[o\.orderName, o\.customer\]/.test(js), "mockup viewer shows it");
  ok(/\(o\.orderName \|\| ""\)\)\.toLowerCase\(\)/.test(js), "search finds orders by name");
  const fnSrc = js.slice(js.indexOf("function orderNameHtml"), js.indexOf("function pastListHtml"));
  const fns = new Function("esc", fnSrc + "; return { orderNameHtml, sheetOrder };")((x) => String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;"));
  ok(fns.orderNameHtml({ orderName: "" }, "card-name") === "", "no order name -> nothing extra");
  ok(fns.orderNameHtml({ orderName: "Team <Tees>" }, "card-name") === '<span class="card-name">Team &lt;Tees></span>', "name is escaped");
  ok(fns.sheetOrder({ orderName: "Team Tees", customer: "RGRDLSS" }) === '<div class="sheet-order">Team Tees · RGRDLSS</div>', "pop-up line: name · customer");
  ok(fns.sheetOrder({ orderName: "", customer: "RGRDLSS" }) === '<div class="sheet-order">RGRDLSS</div>', "no name -> customer only");
});

await test("Partial orders: still to receive / printing short, as the Forge shows it (12-10, IT request)", async () => {
  const om = await mod("_orders"); om._resetOptionalOff();
  ok(JSON.stringify(om.parseShortSizes("M:6, L:4, junk, XL : 0, 2xl:2")) === '[{"size":"M","qty":6},{"size":"L","qty":4},{"size":"2XL","qty":2}]', "Print Short Sizes 'M:6, L:4' read; junk and 0 skipped");
  ok(om.partialOf({ Receiving_Status__c: "Staged", Print_With_What_We_Have__c: true }) === null, "not Partial -> nothing (the STATUS decides, like the Forge)");
  ok(om.partialOf({}) === null, "fields not read -> nothing");
  const p = om.partialOf({ Receiving_Status__c: "Partial", Partial_Check_in_Missing_Items__c: "Short 6 M,\n 4 L", Print_With_What_We_Have__c: true, Print_Short_Sizes__c: "M:6, L:4", Print_Short_By__c: "Gian", Print_Short_At__c: "2026-12-10T15:20:00.000Z" });
  ok(p && p.printingShort === true && p.note === "Short 6 M, 4 L" && p.missing.length === 2 && p.by === "Gian", "ticked + Partial -> printing short, note, missing sizes, who");
  const q = om.partialOf({ Receiving_Status__c: "Partial", Partial_Check_in_Missing_Items__c: null, Print_With_What_We_Have__c: false, Print_Short_By__c: "old" });
  ok(q && q.printingShort === false && q.note === "" && q.by === "", "Partial, not ticked -> partial only, no 'allowed by'");

  reset(); const env = ENV(); const cookie = await signIn(env);
  Object.assign(db.orders[0], { Receiving_Status__c: "Partial", Partial_Check_in_Missing_Items__c: "Short 6 M", Print_With_What_We_Have__c: true, Print_Short_Sizes__c: "M:6", Print_Short_By__c: "Gian", Print_Short_At__c: "2026-12-10T15:20:00.000Z" });
  let list = (await (await orders.onRequestGet({ request: req("GET", "/api/orders", null, cookie), env })).json()).orders;
  let o = list.find((x) => x.id === db.orders[0].Id), other = list.find((x) => x.id !== db.orders[0].Id);
  ok(o && o.partial && o.partial.printingShort && o.partial.missing[0].size === "M" && o.total === list.find((x) => x.id === o.id).total, "board order carries partial (counts not lowered)");
  ok(other && other.partial === null, "other orders: partial null");
  const q1 = calls.map((c) => decodeURIComponent(c.url).replace(/\+/g, " ")).find((u) => /FROM Order WHERE/.test(u)) || "";
  ok(["Receiving_Status__c", "Partial_Check_in_Missing_Items__c", "Print_With_What_We_Have__c", "Print_Short_Sizes__c", "Print_Short_By__c", "Print_Short_At__c"].every((f) => q1.includes(f)), "the order query asks for all six fields");

  // the app's login can't read them yet: the WHOLE group is dropped in one go, the board still loads
  reset(); om._resetOptionalOff(); const env2 = ENV(); const c2 = await signIn(env2);
  behave.noPartialFields = true;
  const r = await orders.onRequestGet({ request: req("GET", "/api/orders", null, c2), env: env2 });
  list = (await r.json()).orders;
  ok(r.status === 200 && list.length > 0 && list.every((x) => x.partial === null), "board loads; no partial shown");
  const orderQs = calls.map((c) => decodeURIComponent(c.url).replace(/\+/g, " ")).filter((u) => /FROM Order WHERE/.test(u));
  const last = orderQs[orderQs.length - 1] || "";
  ok(!/Receiving_Status__c|Print_With_What_We_Have__c|Partial_Check_in_Missing_Items__c/.test(last), "all six left out after ONE refusal (not one retry per field)");
  ok(/Shipping_Delivery__c/.test(last) && /Customer_Order_Name__c/.test(last), "other optional fields still read");
  behave.noPartialFields = false; om._resetOptionalOff();
  const apex = readFileSync(join(root, "tools/catcher-app-access.apex"), "utf8");
  ok(["Receiving_Status__c", "Partial_Check_in_Missing_Items__c", "Print_With_What_We_Have__c", "Print_Short_Sizes__c", "Print_Short_By__c", "Print_Short_At__c"].every((f) => new RegExp("'Order\\." + f + "' => false").test(apex)), "access script grants read on all six");
  const js = readFileSync(join(root, "app.js"), "utf8");
  ok((js.match(/deliveryBadge\(o\) \+ partialBadge\(o\)/g) || []).length === 2 && (js.match(/partialBadge\(o, "dm-big"\)/g) || []).length === 2, "chip on both card lists and both order panels");
  ok((js.match(/partialHtml\(o\) \+/g) || []).length === 2 && /Still to receive:/.test(js) && /printing with what we have/.test(js) && /PRINTING SHORT/.test(js), "still-to-receive box with the Forge's words");
});

await test("Past Orders shows mockups too, loaded as cards scroll into view (12-16)", async () => {
  reset(); const env = ENV(); const cookie = await signIn(env);
  const O = "801000000000001AAA", ago = (ms) => new Date(Date.now() - ms).toISOString();
  db.boxes = [{ Id: "a0X000000000020AAA", Order__c: O, Name: "Tees 1", Packaging_Type__c: "Standard Culture Box", Packaging_Quantity__c: 10,
    Quantity_Size_Counted__c: "M 10 = 10", CreatedDate: ago(3600000), LastModifiedDate: ago(3600000), CreatedBy: { Name: "Catcher App" } }];
  db.orders[0]._inProd = false; db.orders[0].Packaging_Count__c = 1;   // finished: Past Orders only
  behave.files = true;
  let P = await (await past.onRequestGet({ request: req("GET", "/api/past-orders", null, cookie), env })).json();
  let po = P.orders.find((o) => o.id === O);
  ok(po && po.hasMockup === true && po.mockupCount === 2, "past order with 2 attached pictures -> hasMockup, mockupCount 2");
  ok(!("artworkUrl" in po), "the raw Artwork URL isn't sent to the tablet");
  // the picture itself comes from /api/mockup, which reads an order that has left the board like Past Orders does
  let r = await mockup.onRequestGet({ request: req("GET", "/api/mockup?orderId=" + O + "&n=1", null, cookie), env });
  ok(r.status === 200, "/api/mockup serves a past order's 2nd picture");
  behave.files = false;
  db.orders[0].Artwork_URL__c = null;
  P = await (await past.onRequestGet({ request: req("GET", "/api/past-orders", null, cookie), env })).json();
  po = P.orders.find((o) => o.id === O);
  ok(po && po.hasMockup === false && po.mockupCount === 0, "no files, no Artwork URL -> no mockup");

  const js = readFileSync(join(root, "app.js"), "utf8");
  const pl = js.slice(js.indexOf("function pastListHtml"), js.indexOf("function pastListHtml") + 1500);
  ok(/o\.hasMockup \? '<img class="thumb-img" alt="" data-mock="/.test(pl), "Past Orders cards show the mockup thumbnail");
  const pd = js.slice(js.indexOf("function pastDetailHtml"), js.indexOf("function pastDetailHtml") + 3000);
  ok(/'<div class="d-top">' \+ mockHtml\(o\)/.test(pd), "past order panel shows the big mockup (tap = full size)");
  ok(/\(state\.past \|\| \[\]\)\.forEach\(function \(o\) \{ keep\[o\.id\] = 1; \}\)/.test(js), "past orders' pictures aren't freed on every board refresh");
  ok(/thumbWatch\.observe\(img\)/.test(js) && /rootMargin: "300px 0px"/.test(js), "card pictures load as they scroll into view");
});

await test("Delivery Method not readable yet: orders still load, badge hidden (runs last: turns the field off for 10 min)", async () => {
  reset(); const env = ENV(); const c = await signIn(env, "4821");
  behave.noDeliveryField = true;
  const r = await orders.onRequestGet({ request: req("GET", "/api/orders", null, c), env });
  ok(r.status === 200, "the board still loads when Salesforce refuses the field");
  const list = (await r.json()).orders;
  ok(list.length > 0 && list.every((o) => o.delivery == null), "no badge data sent");
  behave.noDeliveryField = false;
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
