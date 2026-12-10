/**
 * Which orders the catchers see, and how one is read.
 *
 * The rule matches Production's "Print Shop" Order list view
 * (API name Copy_of_Pre_Production, read 2026-10-14), In Production column:
 *   Production Status (Order_Substatus__c) = In Production  -- stored value "Production"
 *   Printer (Printer__r.Name) is "Culture Apparel" or "Culture Apparel Press 2"  -- screen print
 *   Print Date (Print_Date__c) is later than 10 days ago
 *
 * Optional variable PRINTER_NAMES (comma separated) overrides the printer list
 * if a press is added or renamed, without a code change.
 *
 * STAYING ON THE BOARD UNTIL COUNTED (Anthony, 2026-10-15):
 * the print crew sometimes moves an order to Post-Production before the catcher
 * has finished logging boxes. So once an order has been on the board, it STAYS
 * on the board -- whatever its Production Status -- until a catcher taps
 * FINISH CATCHING, which writes the box count to Order.Packaging_Count__c.
 *   - "Has been on the board" is remembered in KV (key board:seen), for 14 days.
 *   - Finished = Packaging_Count__c is filled in.
 * The crew is never blocked; nothing about their process changes.
 */
import { runQuery, soqlQuote, plainText, SfError, SF_ID, orgOf, orgKvKey } from "./_sf.js";
import { SIZE_FIELD, parseBreakdown } from "./_sizes.js";
import { COUNTED_BY_FIELD } from "./_boxes.js";
import { SIZE_CHANGES_FIELD, ANSWER_FIELD, applySizeChanges, answerKeyOf } from "./_sizechanges.js";

export const DEFAULT_PRINTERS = ["Culture Apparel", "Culture Apparel Press 2"];

export function printerNames(env) {
  // Per org first (SF_ENV_STAGING_PRINTER_NAMES ...), then the shared PRINTER_NAMES, then the two presses.
  const own = env[`SF_ENV_${orgOf(env).toUpperCase()}_PRINTER_NAMES`];
  const list = String(own || env.PRINTER_NAMES || "").split(",").map((s) => s.trim()).filter(Boolean);
  return list.length ? list : DEFAULT_PRINTERS;
}

export function inProductionWhere(env) {
  return `Order_Substatus__c = 'Production'` +
    ` AND Printer__r.Name IN (${printerNames(env).map(soqlQuote).join(",")})` +
    ` AND Print_Date__c > N_DAYS_AGO:10`;
}

const ORDER_FIELDS = [
  "Id", "OrderNumber", "GOA_Order_Number__c", "Account.Name",
  "Print_Date__c", "Printer__r.Name", "Specifications_for_Printing__c",
  "TotalQtyMisprints__c", "Misprint_Details__c", "Artwork_URL__c", "LastModifiedDate",
  "Order_Substatus__c", "Packaging_Count__c", "StatusCode",
];

/* Delivery Method (Order.Shipping_Delivery__c, picklist), shown as a badge on the tablet (10-27).
 * Read only if the app's login can see it: until tools/catcher-app-access.apex has been run with
 * this field, Salesforce answers INVALID_FIELD, so the app leaves the field out for 10 minutes
 * and tries again (no redeploy needed once the script is run). */
export const DELIVERY_FIELD = "Shipping_Delivery__c";
const DELIVERY = {
  "Pickup": { key: "pickup", label: "PICKUP" },
  "Order Fulfillment": { key: "fulfillment", label: "FULFILLMENT" },
  "Shipping": { key: "shipping", label: "SHIPPING" },
  "Delivery": { key: "delivery", label: "DELIVERY" },
  "Split Ship": { key: "split", label: "SPLIT SHIP" },
};
/** Picklist value -> { key, label }. null when the field wasn't read (badge hidden). */
export function deliveryOf(row) {
  if (!row || !(DELIVERY_FIELD in row)) return null;
  const v = String(row[DELIVERY_FIELD] || "").trim();
  if (!v) return { key: "none", label: "NO DELIVERY METHOD" };
  return DELIVERY[v] || { key: "other", label: plainText(v).toUpperCase().slice(0, 30) };
}
/** "M:6, L:4" (the Forge's Print Short Sizes) -> [{ size: "M", qty: 6 }, ...]; unreadable parts skipped. */
export function parseShortSizes(text) {
  const out = [];
  for (const part of String(text || "").split(",")) {
    const m = part.trim().match(/^([A-Za-z0-9]{1,6})\s*:\s*(\d{1,4})$/);
    if (m && Number(m[2]) > 0) out.push({ size: m[1].toUpperCase(), qty: Number(m[2]) });
  }
  return out;
}
/**
 * The Forge's "still to receive" for one Order row (12-10), the same rules as its CAApi.stillToReceive /
 * printingShort: only while Receiving Status is Partial (the STATUS decides, the note is never cleared);
 * printingShort when Print With What We Have is ticked too. null when not partial or the fields weren't read.
 */
export function partialOf(row) {
  if (!row || !("Receiving_Status__c" in row) || row.Receiving_Status__c !== "Partial") return null;
  return {
    note: plainText(row.Partial_Check_in_Missing_Items__c || "").replace(/\s+/g, " ").trim().slice(0, 255),
    printingShort: row.Print_With_What_We_Have__c === true,
    missing: parseShortSizes(row.Print_Short_Sizes__c),
    by: row.Print_With_What_We_Have__c === true ? plainText(row.Print_Short_By__c || "").slice(0, 80) : "",
    at: row.Print_With_What_We_Have__c === true ? row.Print_Short_At__c || null : null,
  };
}
/* Optional Order fields, each read only while the app's login can see it (11-04: Size Changes joined
 * Delivery Method). Salesforce answers INVALID_FIELD for the whole query when one is missing, so the
 * field it names is left out for 10 minutes and the query runs again; the board never goes down
 * for a field that isn't set up yet (11-02 lesson). */
/* Order name (Customer_Order_Name__c, e.g. "Nashville Home Schoolers - Beetlejuice Crew Tees 21864"), shown on
 * every card, order panel and order pop-up (12-07, from main). Optional like the others: without it the
 * app shows the customer only. */
export const ORDER_NAME_FIELD = "Customer_Order_Name__c";
/* Partial orders printing with what's on hand (12-10, IT request; the Forge's D46). Read as ONE group: if
 * the app's login can't see one of them, all six are left out together (one retry, not six). */
export const PARTIAL_FIELDS = ["Receiving_Status__c", "Partial_Check_in_Missing_Items__c", "Print_With_What_We_Have__c",
  "Print_Short_Sizes__c", "Print_Short_By__c", "Print_Short_At__c"];
const OPTIONAL_FIELDS = [
  { field: DELIVERY_FIELD, what: "Delivery Method (badges hidden)" },
  { field: ORDER_NAME_FIELD, what: "Order name (cards and pop-ups show the customer only)" },
  { field: SIZE_CHANGES_FIELD, what: "Size Changes (sizes-changed notes not shown or saved)" },
  { field: ANSWER_FIELD, what: "Size Swap Answer (size changes read as 'print what was sent')" },
  ...PARTIAL_FIELDS.map((f) => ({ field: f, group: "partial", what: "Partial / printing short (not shown)" })),
];
/* "Left out until" per org + field (11-12): each org has its own fields, so a field missing in
   staging must not hide it on another org. */
const optionalOff = new Map();
const offKey = (env, field) => orgOf(env) + "|" + field;
/** The field(s) Salesforce says are missing, from "No such column 'X' on entity 'Order'" only.
 * 11-11 fix: the error also echoes part of the query ("Shipping_Delivery__c, Size_Changes__c,
 * Size_Swap_Answer__c FROM Order ..."), so looking for field names anywhere in the message blamed
 * every optional field: one missing field (Size_Swap_Answer__c, not in Production) hid the Delivery
 * Method badges and Size Changes too, every 10 minutes, for good. */
export function missingFields(message) {
  const out = [];
  const re = /No such column '([^']+)'/g;
  let m;
  while ((m = re.exec(String(message || "")))) out.push(m[1]);
  return out;
}
export function _resetOptionalOff() { optionalOff.clear(); }
/** SELECT Order rows, with the optional fields that can be read. */
async function selectOrders(env, rest) {
  for (let attempt = 0; attempt < OPTIONAL_FIELDS.length + 1; attempt++) {
    const now = Date.now();
    const on = OPTIONAL_FIELDS.filter((o) => now >= (optionalOff.get(offKey(env, o.field)) || 0));
    const fields = [...ORDER_FIELDS, ...on.map((o) => o.field)];
    try {
      return await runQuery(env, `SELECT ${fields.join(", ")} FROM Order WHERE ${rest}`);
    } catch (err) {
      if (!on.length || !(err instanceof SfError) || err.detail !== "INVALID_FIELD") throw err;
      const named = on.filter((o) => missingFields(err.message).includes(o.field));
      let rows = null;
      // Salesforce didn't say which field: only blame the optional ones if the query works without them.
      if (!named.length) rows = await runQuery(env, `SELECT ${ORDER_FIELDS.join(", ")} FROM Order WHERE ${rest}`);
      // A named field takes its whole group with it (12-10: the six partial-order fields).
      const groups = new Set(named.map((o) => o.group).filter(Boolean));
      const blamed = named.length ? on.filter((o) => named.includes(o) || (o.group && groups.has(o.group))) : on;
      for (const o of blamed) {
        optionalOff.set(offKey(env, o.field), Date.now() + 10 * 60 * 1000);
        console.warn(`[${orgOf(env)}] ${o.field} not readable by the app's login (run tools/catcher-app-access.apex): ${o.what} for 10 minutes`);
      }
      if (rows) return rows;
    }
  }
  return runQuery(env, `SELECT ${ORDER_FIELDS.join(", ")} FROM Order WHERE ${rest}`);
}

/* Product Family (Product2.Family, for box names, 11-02) is read only if the app's login can see it.
 * 11-02 10:05 the board went down with "No such column 'Family' on entity 'Product2'": the login had
 * no Read on that field. So, like Delivery Method: if Salesforce says INVALID_FIELD, read the lines
 * again without it (box names fall back to the product name) and try again in 10 minutes.
 * tools/catcher-app-access.apex grants Read on it. */
const familyOff = new Map();   // org -> left out until (ms)
const ITEM_FIELDS = "Id, OrderId, Size__c, Color__c, Quantity, Product2.Name, Misprint_Quantity__c, Damaged_Quantity__c, LastModifiedDate";
async function selectItems(env, ids) {
  // ", Id ASC" (12-02): an order's lines are usually created in the same second, and Salesforce returns
  // ties in no fixed order. Without Id, the save-time read of ONE order could list its garments in a
  // different order from the board's read, so a count sent for garment 1 was checked against garment 2
  // ('"3XL" isn't a size on this order'), or saved under the wrong garment when both had that size.
  const rest = ` FROM OrderItem WHERE OrderId IN (${ids}) ORDER BY CreatedDate ASC, Id ASC`;
  const withFamily = Date.now() >= (familyOff.get(orgOf(env)) || 0);
  if (!withFamily) return runQuery(env, `SELECT ${ITEM_FIELDS}${rest}`);
  try {
    return await runQuery(env, `SELECT ${ITEM_FIELDS}, Product2.Family${rest}`);
  } catch (err) {
    if (!(err instanceof SfError) || err.detail !== "INVALID_FIELD") throw err;
    const rows = await runQuery(env, `SELECT ${ITEM_FIELDS}${rest}`);
    console.warn("Product Family not readable by the app's login (run tools/catcher-app-access.apex); box names use the product name for 10 minutes");
    familyOff.set(orgOf(env), Date.now() + 10 * 60 * 1000);
    return rows;
  }
}
export function _resetFamilyOff() { familyOff.clear(); }

const SEEN_KEY = "board:seen";
const SEEN_MS = 14 * 86400000;

/* Orders let go from the board without a box count (10-30). Salesforce locks an order once it is
 * activated (Status -> Sent Tracking), and the app's login may not be allowed to write
 * Packaging_Count__c then. FINISH CATCHING on such an order releases it here, so it can't sit on the
 * board for ever. Kept 14 days, like board:seen. */
const RELEASED_KEY = "board:released";

async function readReleased(env) {
  if (!env.CATCHER_KV) return {};
  try {
    const v = JSON.parse((await env.CATCHER_KV.get(orgKvKey(env, RELEASED_KEY))) || "{}");
    return v && typeof v === "object" ? v : {};
  } catch (_) { return {}; }
}

/** Take an order off the board without a box count. Only for orders that have left In Production. */
export async function releaseFromBoard(env, orderId) {
  if (!env.CATCHER_KV) return false;
  const cutoff = Date.now() - SEEN_MS;
  const released = await readReleased(env);
  const next = {};
  for (const id of Object.keys(released)) if (Number(released[id]) > cutoff) next[id] = released[id];
  next[orderId] = Date.now();
  try {
    await env.CATCHER_KV.put(orgKvKey(env, RELEASED_KEY), JSON.stringify(next));
    const seen = await readSeen(env);
    if (seen[orderId]) { delete seen[orderId]; await env.CATCHER_KV.put(orgKvKey(env, SEEN_KEY), JSON.stringify(seen)); }
    return true;
  } catch (err) { console.error("board:released write failed", err && err.message); return false; }
}

/** orderId -> first time it was on the board (ms). Empty without KV. */
async function readSeen(env) {
  if (!env.CATCHER_KV) return {};
  try {
    const v = JSON.parse((await env.CATCHER_KV.get(orgKvKey(env, SEEN_KEY))) || "{}");
    return v && typeof v === "object" ? v : {};
  } catch (_) { return {}; }
}

/** After a full list load: remember what is In Production now; forget what has left the board. */
async function writeSeen(env, seen, orders) {
  if (!env.CATCHER_KV) return;
  const now = Date.now();
  const next = {};
  for (const o of orders) {
    if (o.inProduction || !o.finished) next[o.id] = seen[o.id] || now;
  }
  const a = JSON.stringify(Object.keys(next).sort()), b = JSON.stringify(Object.keys(seen).sort());
  if (a === b) return;
  try { await env.CATCHER_KV.put(orgKvKey(env, SEEN_KEY), JSON.stringify(next)); } catch (err) { console.error("board:seen write failed", err && err.message); }
}

const SIZE_ORDER = ["YXS", "YS", "YM", "YL", "YXL", "XXS", "XS", "S", "M", "L", "XL", "2XL", "XXL", "3XL", "XXXL", "4XL", "5XL", "6XL", "OSFA", "OS"];
function sizeRank(s) {
  const i = SIZE_ORDER.indexOf(String(s || "").toUpperCase().replace(/\s+/g, ""));
  return i < 0 ? 100 : i;
}

/** The orders the app may show — and therefore the only orders it may write to. */
export async function loadOrders(env, { orderId } = {}) {
  const [seen, released] = await Promise.all([readSeen(env), readReleased(env)]);
  const cutoff = Date.now() - SEEN_MS;
  const carry = Object.keys(seen).filter((id) => SF_ID.test(id) && Number(seen[id]) > cutoff && !released[id]).slice(0, 150);
  let where = `(${inProductionWhere(env)})`;
  if (carry.length) where = `(${where} OR (Id IN (${carry.map(soqlQuote).join(",")}) AND Packaging_Count__c = null))`;
  if (orderId) where += ` AND Id = ${soqlQuote(orderId)}`;
  const orders = await selectOrders(env, `${where} ORDER BY Print_Date__c ASC, OrderNumber ASC LIMIT 200`);
  if (!orders.length) { if (!orderId) await writeSeen(env, seen, []); return []; }
  const result = await buildOrders(env, orders);
  if (!orderId) await writeSeen(env, seen, result);
  // Orders the crew already moved on come first: they're the ones waiting on the catcher.
  return result.sort((a, b) => Number(a.inProduction) - Number(b.inProduction));
}

/* ---------------- the 7-day review window (Anthony, 2026-10-15) ----------------
 * A box can be edited or deleted for 7 days after Salesforce created it
 * (Order_Packaging__c.CreatedDate -- set by Salesforce itself, can't be changed by
 * the app or the tablet). The deadline is checked on THIS server's clock, never
 * the tablet's, and checked again on a fresh read every time a change is sent. */
export const REVIEW_MS = 7 * 24 * 3600 * 1000;
export function reviewDeadline(createdIso) {
  const t = Date.parse(createdIso);
  return Number.isFinite(t) ? t + REVIEW_MS : 0;
}
export function canChange(box, now = Date.now()) {
  const until = reviewDeadline(box.at);
  return until > 0 && now < until;
}

/**
 * Orders by Id for the Past Orders view and for checking an edit or delete.
 * Only screen-print orders (the same printers as the board); no status rule,
 * because finished orders are exactly what Past Orders is for.
 */
export async function loadReviewOrders(env, orderIds) {
  const ids = orderIds.filter((id) => SF_ID.test(id)).slice(0, 100);
  if (!ids.length) return [];
  const orders = await selectOrders(env, `Id IN (${ids.map(soqlQuote).join(",")})` +
    ` AND Printer__r.Name IN (${printerNames(env).map(soqlQuote).join(",")}) LIMIT 100`);
  return orders.length ? buildOrders(env, orders) : [];
}

/** One order for an edit/delete check, read fresh, or an error a catcher can understand. */
export async function loadReviewOrder(env, orderId) {
  const [order] = await loadReviewOrders(env, [orderId]);
  if (!order) throw new SfError("order_not_found", 404, "That order can't be found any more. Refresh Past Orders.");
  return order;
}

/** Order rows -> the shape the tablet uses: garment lines by size, and saved boxes. */
async function buildOrders(env, orders) {
  const ids = orders.map((o) => soqlQuote(o.Id)).join(",");
  const [items, boxes] = await Promise.all([
    selectItems(env, ids),
    runQuery(env, `SELECT Id, Order__c, Name, Packaging_Type__c, Packaging_Quantity__c, ${SIZE_FIELD}, ${COUNTED_BY_FIELD}, CreatedDate, LastModifiedDate, CreatedBy.Name FROM Order_Packaging__c WHERE Order__c IN (${ids}) ORDER BY CreatedDate ASC`),
  ]);

  const now = Date.now();
  return orders.map((o) => {
    // Garment lines: one per product + colour, sizes sorted S..XL. Rows with no
    // size are not garments (setup fees, screens) and are left out.
    const groups = new Map();
    for (const it of items) {
      if (it.OrderId !== o.Id || !it.Size__c) continue;
      const product = (it.Product2 && it.Product2.Name) || "Garment";
      const color = it.Color__c || "";
      const key = product + "|" + color;
      // Product Family ("T-Shirts", "Hoodies"...): what kind of garment it is, for the box name (11-02).
      if (!groups.has(key)) groups.set(key, { product, color, family: (it.Product2 && it.Product2.Family) || "", sizes: new Map() });
      const g = groups.get(key);
      const size = String(it.Size__c).trim();
      if (!g.sizes.has(size)) g.sizes.set(size, { qty: 0, items: [] });
      const cell = g.sizes.get(size);
      cell.qty += Number(it.Quantity) || 0;
      // The Salesforce line(s) behind this size. A misprint is added to the first one's
      // Misprint/Damaged Quantity, which the Production Error flow's table shows (2026-10-27).
      cell.items.push({ id: it.Id, lm: it.LastModifiedDate || null,
        mis: Number(it.Misprint_Quantity__c) || 0, dmg: Number(it.Damaged_Quantity__c) || 0 });
    }
    const lines = [...groups.values()].map((g) => {
      const sizes = [...g.sizes.entries()].sort((a, b) => sizeRank(a[0]) - sizeRank(b[0]))
        .map(([size, c]) => ({ size, qty: c.qty, boxed: 0,
          misprinted: c.items.reduce((a, x) => a + x.mis, 0), damaged: c.items.reduce((a, x) => a + x.dmg, 0), items: c.items }));
      // extras: sizes NOT on the order that have been boxed anyway ("Add More"), e.g. [{ size: "2XL", boxed: 3 }]
      return { product: g.product, color: g.color, family: g.family, sizes, extras: [], total: sizes.reduce((a, s) => a + s.qty, 0) };
    });
    // Name = "Garment Type" (e.g. "Tees 2"); Packaging_Quantity__c = the box's total;
    // Quantity_Size_Counted__c = the size breakdown (blank on boxes logged before 10-15).
    const orderBoxes = boxes.filter((b) => b.Order__c === o.Id).map((b) => ({
      id: b.Id, name: b.Name, type: b.Packaging_Type__c || "", qty: Number(b.Packaging_Quantity__c) || 0,
      sizes: b[SIZE_FIELD] || "", counts: parseBreakdown(lines, b[SIZE_FIELD]),
      // Who counted it: Counted By when set; older boxes only have Salesforce's Created By.
      at: b.CreatedDate, by: b[COUNTED_BY_FIELD] || (b.CreatedBy && b.CreatedBy.Name) || "", countedBy: b[COUNTED_BY_FIELD] || "",
      lastModified: b.LastModifiedDate || b.CreatedDate,
      // 7-day review window, worked out on the server's clock from Salesforce's own CreatedDate.
      editableUntil: reviewDeadline(b.CreatedDate) ? new Date(reviewDeadline(b.CreatedDate)).toISOString() : null,
      editable: canChange({ at: b.CreatedDate }, now),
    }));
    // How many of each size are already in a box (only boxes with a size breakdown count).
    // Extras ("Add More") are kept apart, so "boxed" never counts them against the order's sizes.
    let extraBoxed = 0;
    for (const b of orderBoxes) for (const c of b.counts) {
      const line = lines[c.line];
      if (!line) continue;
      if (c.extra) {
        let e = line.extras.find((x) => x.size === c.size);
        if (!e) line.extras.push(e = { size: c.size, boxed: 0 });
        e.boxed += c.qty; extraBoxed += c.qty;
        continue;
      }
      const s = line.sizes.find((x) => x.size === c.size);
      if (s) s.boxed += c.qty;
    }
    // SIZES CHANGED (11-04): the sizes that arrived replace the ordered ones for counting (sizes keep `ordered`).
    const sizeChangesReadable = SIZE_CHANGES_FIELD in o;
    applySizeChanges(lines, o[SIZE_CHANGES_FIELD], answerKeyOf(o[ANSWER_FIELD], ANSWER_FIELD in o));
    return {
      id: o.Id,
      num: plainText(o.GOA_Order_Number__c) || o.OrderNumber,
      orderNumber: o.OrderNumber,
      customer: (o.Account && o.Account.Name) || "",
      orderName: ORDER_NAME_FIELD in o ? plainText(o[ORDER_NAME_FIELD] || "").slice(0, 160) : "",
      printDate: o.Print_Date__c || null,
      printer: (o.Printer__r && o.Printer__r.Name) || "",
      delivery: deliveryOf(o),
      partial: partialOf(o),   // 12-10: null unless Receiving is Partial (the Forge's "still to receive")
      specs: plainText(o.Specifications_for_Printing__c).slice(0, 300),
      misprintTotal: Number(o.TotalQtyMisprints__c) || 0,
      misprintDetails: o.Misprint_Details__c || "",
      artworkUrl: o.Artwork_URL__c || null,
      lastModified: o.LastModifiedDate,
      // Still In Production? If not, the crew moved it on before the catcher finished.
      inProduction: o.Order_Substatus__c === "Production",
      status: o.Order_Substatus__c || "",
      finished: o.Packaging_Count__c != null,
      finishedCount: o.Packaging_Count__c != null ? Number(o.Packaging_Count__c) : null,
      // Activated (Status Sent Tracking or later): Salesforce locks the order and its lines.
      activated: o.StatusCode === "Activated",
      lines,
      sizeChangesText: sizeChangesReadable ? (o[SIZE_CHANGES_FIELD] || "") : null,   // null = field not readable
      sizeSwapAnswer: ANSWER_FIELD in o ? (o[ANSWER_FIELD] || "") : null,             // null = no answer field (11-04)
      total: lines.reduce((a, l) => a + l.total, 0),
      extraBoxed,
      boxes: orderBoxes,
    };
  });
}

/** The tablet doesn't need Salesforce's line ids: take them out of an order before sending it. */
export function stripItems(order) {
  for (const l of order.lines || []) for (const s of l.sizes) delete s.items;
  return order;
}

/** One order, or an error a catcher can understand. Used before every save. */
export async function loadOneOrder(env, orderId) {
  const [order] = await loadOrders(env, { orderId });
  if (!order) {
    throw new SfError("order_not_in_production", 409,
      "This order is no longer on the catching board (it was finished, or isn't In Production), so nothing was saved. Refresh the list.");
  }
  return order;
}
