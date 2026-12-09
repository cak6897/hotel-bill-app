# Next steps for commercial rollout

## Week 1 — hardening & credentials
- [ ] Register domain; set up Cloudflare + Caddy TLS on the server.
- [ ] Razorpay live account (KYC); webhook configured and signature-tested.
- [ ] MSG91 DLT-registered SMS template for the one-time OTP.
- [ ] Remove dev/seed route; rotate all secrets; enable nightly pg_dump.
- [ ] Play Console developer account; internal testing track.

## Week 2 — pilot (5 hotels, free)
- [ ] Onboard 5 friendly hotels: menu entry, staff PINs, table QRs printed.
- [ ] Instrument: order latency, WS reconnect rate, payment success rate.
- [ ] Fix top 3 friction points found in live service.

## Weeks 3–4 — soft launch
- [ ] Release app on Play (production, staged 20%).
- [ ] Sign first 10 paid hotels: ₹3,999 onboarding + ₹2/order (no subscription).
- [ ] Hire 1 field sales executive who also runs hotel onboarding (menus + training on the same visit).
- [ ] Weekly restore drill + OWASP top-10 scan on the API.

## Months 2–3 — scale to 150 hotels
- [ ] Hotel/restaurant association partnership for bulk sign-ups.
- [ ] Add GSTR-1 export per hotel (add-on ₹999/mo).
- [ ] Add Redis rate limiting; move Postgres to RDS if >80 hotels.
- [ ] Target: 150 hotels live by end of month 3 → breakeven (docs/COSTS.md).

## Month 4+
- [ ] Razorpay Checkout SDK integration in the app's Pay button
      (backend endpoint already exists: POST /payments/{orderId}/create).
- [ ] Bluetooth thermal printer module for the staff app.
- [ ] City #2 replication: same stack, new hotel cohort.
