/**
 * POST /api/misprints  { orderId, items: [{ line, size, qty, garment }], reason, note, requestId }
 *                      (the old one-size shape { orderId, line, qty, size, garment, ... } still works)
 *
 * POST /api/misprints  { orderId, remove: true, kind: "misprinted" | "damaged", items: [...], requestId }
 *   12-10 (IT request, Anthony): REMOVE misprints logged by mistake. The same all-or-nothing request,
 *   taking the counts DOWN: each size's line (Misprint or Damaged Quantity, by kind), the order total and
 *   that size in the Misprint Details tally (dropped at 0). Never below what's logged -- refused instead.
 *   Changing Misprint Details notifies the print shop; for a removal that's the correction (Anthony 12-10).
 *
 * POST /api/misprints  { orderId, set: true, counts: [{ size, qty }], requestId }
 *   12-17 (Anthony): EDIT COUNTS -- change the size numbers in Misprint Details after they're saved
 *   ("S - 1, 2XL - 7" -> "2XL - 5"). Each size's change goes on the order total and that size's order
 *   line(s) too, so the reprint counts stay in step: lowering takes from Misprint Quantity first, then
 *   Damaged, across the size's garments (never below 0); raising adds to Misprint Quantity on the first
 *   garment with that size. Only sizes already in the notes. One all-or-nothing request; the notes
 *   change, so the print shop is notified (the correction). Board orders only.
 *
 * 12-09 (IT request, Isaac): several sizes -- across the order's garments -- in ONE save. They share the
 * reason and note, and all go in the same all-or-nothing request below (so the print shop is notified once).
 *
 * Records a misprint on the ORIGINAL order, in ONE all-or-nothing Salesforce request:
 *   Order      TotalQtyMisprints__c  += qty
 *              Misprint_Details__c   a size tally, qty added to its size ("M - 7, L - 12"; 11-19)
 *   OrderItem  the matching size line of that garment:
 *              Damaged_Quantity__c  += qty   when the reason is "Hole / damaged"
 *              Misprint_Quantity__c += qty   for every other reason
 *
 * Why the order line (Anthony, 2026-10-27): the Production Error button runs the flow
 * "SCREEN Order Reprint Process2". Its first screen is a table of this order's lines with
 * "# Misprinted" and "# Damaged" columns that show exactly these two fields. With the
 * catcher's counts stored here, the press operator only confirms or corrects them.
 * Written after each save (not at Finish Catching).
 *
 * An extra size ("Add More") isn't a line on the order: it goes in the notes only.
 * Order lines can't be changed once Salesforce has activated the order (around Sent
 * Tracking); then nothing is saved and the catcher is told why.
 *
 * The old "TOTAL QTY: NN" heading is no longer written (decided 2026-10-27): the reprint
 * flow replaces Misprint Details with what the operator types anyway. An old heading
 * still in the field is dropped the next time a line is added.
 *
 * Changing Misprint Details sets off the "Printshop Misprint Process" flow, which
 * notifies the print shop. That is wanted.
 *
 * Two catchers saving on the same order at once can't overwrite each other: both
 * records are sent "only if nobody changed them since they were read", and the
 * whole save is re-read and retried if somebody did.
 */
import { json, errorResponse, sfFetch, apiVersion, sfMessage, SF_ID, SfError, orgFor, describe } from "./_sf.js";
import { requireUser, REQ_ID, rememberResult, withRequestId } from "./_session.js";
import { loadOneOrder } from "./_orders.js";

export const REASONS = ["Stained", "Off-center", "Crooked", "Ink smear", "Wrong color", "Burned", "Hole / damaged", "Other"];
export const DAMAGED_REASON = "Hole / damaged";
/* Misprint Details is Text Area(255) in Production today (checked 11-19). The real size is read from
   Salesforce (detailsMax), so widening the field there gives the Catch more room with no update. */
const DETAILS_MAX = 255;
export async function detailsMax(env) {
  try {
    const d = await describe(env, "Order");
    const f = d.fields.find((x) => x.name === "Misprint_Details__c");
    return f && f.length > 0 ? Math.min(f.length, 32000) : DETAILS_MAX;
  } catch (_) { return DETAILS_MAX; }
}
const TOTAL_MAX = 999;
/* Sizes per save. Salesforce's composite request takes 25 parts: the order + up to 24 order lines. */
export const MAX_ITEMS = 24;

function clean(s, max) {
  return String(s == null ? "" : s).replace(/[\r\n\t|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

function shopDate(d = new Date()) {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "numeric", day: "numeric" }).format(d);
  } catch (_) { return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; }
}

/** Existing Misprint Details, without an old "TOTAL QTY: NN" heading (whatever people typed stays). */
export function existingNotes(details) {
  return String(details || "").replace(/^\s*TOTAL QTY:\s*\d{0,3}\s*/i, "").trim();
}

/* 11-19 (Anthony): Misprint Details is just a tally of sizes and counts -- "M - 7, L - 12" -- no
   reason, garment, note, name or date. Each save adds its qty to that size's number and rewrites the
   tally, so the field stays short however many misprints an order gets. (The count per size and the
   order total are also saved on the order lines / TotalQtyMisprints__c as before.)
   Lines written the old way ("2 M Navy Gildan - Stained (Maria 10/27)") are folded into the tally the
   next time a misprint is saved. Text a person typed that isn't a size count is kept, in front. */
const SIZE_RANK = ["NB", "3M", "6M", "12M", "18M", "24M", "2T", "3T", "4T", "5T", "YXS", "YS", "YM", "YL", "YXL",
  "XXS", "XS", "S", "M", "L", "XL", "2XL", "XXL", "3XL", "XXXL", "4XL", "5XL", "6XL", "OS", "OSFA"];
const rankOf = (s) => { const i = SIZE_RANK.indexOf(String(s).toUpperCase().replace(/\s+/g, "")); return i < 0 ? 999 : i; };

/** Existing notes -> { tally: Map(size -> qty), other: [text that isn't a count] }. */
export function parseTally(existing, knownSizes = []) {
  const tally = new Map(); const other = [];
  const known = [...new Set(knownSizes.filter(Boolean))].sort((a, b) => b.length - a.length);
  const add = (size, q) => tally.set(size, (tally.get(size) || 0) + q);
  for (const raw of existingNotes(existing).split(/\s*[|\n]\s*/)) {
    const seg = raw.trim();
    if (!seg) continue;
    const items = seg.split(/\s*,\s*/).map((x) => x.match(/^(.+?)\s+-\s+(\d{1,4})$/));   // new: "M - 7, L - 12"
    if (items.every(Boolean)) { items.forEach((m) => add(m[1].trim(), Number(m[2]))); continue; }
    const m = seg.match(/^(\d{1,3})\s+(.+?)\s+-\s+\S/);                                  // old: "2 M Navy Gildan - Stained (...)"
    if (m) {
      const rest = m[2];
      const size = known.find((k) => rest === k || rest.startsWith(k + " ")) || rest.split(" ")[0];
      add(size, Number(m[1])); continue;
    }
    other.push(seg);
  }
  return { tally, other };
}

/** Several { size, qty } added to the tally in one go (12-09). */
export function buildDetailsMany(existing, adds, knownSizes, max = DETAILS_MAX) {
  const { tally, other } = parseTally(existing, [...adds.map((a) => a.size), ...(knownSizes || [])]);
  for (const a of adds) {
    const n = (tally.get(a.size) || 0) + a.qty;   // qty < 0 for a removal (12-10): at 0 the size goes
    if (n > 0) tally.set(a.size, n); else tally.delete(a.size);
  }
  const counts = formatTally(tally);
  const withOther = other.length ? other.join(" | ") + " | " + counts : counts;
  if (withOther.length <= max) return withOther;
  return counts.length <= max ? counts : null;
}

/** "M - 7, L - 12" in size order (sizes we don't know keep the order they came in). */
export function formatTally(tally) {
  return [...tally.entries()].map((e, i) => [e, i])
    .sort((a, b) => rankOf(a[0][0]) - rankOf(b[0][0]) || a[1] - b[1])
    .map(([[s, q]]) => `${s} - ${q}`).join(", ");
}

/** The new Misprint Details text with qty added to size, or null if it can't fit. */
export function buildDetails(existing, parts, max = DETAILS_MAX) {
  // no room: the typed text gives way to the counts (null when even the counts don't fit)
  return buildDetailsMany(existing, [{ size: parts.size, qty: parts.qty }], parts.knownSizes, max);
}

/** "Navy Gildan 5000 Tee" -- how the tablet names a garment (colour + product, 40 characters). */
function garmentName(l) { return ((l.color ? l.color + " " : "") + (l.product || "")).trim().slice(0, 40); }

/** The garment line the misprint is on: by the tablet's line number, else by name, else the only one. */
export function findLine(order, lineIdx, garment) {
  if (Number.isInteger(lineIdx) && order.lines[lineIdx]) return order.lines[lineIdx];
  const byName = order.lines.filter((l) => garmentName(l) === garment);
  if (byName.length === 1) return byName[0];
  return order.lines.length === 1 ? order.lines[0] : null;
}

const HTTP_DATE = (iso) => new Date(iso).toUTCString();

/** 12-17: EDIT COUNTS -- new numbers for sizes already in the notes. See the note at the top. */
async function setCounts(env, body) {
  const orderId = String(body.orderId || "");
  const requestId = String(body.requestId || "");
  if (!SF_ID.test(orderId)) return json({ error: "bad_order_id", message: "That order is not valid. Refresh the list." }, 400);
  if (!REQ_ID.test(requestId)) return json({ error: "bad_request", message: "Refresh the page and try again." }, 400);
  const raw = Array.isArray(body.counts) ? body.counts : [];
  if (!raw.length || raw.length > MAX_ITEMS) return json({ error: "bad_request", message: "Nothing to change." }, 400);
  const want = new Map();
  for (const c of raw) {
    const size = clean(c && c.size, 10), qty = Number(c && c.qty);
    if (!size || !Number.isInteger(qty) || qty < 0 || qty > 999) return json({ error: "bad_qty", message: "Each count must be 0 to 999." }, 400);
    want.set(size, qty);
  }
  return await withRequestId(env, requestId, 200, async () => {
    const v = apiVersion(env);
    for (let attempt = 0; attempt < 3; attempt++) {
      const order = await loadOneOrder(env, orderId);
      const known = order.lines.flatMap((l) => [...l.sizes.map((x) => x.size), ...(l.extras || []).map((x) => x.size)]);
      const { tally } = parseTally(order.misprintDetails, known);
      const changes = [];
      for (const [size, qty] of want) {
        if (!tally.has(size)) return json({ error: "bad_size", message: `${size} isn't in this order's misprint notes any more. Refresh and try again. Nothing was saved.` }, 409);
        if (qty !== tally.get(size)) changes.push({ size, from: tally.get(size), to: qty, d: qty - tally.get(size) });
      }
      if (!changes.length) return json({ error: "no_change", message: "Nothing changed." }, 400);
      const sum = changes.reduce((a, c) => a + c.d, 0);
      const newTotal = Math.max(0, order.misprintTotal + sum);
      if (newTotal > TOTAL_MAX) return json({ error: "too_many", message: "This order already has a very high misprint count. Tell a manager." }, 422);
      // The size's order lines: down = Misprint first, then Damaged, across its garments; up = Misprint on the first.
      const body2 = new Map();   // item id -> { item, mis, dmg }
      const cur = (item) => body2.get(item.id) || { item, mis: item.mis, dmg: item.dmg };
      const lineOps = [];
      for (const c of changes) {
        const cells = order.lines.map((l) => l.sizes.find((x) => x.size === c.size)).filter(Boolean);
        const items = cells.flatMap((cell) => cell.items);
        if (!items.length) continue;   // an extra size: notes only
        if (c.d > 0) { const e = cur(items[0]); e.mis += c.d; body2.set(e.item.id, e); lineOps.push({ size: c.size, misprinted: c.d }); continue; }
        let left = -c.d;
        for (const f of ["mis", "dmg"]) for (const item of items) {
          if (!left) break;
          const e = cur(item); const take = Math.min(left, e[f]);
          if (take > 0) { e[f] -= take; left -= take; body2.set(item.id, e); }
        }
        lineOps.push({ size: c.size, removedFromLines: -c.d - left });   // left > 0: the lines had less than the notes
      }
      const details = buildDetailsMany(order.misprintDetails, changes.map((c) => ({ size: c.size, qty: c.d })), known, await detailsMax(env));
      const subs = [{
        method: "PATCH", url: `/services/data/${v}/sobjects/Order/${order.id}`, referenceId: "order",
        httpHeaders: { "If-Unmodified-Since": HTTP_DATE(order.lastModified) },
        body: details === null ? { TotalQtyMisprints__c: newTotal } : { TotalQtyMisprints__c: newTotal, Misprint_Details__c: details },
      }];
      let n = 0;
      for (const { item, mis, dmg } of body2.values()) {
        const b = {};
        if (mis !== item.mis) b.Misprint_Quantity__c = mis;
        if (dmg !== item.dmg) b.Damaged_Quantity__c = dmg;
        if (!Object.keys(b).length) continue;
        const sub = { method: "PATCH", url: `/services/data/${v}/sobjects/OrderItem/${item.id}`, referenceId: "line" + n++, body: b };
        if (item.lm) sub.httpHeaders = { "If-Unmodified-Since": HTTP_DATE(item.lm) };
        subs.push(sub);
      }
      const resp = await sfFetch(env, `/services/data/${v}/composite`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allOrNone: true, compositeRequest: subs }),
      });
      const data = await resp.json().catch(() => null);
      const parts = data && Array.isArray(data.compositeResponse) ? data.compositeResponse : null;
      if (resp.status === 200 && parts && parts.length === subs.length && parts.every((p) => p.httpStatusCode >= 200 && p.httpStatusCode < 300)) {
        const result = { ok: true, counts: true, orderId: order.id, changes, misprintTotal: newTotal, misprintNotes: details === null ? existingNotes(order.misprintDetails) : details, notesFull: details === null };
        await rememberResult(env, requestId, result);
        return json(result, 200);
      }
      if (parts && parts.some((p) => p.httpStatusCode === 412)) continue;   // changed a moment ago: read again
      const firstErr = parts && parts.map((p) => Array.isArray(p.body) ? p.body[0] : null)
        .find((e) => e && e.message && !/PROCESSING_HALTED|ALL_OR_NONE_OPERATION_ROLLED_BACK/.test(e.errorCode || ""));
      const why = (firstErr && String(firstErr.message).replace(/\s+/g, " ").trim().slice(0, 300)) || sfMessage(data) || "";
      console.error("misprint counts save failed", resp.status, firstErr && firstErr.errorCode, why);
      throw new SfError("save_failed", resp.status >= 500 ? 502 : 422, "Salesforce did not save the new counts" + (why ? `: "${why}"` : ".") + " Nothing was saved.");
    }
    throw new SfError("busy", 409, "This order kept changing while saving, so nothing was saved. Try again.");
  });
}

export async function onRequestPost({ request, env: siteEnv }) {
  // Which Salesforce org this request uses, fixed for the whole request (11-12, see _sf.js).
  const org = await orgFor(request, siteEnv);
  if (org.response) return org.response;
  const env = org.env;
  const auth = await requireUser(request, env);
  if (auth.response) return auth.response;
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return json({ error: "bad_request", message: "Nothing was sent." }, 400);

    const orderId = String(body.orderId || "");
    if (body.set === true) return await setCounts(env, body);
    const remove = body.remove === true;
    const kind = String(body.kind || "");
    const reason = String(body.reason || "");
    const note = clean(body.note, 80);
    const requestId = String(body.requestId || "");
    // 12-09: a list of sizes; the old one-size request is read as a list of one.
    const rawItems = Array.isArray(body.items) ? body.items
      : [{ line: body.line, size: body.size, qty: body.qty, garment: body.garment }];

    if (!SF_ID.test(orderId)) return json({ error: "bad_order_id", message: "That order is not valid. Refresh the list." }, 400);
    if (!rawItems.length) return json({ error: "bad_qty", message: "Enter how many were misprinted for at least one size." }, 400);
    if (rawItems.length > MAX_ITEMS) return json({ error: "bad_request", message: `Save at most ${MAX_ITEMS} sizes at a time.` }, 400);
    const items = [];
    for (const it of rawItems) {
      const qty = Number(it && it.qty);
      const size = clean(it && it.size, 10);
      const lineIdx = !it || it.line === undefined || it.line === null ? null : it.line;
      if (!Number.isInteger(qty) || qty < 1 || qty > 99) return json({ error: "bad_qty", message: "Enter how many were misprinted (1 to 99)." }, 400);
      if (!size) return json({ error: "bad_size", message: "Pick a size." }, 400);
      if (lineIdx !== null && !Number.isInteger(lineIdx)) return json({ error: "bad_request", message: "Refresh the page and try again." }, 400);
      const dup = items.find((x) => x.size === size && x.lineIdx === lineIdx);
      if (dup) { dup.qty += qty; continue; }   // same size twice: one count
      items.push({ qty, size, lineIdx, garment: clean(it && it.garment, 40) });
    }
    if (remove ? !["misprinted", "damaged"].includes(kind) : !REASONS.includes(reason)) {
      return json({ error: "bad_reason", message: remove ? "Pick misprinted or damaged." : "Pick what went wrong." }, 400);
    }
    if (!REQ_ID.test(requestId)) return json({ error: "bad_request", message: "Refresh the page and try again." }, 400);
    const qtyAll = items.reduce((n, x) => n + x.qty, 0);

    return await withRequestId(env, requestId, 200, async () => {
    const who = auth.user.name;
    const damaged = remove ? kind === "damaged" : reason === DAMAGED_REASON;
    const field = damaged ? "Damaged_Quantity__c" : "Misprint_Quantity__c";
    const v = apiVersion(env);

    for (let attempt = 0; attempt < 3; attempt++) {
      const order = await loadOneOrder(env, orderId);
      const anySizes = order.lines.some((l) => l.sizes.length);
      const placed = [];
      for (const it of items) {
        const line = findLine(order, it.lineIdx, it.garment);
        const pool = line ? [line] : order.lines;
        const onOrder = pool.some((l) => l.sizes.some((x) => x.size === it.size));
        const isExtra = !onOrder && pool.some((l) => (l.extras || []).some((e) => e.size === it.size));
        if (remove && !onOrder) {
          return json({ error: "bad_size", message: `There's no ${it.size} line${line ? " on " + garmentName(line) : ""} to remove from. Refresh and try again.` }, 400);
        }
        if (anySizes && !onOrder && !isExtra) {
          return json({ error: "bad_size", message: `This order has no size ${it.size}${line ? " on " + garmentName(line) : ""}. Pick a size from the list.` }, 400);
        }
        // The Salesforce line for this size (the first, if the order lists the size more than once).
        const cell = line && line.sizes.find((x) => x.size === it.size);
        if (remove) {
          // Take it off the order line(s) of that size; never more than is logged there.
          const logged = cell ? cell.items.reduce((a, x) => a + (damaged ? x.dmg : x.mis), 0) : 0;
          if (it.qty > logged) {
            return json({ error: "too_many", message: `Only ${logged} ${it.size} ${damaged ? "damaged" : "misprinted"} ${logged === 1 ? "is" : "are"} logged on ${garmentName(line || {})}, so ${it.qty} can't be removed. Nothing was saved.` }, 422);
          }
          placed.push({ ...it, garment: line ? garmentName(line) : it.garment, isExtra: false, cell });
          continue;
        }
        placed.push({ ...it, garment: line ? garmentName(line) : it.garment, isExtra, item: cell && cell.items && cell.items[0] });
      }
      const newTotal = order.misprintTotal + (remove ? -qtyAll : qtyAll);
      if (newTotal < 0) {
        return json({ error: "too_many", message: `The order's misprint total is ${order.misprintTotal}, so ${qtyAll} can't be removed. Nothing was saved.` }, 422);
      }
      if (newTotal > TOTAL_MAX) {
        return json({ error: "too_many", message: "This order already has a very high misprint count. Tell a manager." }, 422);
      }
      // 11-19: notes full no longer blocks the save. The COUNT (order total + the size line, which the
      // Production Error / reprint screen reads) is always saved; only the note line is left out.
      const knownSizes = order.lines.flatMap((l) => [...l.sizes.map((x) => x.size), ...(l.extras || []).map((x) => x.size)]);
      const details = buildDetailsMany(order.misprintDetails, placed.map((p) => ({ size: p.size, qty: remove ? -p.qty : p.qty })), knownSizes, await detailsMax(env));
      const notesFull = !details;
      // A removal that doesn't change the notes (the size wasn't in the tally) leaves them alone.
      const detailsSame = details !== null && details === String(order.misprintDetails || "");

      const subs = [{
        method: "PATCH", url: `/services/data/${v}/sobjects/Order/${order.id}`, referenceId: "order",
        httpHeaders: { "If-Unmodified-Since": HTTP_DATE(order.lastModified) },
        body: notesFull || (remove && detailsSame) ? { TotalQtyMisprints__c: newTotal } : { TotalQtyMisprints__c: newTotal, Misprint_Details__c: details },
      }];
      // One update per Salesforce order line, with every size that lands on it added up.
      const byItem = new Map();
      const addTo = (item, q) => byItem.set(item.id, { item, qty: (byItem.has(item.id) ? byItem.get(item.id).qty : 0) + q });
      for (const p of placed) {
        if (!remove) { if (p.item) addTo(p.item, p.qty); continue; }
        // Removal: from the size's line(s) in order, each down to 0 at most.
        let left = p.qty;
        for (const item of p.cell.items) {
          const have = (damaged ? item.dmg : item.mis) + (byItem.has(item.id) ? byItem.get(item.id).qty : 0);
          const take = Math.min(left, have);
          if (take > 0) { addTo(item, -take); left -= take; }
          if (!left) break;
        }
      }
      let n = 0;
      for (const { item, qty } of byItem.values()) {
        const sub = { method: "PATCH", url: `/services/data/${v}/sobjects/OrderItem/${item.id}`, referenceId: "line" + n++,
          body: { [field]: (damaged ? item.dmg : item.mis) + qty } };
        if (item.lm) sub.httpHeaders = { "If-Unmodified-Since": HTTP_DATE(item.lm) };
        subs.push(sub);
      }

      const resp = await sfFetch(env, `/services/data/${v}/composite`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allOrNone: true, compositeRequest: subs }),
      });
      const data = await resp.json().catch(() => null);
      const parts = data && Array.isArray(data.compositeResponse) ? data.compositeResponse : null;
      if (resp.status === 200 && parts && parts.length === subs.length && parts.every((p) => p.httpStatusCode >= 200 && p.httpStatusCode < 300)) {
        const at = new Date().toISOString();
        const saved = placed.map((p) => ({ qty: p.qty, size: p.size, garment: p.garment,
          // where the count went on the order's lines (null = notes only, e.g. an extra size)
          stored: p.item || p.cell ? { field: damaged ? "damaged" : "misprinted", size: p.size } : null, extra: p.isExtra }));
        const result = {
          ok: true,
          // misprint: the first size, as before (older tablets read this); items: every size saved (12-09)
          misprint: { ...saved[0], reason, note, by: who, at },
          items: saved, reason: remove ? "" : reason, note, qty: qtyAll,
          removed: remove, kind: damaged ? "damaged" : "misprinted",
          orderId: order.id,
          misprintTotal: newTotal,
          notesFull,
        };
        await rememberResult(env, requestId, result);
        return json(result, 200);
      }
      if (parts && parts.some((p) => p.httpStatusCode === 412)) continue; // someone changed it a moment ago: read again, add on top
      const firstErr = parts && parts.map((p) => Array.isArray(p.body) ? p.body[0] : null)
        .find((e) => e && e.message && !/PROCESSING_HALTED|ALL_OR_NONE_OPERATION_ROLLED_BACK/.test(e.errorCode || ""));
      const why = (firstErr && String(firstErr.message).replace(/\s+/g, " ").trim().slice(0, 300)) || sfMessage(data) || "";
      console.error("misprint save failed", resp.status, firstErr && firstErr.errorCode, why);
      throw new SfError("save_failed", resp.status >= 500 ? 502 : 422,
        (remove ? "Salesforce did not remove the misprints" : "Salesforce did not save the misprint") + (why ? `: "${why}"` : ".") + " Nothing was saved.");
    }
    throw new SfError("busy", 409, "This order kept changing while saving, so nothing was saved. Try again.");
    });
  } catch (err) {
    return errorResponse(err);
  }
}
