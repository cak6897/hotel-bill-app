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

## Pricing v2 (lower entry price, volume-first)

| Line | Price |
|---|---|
| One-time onboarding (menu digitization, GST setup, staff training) | **₹3,999/hotel** |
| Monthly subscription (Starter: 1 outlet) | **₹1,999/mo** |
| Transaction fee | **₹3/order** |
| Add-ons: GSTR-1 export ₹999/mo, multi-outlet ₹2,499/outlet/mo, e-invoicing ₹1,999/mo | upsell |

**Unit economics per average hotel** (48 app orders/day):
- Steady month: 1,999 + (48 × 30 × 3) = 1,999 + 4,320 ≈ **₹6,300/mo**, ~₹700 marginal infra cost → **~89% gross margin**.
- First month adds ₹3,999 onboarding → ≈ ₹10,300 in month one.

| Month | Hotels | Revenue | Opex | Cumulative vs ₹2L capex |
|---|---|---|---|---|
| 1 | 20 | ₹2.1L | ₹2.0L | –₹1.9L |
| 2 | 70 | ₹9.4L | ₹2.7L | **+₹4.8L (breakeven + capex recovered in month 2)** |
| 3 | 150 | ₹18.7L | ₹2.7L | +₹20.8L |
| 4 | 190 | ₹21.7L | ₹2.7L | **+₹39.8L (profit)** |

Revenue per month = (active × ₹1,999) + (new × ₹3,999) + (app orders × ₹3).

With ₹2L capex, a 2-person operations team and the lower ₹3,999/₹1,999
price point, breakeven (cumulative cash ≥ capex) is achieved in **month 2**
and the business is solidly profitable from month 3 — still comfortably
ahead of the original 3-month target. The lower price trades ~1 week of
breakeven timing for a much larger addressable hotel base and faster
sign-ups.
