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

## OPEX — monthly: ≈ ₹4,10,000

| Item | ₹/mo |
|---|---|
| Server (box + TLS + Cloudflare + backups) | 7,000 |
| SMS (first-time OTP only, ~5k new customers/mo) | 1,000 |
| Razorpay MDR (~2%, passed to hotel or absorbed) | variable |
| Onboarding execs ×2 | 1,40,000 |
| Support + field sales ×2 | 2,00,000 |
| Accounting + misc | 60,000 |
| **Total (fixed)** | **≈ ₹4,08,000** |

## Breakeven math (same engine, much lower bar)

Per hotel: ₹10,000 onboarding + ₹4,999/mo + ₹3/order (~₹4,300/mo at 48
app orders/day) → ~₹9,300/mo steady, ₹19,300 in month one.

| Month | Hotels | Revenue | Opex | Cumulative vs ₹2L capex |
|---|---|---|---|---|
| 1 | 20 | ₹3.9L | ₹2.5L | –₹0.6L |
| 2 | 70 | ₹10.5L | ₹4.1L | **+₹3.8L (breakeven mid-month 2)** |
| 3 | 150 | ₹18.8L | ₹4.1L | +₹18.5L |
| 4 | 190 | ₹19.0L | ₹4.1L | **+₹33L (profit, all capex recovered)** |

With ₹2L capex and 20 pilot hotels live in month 1, all capex is recovered
during month 2 and the business is solidly profitable from month 3 — beating
the original 3-month breakeven target with a large margin of safety.
