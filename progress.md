# Progress

| Phase | Name | Status |
|---|---|---|
| 1 | Foundation and design | Done |
| 2 | Login and roles | Done and tested |
| 3 | Super Admin panel | Done and tested |
| 4 | Restaurant profile | Done and tested |
| 5 | Menu management | Done and tested |
| 6 | Public restaurant website | Skipped (not wanted, 2026-12-31) |
| 7 | Tables and QR codes | Done and tested |
| 8 | Staff and permissions | Done and tested |
| 9 | Customer ordering and feedback | Done and tested |
| 10 | Orders, billing and table reset | Done and tested |
| 11 | Attendance and salary | Done and tested |
| 12 | Customer follow-up | Done and tested |
| 13 | Reports | Done and tested |
| 14 | Super Admin monitoring | Partly done (usage view) |
| 15 | Security, testing and launch | Not started |

## Rule
A phase is finished only after its tests pass and the screens are checked on phone and desktop sizes.

## Phase 1 (2026-12-31)

**Built**
- FastAPI backend with MongoDB connection, settings and `/api/health`
- Database models and indexes, including feedback and employees
- React + Tailwind website with sample-data screens: public menu, QR ordering, feedback, restaurant panel, Super Admin, sign in
- Docker database, design notes, API list, README

**Tested**
- Backend: 6 tests against a real MongoDB, all pass
- Website: 7 tests, all pass; production build succeeds
- Browser (Microsoft Edge): 360×740 phone and 1280×800 desktop, no sideways scrolling, no undersized buttons
- Not tested: a real phone, iPhone Safari

**Not working yet (on purpose)**
- Screens use sample data; nothing is saved
- Sign in, Print bill and WhatsApp bill buttons come in later phases
- No login protection yet, so do not put this online

**Known issues**
- `npm audit` reports 5 warnings in testing tools only (none in the shipped website). Revisit after upgrading Node from 20.11.

**Change after review (2026-12-31)**
- Diners no longer enter name or phone. QR gives the table number; they only confirm the order
- Customer WhatsApp number is now an optional field for staff on the bill

## Phase 2 (2026-12-31)

**Built**
- Sign in, sign out, stay signed in for 30 days, change password
- Temporary passwords must be replaced at first sign-in
- Roles (Super Admin, owner, staff) and staff permissions, enforced by the server
- 5 wrong passwords block that username for 15 minutes
- Suspended restaurants and disabled accounts are locked out at once
- No sign-up. `python -m app.cli create-admin` makes your account, `seed-demo` makes demo accounts

**Tested**
- Backend: 19 tests against a real MongoDB, all pass
- Website: 13 tests, all pass; production build succeeds
- Browser (Edge): demo owner, waiter and admin each sign in, change password, reload, are kept out of other areas and sign out

**Added after review:** editable bill on the panel (prices, extra items, discount, GST and other percentages). Sample data; saving comes in phase 10.

**Notes**
- The panel and Super Admin screens still show sample data
- Staff permissions hide panel sections; per-button rules arrive with phases 8 and 10
- The wrong-password block resets if the server restarts
- Outside development a `JWT_SECRET` setting is required, or the server will not start

## Phase 3 (2026-12-31)

**Built**
- Add a restaurant: only the name is required. Username and temporary password are made for you, with Copy and WhatsApp buttons
- Edit details, set a plan end date, suspend and activate, create a new password, delete (type the name to confirm)
- Overview: totals, plus restaurants that are paused or ending within 7 days; search
- Admin actions are recorded in `audit_logs`

**Rules chosen**
- When the plan end date has passed (restaurant's time zone), owner and staff are locked out, as with Suspend. Empty date means no end
- Delete removes the restaurant and all its data for good

**Tested**
- Backend: 29 tests against a real MongoDB, all pass
- Website: 19 tests, all pass; production build succeeds
- Browser (Edge), phone and desktop: add, owner signs in, suspend (owner blocked), delete (login gone)

**Notes**
- The "Sign in" address in the login message is wherever you have the site open (localhost until it is deployed)

## Phase 4 (2026-12-31)

**Built**
- Owner's Profile section: open/closed switch, logo, cover, up to 12 gallery photos, name, description, address, map link, phone, country, currency, time zone, timings
- Photos are checked, resized, converted to WebP and stripped of hidden data such as GPS position
- Photos are stored in `backend/uploads/` for now; move to cloud storage at launch (phase 15) and include the folder in backups
- Only the owner can change the profile

**Changed after review**
- Staff without billing permission see only the current order on a table: no edit, bill or reset
- The demo waiter now has "view orders" only

**Tested**
- Backend: 37 tests, all pass. Website: 21 tests, all pass; production build succeeds
- Browser (Edge), phone and desktop: upload and remove photos, save details, reload, waiter view

**Not yet**
- Diners see the profile from phase 6
- Completing a table is not saved on the server yet; phase 10 must require the make bills permission there
- No default GST rate (not requested)

## Phase 5 (2026-12-31)

**Built**
- Menu section: categories and dishes, photos, prices, veg or non-veg, description
- Sizes (the dish shows "From" the cheapest) and add-ons
- Sold out switch, move up and down, move to another category, search
- For the owner and staff given "edit menu"; each restaurant only reaches its own menu
- Limits: 50 categories, 500 dishes, 6 sizes and 12 add-ons per dish
- Changing currency keeps the shown prices (120 stays 120)

**Tested**
- Backend: 46 tests, all pass. Website: 24 tests, all pass; production build succeeds
- Browser (Edge), phone and desktop: add categories and dishes, sizes, add-on, photo, reorder, sold out, reload, delete

**Not yet**
- The public website and QR page still show the sample menu (phases 6 and 9)
- No bulk import; dishes are added one at a time

## Phase 7 (2026-12-31)

**Built**
- Panel, Tables, "Tables and QR": add numbered or named tables, rename, delete
- QR for each table: print all, print one, or save as an image
- "New code" stops the old printed code at once
- Scanning opens the real menu for that table: search, categories, veg only, sizes, extras, sold out
- Removed the sample public page (`/r/demo`)

**Tested**
- Backend: 53 tests, all pass. Website: 23 tests, all pass; production build succeeds
- Browser (Edge): the saved QR image was decoded and opened on a phone-sized screen; the old code failed after "New code"; all codes on the print sheet were readable
- Not tested: a real phone camera, a real printer

**Not yet**
- Ordering and feedback on the table page arrive in phase 9. The page says "please tell our staff"
- The order board is still sample data and does not use the real tables yet

**Important**
- A QR contains the address the panel was opened on. Print the final codes only after launch, from your real domain
- `VITE_PUBLIC_URL` can override that address

## Phase 8 (2026-12-31)

**Built**
- Owner's Staff section: add a person, username and temporary password shown once (Copy or WhatsApp)
- Jobs as starting points: Waiter and Chef (see orders only), Cashier (also bills and reset), Manager (most things, not salary)
- Tick or untick any permission; block, unblock, new password, delete
- Only the owner can manage staff; up to 50 per restaurant
- Phones show four sections plus "More"

**Tested**
- Backend: 59 tests, all pass. Website: 25 tests, all pass; production build succeeds
- Browser (Edge), phone and desktop: add waiter, sign in, view only, grant permissions, block, delete

**Notes**
- The server applies permission changes and blocking at once. An open staff screen shows new sections after a reload
- Salary, customer and report permissions can be ticked already, but those screens come later

## Phase 9 (2026-12-31)

**Built**
- Table page: add dishes, choose size and extras, note per dish, Confirm order. No name or phone
- Later orders join the table's open order until it is reset
- Prices are worked out on the server; sold-out or changed dishes are refused
- A repeated send (bad network, double tap) counts once
- No orders while the restaurant is switched to closed
- Limits: 6 orders in 5 minutes and 3 feedbacks in 10 minutes per table
- Feedback from the table page; shown in the panel and in Super Admin (Manage, View feedback)

**Tested**
- Backend: 66 tests, all pass. Website: 28 tests, all pass; production build succeeds
- Browser (Edge), phone size: order with size, extra and note; second order; saved order checked in the database; feedback seen by the owner; closed state
- Not tested: a real phone

**Not yet**
- Orders are saved but do not appear in the panel until phase 10. The order board is still sample data
- Anyone holding a photo of a table's QR can send orders; "New code" stops it

## Phase 10 (2026-12-31)

**Built**
- Real table board: busy and free tables, updating live; a new order shows a banner in every section, with sound (after "Turn on order sound") and vibration
- Owner or billing staff: change prices and quantities, add items (also to a free table), discount, GST and other charges, cancel a wrong order
- Waiters only see items, quantities and notes
- Bill with its own number per restaurant; print, PDF, WhatsApp link to a public bill page (`/b/<secret>`), paid or not
- "Complete and reset" saves to history and frees the table; "Bills" lists the last 100 to reprint or resend
- A bill cannot be completed if items changed after it was made
- Customer number and agreement to offers are saved on completion, for phase 12

**Tested**
- Backend: 75 tests against a real MongoDB, all pass. Website: 30 tests, all pass; production build succeeds
- Browser (Edge), phone and desktop: diner orders, owner and waiter alerted live, price and item changes, late order during billing, PDF opened and checked, print layout, public bill, reset, old bills, cancel
- Not tested: a real phone, sound by ear, a real printer, a real WhatsApp message

**Not yet**
- Alerts work only while the panel is open. Locked-phone notifications need HTTPS (phase 15)
- The WhatsApp link opens on other devices only once the site is online
- A bill counts as taxed only with the percentages typed on it; there is no saved default GST
- Live updates are held in memory, so run one server process
- The Customers list is still sample data (phase 12)

## Phase 11 (2026-12-31)

**Built**
- Panel, Salary: add people (with or without a login), monthly or daily wage, joining date, mark as left
- Daily attendance: Present, Half, Absent, Leave, and "Mark the rest present"
- Advances, bonuses and deductions with notes; month totals of pending and paid
- Mark paid (and undo); payslip to print, save as PDF or send on WhatsApp
- For the owner and staff given the salary permission

**Rules chosen**
- Monthly wage: each calendar day is worth wage / days in that month. Absent is taken off, half day counts half, leave and unmarked days are paid, days before joining are not
- Daily wage: present and leave are paid in full, half days half, unmarked days not at all
- A paid month is locked and keeps its figures; undo the payment to correct it
- Salary cannot be marked paid if advances are more than it, or before the month starts
- A wage change applies to every month not yet paid

**Tested**
- Backend: 89 tests, all pass. Website: 33 tests, all pass; production build succeeds
- Browser (Edge), phone and desktop: add from a staff login, attendance, advance and bonus, pay, locked month, payslip PDF and print layout, waiter has no access
- Not tested: a real phone or printer, a real WhatsApp message

**Not yet**
- No weekly off days or overtime setting; use Leave, bonus or deduction
- Leftover advance is not carried to the next month automatically

## Phase 12 (2026-12-31)

**Built**
- Panel, Customers: who has been away longer than the chosen days (default 30), and everyone, with search
- WhatsApp button with a ready message; the owner sets the days, discount (10, 15, 20 or any) and text, with a preview
- "Messaged on" is remembered; messaging again before they return needs a second tap
- No WhatsApp button for customers who have not agreed to offers
- Add a name, record or withdraw agreement, or delete a customer (the number is removed from old bills too)
- For the owner and staff given "see customer numbers"; only the owner changes the message

**Tested**
- Backend: 95 tests, all pass. Website: 36 tests, all pass; production build succeeds
- Browser (Edge), phone and desktop: visit saved from a real bill, edit message, open WhatsApp link (not actually sent), messaged mark, agreement, search, delete
- Not tested: a real WhatsApp message

**Not yet**
- Customers are added only from bills; no manual add or import
- "Messaged" means WhatsApp was opened; the software cannot know it was sent
- Messages are sent one at a time; no bulk sending

## Phase 13 (2026-12-31)

**Built**
- Panel, Reports: sales, bills, average, discount, unpaid, QR orders, cancelled, returning customers
- Sales by day or month, best-selling items, busy hours; periods from today to 12 months
- Download sales as CSV for Excel
- For the owner and staff given "see sales reports"

**Added on request, part of phase 14: Super Admin, Usage**
- QR orders, bills and restaurants in use for 7, 30 or 90 days, with daily charts
- Restaurants ranked by QR orders or bills; tap one for its daily charts, billed amount, menu items, tables, staff, customers and last order
- Download as CSV

**Rules chosen**
- A sale is the bill of a completed table, on the day it was reset (restaurant's time zone)
- A QR order is one "Confirm order" from a diner, including ones later cancelled
- Money from different currencies is never added together

**Tested**
- Backend: 100 tests, all pass, including report totals against the bills. Website: 40 tests, all pass; production build succeeds
- Browser (Edge), phone and desktop, with made-up past sales: both screens, period change, chart readout, CSV download

**Left from phase 14**
- Opening a restaurant as its owner sees it (read only)
- Announcements to owners

## Support chat (added on request, 2026-12-31)

**Built**
- Owner: Support section. Super Admin: Chats, one conversation per restaurant, newest first, with search
- Text, emoji and photos; no video or files
- Live delivery, unread counts, "Seen", sound and notification (when order sound is on), older messages on demand
- Only the owner and Super Admin; staff cannot see it
- Photos are resized and stripped of hidden data; up to 10 MB. Owners can send 30 messages in 5 minutes

**Tested**
- Backend: 105 tests, all pass. Website: 43 tests, all pass; production build succeeds
- Browser (Edge): owner on a phone and Super Admin on desktop and phone: text with Hindi and emoji, photo, replies, unread badges, seen
- Not tested: a real phone camera or keyboard

**Not yet**
- A suspended or expired restaurant cannot sign in, so it cannot use the chat
- Messages cannot be edited or deleted
- Chat photos are reachable by anyone who has their long random address
- Alerts only while the site is open

## Announcements (added on request, 2026-12-31)

- Super Admin: Notices. Popup or banner, to all restaurants or chosen ones, optionally to staff,
  with photo, link and last day. Stop, show again, delete, and a count of who closed it.
- Restaurant panel: shows without a reload. A closed notice stays closed for that person.
  A popup waits while a table is open.
- Not shown on the diner's order page or the sign-in page.
- Tests: 110 backend, 46 website, plus a browser run at phone and desktop sizes.

## Plan expiry warning (added on request, 2026-12-31)

- Owner sees a red warning in the last 3 days (3, 2, 1, then "today"), with a button to message support.
  It updates when Super Admin changes the date. Staff don't see it.
- The end date is set when adding a restaurant, or later under Manage.
- Tests: 116 backend, 50 website, plus a browser run.

## Put online (2026-12-31)

- Live at https://dineeasy.srv1719281.hstgr.cloud with HTTPS and daily backups. See docs/DEPLOY.md.
- Checked on the live site: sign-in, live updates, photo upload, QR order reaching the panel.
- Still open from phase 15: a real-phone test, an own domain, off-server backups, error alerts.

## Help videos and menu photos (added on request, 2026-12-31)

- Super Admin: Help videos (title, link, description). Owners and staff see them under Help.
- Owner: Menu > Send menu photos (camera or gallery, up to 20, optional note).
- Super Admin: Menus. Photos beside the menu editor, then "Menu added" tells the restaurant.
  Super Admin can also edit any restaurant's menu.
- Tests: 119 backend, 53 website, plus a browser run. Live since 2026-12-31.

## Own domain (2026-12-31)

- Site moved to https://dineeasy.xyz with HTTPS. Old addresses redirect.

## Home page (2026-12-31)

- New public page at `/`: offer, features, app screenshots (made-up data in frontend/public/shots), contact email.
- 54 website tests pass; checked at desktop, 360px and 320px.

## Home page visitors (2026-12-31)

- Super Admin > Website: visitors, page opens, WhatsApp and email taps. No cookies or stored addresses.
- 120 backend, 54 website tests pass.
