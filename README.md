# gr8Appetite — live-billing app for hotels (India)

© gr8Holdings India Private Limited, 2027. All rights reserved.

Three-profile Android app (staff, customer, kitchen chef) + centralised server.
Staff feed menu prices and GST rates and raise bills; customers watch their bill
update in real time and pay via the hotel's UPI QR, cash, or Razorpay. Built for
a single-city rollout.

```
hotel-bill-app/
├── server/        Node.js + PostgreSQL + WebSocket central server
├── android/       Kotlin + Jetpack Compose app (staff + customer + chef profiles)
└── docs/          infrastructure, rollout, costs
```

## Quick start (server)

```bash
cd server
cp .env.example .env        # fill JWT_SECRET + Razorpay test keys
docker compose up --build -d
docker compose exec server node src/migrate.js
# seed a demo hotel (remove before production):
#   POST /auth/dev/seed  { }   -> returns hotelCode, staffId, demoPin
```

## Android

Open `android/` in Android Studio, set `API_BASE_URL` in
`app/build.gradle.kts`, and run on any device with Android 7.0+ (minSdk 24).

## Key invariants

- All money in paise (integers). GST rates in basis points (500 = 5%).
- The **server** computes every total; clients only render.
- Every bill mutation requires an `Idempotency-Key` header; retries are safe.
- Customer OTP is sent only when the stored token is missing or expired: the
  app silently refreshes a still-valid token on every app open (customer JWT
  TTL default 30 days via `CUSTOMER_JWT_TTL_SECONDS`, sliding). No recurring
  SMS cost for active customers.
- Every action lands in `audit_log`; every payment in `payments`.

## v2 additions

- **Kitchen chef profile** (role `chef`): clubbed per-item quantities across
  all live orders (`GET /kitchen`), auto-refreshing every 5s. Read-only.
- **Item lifecycle** `ORDERED → SERVED → COMPLETED` set by manager/waiter
  (`POST /orders/:id/items/:itemId/status`), visible live in all three
  profiles via the order WebSocket event.
- **Default payment = hotel's own UPI QR**: `GET /payments/:orderId/upi`
  returns the hotel's `upi://pay` intent; customer opens any UPI app; staff
  confirms receipt (`POST /payments/:orderId/pay-direct`). Set the hotel's VPA in
  `hotels.upi_id`. **Razorpay remains available** as the alternate gateway
  path; a captured Razorpay webhook marks the order PAID automatically
  (and completes kitchen items) through the same `markOrderPaid` writer.
- Migrations in `schema.sql` are idempotent — run `node src/migrate.js` again.

## v2.1 — menu categories

Menu items are bifurcated into four fixed categories: **Beverages,
Breakfast, Lunch, Dinner** (DB CHECK constraint + API validation). The staff
app groups the menu under these headings; `GET /menu` already orders by
category. Existing rows with other categories are migrated to `Lunch`.

## v2.2 — payments & reports

- **Cash payment**: staff (owner/manager/cashier) can confirm a bill as paid
  by **cash at the counter** (`POST /payments/:orderId/pay-direct` with
  `provider: "cash"`) alongside the hotel's own UPI QR (`provider: "upi"`).
  Customer app shows the cash-at-counter option too. Razorpay remains the
  alternate gateway; all three channels flow through the same payment trail
  and revenue reports.
- **Revenue reports** for owner/manager (`GET /reports/revenue`): today /
  this month / this year totals plus daily (7-day), monthly (6-month) and
  annual breakdowns over PAID payments across every channel. Staff app has
  a Reports toggle for owner/manager.

## CSV revenue exports

- Daily, monthly and yearly reports are generated automatically by the server
  and backed up under `REPORT_BACKUP_DIR` (Docker volume:
  `report_backups`).
- Manager and owner profiles receive and store the latest CSV reports in the
  Android Downloads directory. Daily, monthly and yearly Downloads buttons
  are also available in the Reports panel.

## v2.4 — gr8Appetite rename

App renamed from goodFood to **gr8Appetite** (`applicationId
com.gr8holdings.gr8appetite`). The welcome/splash wordmark is now
"gr8" (cream) + "Appetite" (amber) over the same steaming-bowl brand
mark, and the copyright reads **© gr8Holdings India Private Limited,
2027**.

## v2.3 — goodFood rebrand

- App renamed to **goodFood** (`applicationId com.rightventures.goodfood`,
  namespace unchanged at `com.hotelbill.app`). Launcher icons and the new
  welcome/splash screen carry the custom goodFood mark: a steaming bowl on a
  green gradient disc, drawn as a vector-style Compose `Canvas` so it stays
  crisp at every size.
- Welcome screen shows the goodFood wordmark ("good" cream / "Food" amber),
  the tagline *"Live bills. Happy plates."* and the copyright
  **© RightVentures India Pvt Ltd, 2027**. Returning sessions land straight
  in their role (customer / staff / chef) after the splash.
