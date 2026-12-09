# End-to-end infrastructure — vendor side and hotel side

## A. Vendor (server) side — monthly running stack

| Layer | Setup | Monthly cost (INR) |
|---|---|---|
| Compute | 1× 4 vCPU VPS (Hetzner/DO) or AWS t3.large, Docker Compose (app + Postgres + Caddy) | 3,000–6,000 |
| Database | PostgreSQL 16, nightly pg_dump to object storage (S3/B2), 30-day retention | included |
| TLS/HTTPS | Caddy (auto Let's Encrypt) in front of the Node server | free |
| Domain + DNS | Cloudflare (proxy + free WAF tier) | ~1,000 |
| SMS (MSG91/Kaleyra, DLT route) | only on a customer's **first** verification — ~₹0.20/OTP | ~1,000/mo at 5k new customers |
| Payments | Razorpay (no fixed fee; ~2% MDR absorbed by hotel or passed through) | 0 fixed |
| Monitoring | UptimeRobot free + docker logs + Postgres snapshots | 0 |
| Backups & restore drills | Weekly restore test into a scratch container | 0 |

**Target server monthly bill: ₹5,000–8,000** for up to ~150 hotels.
Scale path: add Redis for rate limiting, move Postgres to managed RDS, split
the WebSocket gateway — only when >300 hotels or >100 orders/sec.

Production hardening checklist (before launch):
1. JWT_SECRET = 64 random bytes; JWT_TTL_SECONDS = 900.
2. Remove `POST /auth/dev/seed`.
3. Caddy/Cloudflare enforce HTTPS only; `usesCleartextTraffic=false` already
   set in the app manifest.
4. Postgres listens only on the Docker network (never exposed publicly).
5. Razorpay webhook secret set; webhook URL `POST /payments/webhook/razorpay`.
6. Nightly pg_dump + weekly restore drill.
7. Uptime alert to the founder's phone.

## B. Hotel side (client premises)

Per hotel, one-time setup (~90 minutes by the field sales executive):
1. **Wi-Fi check** — app works on hotel guest Wi-Fi and 4G; no fixed IP needed.
2. **2 staff devices** — waiter phone (Android 7+) signed in via hotel code +
   staff PIN; optional manager tablet.
3. **QR codes per table/room** — printed sticker encoding
   `https://join.hoteldomain.in/o/<order-or-table-token>`; opens the customer
   flow with the order pre-filled.
4. **Menu digitization** — owner/manager enters items via the app (PUT /menu)
   with price (paise), GST rate (bp) and HSN; ~30–60 min for 100 items.
5. **Staff training** — 20 minutes: start order, add items, raise bill.
6. **Printer (optional)** — Bluetooth thermal printer for the BILLED invoice,
   or share the digital invoice instead.

Hotel-side monthly requirement: nothing beyond existing phones + Wi-Fi.
No server, no kiosk hardware, no fixed IP.

## C. Data flow recap

```
Staff app ──HTTPS──▶ Node API ──▶ PostgreSQL (orders, order_items, payments, audit_log)
                        │
                        └─WebSocket room per order ──▶ Customer app (live bill)
Razorpay ──signed webhook──▶ Node API ──▶ payments + orders PAID ──▶ push to both apps
