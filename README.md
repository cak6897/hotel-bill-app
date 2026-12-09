# HotelBill — live-billing app for hotels (India)

Two-profile Android app + centralised server. Staff feed menu prices and GST
rates and raise bills; customers watch their bill update in real time and pay
online. Built for a single-city rollout.

```
hotel-bill-app/
├── server/        Node.js + PostgreSQL + WebSocket central server
├── android/       Kotlin + Jetpack Compose app (staff + customer profiles)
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
- Customer OTP is sent **once**, on first verification; returning customers
  reuse a stored token (zero recurring SMS cost).
- Every action lands in `audit_log`; every payment in `payments`.
