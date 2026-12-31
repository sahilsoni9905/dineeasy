# Design

## Screens

| Address (preview) | Screen | Real data from phase |
|---|---|---|
| `/t/<code>` | Diner's menu, ordering and feedback after scanning a table QR (real data) | 7, 9 |
| `/panel` | Restaurant panel: live tables, bills, salary, customers and reports (real data) | 10 to 13 |
| `/b/<code>` | The customer's bill, from the WhatsApp link | 10 |
| `/admin` | Super Admin: overview, usage and restaurants (real data) | 3, 14 |
| `/login` | Sign in | 2 |

## Colors and fonts

| Use | Value |
|---|---|
| Main action | `#c2410c` (burnt orange) |
| Complete and WhatsApp | emerald green |
| Text / muted text | `#1c1917` / `#6b635d` |
| Page background | `#faf8f5` |
| Headings (brand) | Fraunces |
| Everything else | Plus Jakarta Sans |

The values live in `frontend/src/index.css`.

## Rules for every screen

- Design for a 360 px wide phone first, then widen.
- Buttons are at least 40 px tall and wide.
- No sideways page scrolling.
- Phones: bottom tabs and bottom sheets. Desktop: sidebar and centered dialogs.
