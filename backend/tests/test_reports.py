"""Phase 13: owner reports and Super Admin usage."""

import uuid
from datetime import datetime, timedelta, timezone

import pytest

from app.models import MenuCategory, MenuItem, Order, Restaurant, Table
from app.models.user import Permission, Role
from app.services.accounts import create_user

PASSWORD = "report-pass-123"


def sign_in(client, username):
    token = client.post("/api/auth/login", json={"username": username, "password": PASSWORD}).json()
    return {"Authorization": f"Bearer {token['access_token']}"}


@pytest.fixture(scope="module")
def shops(client):
    def run(func, *args, **kwargs):
        return client.portal.call(lambda: func(*args, **kwargs))

    made = {}
    for key in ["r1", "r2"]:
        owner = run(create_user, f"owner-{key}", PASSWORD, Role.OWNER, must_change_password=False)
        shop = run(Restaurant(name=f"Report {key}", slug=key, owner_id=owner.id, timezone="Asia/Kolkata").insert)
        category = run(MenuCategory(restaurant_id=shop.id, name="Food").insert)
        item = run(MenuItem(restaurant_id=shop.id, category_id=category.id, name="Dosa", price=10000).insert)
        table = run(Table(restaurant_id=shop.id, label="1", qr_token=f"report-{key}").insert)
        made[key] = {"shop": shop, "item": item, "table": table, "owner": f"owner-{key}"}
    run(create_user, "report-waiter", PASSWORD, Role.STAFF, must_change_password=False,
        restaurant_id=made["r1"]["shop"].id, permissions=[Permission.VIEW_ORDERS])
    run(create_user, "report-admin", PASSWORD, Role.SUPER_ADMIN, must_change_password=False)

    # r1: two diner sends and a counter item, billed with a discount; then an unpaid bill; then a cancelled order.
    headers = sign_in(client, "owner-r1")
    r1 = made["r1"]

    def diner(quantity):
        body = {"request_id": uuid.uuid4().hex, "items": [{"item_id": str(r1["item"].id), "quantity": quantity}]}
        assert client.post(f"/api/public/tables/{r1['table'].qr_token}/orders", json=body).status_code == 201

    def open_order():
        board = client.get("/api/orders/board", headers=headers).json()
        return board["tables"][0]["order"]

    def finish(paid, **bill):
        order = open_order()
        made_bill = client.post(f"/api/orders/{order['id']}/bill", json={"revision": order["revision"], **bill}, headers=headers).json()
        body = {"revision": made_bill["revision"], "paid": paid}
        assert client.post(f"/api/orders/{order['id']}/complete", json=body, headers=headers).status_code == 204

    diner(2)
    diner(1)
    client.post(f"/api/orders/tables/{r1['table'].id}/lines", json={"name": "Water", "unit_price": 2000}, headers=headers)
    finish(True, discount_percent=10, customer_phone="+919800011111")
    diner(1)
    finish(False, customer_phone="+919800011111")
    diner(5)
    client.post(f"/api/orders/{open_order()['id']}/cancel", headers=headers)
    return made


def report(client, username="owner-r1", **params):
    return client.get("/api/reports", params=params, headers=sign_in(client, username))


def test_totals_match_the_bills(client, shops):
    data = report(client).json()
    bills = client.get("/api/reports/bills", headers=sign_in(client, "owner-r1")).json()
    assert [b["total"] for b in bills] == [28800, 10000]
    totals = data["totals"]
    assert (totals["sales"], totals["bills"], totals["average"]) == (38800, 2, 19400)
    assert (totals["discount"], totals["unpaid"], totals["unpaid_bills"]) == (3200, 10000, 1)
    assert (totals["qr_orders"], totals["cancelled"]) == (4, 1)
    assert data["items"][0] == {"name": "Dosa", "quantity": 4, "amount": 40000}
    assert len(data["days"]) == 30 and data["days"][-1] == {"day": data["today"], "sales": 38800, "bills": 2}
    assert sum(data["hours"]) == 2  # the cancelled one does not count
    assert data["customers"] == {"known": 1, "returning": 1}
    assert "98000" not in str(bills)


def test_an_older_period_is_empty(client, shops):
    data = report(client, start="2020-01-01", end="2020-01-31").json()
    assert data["totals"]["sales"] == 0 and len(data["days"]) == 31
    assert report(client, start="2020-02-01", end="2020-01-01").status_code == 422
    assert report(client, start="2019-01-01", end="2020-06-01").status_code == 422


def test_reports_are_private(client, shops):
    assert report(client, "report-waiter").status_code == 403
    assert report(client, "owner-r2").json()["totals"]["sales"] == 0
    assert client.get("/api/admin/usage", headers=sign_in(client, "owner-r1")).status_code == 403


def test_super_admin_sees_usage_per_restaurant(client, shops, run):
    admin = sign_in(client, "report-admin")
    data = client.get("/api/admin/usage", params={"days": 7}, headers=admin).json()
    mine = next(s for s in data["restaurants"] if s["name"] == "Report r1")
    assert (mine["qr_orders"], mine["bills"], mine["sales"]) == (4, 2, 38800)
    assert (mine["menu_items"], mine["tables"], mine["staff"], mine["customers"]) == (1, 1, 1, 1)
    assert mine["last_used_on"] == mine["days"][-1]["day"] and mine["days"][-1]["qr_orders"] == 4
    quiet = next(s for s in data["restaurants"] if s["name"] == "Report r2")
    assert (quiet["qr_orders"], quiet["bills"], quiet["last_used_on"]) == (0, 0, None)
    assert len(data["days"]) == 7 and data["qr_orders"] >= 4 and data["restaurants_used"] >= 1
    assert client.get("/api/admin/usage", params={"days": 5}, headers=admin).status_code == 422


def test_old_orders_fall_outside_the_period(client, shops, run):
    r2 = shops["r2"]
    old = datetime.now(timezone.utc) - timedelta(days=20)
    run(Order(restaurant_id=r2["shop"].id, table_id=r2["table"].id, status="completed", request_ids=["a"],
              created_at=old, updated_at=old, completed_at=old).insert)
    admin = sign_in(client, "report-admin")
    of = lambda days: next(s for s in client.get("/api/admin/usage", params={"days": days}, headers=admin).json()["restaurants"] if s["name"] == "Report r2")
    assert of(7)["qr_orders"] == 0 and of(30)["qr_orders"] == 1
