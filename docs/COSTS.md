# Revised cost model (lean, minimal capex)

## CAPEX — one-time: ≈ ₹2,00,000 (down from ₹23L)

| Item | ₹ |
|---|---|
| Founder-built codebase (this repo) — sweat equity, ₹0 cash | 0 |
| Domain (2 yr) + company incorporation + GST registration | 40,000 |
| Play Console + misc accounts | 3,000 |
| Test devices (4 Android phones: API 24/26/30/34) | 70,000 |
| External OWASP/VAPT-lite scan of the API before launch | 50,000 |
| Legal: DPDP consent text, hotel T&Cs (Razorpay/MSG91 DPAs cover most) | 37,000 |
| **Total** | **≈ ₹2,00,000** |

## OPEX — monthly: ≈ ₹2,70,000 (lean team)

| Item | ₹/mo |
|---|---|
| Server (box + TLS + Cloudflare + backups) | 7,000 |
| SMS (first-time OTP only, ~5k new customers/mo) | 1,000 |
| Razorpay MDR (~2%, passed to hotel or absorbed) | variable |
| Field sales executive ×1 (also runs hotel onboarding) | 1,00,000 |
| Support executive ×1 | 1,00,000 |
| Accounting + misc | 60,000 |
| **Total (fixed)** | **≈ ₹2,68,000** |

No separate onboarding team: the field sales executive handles menu
digitization and staff training during the same visit (app-driven
onboarding, ~90 min/hotel), and the support executive covers escalations.

## Breakeven math (same engine, much lower bar)

Per hotel: ₹10,000 onboarding + ₹4,999/mo + ₹3/order (~₹4,300/mo at 48
app orders/day) → ~₹9,300/mo steady, ₹19,300 in month one.

| Month | Hotels | Revenue | Opex | Cumulative vs ₹2L capex |
|---|---|---|---|---|
| 1 | 20 | ₹3.9L | ₹2.0L | –₹0.1L (breakeven within month 1) |
| 2 | 70 | ₹10.5L | ₹2.7L | **+₹7.7L (all capex recovered)** |
| 3 | 150 | ₹18.8L | ₹2.7L | +₹23.8L |
| 4 | 190 | ₹19.0L | ₹2.7L | **+₹40.1L (profit)** |

With ₹2L capex, a 2-person operations team and 20 pilot hotels live in
month 1, breakeven lands inside month 1 and all capex is recovered during
month 2 — comfortably ahead of the original 3-month target.
