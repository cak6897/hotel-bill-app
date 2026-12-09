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

## Pricing v3 (zero subscription — pure pay-per-use)

| Line | Price |
|---|---|
| One-time onboarding (menu digitization, GST setup, staff training) | **₹3,999/hotel** |
| Monthly subscription | **removed** |
| Transaction fee | **₹2/order** (only fee — hotels pay for what they use) |
| Add-ons (optional): GSTR-1 export ₹999/mo, multi-outlet ₹2,499/outlet/mo, e-invoicing ₹1,999/mo | upsell |

**Unit economics per average hotel** (48 app orders/day):
- Steady month: 48 × 30 × 2 = **₹2,880/mo** — no fixed fee, so even a quiet
  hotel pays almost nothing. ~₹700 marginal infra cost → **~76% gross margin**.
- First month adds ₹3,999 onboarding → ≈ ₹6,900 in month one.

| Month | Hotels | Revenue | Opex | Cumulative vs ₹2L capex |
|---|---|---|---|---|
| 1 | 20 | ₹1.4L | ₹2.0L | –₹2.6L |
| 2 | 70 | ₹4.0L | ₹2.7L | –₹1.3L |
| 3 | 150 | ₹7.1L | ₹2.7L | **+₹3.1L (breakeven + all capex recovered in month 3)** |
| 4 | 190 | ₹7.1L | ₹2.7L | **+₹7.5L (profit)** |

Revenue per month = (new hotels × ₹3,999) + (app orders × ₹2). With no
subscription, onboarding fees are the only front-loaded cash; steady-state
revenue is pure usage.

**Breakeven month: 3** — with ₹2L capex and the 2-person lean team, all
capex is recovered during month 3 and the business turns profitable in
month 4, exactly meeting the original 3-month breakeven target. The trade
for dropping the subscription: revenue now scales with hotel count and
order adoption, so hitting ~150 hotels by month 3 (≈5 sign-ups/week) is the
critical driver; the zero-fixed-fee pitch is also the strongest possible
sales argument against legacy POS/billing vendors and makes annual-prepay
add-ons and multi-outlet upsells the margin levers going forward.
