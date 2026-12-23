# The Catch — Culture Apparel

(Renamed from "Dryer Catch" on 10-29. Logos and icons live in `brand/`; the home-screen manifest is `manifest.webmanifest`.)

A tablet app for the catchers at the end of the screen-print dryers. It is a separate
project from the production dashboard: its own GitHub repository, its own Cloudflare
Pages project, its own Salesforce connection and its own PIN list.

## What it does

- Lists **screen-print orders that are In Production**, using the same rules as
  Production's **Print Shop** Order list view (In Production column):
  - Production Status (`Order_Substatus__c`) = In Production. The stored value is `Production`.
  - Printer (`Printer__r.Name`) = "Culture Apparel" or "Culture Apparel Press 2".
  - Print Date (`Print_Date__c`) later than 10 days ago.
- **Log Boxes:** one `Order_Packaging__c` record per box, counted **by size**. The catcher
  taps a size and types its count, for any garment on the order; one box can hold several garments.
  - **Garment Type** (`Name`, relabelled 10-15): the shop word plus the box number, e.g. "Tees 2".
  - **Packaging Type** (`Packaging_Type__c`): the box used. Unchanged.
  - **Packaging Quantity** (`Packaging_Quantity__c`): the box's total, added up by the app from the
    size counts so the two can't disagree. It stays a number, so reports, the dashboard and the
    Enter Packaging flow keep working.
  - **Quantity + Size Counted** (`Quantity_Size_Counted__c`, Text 255, added 10-15): the breakdown, e.g.
    `S 8 · M 15 · L 17 · XL 10 = 50`, or for an order with several garments
    `Blue Spruce Comfort Colors 1717: S 8 · M 15 | Ivory Comfort Colors 3023CL: L 4 = 27`.
    Boxes logged before 10-15 (and by the flow or the dashboard) leave it blank and show just their total.
  - Sizes come from the order's own lines (`OrderItem.Size__c` is free text, so there's no fixed size list).
  - Box count = number of records.
- **Add More / extras (10-26):** the garment supplier sometimes sends extras that get printed and boxed
  for the customer. Every box form has a **+ ADD MORE** tile (one per garment on the order). It opens a
  size picker (YXS … 5XL, OSFA, or type another size up to 10 characters, e.g. 6XL); the picked size gets
  its own dashed EXTRA tile, counted on the number pad like any size. Extras of a size that IS on the
  order aren't added this way -- they're just counted in that size, past what's left.
  - Saved in the same box record: `Quantity_Size_Counted__c` marks them, e.g. `M 20 · 2XL 3 (extra) = 23`,
    and `Packaging_Quantity__c` includes them (they're really in the box). No new Salesforce field.
  - The app keeps extras apart from the order's own count: card "20 of 56 boxed + 3 extra", the order's
    size panel shows an EXTRA tile (+3), and FINISH CATCHING compares only the order's garments to its total.
  - Once an extra size has been boxed on an order, its tile shows on that order's later box forms, Duplicate
    copies it, Edit Box can change it, and Report Misprint offers it as a size.
  - The server accepts a size that isn't on the order ONLY when it's marked extra, and only as a short
    size name on one of the order's own garments.
- **Save Box & New:** saves the box exactly like SAVE BOX; once Salesforce confirms, a fresh blank
  box form opens for the next box. If the save fails, everything typed stays on screen.
- **Duplicate Box:** every saved box has a DUPLICATE BOX button. It asks "How many duplicates would you
  like to create?" (whole number 1-100) and makes that many NEW records copying the box's Packaging Type,
  Packaging Quantity and Quantity + Size Counted. Each copy gets its own record ID and the next Garment
  Type number (Tees 3 -> Tees 4, Tees 5 ...). The original is never changed. All copies go to Salesforce
  in one all-or-nothing request (`/composite/sobjects`, allOrNone), so it's every copy or none.
  A timeout is shown as "not sure" and can't be re-run straight away.
  The box fields are defined once in `_boxes.js` and used by every way of creating a box.
- **Past Orders** (tab next to In Production): screen-print orders with boxes logged in the last
  30 days, newest first, read fresh from Salesforce. Each box shows Garment Type, Packaging Type,
  Quantity + Size Counted, who saved it and when.
- **7-day review window:** a box can be edited or deleted until exactly 7 days after Salesforce created it
  (`Order_Packaging__c.CreatedDate`). After that it's read-only and marked LOCKED. The server re-reads the
  box and checks the deadline on its own clock on every Edit and Delete, so a wrong tablet clock or a
  hidden button can't get round it.
- **Edit Box:** changes the same record (PATCH; same ID and CreatedDate): Garment Type word (the box
  number stays), Packaging Type and size counts; the total is re-added from the sizes. It's sent "only if
  nobody changed this box since it was read", so two edits can't silently overwrite each other.
- **Delete Box:** asks first, then deletes that one record (REST DELETE, the same way the dashboard's undo
  does; it goes to Salesforce's Recycle Bin). Checked 10-15: nothing in Salesforce looks up to Order
  Packaging, and it has no flows, triggers, validation rules or Rollup Helper rollups. If the order was
  already finished, its Packaging Count is set to the new number of boxes.
- **Sign-in (no timed sign-out, changed 10-16):** a catcher stays signed in until they tap their name
  to log out, or the app is refreshed -- every page load signs out and shows the PIN pad. The cookie
  is a browser-session cookie; the signed cookie keeps a 7-day safety limit on the server's clock so a
  copied cookie can't work forever. Signing out also cancels the sign-in on the server (KV
  `revoked:<id>`). If the server ever refuses a sign-in, unsaved entries are kept only for the SAME
  catcher and reopen when they sign in again; the next catcher never gets them.
- **No pull-down refresh (10-19):** `overscroll-behavior: none` on the page, so swiping down from the
  top of the tablet doesn't reload the app (a reload signs the catcher out).
- **Fulfillment (10-21):** while an order has no boxes, a FULFILLMENT button sits next to FINISH
  CATCHING. After a confirm step it writes `Packaging_Count__c = 0` (nothing else). The app shows a
  count of 0 with no boxes as "Fulfillment order. No boxes." on the card and the order. Like any
  finished order, it leaves the board once it's out of In Production. The server refuses it if the
  order has any boxes, so a real count is never replaced by 0.
- **Search (10-19):** a box above each list (In Production and Past Orders) filters the cards by order
  number or customer as you type (every word must match; "1234" also finds "SO-1234"). The list's own
  30-second refresh waits while someone is typing, so the keyboard doesn't close. Cleared when switching
  lists or signing out.
- **Progress on each order card (10-19):** "180 of 300 boxed · 4 boxes" plus a bar: grey while
  boxing, green when the boxes hold exactly the order's total, amber if they hold more.
- **Screen stays on (10-19):** while a catcher is signed in the app asks the browser for a screen wake
  lock, so the tablet doesn't dim or lock between orders. It's released on sign-out and asked for
  again when the app comes back to the front. Browsers without wake lock behave as before.
- **Counted By** (`Order_Packaging__c.CountedBy__c`, Text 80): the signed-in catcher, written on every
  new box and duplicate; an edit keeps the original counter. Salesforce's Created By always says
  "Catcher App" (one app login), so this is the field that says who counted. Older boxes fall back to
  Created By.
- **No jumping while counting:** the box form is updated in place (only the changed numbers and
  buttons), not rebuilt, so the form stays where it is while sizes are entered. The number pad stays
  pinned in view next to the lower sizes.
- **Stays on the board until counted:** once an order has been on the board, it stays
  there even if the print crew moves it to Post-Production early. It's marked
  "MOVED ON · FINISH COUNT" and listed first, until a catcher taps **FINISH CATCHING**.
  That writes the number of boxes to `Order.Packaging_Count__c` and the order leaves the
  board. (The board remembers which orders it has shown in KV, key `board:seen`, for 14 days.)
- **Report Misprint (changed 10-27):** one all-or-nothing Salesforce request (`/composite`, allOrNone):
  - on the Order, adds to `TotalQtyMisprints__c` and adds the qty to that size in `Misprint_Details__c`,
    which is just a size tally: `M - 7, L - 12` (11-19; no reason, garment, name or date);
  - on the matching **size line** of that garment (OrderItem), adds the count to `Misprint_Quantity__c`,
    or to `Damaged_Quantity__c` when the reason is "Hole / damaged".
  The **Production Error** button runs the flow "SCREEN Order Reprint Process2", whose first screen is a
  table of the order's lines with "# Misprinted" and "# Damaged" columns -- exactly these fields -- so the
  press operator starts from the catcher's counts. An extra size (Add More) has no line: notes only.
  Order lines can't be changed once Salesforce activates the order (around Sent Tracking); then nothing
  is saved and Salesforce's reason is shown. The order panel shows "N BAD" under each size.
  Changing Misprint Details runs the "Printshop Misprint Process" flow, which notifies the print shop.
- Tap the mockup to open it full screen: pinch, double-tap or +/– to zoom, drag to move.
- – / + in the header makes the whole screen smaller or bigger (85%–175%). At larger
  sizes the screen switches to one column.

## Refresh and loading rules (copied from The Forge, 10-29)

Taken one for one from *The Forge Refresh and Loading Rules Handoff* (2026-10-29).

- **Each list holds one connection state** (In Production and Past Orders separately), and that state alone
  decides what it shows, whether it refreshes and whether it may save:

  | State | When | On screen | Auto-refresh | Can save |
  |---|---|---|---|---|
  | `loading` | first load still on its way | "Loading orders…", no counts | no | no |
  | `live` | the last load worked | the real list; header "Live · Salesforce" (green) | every tick | yes |
  | `stale` | a refresh failed twice, but real rows were on screen | the last good rows + "OFFLINE · N M OLD" banner; header "Offline · N m old" | every tick | no |
  | `error` | the load failed and nothing good is on screen | nothing but the reason (Salesforce's own sentence) | every 5th tick | no |

  The Forge's `demo` state isn't used: The Catch has no sample data.
- **Timers:** In Production every 15 s, Past Orders every 30 s. A tick is skipped silently while any form,
  dialog or the mockup viewer is open, or a save is on its way, and while the tablet's screen is off / the app is
  in the background (coming back refreshes straight away).
- **One missed refresh is forgiven:** the first failed refresh of a live list changes nothing; the second shows
  Offline. A good load goes straight back to live. Exceptions shown at once, with **no Try Again button**
  (retrying can't fix them): `sf_auth_failed` (Salesforce refused the sign-in) and `org_not_configured`
  (the secrets, or a field the screen reads, are missing).
- **Saves only from a live list.** Otherwise: "NOT SAVED" and why, nothing is sent, the form keeps what was typed,
  and the list is asked again at once; when Salesforce answers, the toast says so and the catcher taps save again.
- **Big centre loader** (The Catch mark, "LOADING", dark blurred backdrop): only for signing in and a list's
  first load (Past Orders the first time it's opened, Try Again on an error). Paints after 320 ms, hides when the
  data lands, and after 15 s at most.
- **Small corner icon** (spinning red ring + "LOADING", 8 px under the header's right corner): every request,
  at once, for at least 500 ms. A request older than 15 s turns it amber: "STILL CONNECTING…". It never takes a tap.
  Neither indicator prints.
- **Scroll is kept** when a refresh redraws the screen (the card list, and the order panel while it's the same order).
- **Server:** a sign-in or download still in progress is never shared between requests (only a finished token,
  describe or cached picture is). Salesforce reads give up after 30 s; signing in to Salesforce after 8 s, with
  one quick retry. Error codes: 409 `org_not_configured`, 502 `sf_auth_failed`, 502 `query_failed` (with
  Salesforce's own sentence), 504 `sf_unreachable`.

## Seasonal / holiday look (same as the production dashboard)

`seasonal.js` and the photos in `seasons/` are copied **unchanged** from the production
dashboard (`culture-apparel-production-main`). Both apps therefore always show the same theme:

- the season (Spring, Summer, Fall, Winter);
- or, during a holiday's Sunday–Saturday week, that holiday (New Year's, Valentine's,
  St. Patrick's, Easter, 4th of July, Halloween, Thanksgiving, Christmas).

When the dashboard's photos or `seasonal.js` change, copy them here again.

**Where the theme shows:**
- the photo strip behind "QUALITY MERCH. REAL IMPACT." in the header;
- the order list's title banner, with the season chip and the **Effects on/off** switch
  (saved per tablet);
- the PIN screen backdrop;
- a light falling animation (leaves, snow, bats…) that never blocks a tap and sits under
  the header and every form.

**Previewing a theme:** add `?theme=halloween` (or `christmas`, `july4`, `winter`…) to the URL.

**If anything fails, the app looks as before.** Nothing appears until the photo has
loaded. The animation is off for tablets set to reduce motion.

## Safety rules built in

- Nothing shows as saved until Salesforce confirms it.
- Every save carries a one-time ID, so a double tap or a retry can't create two boxes.
- A save that times out is shown as **"not sure it saved"**, and the order is reloaded.
  It is never shown as saved, and never as failed.
- A misprint is written "only if nobody changed the order (and its size line) since they were read".
  If someone did, the app re-reads and adds on top, so two catchers can't overwrite each other.
- Every save first re-checks that the order is still In Production for screen print.
- Salesforce's own error message (for example a validation rule) is shown to the catcher.
- A failed Salesforce read is shown as an error, never as an empty list (see Refresh and loading rules).
- The browser never sees Salesforce credentials or stored file links. Mockups are the
  JPG/PNG pictures in the Order's **Files** list (newest first; the big view flips
  between them). If an order has none, `Order.Artwork_URL__c` is used instead. Both are fetched by the server, and only for orders the app is
  allowed to show. The server checks what a file really is from its first bytes and
  only passes on JPG/PNG/GIF/WebP pictures and PDFs. Adobe Illustrator (.ai) files
  saved "PDF Compatible" (Illustrator's default) are PDFs inside, so they count as PDFs.
  The tablet draws a PDF's first page into a picture with pdf.js (`vendor/`, Mozilla,
  Apache 2.0 licence, served from this site). An .ai/.eps saved *without* a PDF copy
  can't be shown, and the card says so.

## Files

```
index.html, app.css, app.js     the tablet screen (no build step)
seasonal.js, seasons/           seasonal / holiday theme, copied from the production dashboard
vendor/                         pdf.js, which draws PDF / Illustrator mockups
_headers                        security headers
functions/api/                  the server (Cloudflare Pages Functions)
  _sf.js                        Salesforce connection (one org, client credentials)
  _session.js                   PIN sign-in, signed cookie, duplicate-save guard
  _orders.js                    which orders are shown, how one is read
  _mockup.js                    mockup lookup and fetch
  _sizes.js                     Quantity + Size Counted: writing and reading the size breakdown
  login.js logout.js me.js      sign-in
  orders.js                     GET  the order list
  box-types.js                  GET  active Packaging Type values
  boxes.js                      POST log one box
  misprints.js                  POST record a misprint
  duplicate-box.js              POST Duplicate Box (1-100 copies, all or nothing)
  _boxes.js                     the one definition of a box record's fields + box numbering
  past-orders.js                GET  Past Orders (last 30 days)
  box-edit.js                   POST Edit Box (7-day window)
  box-delete.js                 POST Delete Box (7-day window)
  finish.js                     POST finish catching (box count -> Packaging_Count__c)
  mockup.js                     GET  one order's mockup picture
  sf-env.js                     GET/POST which Salesforce org (switching: preview site only, 11-12)
tools/test.mjs                  offline tests against a pretend Salesforce
```

## Cloudflare Pages settings

Build command: *(none)*. Build output directory: `/`.

**Secrets** (Settings → Variables and Secrets → type *Secret*):

| Name | Value |
|---|---|
| `SF_LOGIN_URL` | `https://cultureapparel.my.salesforce.com` |
| `SF_CLIENT_ID` | the connected app's Consumer Key |
| `SF_CLIENT_SECRET` | the connected app's Consumer Secret |
| `SESSION_SECRET` | 40+ random characters |
| `CATCHER_PINS` | `{"Maria R.":"4821","Dev T.":"1937"}`: each catcher's name and 4-digit PIN |

**Optional:** `PRINTER_NAMES` (comma list overriding the two
printers), `SF_API_VERSION` (default `v61.0`).

**KV binding** (Settings → Bindings → KV namespace): variable name `CATCHER_KV`. This is
what slows down PIN guessing and stops duplicate saves. Without it the app still works,
but without those two protections.

## Salesforce (Production) setup

1. **Integration user.** A user only this app logs in as, given only the access below.
2. **Connected app** with OAuth "Client Credentials Flow" enabled, run as that user.
   Copy its Consumer Key and Consumer Secret into Cloudflare.
3. **Access the integration user needs:**
   - Order: Read, and Edit on `TotalQtyMisprints__c`, `Misprint_Details__c` and `Packaging_Count__c`.
     Read on `Shipping_Delivery__c` (Delivery Method, for the badge; added 10-27). Until the script is run
     with it, the app leaves the field out (no badge) and retries every 10 minutes.
     Read on the fields the list uses: `GOA_Order_Number__c`, `Order_Substatus__c`,
     `Printer__c`, `Print_Date__c`, `Specifications_for_Printing__c`, `Artwork_URL__c`.
   - Order Product (OrderItem): Read on `Size__c`, `Color__c`, Quantity, and the Product name;
     Edit on `Misprint_Quantity__c` and `Damaged_Quantity__c` (added 10-27; run `tools/catcher-app-access.apex` again).
   - Order Packaging (`Order_Packaging__c`): Read + Create + Edit + Delete, with Edit on Name,
     `Order__c`, `Packaging_Type__c`, `Packaging_Quantity__c` and `Quantity_Size_Counted__c`.
   - Mockups come from `Order.Artwork_URL__c`, a public file link, so no file access is needed.

## Tests

```
node tools/test.mjs
```

The tests run against a pretend Salesforce, with no network. They cover sign-in, the
PIN brake, the order filter, box and misprint saves, duplicate taps, timeouts, two
catchers at once, validation-rule messages, the error codes, and the Salesforce
sign-in retry (no shared sign-in in progress).

## Delivery Method badge (10-27)
Every order card and the order header show the order's **Delivery Method** (`Order.Shipping_Delivery__c`):
PICKUP, FULFILLMENT (Order Fulfillment), SHIPPING, DELIVERY, SPLIT SHIP, or NO DELIVERY METHOD when it's blank.
The label carries the meaning; each method also has its own color.

**Fix (11-11): badges missing in Production since 11-04.** Production has no `Size_Swap_Answer__c`.
Salesforce's "No such column" error also repeats part of the query
(`Shipping_Delivery__c, Size_Changes__c, Size_Swap_Answer__c FROM Order …`). The app used to blame every
optional field named anywhere in that message, so it switched Delivery Method and Size Changes off too,
every 10 minutes. It now blames only the field in `No such column '…'` (`missingFields()` in `_orders.js`).

## Activated orders and FINISH CATCHING (10-30)

Salesforce activates an order when its Status moves to **Sent Tracking**, and then only users with
**Edit Activated Orders** may change it. If the crew ships an order before a catcher taps
FINISH CATCHING, writing `Packaging_Count__c` fails with "You don't have permission to edit or delete
an activated order", and the order used to stay on the board for good.

- **Fix 1 (Salesforce):** run `tools/catcher-edit-activated-orders.apex` once in Production. It turns on
  Edit Activated Orders (and Activate Order, which Salesforce requires with it) in
  `Catcher_App_Access`, so the box count is written as normal. The app never changes Status.
- **Fix 2 (app):** if Salesforce still refuses the count on an activated order that has left In
  Production, FINISH CATCHING lets the order go from the board anyway (KV key `board:released`, 14 days)
  and the tablet says "OFF THE BOARD · COUNT NOT SAVED". The boxes are already in Salesforce. An order
  that is still In Production is never let go this way.

## Help: "Found a bug? Report it here" (11-02)

A **?** button in the header (shown once a catcher is signed in) opens a pop-up, not a tab: one
textbox and **SEND REPORT**. Rebuilt from The Forge's Help page (*Help Page Remake Guide*).

- **Email:** `/api/bug-report` sends it through Salesforce (`emailSimple`) to anthony@cultureapparel.com
  from info@cultureapparel.com (else as the app's own login). Subject `Catch bug report from <name>: <first 8 words>…`,
  body = the report, a blank line, `<name> · <Chicago date and time>`.
- **Needs once:** run `tools/catcher-send-email.apex` in Production (turns on Send Email in
  `Catcher_App_Access`). Until then reports are kept but not emailed, and the pop-up says "It's saved".
- **Backup copy:** every report is also kept for 180 days in KV (`CATCHER_KV`, keys `bugreport:…`), with the
  screen and order the catcher was on, screen size and device. Those extras are not emailed.
  Read them in Cloudflare: Workers & Pages → KV → the app's namespace.
- What's typed is kept if the pop-up is closed (X, Escape, or a tap outside it) until it's sent or the catcher signs out.

## 3D buttons (11-02)

Copied from The Forge (`ca-api.js` "3D buttons", Button Lab "4 px thickness", incl. its Safari fix) into
its own file, `buttons-3d.js`, loaded after `app.js`. Every filled button gets a 4 px lip in its own colour
at half brightness and presses down 4 px when tapped; nothing else about a button changes. Ghost buttons
(transparent), disabled buttons and anything under `data-no3d` stay flat.

The Catch's differences: `morph()` in `app.js` keeps the 3D classes when a form updates in place (no flicker,
no pop-up mid-press); the press animation runs only while a finger is down, so the order list rebuilt every
refresh doesn't animate; a button placed with its own CSS transform (the search ×) stays flat.
To keep one button flat: add `data-no3d` to it or a parent.

## Select + delete several boxes (11-02)

Under **Boxes on this order** (In Production and Past Orders), **SELECT** appears when 2 or more boxes can still
be changed. Each open box becomes a tick box (locked ones can't be ticked); **SELECT ALL** / **CLEAR ALL**,
**CANCEL**, and a bar with **DELETE N BOXES**, then a confirm dialog listing them.

`/api/box-delete-many` re-reads the order and checks every ticked box (still on that order, still inside its
7-day review on the server's clock). If any one fails, nothing is deleted. Then one all-or-nothing Salesforce
call (`composite/sobjects` DELETE, `allOrNone=true`, at most 100) deletes them, into the Recycle Bin. A finished
order's Packaging Count follows, as with a single delete. Changing order or list ends SELECT.

## Box names: Garment Type word (11-02)

A box's Garment Type is a word + its number ("Crewnecks 3"). The word comes from the garment the sizes
were counted on, in this order (`shortFor()` in `app.js`):
1. `STYLE_WORDS`: style numbers we know. Lane Seven LS14001/LS14001YH/LS16001/LS19001/17001 = Hoodies,
   LS14004/LS16004 = Crewnecks, LS15001/LS16005/LST002 = Tees, LS16006 = Joggers. Checked first because
   Salesforce's Product Family says "Sweatshirts" for hoodies and crews alike. Add a style here when needed.
2. A garment word in the product name (hood, crew, beanie, hat, polo, tank, long sleeve, tote...).
3. The product's Family in Salesforce (`Product2.Family`, read by `_orders.js`): T-Shirts → Tees,
   Hoodies, Sweatshirts → Crewnecks, Long Sleeve → Long Sleeves, Hats, Outerwear → Jackets...
4. Otherwise "Tees".
Duplicate Box keeps the source box's word. `tools/rename-lane-seven-boxes.apex` fixed the Lane Seven boxes
saved as "Tees" before this (21495-1, 20847-7, 21582).

## Boxes like this (11-02)

Log Box has a **BOXES LIKE THIS ×1** tile next to the total. Tap it and type a number (1–100) on the keypad;
saving then makes that many identical boxes at once ("SAVE 5 BOXES · 12 EACH · 60 GARMENTS"), numbered on
("Crewnecks 4 to Crewnecks 8"). `/api/boxes` takes `copies` (2–100) and saves them in ONE all-or-nothing
Salesforce request, the same way as Duplicate Box. A warning shows (doesn't block) when N boxes add up to more
than the order has left in a size. Every new box form starts at ×1, also after SAVE & NEW.

## Roomier layout (11-02)

From the "The Catch: Roomier Layout" mockup: wider margins, bigger gaps, and fewer bordered panels (size counts,
the Boxes / Boxed / Misprints numbers and the box rows sit on the background). The header is 84px. The seasonal
photos (header strip, order-list banner, sign-in screen) all stay. All of it is one block at the end of `app.css` ("ROOMIER LAYOUT") plus `--hdr: 86px`, which the order
screen, forms, mockup viewer and toasts use for the header height. Delete that block and set `--hdr` back to 78px
(and `.hdr` height to 76px) to undo.

## Sizes changed (11-04)

Sometimes the supplier sends different sizes than were ordered (ordered M 24 / L 24, got M 12 / L 36) and
the customer says "print what you got". Each garment on an order now has a **SIZES CHANGED?** button:

- Type how many of each size actually arrived and write why (required, 3–200 characters), then SAVE.
- The app writes one line per garment to the order's **Size Changes** field (`Order.Size_Changes__c`,
  Long Text), e.g. `Black Comfort Colors 1717: M 6→3, L 10→13 · Titus, 11/4/2026 · Customer OK'd`.
- From then on "left", totals, warnings and Finish count against what arrived. The order's products,
  prices and invoices are never changed. Changed sizes show the ordered count struck through, the card
  gets a SIZES CHANGED tag, and Log Box shows the change above that garment.
- EDIT reopens it; putting every size back to what was ordered removes the line.
- Lines typed by hand in Salesforce that don't fit the pattern are kept and ignored.

Setup: in Salesforce Setup create the Order field **Size Changes** (Long Text Area, 32,768, API name
`Size_Changes__c`), add it to the Order layout, then run `tools/catcher-size-changes.apex`.
Until the field exists and is readable, the button stays hidden and nothing else is affected.
Code: `functions/api/_sizechanges.js`, `functions/api/size-change.js`.

**Shared with The Forge (11-04).** The Forge's garment station writes the same field: receiving records
what arrived, and the account manager picks the customer's answer in an optional Order picklist
**Size Swap Answer** (`Size_Swap_Answer__c`): *Print what was sent* / *Print what was sent + reorder
missing* / *Print original sizes + reorder missing*. Where that field exists the Catch counts by it
(no answer yet = the order as sold, tagged "WRONG SIZES · WAITING ON ACCOUNT MANAGER"), and a change
saved here sets *Print what was sent* if nobody has answered. Without the field (production today) every
line means *Print what was sent*, as before.

## Preview site: Salesforce org switcher (11-12)

For testing The Catch with The Forge. **The live Catch is not changed**: it always uses Production and
shows no switcher. A second copy of the app, the **preview site**, runs from the `preview` branch on
Cloudflare's *Preview* environment. It can be switched between **Dev2** and **Staging**, like The Forge.
It can never use Production.

**How it works**
- The server picks the org once per request (`orgFor()` in `_sf.js`) and uses it for every read and save
  in that request. Sign-ins, field fallbacks (Delivery Method, Size Changes, Product Family) and the
  board's memory (`board:seen`, `board:released`) are kept per org. Production keeps its old KV keys.
- Switching: tap the amber **PREVIEW · STAGING** chip in the header (signed in), pick the org, type the
  switch PIN, **SWITCH**. The app tries the new org's login first; if it fails nothing changes. Every
  tablet on the preview site follows (one KV value, `sf_env:active`, like The Forge).
- A save from a screen still showing the old org is refused (`409 org_changed`, header `X-Catch-Org`),
  and the tablet reloads from the new org. Nothing is saved to the wrong org.
- The preview shows its org everywhere: the header chip, an amber line under the header, the PIN screen
  ("PREVIEW · STAGING · TEST DATA, NOT THE SHOP FLOOR"), the tab title, and bug-report subjects.
- `GET /api/sf-env` (no sign-in) says which org a site is on; `POST /api/sf-env` switches (preview only).

**Cloudflare setup (once).** Pages project → Settings → *Variables and Secrets*, choose the **Preview**
environment (the live site's **Production** variables stay exactly as they are):

| Name | Value |
|---|---|
| `SF_ENV_SWITCH` | `on` |
| `SF_DEFAULT_ENV` | `staging` |
| `SF_ENV_SWITCH_PIN` | a PIN only you know (4–8 digits) |
| `SF_ENV_STAGING_LOGIN_URL`, `SF_ENV_STAGING_CLIENT_ID`, `SF_ENV_STAGING_CLIENT_SECRET` | the same values as The Forge's |
| `SF_ENV_DEV2_LOGIN_URL`, `SF_ENV_DEV2_CLIENT_ID`, `SF_ENV_DEV2_CLIENT_SECRET` | the same values as The Forge's |
| `SESSION_SECRET` | a new 40+ character random string |
| `CATCHER_PINS` | the PINs for whoever tests (can be the same list) |

Bindings → **Preview** → KV namespace `CATCHER_KV`: bind a **new** namespace (e.g. `catcher-preview`), so
the preview never shares PIN brakes, saved-request ids or board memory with the floor.
Optional: `SF_ENV_STAGING_PRINTER_NAMES` / `SF_ENV_DEV2_PRINTER_NAMES` if a sandbox's presses are named
differently from "Culture Apparel" / "Culture Apparel Press 2".

Then push the `preview` branch. Cloudflare builds it at `https://preview.<catch-project>.pages.dev`.
Settings → Builds → Branch control must allow preview branches (the default: all non-Production branches).

**Logins:** the preview uses The Forge's sandbox connected apps, so it signs in as The Forge's
integration user (wider access than Production's `Catcher_App_Access`). A permission problem that only
Production's tighter login would hit won't show up on the preview.

## The Catch and The Forge's Run Result (11-13)

The Forge no longer has per-run Run Results (its D57, 11-13): its **Run Result** is one record per
ORDER, read live from the order lines, `OrderItem.Misprint_Quantity__c` / `Damaged_Quantity__c` --
exactly what **Report Misprint** here already writes. So the link is those two fields and nothing
else: a misprint logged on the Catch shows on The Forge's Run Result (on every decoration of the
order) the moment it's saved, and an adjustment made in The Forge is what the Catch reads next.
When every decoration is Completed in The Forge, those counts start the reprint flow (account
manager: Credit / Refund / Reprint).

The 11-12 preview link that made `Run_Result__c` records on the order's runs (`_forge.js`, box
counts as Good, misprints per run) is removed: nothing in The Forge reads them any more.

## Everything left on the order (11-13)

Anthony: "the Catch needs a 'fill this box with everything on the order' setting". In Log Box (and Edit Box),
under **Rest of S** / **Next size**, a full-width button **Everything left on the order (N)** puts every size's
"left" into the box in one tap (Edit Box: what's left plus what that box already holds). Sizes with nothing left
go to 0; extras (Add More) aren't touched; "Boxes like this" goes back to ×1. The catcher can still change any
size before saving. Disabled ("Nothing left on the order") when every size is boxed. Tablet only, no server or
Salesforce change.

## Misprint notes full (11-19)

On 20805-2 the floor got "The order's misprint notes are full, so nothing was saved" after four misprints:
`Order.Misprint_Details__c` is **Text Area(255)** in Production, and each line repeated the reason, the full
garment name, who and when. Now (Anthony, 11-19) **Misprint Details is only a size tally**:
`S - 7, M - 2, XL - 2`. Each misprint adds its qty to its size and the tally is rewritten, sizes in size
order, so the field stays short however many misprints an order gets.
- **Old lines are folded in.** Lines written the old way (`2 M Navy Gildan - Stained (Maria 10/27)`) are
  counted into the tally the next time a misprint is saved on that order.
- **Typed text** that isn't a size count is kept in front (`off centered | M - 1`); if there's no room for
  it, the counts win.
- **The count is always saved**: the order total and the size line (`Misprint_Quantity__c` /
  `Damaged_Quantity__c`, which the Production Error / reprint screen reads). If even the tally can't fit,
  Misprint Details is left as it is and the tablet shows an amber "MISPRINT SAVED ... notes full".
- **The field's real size is read from Salesforce** (`detailsMax`, describe of Order, cached 10 minutes).

## Fix (12-02): '"3XL" isn't a size on this order' on orders with more than one garment

An order's lines are usually created in the same second, and the order lines were read sorted by
`CreatedDate` only. Salesforce returns ties in no fixed order, so the server's fresh read of one order at
save time could list the garments in a different order from the board the catcher was looking at. The size
counts carry the garment's position, so a 3XL counted on garment 2 was checked against garment 1
("isn't a size on this order"), or, when both garments had that size, saved under the **wrong garment**
without any error (misprints and Sizes Changed use the same position). On 12-02 every multi-garment order
on the board (8 of them) had tied lines.

Order lines are now read `ORDER BY CreatedDate ASC, Id ASC` (`selectItems()` in `_orders.js`), so every read
lists the garments in the same order. The test's pretend Salesforce now returns tied lines in a different
order on one-order reads unless the query sorts by Id.

## Fix (12-02): PIN screen jumped to the top after every digit

Each PIN key press rebuilt the whole sign-in screen (`innerHTML`). The screen is its own scroll area
(`.pin-wrap`), and a rebuilt one starts at the top, so on a short screen (tablet in landscape, or zoomed
in with +) the keypad scrolled out of view after every tap. The PIN screen is now built once and a key
press only changes the dots and the error line in place (`updatePin()` in `app.js`); a wrong PIN still
shakes the dots.

## Order name on every card and pop-up (12-07)

The order name (`Customer_Order_Name__c`, already read for packing slips) now shows wherever an order is:
- **Cards** (In Production and Past Orders): under the order number, up to two lines, then the customer.
- **Order panels** (board and past order): under the number, with the customer below it.
- **Every order pop-up** (Log / Edit Box, Duplicate Box, Delete Box(es), Report Misprint, Sizes Changed,
  Finish Catching, Fulfillment) and the **mockup viewer**: "Order name · Customer" under the title.

Orders with no order name look as before (customer only). Search also matches the order name.
If Salesforce can't read the field, the app carries on without it (`OPTIONAL_FIELDS` in `_orders.js`).

## Report Misprint: several sizes in one save (12-09, IT request from Isaac)

Catchers had to reopen Report Misprint for every size (about half of orders have misprints in more than one).
Now:
- Each size has its own **− count +**. Switch garments with the chips at the top; counts on the other
  garment stay (a badge shows how many). "THIS SAVE: …" shows everything about to be saved.
- **One reason and note per save.** One tap saves every size in ONE all-or-nothing Salesforce request
  (`POST /api/misprints { items: [{ line, size, qty, garment }], reason, note }`): each size's order line gets
  its count (Misprint or Damaged Quantity, by reason), `TotalQtyMisprints__c` goes up by the sum, Misprint
  Details gets the combined tally, and the print shop is notified once. Several sizes on the same Salesforce
  line are added up into one update; at most 24 sizes per save (Salesforce's 25-part limit).
- If anything is refused (a size not on the order, an activated order, someone else changing it), **nothing**
  is saved and the catcher is told why, as before.
- After a save the sheet **stays open**: counts cleared, garment and reason kept, a green SAVED list at the top.
  Log the next reason or tap **DONE**.
- Missing garments: no new reason (Anthony, 12-09) — use **Other** with a note.

The old one-size request (`{ line, qty, size, garment, reason }`) still works, so a tablet that hasn't
refreshed yet keeps saving.

## Remove misprints logged by mistake (12-10, IT request from Anthony)

Report Misprint has an **ADD MISPRINTS / REMOVE LOGGED** switch (Remove shows once the order has something
logged). In Remove:
1. Pick **MISPRINTED** or **DAMAGED** (that's what the order lines store; the original reason isn't kept).
2. Each size shows how many are logged on that garment; − / + picks how many to take off, never more
   than are logged. Several sizes across garments in one go.
3. **REMOVE N …** shows what will come off and the new order total; **YES, REMOVE N** saves.

One all-or-nothing Salesforce request (`POST /api/misprints { remove: true, kind, items }`): each size's
line goes down (Misprint or Damaged Quantity), `TotalQtyMisprints__c` goes down by the sum, and that size's
number in the Misprint Details tally goes down (dropped at 0). Changing Misprint Details notifies the print
shop — for a removal that's the correction (Anthony, 12-10). If the size wasn't in the tally, the notes are
left as they are. More than is logged, an activated order, or a refused save: nothing is changed and the
catcher is told why. Adding misprints works exactly as before.
## Partial orders: "Printing short" / still to receive, as on the Forge (12-10, IT request from Anthony)

When the Forge's garment receiving leaves an order **Partial**, the Catch now shows it the same way:
- **Cards** (In Production and Past Orders) and **order panels**: an amber **PRINTING SHORT** chip when
  *Print With What We Have* is ticked, or a dashed **PARTIAL** chip when it isn't.
- **Order panel**: "**Still to receive:** <Missing Items note> · printing with what we have", **Missing: M 6 · L 4**
  (from *Print Short Sizes*), who allowed it and when.
- The Forge's rules: shown only while Receiving Status is **Partial** (the status decides; the note is never
  cleared), so it disappears by itself at Counted In / Staged.
- Counts are **not** lowered (Anthony, 12-10): "x of y boxed" stays as ordered; the chip and missing sizes
  tell the catcher why it's short.

Fields (read only, all optional as ONE group — if the app's login can't see one, all six are left out
together and retried in 10 minutes): `Receiving_Status__c`, `Partial_Check_in_Missing_Items__c`,
`Print_With_What_We_Have__c`, `Print_Short_Sizes__c`, `Print_Short_By__c`, `Print_Short_At__c`.
**Run `tools/catcher-app-access.apex` in each org** (it now grants Read on them); until then nothing shows.

## Mockups on Past Orders (12-16)

Past Orders now shows each order's mockup the same way the board does:
- **Cards**: the mockup thumbnail (the box icon when the order has no mockup in Salesforce).
- **Order panel**: the big mockup; tap it for the full-size viewer, with the arrows when there's more than one.

`/api/past-orders` works out `hasMockup` / `mockupCount` with the board's helpers (one Files query plus the
Artwork URL field); the pictures come from `/api/mockup`, which already read orders that left the board
(packing slips, 11-24). Card pictures load **as they scroll into view** (Past Orders can list 60 orders, each
mockup is a Salesforce download, and PDFs are drawn on the tablet one at a time), and past orders' pictures
are kept between board refreshes instead of being freed and downloaded again.

## Edit misprint counts (12-17)

Saved misprint numbers can now be changed. Under **MISPRINT NOTES IN SALESFORCE** on an order there is an **EDIT COUNTS** button (it shows when the notes have size counts, like `S - 1, 2XL - 7`). It opens a sheet with one − / + box per size. Change the numbers and press **SAVE CHANGES**. Setting a size to 0 takes it off the notes.

- Only sizes already in the notes can be changed. To add a new size, use REPORT MISPRINT.
- One all-or-nothing save (`POST /api/misprints` with `set: true, counts: [{size, qty}]`) changes three things together: the notes (`Misprint_Details__c`), the order total (`TotalQtyMisprints__c`), and that size's order lines. A lower number comes off Misprinted first and then Damaged. A higher number goes on Misprinted on the first line with that size.
- The notes change, so the print shop is notified the same way as for a removal.
- Reprints that are already built are not adjusted, as with removals.
- If Salesforce refuses any part (for example, an activated order), nothing is saved and the catcher sees why.

## No "BAD" under the sizes (12-23)

The size boxes on an order no longer show "8 BAD", "10 BAD" and so on under the count. Misprint counts are still in the **MISPRINT NOTES IN SALESFORCE** box (with EDIT COUNTS) and in the MISPRINTS total at the top.
