"""Coupons sent with a bill and used on a later visit."""

import itertools
import uuid

import pytest

from app.models import Coupon, MenuCategory, MenuItem, Restaurant, Table
from app.models.user import Permission, Role
from app.services.accounts import create_user

PASSWORD = "coupon-pass-123"
PHONE = "+919800000001"
numbers = itertools.count()


def sign_in(client, username):
    token = client.post("/api/auth/login", json={"username": username, "password": PASSWORD}).json()
    return {"Authorization": f"Bearer {token['access_token']}"}


@pytest.fixture(scope="module")
def shop(client):
    def run(func, *args, **kwargs):
        return client.portal.call(lambda: func(*args, **kwargs))

    owner = run(create_user, "coupon-owner", PASSWORD, Role.OWNER, must_change_password=False)
    made = {"r": run(Restaurant(name="Coupon Cafe", slug="coupon-cafe", owner_id=owner.id).insert)}
    run(create_user, "coupon-cashier", PASSWORD, Role.STAFF, must_change_password=False,
        restaurant_id=made["r"].id, permissions=[Permission.VIEW_ORDERS, Permission.MAKE_BILLS])
    category = run(MenuCategory(restaurant_id=made["r"].id, name="Food").insert)
    made["momos"] = run(MenuItem(restaurant_id=made["r"].id, category_id=category.id, name="Momos", price=10000).insert)
    return made


@pytest.fixture
def owner(client, shop):
    return sign_in(client, "coupon-owner")


def new_order(client, shop, owner, run, quantity):
    n = next(numbers)
    table = run(Table(restaurant_id=shop["r"].id, label=f"C{n}", qr_token=f"coupon-token-{n}").insert)
    body = {"request_id": uuid.uuid4().hex, "items": [{"item_id": str(shop["momos"].id), "quantity": quantity}]}
    assert client.post(f"/api/public/tables/{table.qr_token}/orders", json=body).status_code == 201
    board = client.get("/api/orders/board", headers=owner).json()
    return next(t for t in board["tables"] if t["id"] == str(table.id))["order"]


def bill(client, headers, order, **more):
    return client.post(f"/api/orders/{order['id']}/bill", json={"revision": order["revision"], **more}, headers=headers)


def complete(client, headers, order):
    return client.post(f"/api/orders/{order['id']}/complete", json={"revision": order["revision"]}, headers=headers)


def settings(client, headers, **values):
    body = {"enabled": True, "earn_min": 50000, "amount": 10000, "use_min": 30000, **values}
    return client.put("/api/coupons/settings", json=body, headers=headers)


def test_only_the_owner_sets_coupons_and_values_are_needed(client, shop, owner):
    cashier = sign_in(client, "coupon-cashier")
    assert settings(client, cashier).status_code == 403
    assert client.get("/api/coupons", headers=cashier).status_code == 403
    assert settings(client, owner, amount=0).status_code == 422
    assert settings(client, owner, enabled=False, amount=0).status_code == 204


def test_earn_then_use_once(client, shop, owner, run):
    settings(client, owner, enabled=False)
    off = new_order(client, shop, owner, run, 6)
    assert bill(client, owner, off, customer_phone=PHONE).json()["new_coupon"] is None

    assert settings(client, owner).status_code == 204
    small = new_order(client, shop, owner, run, 4)
    assert bill(client, owner, small, customer_phone=PHONE).json()["new_coupon"] is None
    unnamed = new_order(client, shop, owner, run, 6)
    assert bill(client, owner, unnamed).json()["new_coupon"] is None

    first = new_order(client, shop, owner, run, 5)
    made = bill(client, owner, first, customer_phone=PHONE).json()
    code = made["new_coupon"]["code"]
    assert made["new_coupon"]["amount"] == 10000
    # Updating the bill keeps the code that may already have been sent.
    assert bill(client, owner, first, customer_phone=PHONE).json()["new_coupon"]["code"] == code
    # Nothing is saved until the bill is completed.
    assert client.post("/api/coupons/check", json={"phone": PHONE}, headers=owner).json() == []
    assert complete(client, owner, first).status_code == 204

    cashier = sign_in(client, "coupon-cashier")
    assert [c["code"] for c in client.post("/api/coupons/check", json={"phone": PHONE}, headers=cashier).json()] == [code]
    by_code = client.post("/api/coupons/check", json={"code": f" {code.lower()} "}, headers=cashier).json()
    assert by_code[0]["status"] == "active"

    low = new_order(client, shop, owner, run, 2)
    assert bill(client, cashier, low, coupon_code=code).status_code == 409
    assert bill(client, cashier, low, coupon_code="NOSUCH").status_code == 409

    second = new_order(client, shop, owner, run, 4)
    third = new_order(client, shop, owner, run, 4)
    used = bill(client, cashier, second, coupon_code=code.lower(), charges=[{"name": "GST", "percent": 5}]).json()
    # 400 less 100, then 5% on the 300 that is left
    assert (used["coupon_code"], used["coupon_off"], used["total"]) == (code, 10000, 31500)
    assert bill(client, cashier, third, coupon_code=code).status_code == 200
    assert complete(client, cashier, second).status_code == 204
    assert complete(client, cashier, third).status_code == 409
    assert client.post("/api/coupons/check", json={"phone": PHONE}, headers=cashier).json() == []

    listed = client.get("/api/coupons", headers=owner).json()["coupons"]
    assert [(c["status"], c["used_bill"]) for c in listed] == [("used", used["number"])]


def test_expired_coupon_is_refused(client, shop, owner, run):
    settings(client, owner, use_min=0)
    run(Coupon(restaurant_id=shop["r"].id, phone=PHONE, code="OLD111", amount=5000, expires_on="2020-01-01", earned_bill=1).insert)
    order = new_order(client, shop, owner, run, 3)
    assert bill(client, owner, order, coupon_code="OLD111").json()["detail"] == "This coupon has expired"
    assert client.post("/api/coupons/check", json={"phone": PHONE}, headers=owner).json() == []


def test_a_coupon_never_makes_the_total_negative(client, shop, owner, run):
    settings(client, owner, use_min=0)
    run(Coupon(restaurant_id=shop["r"].id, phone=None, code="BIG111", amount=99999, expires_on="2999-01-01", earned_bill=1).insert)
    order = new_order(client, shop, owner, run, 1)
    made = bill(client, owner, order, coupon_code="BIG111").json()
    assert (made["coupon_off"], made["total"]) == (10000, 0)
