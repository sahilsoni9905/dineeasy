# API list

All addresses start with `/api`. Phases 1 to 5 and 7 to 13 (health, sign-in, Super Admin, profile, menu, tables, staff, ordering, feedback, billing, salary, customers, reports, usage) exist; the rest is the agreed outline.

| Phase | Method and path | Who |
|---|---|---|
| 1 | `GET /health` | anyone |
| 2 | `POST /auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/change-password`, `GET /auth/me` | signed-in users |
| 3 | `GET, POST /admin/restaurants`, `GET, PATCH, DELETE /admin/restaurants/{id}`, `POST /admin/restaurants/{id}/reset-password` | Super Admin |
| 4 | `GET /restaurant` (owner and staff); `PATCH /restaurant`, `POST /restaurant/images/{kind}`, `DELETE /restaurant/images` | owner |
| 5 | `GET /menu`; add, rename, delete `/menu/categories`; add, edit, delete `/menu/items`; `PUT .../order`; `POST, DELETE /menu/items/{id}/photo` | owner, `edit_menu` |
| 7 | `GET, POST /tables`, `POST /tables/many`, `PATCH, DELETE /tables/{id}`, `POST /tables/{id}/new-qr` | owner, `manage_tables` |
| 7 | `GET /public/tables/{qr_token}` | anyone |
| 8 | `GET, POST /staff`, `PATCH, DELETE /staff/{id}`, `POST /staff/{id}/reset-password` | owner only |
| 9 | `POST /public/tables/{qr_token}/orders`, `POST /public/tables/{qr_token}/feedback` | anyone |
| 10 | `GET /orders/board`, `POST /orders/{id}/seen`, `WS /live` | owner, `view_orders` |
| 10 | `PATCH, DELETE /orders/{id}/lines/{line_id}` | `edit_orders` or `make_bills`; prices need `make_bills` |
| 10 | `POST /orders/tables/{table_id}/lines`, `POST /orders/{id}/bill`, `/complete`, `/cancel`, `GET /bills`, `PATCH /bills/{id}` | `make_bills`; a new discount needs `give_discounts` |
| 10 | `GET /public/bills/{token}` | anyone with the secret link |
| 11 | `GET /payroll?month=`, `POST, PATCH, DELETE /payroll/employees`, `PUT /payroll/attendance`, `POST, DELETE /payroll/{employee_id}/{month}/entries`, `POST, DELETE /payroll/{employee_id}/{month}/pay` | owner, `view_salary` |
| 12 | `GET /customers`, `PATCH, DELETE /customers/{id}`, `POST /customers/{id}/messaged` | owner, `view_customers` |
| 12 | `PUT /customers/settings` | owner |
| 13 | `GET /reports?start=&end=`, `GET /reports/bills` | owner, `view_reports` |
| 13 | `GET /admin/usage?days=7\|30\|90` | Super Admin |
| chat | `GET, POST /chat`, `POST /chat/seen`, `GET /chat/unread` | owner |
| chat | `GET /admin/chats`, `GET, POST /admin/chats/{id}`, `POST /admin/chats/{id}/seen` | Super Admin |
| notices | `GET /announcements`, `POST /announcements/{id}/close` | owner, staff |
| notices | `GET, POST /admin/announcements`, `PATCH, DELETE /admin/announcements/{id}` | Super Admin |
| plan | `GET /restaurant/plan` | owner |
| site | `POST /site/event` (public); `GET /admin/site?days=7\|30\|90` | anyone; Super Admin |
| help | `GET /help`; `GET, POST /admin/help`, `PUT, DELETE /admin/help/{id}` | owner and staff; Super Admin |
| menu photos | `GET /menu-request`, `POST /menu-request/photos`, `/photos/remove`, `/send` | `edit_menu` |
| menu photos | `GET /admin/menu-requests`, `POST /admin/menu-requests/{id}/done`; `/menu` with `X-Restaurant-Id` | Super Admin |
| 9 | `GET /feedback`, `GET /admin/restaurants/{id}/feedback` | `view_feedback`; Super Admin |
| 14 | `GET /admin/overview`, `GET /admin/restaurants/{id}/view` | Super Admin |
