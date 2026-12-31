# Restaurant SaaS: Project Plan

## 1. The idea

One platform that you run and rent to restaurants and fast food sellers in any country. There is no public sign up. You create every restaurant account yourself and send the owner their login.

Everything is a website. There is no Play Store or App Store app for now. Billing is part of the software, but there is no online payment: diners pay at the restaurant. There is no automatic tax; the owner can add GST or any other percentage on a bill.

## 2. The three views

| View | Who uses it | Login | What they do |
|---|---|---|---|
| Super Admin | You | Yes | Create and suspend restaurants, watch all activity, manage plans |
| Restaurant Panel | Owner and staff | Yes | Menu, tables, QR, orders, bills, staff, salary, customers |
| Table QR page | Diners | No | Scan the table QR, see the menu, send an order, give feedback |

Staff use the same Restaurant Panel as the owner, but see only what the owner permits. By default a waiter only sees what is currently ordered on each table and cannot change, bill or reset anything. The panel can be installed on a phone like an app.

## 3. Tech stack

| Part | Choice |
|---|---|
| Backend | FastAPI (Python) |
| Database | MongoDB (Atlas), with the Beanie library |
| Frontend | React + Vite + Tailwind CSS |
| Live updates | WebSockets |
| Phone app and notifications | Installable web app (PWA) with push notifications |
| Login | JWT, hashed passwords |
| Images | Cloud storage (Cloudinary or S3), only the link is saved in MongoDB |
| QR codes | `qrcode` JavaScript library, made in the browser |
| Bill PDF | Made in the browser, so every currency and language shows correctly |

## 4. Core flow

1. You create a restaurant (name, username, temporary password) and send it to the owner.
2. The owner logs in, must change the password, then adds logo, photos, address and timings.
3. The owner adds the menu with prices, and the tables, and prints one QR per table.
4. A diner sits, scans the QR, picks items and confirms. The QR already knows the table number, so the diner types nothing.
5. Owner and staff get a notification: "Table 4 wants these items". The diner only sees "Order sent". There is no status tracking.
6. Staff can add or remove items and change prices on that table's order.
7. When the meal is done, staff make the bill, then send it on WhatsApp or print it.
8. Staff press **Complete and reset**. The order goes to history and the table is free for the next diner.
9. If staff entered the customer's WhatsApp number on the bill (optional), the visit is saved to that customer's record.
10. The owner opens the list of customers who have not visited for over a month and taps the WhatsApp icon to message them.

## 5. Main data (MongoDB collections)

`users`, `restaurants`, `menu_categories`, `menu_items`, `tables`, `orders`, `bills`, `customers`, `feedback`, `employees`, `attendance`, `salary_records`, `notifications`, `audit_logs`

- Every restaurant's data carries a `restaurant_id`, and the backend filters by it on every request, so one restaurant can never see another's data.
- **Ready for branches (version 2):** the owner is stored separately from the restaurant, so one owner can later have several restaurants without rebuilding the database.
- **Ready for all countries:** each restaurant has its own currency and time zone, and phone numbers are saved with the country code.

## 6. The 15 phases

### Phase 1: Foundation and design
- Project folders, FastAPI and React setup, MongoDB connection, settings
- Data models, API list, screen sketches, colors and fonts
- **Done when:** the app runs locally and the screens are agreed

### Phase 2: Login and roles
- Roles: super admin, owner, staff
- Login, logout, refresh, password change, forced change on first login
- No sign up route. Your admin account is created by a command on the server
- **Done when:** each role reaches only its own area

### Phase 3: Super Admin panel
- Create, edit, suspend and delete restaurants
- Generate username and temporary password, reset password
- Plan and expiry date per restaurant (you collect your fee outside the software)
- **Done when:** you can onboard a restaurant in under a minute

### Phase 4: Restaurant profile
- Logo, cover photo, gallery, description, address, map link, timings, contacts
- Country, currency, time zone, open or closed switch
- **Done when:** the owner can fully set up their profile

### Phase 5: Menu management
- Categories and items with photo, price, veg or non-veg, description
- Sizes and add-ons (half or full, extra cheese)
- "Sold out" switch, ordering of items
- **Done when:** a full real menu can be entered

### Phase 6: Public restaurant website (skipped)
- Not wanted. Restaurants do not get their own web page
- Diners only see the menu after scanning a table QR (phases 7 and 9)

### Phase 7: Tables and QR codes
- Add tables, generate a QR for each, download a printable sheet
- Regenerate a QR if it is misused
- **Done when:** scanning a QR opens the menu for that exact table

### Phase 8: Staff and permissions
- Owner adds staff and picks a job (waiter, chef, cashier, manager) or custom permissions. Only the owner can manage staff
- Permissions such as view orders, edit orders, make bills, give discounts, edit menu, see salary, see customers
- Default for waiters: view orders only. Completing and resetting a table needs the make bills permission
- Permissions are checked in the backend, not only hidden on screen
- **Done when:** a waiter cannot open salary or customer data

### Phase 9: Customer ordering
- Cart, item notes, send order, order more items later
- No name or phone number: the table comes from the QR, and the diner only confirms the order
- A simple "Order sent" screen
- Feedback: star rating and comment, from the table page. The owner sees it in the panel, and Super Admin can view it
- Limit on repeated orders, to reduce fake ones
- **Done when:** an order sent from a phone reaches the correct table

### Phase 10: Orders, billing and table reset
- Table board: which tables are busy and what each one ordered
- Sound, banner and vibration for every new order while the panel is open. Alerts with the phone locked need HTTPS, so they come with launch (phase 15)
- Add, remove or edit items and prices, with a running total
- Delete a wrong or fake order
- Make the bill: restaurant name and logo, bill number, date, table, items, discount, GST and other charges, total
- Fully editable bill: change prices and quantities, add items that are not on the menu, add GST or any charge with any percentage. Discount comes off first, then charges are added
- Only the owner, or staff with the billing permission, can change prices and charges
- Download the bill as a PDF (the customer can too), or print it on normal paper or a small receipt printer
- **Send on WhatsApp:** opens the customer's chat with a message and a private link to the bill, which can be saved as a PDF
- Optional customer WhatsApp number with country code, asked by staff at billing, with their agreement to receive offers
- Mark as paid, and see or reprint old bills
- **Complete and reset:** saves the order and bill to history and frees the table
- **Done when:** a table works from scan to bill to reset, and the next diner starts fresh

**After Phase 10 you have a first version you can sell.**

### Phase 11: Attendance and salary
- Employee record, monthly or daily wage, joining date
- Attendance, leaves, advances, bonus, deductions
- Monthly salary calculation, payslip, paid or pending status
- **Done when:** one month of salary for all staff can be closed

### Phase 12: Customer follow-up
- Customer list with name, phone, number of visits, last visit
- List of customers not visited for over 30 days (the owner can change the number of days)
- WhatsApp icon on each customer: opens WhatsApp with a ready message, such as a 10% off offer, and the owner presses send
- Owner can edit the message text
- "Messaged on" date, so the same person is not messaged twice by mistake
- **Done when:** the owner can find and message an inactive customer in two taps

### Phase 13: Reports
- Daily and monthly order totals, best items, busy hours, repeat customers
- Export to Excel or CSV
- **Done when:** report totals match the bills

### Phase 14: Super Admin monitoring
- Support chat between each owner and Super Admin, with text, emoji and photos (built early, on request)
- All restaurants: menu count, tables, staff, orders, sales, last active
- Open any restaurant and view it as the owner sees it (read only, logged)
- Inactive and expiring restaurants, announcements to owners (announcements built early, on request)
- **Done when:** you can see how every shop is operating from one screen

### Phase 15: Security, testing and launch
- Rate limits, input checks, upload limits, data separation tests
- Full flow testing on real phones
- Deployment with HTTPS and your domain, daily backups, error alerts
- **Done when:** it is live with one pilot restaurant

Security basics and tests are written during every phase. Phase 15 is the final check.

## 7. Version 2

Multiple branches per owner. Possible others: more languages, table reservation, inventory, kitchen printer, public customer reviews, online payment.

## 8. Things to know early

- **Passwords:** nobody, including you, can read a saved password. If an owner forgets it, you reset it.
- **WhatsApp:** tapping the icon is free. The software cannot know whether the message was really sent.
- **Bill on WhatsApp:** a free WhatsApp button cannot attach a file by itself, so the message carries a link to the bill. Attaching the file automatically needs the paid WhatsApp Business service.
- **Notifications on iPhone:** staff must first add the panel to their home screen.
- **Customer phone numbers:** privacy laws differ by country. Collect consent and protect this data.
