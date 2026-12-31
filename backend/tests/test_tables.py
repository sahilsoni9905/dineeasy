"""Phase 7: tables, QR codes and the page a scan opens."""

import pytest
from beanie import PydanticObjectId

from app.models import Order, Restaurant
from app.models.restaurant import RestaurantStatus
from app.models.user import Permission, Role
from app.services.accounts import create_user

PASSWORD = "table-pass-123"
URL = "/api/tables"


def sign_in(client, username):
    token = client.post("/api/auth/login", json={"username": username, "password": PASSWORD}).json()
    return {"Authorization": f"Bearer {token['access_token']}"}


@pytest.fixture(scope="module")
def shops(client):
    def run(func, *args, **kwargs):
        return client.portal.call(lambda: func(*args, **kwargs))

    made = {}
    for key in ["q1", "q2"]:
        owner = run(create_user, f"owner-{key}", PASSWORD, Role.OWNER, must_change_password=False)
        made[key] = run(Restaurant(name=f"Shop {key}", slug=key, owner_id=owner.id).insert)
    for name, permissions in [("qr-waiter", [Permission.VIEW_ORDERS]), ("qr-manager", [Permission.MANAGE_TABLES])]:
        run(create_user, name, PASSWORD, Role.STAFF, must_change_password=False,
            restaurant_id=made["q1"].id, permissions=permissions)
    return made


@pytest.fixture
def owner(client, shops):
    return sign_in(client, "owner-q1")


def add(client, headers, label):
    return client.post(URL, json={"label": label}, headers=headers)


def by_label(response, label):
    return next(t for t in response.json() if t["label"] == label)


def page(client, table):
    return client.get(f"/api/public/tables/{table['qr_token']}")


def test_add_tables_in_natural_order_with_their_own_codes(client, owner):
    assert client.post(f"{URL}/many", json={"count": 10}, headers=owner).status_code == 201
    listed = add(client, owner, "Terrace").json()
    assert [t["label"] for t in listed] == [str(n) for n in range(1, 11)] + ["Terrace"]
    assert len({t["qr_token"] for t in listed}) == 11
    more = client.post(f"{URL}/many", json={"count": 2}, headers=owner).json()
    assert [t["label"] for t in more][-3:] == ["11", "12", "Terrace"]


def test_names_must_be_unique_within_the_restaurant_only(client, owner):
    assert add(client, owner, "Bar").status_code == 201
    assert add(client, owner, " Bar ").status_code == 409
    assert add(client, sign_in(client, "owner-q2"), "Bar").status_code == 201


def test_a_scan_opens_the_menu_for_that_exact_table(client, owner):
    table = by_label(add(client, owner, "Window"), "Window")
    menu = client.post("/api/menu/categories", json={"name": "Snacks"}, headers=owner).json()
    category = menu["categories"][-1]["id"]
    client.post("/api/menu/items", json={"category_id": category, "name": "Samosa", "price": 2000}, headers=owner)
    client.post("/api/menu/categories", json={"name": "Empty one"}, headers=owner)

    body = page(client, table).json()
    assert (body["restaurant_name"], body["table_label"], body["currency"]) == ("Shop q1", "Window", "INR")
    assert [c["name"] for c in body["categories"]] == ["Snacks"]
    assert body["categories"][0]["items"][0]["name"] == "Samosa"
    assert not {"owner_id", "plan_expires_on", "status"} & set(body)


def test_a_new_code_kills_the_old_one_and_rename_keeps_it(client, owner):
    table = by_label(add(client, owner, "Roof"), "Roof")
    renamed = by_label(client.patch(f"{URL}/{table['id']}", json={"label": "Roof 2"}, headers=owner), "Roof 2")
    assert renamed["qr_token"] == table["qr_token"]
    fresh = by_label(client.post(f"{URL}/{table['id']}/new-qr", headers=owner), "Roof 2")
    assert page(client, table).status_code == 404
    assert page(client, fresh).json()["table_label"] == "Roof 2"


def test_delete_but_not_with_an_open_order(client, owner, shops, run):
    table = by_label(add(client, owner, "Busy"), "Busy")
    order = run(Order(restaurant_id=shops["q1"].id, table_id=PydanticObjectId(table["id"])).insert)
    assert client.delete(f"{URL}/{table['id']}", headers=owner).status_code == 409
    run(order.delete)
    assert client.delete(f"{URL}/{table['id']}", headers=owner).status_code == 200
    assert page(client, table).status_code == 404


def test_who_can_manage_tables(client, shops, owner):
    assert client.get(URL).status_code == 401
    assert client.get(URL, headers=sign_in(client, "qr-waiter")).status_code == 403
    assert client.get(URL, headers=sign_in(client, "qr-manager")).status_code == 200
    table = by_label(add(client, owner, "Mine"), "Mine")
    other = sign_in(client, "owner-q2")
    assert client.post(f"{URL}/{table['id']}/new-qr", headers=other).status_code == 404
    assert client.delete(f"{URL}/{table['id']}", headers=other).status_code == 404


def test_paused_restaurant_shows_nothing(client, shops, run):
    other = sign_in(client, "owner-q2")
    table = by_label(add(client, other, "P1"), "P1")
    assert page(client, table).status_code == 200
    shop = run(Restaurant.get, shops["q2"].id)
    shop.status = RestaurantStatus.SUSPENDED
    run(shop.save)
    assert page(client, table).status_code == 404
