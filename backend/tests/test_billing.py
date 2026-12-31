"""Phase 10: live orders, bills and table reset."""

import itertools
import uuid

import pytest
from beanie import PydanticObjectId
from starlette.websockets import WebSocketDisconnect

from app.models import Bill, Customer, MenuCategory, MenuItem, Order, Restaurant, Table
from app.models.order import OrderStatus
from app.models.user import Permission, Role
from app.services.accounts import create_user

PASSWORD = "bill-pass-123"
numbers = itertools.count()


def sign_in(client, username):
    token = client.post("/api/auth/login", json={"username": username, "password": PASSWORD}).json()
    return {"Authorization": f"Bearer {token['access_token']}"}


@pytest.fixture(scope="module")
def shop(client):
    def run(func, *args, **kwargs):
        return client.portal.call(lambda: func(*args, **kwargs))

    made = {}
    for key in ["b1", "b2"]:
        owner = run(create_user, f"owner-{key}", PASSWORD, Role.OWNER, must_change_password=False)
        made[key] = run(Restaurant(name=f"Bill {key}", slug=key, owner_id=owner.id).insert)
    staff = {
        "bill-waiter": [Permission.VIEW_ORDERS],
        "bill-helper": [Permission.VIEW_ORDERS, Permission.EDIT_ORDERS],
        "bill-cashier": [Permission.VIEW_ORDERS, Permission.MAKE_BILLS],
    }
    for name, permissions in staff.items():
        run(create_user, name, PASSWORD, Role.STAFF, must_change_password=False,
            restaurant_id=made["b1"].id, permissions=permissions)
    category = run(MenuCategory(restaurant_id=made["b1"].id, name="Food").insert)
    made["momos"] = run(MenuItem(restaurant_id=made["b1"].id, category_id=category.id, name="Momos", price=10000).insert)
    return made


@pytest.fixture
def table(shop, run):
    n = next(numbers)
    return run(Table(restaurant_id=shop["b1"].id, label=f"B{n}", qr_token=f"bill-token-{n}").insert)


@pytest.fixture
def owner(client, shop):
    return sign_in(client, "owner-b1")


def diner(client, shop, table, quantity=2):
    body = {"request_id": uuid.uuid4().hex, "items": [{"item_id": str(shop["momos"].id), "quantity": quantity}]}
    assert client.post(f"/api/public/tables/{table.qr_token}/orders", json=body).status_code == 201


def on_board(client, headers, table):
    board = client.get("/api/orders/board", headers=headers).json()
    return next(t for t in board["tables"] if t["id"] == str(table.id))["order"]


def bill(client, headers, order, **more):
    return client.post(f"/api/orders/{order['id']}/bill", json={"revision": order["revision"], **more}, headers=headers)


def complete(client, headers, order, **more):
    body = {"revision": order["revision"], **more}
    return client.post(f"/api/orders/{order['id']}/complete", json=body, headers=headers)


def test_full_meal_from_scan_to_reset(client, shop, table, owner, run):
    diner(client, shop, table)
    order = on_board(client, owner, table)
    assert (order["total"], order["unseen"], order["sends"], order["bill"]) == (20000, True, 1, None)

    line = order["lines"][0]["id"]
    order = client.patch(f"/api/orders/{order['id']}/lines/{line}", json={"unit_price": 11000}, headers=owner).json()
    added = {"name": "Water", "unit_price": 2000}
    order = client.post(f"/api/orders/tables/{table.id}/lines", json=added, headers=owner).json()
    assert order["total"] == 24000

    made = bill(client, owner, order, discount_percent=10, charges=[{"name": "GST", "percent": 5}],
                customer_phone="+919876500001", marketing_consent=True).json()
    assert (made["subtotal"], made["discount"], made["charges"][0]["amount"], made["total"]) == (24000, 2400, 1080, 22680)

    assert complete(client, owner, order).status_code == 204
    assert on_board(client, owner, table) is None
    assert run(Order.get, PydanticObjectId(order["id"])).status == OrderStatus.COMPLETED
    assert run(Bill.get, PydanticObjectId(made["id"])).paid is True
    customer = run(Customer.find_one, Customer.phone == "+919876500001")
    assert customer.visits == 1 and customer.marketing_consent and customer.last_visit_at

    diner(client, shop, table, 1)  # the next diner starts fresh
    fresh = on_board(client, owner, table)
    assert fresh["id"] != order["id"] and fresh["total"] == 10000


def test_public_bill_link_hides_the_customer(client, shop, table, owner):
    diner(client, shop, table)
    made = bill(client, owner, on_board(client, owner, table), customer_phone="+919876500002").json()
    shown = client.get(f"/api/public/bills/{made['public_token']}")
    assert shown.json()["restaurant_name"] == "Bill b1" and shown.json()["total"] == 20000
    assert "9876500002" not in shown.text and "public_token" not in shown.text
    assert client.get("/api/public/bills/guess").status_code == 404


def test_a_late_item_cannot_be_missed(client, shop, table, owner):
    diner(client, shop, table)
    seen = on_board(client, owner, table)
    first = bill(client, owner, seen).json()
    diner(client, shop, table, 1)  # arrives after the bill
    assert complete(client, owner, seen).status_code == 409
    assert bill(client, owner, seen).status_code == 409
    now = on_board(client, owner, table)
    assert complete(client, owner, now).status_code == 409  # bill is out of date
    again = bill(client, owner, now).json()
    assert (again["number"], again["public_token"], again["total"]) == (first["number"], first["public_token"], 30000)
    assert complete(client, owner, now, paid=False).status_code == 204


def test_numbers_go_up_and_cancelled_ones_are_not_reused(client, shop, table, owner):
    diner(client, shop, table)
    order = on_board(client, owner, table)
    first = bill(client, owner, order).json()
    assert client.post(f"/api/orders/{order['id']}/cancel", headers=owner).status_code == 204
    assert client.get(f"/api/public/bills/{first['public_token']}").json()["void"] is True
    diner(client, shop, table)
    assert bill(client, owner, on_board(client, owner, table)).json()["number"] == first["number"] + 1


def test_removing_the_last_line_frees_the_table(client, shop, table, owner):
    diner(client, shop, table)
    order = on_board(client, owner, table)
    gone = client.delete(f"/api/orders/{order['id']}/lines/{order['lines'][0]['id']}", headers=owner)
    assert gone.status_code == 200 and gone.json() is None
    assert on_board(client, owner, table) is None


def test_what_each_person_may_do(client, shop, table, owner):
    diner(client, shop, table)
    order = on_board(client, owner, table)
    bill(client, owner, order)
    line = f"/api/orders/{order['id']}/lines/{order['lines'][0]['id']}"
    add = f"/api/orders/tables/{table.id}/lines"

    waiter = sign_in(client, "bill-waiter")
    assert on_board(client, waiter, table)["bill"] is None
    assert client.get("/api/orders/board", headers=waiter).json()["dishes"] == []
    assert client.patch(line, json={"quantity": 3}, headers=waiter).status_code == 403
    assert client.delete(line, headers=waiter).status_code == 403
    assert complete(client, waiter, order).status_code == 403
    assert client.get("/api/bills", headers=waiter).status_code == 403
    assert client.post(f"/api/orders/{order['id']}/cancel", headers=waiter).status_code == 403

    helper = sign_in(client, "bill-helper")
    assert client.patch(line, json={"unit_price": 1}, headers=helper).status_code == 403
    assert client.post(add, json={"name": "x", "unit_price": 1}, headers=helper).status_code == 403
    order = client.patch(line, json={"quantity": 3}, headers=helper).json()
    assert order["total"] == 30000 and order["bill"] is None

    cashier = sign_in(client, "bill-cashier")
    assert bill(client, cashier, order, discount_percent=10).status_code == 403
    assert bill(client, owner, order, discount_percent=10).status_code == 200
    # a discount the owner gave may stay when the cashier updates the bill
    assert bill(client, cashier, order, discount_percent=10).status_code == 200
    assert complete(client, cashier, order).status_code == 204


def test_one_restaurant_cannot_touch_anothers_orders(client, shop, table, owner):
    diner(client, shop, table)
    order = on_board(client, owner, table)
    made = bill(client, owner, order).json()
    other = sign_in(client, "owner-b2")
    assert client.get("/api/orders/board", headers=other).json()["tables"] == []
    assert client.get("/api/bills", headers=other).json() == []
    assert bill(client, other, order).status_code == 404
    assert complete(client, other, order).status_code == 404
    assert client.patch(f"/api/bills/{made['id']}", json={"paid": True}, headers=other).status_code == 404
    add = f"/api/orders/tables/{table.id}/lines"
    assert client.post(add, json={"name": "x", "unit_price": 1}, headers=other).status_code == 404


def test_open_panels_are_told_about_new_orders(client, shop, table, owner):
    with client.websocket_connect("/api/live") as socket:
        socket.send_text(owner["Authorization"].split()[1])
        assert socket.receive_text() == "ready"
        diner(client, shop, table)
        assert socket.receive_text() == "changed"


def test_strangers_cannot_listen(client, shop):
    with client.websocket_connect("/api/live") as socket:
        socket.send_text("junk")
        with pytest.raises(WebSocketDisconnect):
            socket.receive_text()
