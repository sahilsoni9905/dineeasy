"""Phase 9: diners order and give feedback from the table QR."""

import itertools
import uuid

import pytest
from beanie import PydanticObjectId

from app.models import MenuCategory, MenuItem, Notification, Order, Restaurant, Table
from app.models.menu import ItemOption
from app.models.order import OrderStatus
from app.models.user import Permission, Role
from app.services.accounts import create_user

PASSWORD = "order-pass-123"
numbers = itertools.count()


def sign_in(client, username):
    token = client.post("/api/auth/login", json={"username": username, "password": PASSWORD}).json()
    return {"Authorization": f"Bearer {token['access_token']}"}


@pytest.fixture(scope="module")
def shop(client):
    def run(func, *args, **kwargs):
        return client.portal.call(lambda: func(*args, **kwargs))

    owner = run(create_user, "owner-ord", PASSWORD, Role.OWNER, must_change_password=False)
    restaurant = run(Restaurant(name="Order Cafe", slug="order-cafe", owner_id=owner.id).insert)
    for name, permissions in [("ord-waiter", [Permission.VIEW_ORDERS]), ("ord-host", [Permission.VIEW_FEEDBACK])]:
        run(create_user, name, PASSWORD, Role.STAFF, must_change_password=False,
            restaurant_id=restaurant.id, permissions=permissions)
    category = run(MenuCategory(restaurant_id=restaurant.id, name="Food").insert)
    base = {"restaurant_id": restaurant.id, "category_id": category.id}
    items = {
        "momos": run(MenuItem(**base, name="Momos", price=12000).insert),
        "pizza": run(MenuItem(
            **base, name="Pizza", price=20000,
            sizes=[ItemOption(name="Small", price=20000), ItemOption(name="Large", price=35000)],
            addons=[ItemOption(name="Cheese", price=5000)],
        ).insert),
        "gone": run(MenuItem(**base, name="Soup", price=9000, sold_out=True).insert),
    }
    return {"restaurant": restaurant, "items": items}


@pytest.fixture
def table(shop, run):
    n = next(numbers)
    return run(Table(restaurant_id=shop["restaurant"].id, label=f"T{n}", qr_token=f"order-token-{n}").insert)


def choice(shop, key, quantity=1, **more):
    return {"item_id": str(shop["items"][key].id), "quantity": quantity, **more}


def send(client, table, items, request_id=None):
    body = {"request_id": request_id or uuid.uuid4().hex, "items": items}
    return client.post(f"/api/public/tables/{table.qr_token}/orders", json=body)


def open_orders(run, table):
    return run(Order.find(Order.table_id == table.id, Order.status == OrderStatus.OPEN).to_list)


def test_order_is_priced_by_the_server_and_saved_on_that_table(client, shop, table, run):
    items = [
        choice(shop, "momos", 2, note="less spicy", price=1),  # a sent price is ignored
        choice(shop, "pizza", size="Large", addons=["Cheese", "Cheese"]),
    ]
    assert send(client, table, items).json() == {"table_label": table.label}
    [order] = open_orders(run, table)
    assert [(l.name, l.unit_price, l.quantity, l.options) for l in order.lines] == [
        ("Momos", 12000, 2, []),
        ("Pizza", 40000, 1, ["Large", "Cheese"]),
    ]
    assert order.lines[0].note == "less spicy" and order.total == 64000
    [note] = run(Notification.find(Notification.order_id == order.id).to_list)
    assert note.message == f"Table {table.label}: 2 × Momos, 1 × Pizza"


def test_later_orders_join_until_the_table_is_reset(client, shop, table, run):
    for _ in range(2):
        assert send(client, table, [choice(shop, "momos")]).status_code == 201
    [first] = open_orders(run, table)
    assert len(first.lines) == 2

    first.status = OrderStatus.COMPLETED
    run(first.save)
    send(client, table, [choice(shop, "momos")])
    [second] = open_orders(run, table)
    assert second.id != first.id and len(second.lines) == 1


def test_a_repeated_send_counts_once(client, shop, table, run):
    for _ in range(3):
        assert send(client, table, [choice(shop, "momos")], "same-request-1").status_code == 201
    assert len(open_orders(run, table)[0].lines) == 1


def test_choices_must_match_the_menu(client, shop, table, run):
    for items in [
        [choice(shop, "gone")],
        [choice(shop, "pizza")],
        [choice(shop, "pizza", size="Giant")],
        [choice(shop, "pizza", size="Small", addons=["Gold"])],
        [choice(shop, "momos", size="Large")],
        [{"item_id": str(PydanticObjectId()), "quantity": 1}],
        [choice(shop, "momos"), choice(shop, "gone")],  # all or nothing
    ]:
        assert send(client, table, items).status_code == 409, items
    for items in [[], [choice(shop, "momos", 0)], [choice(shop, "momos", 21)]]:
        assert send(client, table, items).status_code == 422
    assert open_orders(run, table) == []


def test_closed_restaurant_and_dead_code(client, shop, table, run):
    restaurant = run(Restaurant.get, shop["restaurant"].id)
    restaurant.is_open = False
    run(restaurant.save)
    assert send(client, table, [choice(shop, "momos")]).status_code == 409
    restaurant.is_open = True
    run(restaurant.save)
    table.qr_token = "nope"
    assert send(client, table, [choice(shop, "momos")]).status_code == 404


def test_a_flood_of_orders_is_stopped(client, shop, table):
    codes = [send(client, table, [choice(shop, "momos")]).status_code for _ in range(8)]
    assert codes == [201] * 6 + [429] * 2


def test_feedback_reaches_the_owner_only(client, shop, table):
    url = f"/api/public/tables/{table.qr_token}/feedback"
    assert client.post(url, json={"rating": 0}).status_code == 422
    body = {"rating": 4, "comment": " Tasty ", "name": "Amit"}
    assert client.post(url, json=body).status_code == 201

    for who in ["owner-ord", "ord-host"]:
        first = client.get("/api/feedback", headers=sign_in(client, who)).json()[0]
        assert (first["rating"], first["comment"], first["table_label"]) == (4, "Tasty", table.label)
    assert client.get("/api/feedback", headers=sign_in(client, "ord-waiter")).status_code == 403
    assert client.get("/api/feedback").status_code == 401
    admin_url = f"/api/admin/restaurants/{shop['restaurant'].id}/feedback"
    assert client.get(admin_url, headers=sign_in(client, "owner-ord")).status_code == 403

    for _ in range(2):
        client.post(url, json=body)
    assert client.post(url, json=body).status_code == 429
