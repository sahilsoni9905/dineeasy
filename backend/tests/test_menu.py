"""Phase 5: menu management."""

import io

import pytest
from PIL import Image

from app.models import MenuItem, Restaurant
from app.models.user import Permission, Role
from app.services.accounts import create_user

PASSWORD = "menu-pass-123"
URL = "/api/menu"


def sign_in(client, username):
    token = client.post("/api/auth/login", json={"username": username, "password": PASSWORD}).json()
    return {"Authorization": f"Bearer {token['access_token']}"}


@pytest.fixture(scope="module")
def shops(client):
    def run(func, *args, **kwargs):
        return client.portal.call(lambda: func(*args, **kwargs))

    for key in ["m1", "m2"]:
        owner = run(create_user, f"owner-{key}", PASSWORD, Role.OWNER, must_change_password=False)
        shop = run(Restaurant(name=key, slug=key, owner_id=owner.id).insert)
        if key == "m1":
            for name, permissions in [("menu-waiter", [Permission.VIEW_ORDERS]), ("menu-chef", [Permission.EDIT_MENU])]:
                run(create_user, name, PASSWORD, Role.STAFF, must_change_password=False,
                    restaurant_id=shop.id, permissions=permissions)


@pytest.fixture
def owner(client, shops):
    return sign_in(client, "owner-m1")


def category(client, headers, name="Starters"):
    menu = client.post(f"{URL}/categories", json={"name": name}, headers=headers).json()
    return menu["categories"][-1]["id"]


def dish(client, headers, category_id, **over):
    body = {"category_id": category_id, "name": "Momos", "price": 12000, **over}
    return client.post(f"{URL}/items", json=body, headers=headers)


def find(client, headers, category_id):
    menu = client.get(URL, headers=headers).json()
    return next((c for c in menu["categories"] if c["id"] == category_id), None)


def photo(client, headers, item_id):
    out = io.BytesIO()
    Image.new("RGB", (1600, 1600), "green").save(out, "JPEG")
    files = {"file": ("a.jpg", out.getvalue(), "image/jpeg")}
    return client.post(f"{URL}/items/{item_id}/photo", files=files, headers=headers)


def on_disk(client, url):
    return (client.app.state.settings.upload_dir / url.removeprefix("/api/uploads/")).exists()


def test_add_edit_and_sell_out_a_dish(client, owner):
    cat = category(client, owner)
    item = dish(client, owner, cat, description="Steamed", is_veg=False).json()
    assert item["price"] == 12000 and item["is_veg"] is False

    url = f"{URL}/items/{item['id']}"
    changed = client.patch(url, json={"sold_out": True}, headers=owner).json()
    assert changed["sold_out"] is True and changed["description"] == "Steamed"
    assert find(client, owner, cat)["items"][0]["sold_out"] is True


def test_sizes_set_the_shown_price_and_addons_are_kept(client, owner):
    cat = category(client, owner, "Pizza")
    sizes = [{"name": "Large", "price": 40000}, {"name": "Small", "price": 25000}]
    item = dish(client, owner, cat, price=1, sizes=sizes, addons=[{"name": "Extra cheese", "price": 5000}]).json()
    assert item["price"] == 25000
    assert [s["name"] for s in item["sizes"]] == ["Large", "Small"]
    assert item["addons"][0]["price"] == 5000


def test_bad_dishes_are_refused(client, owner):
    cat = category(client, owner)
    for bad in [{"name": " "}, {"price": -1}, {"sizes": [{"name": "", "price": 1}]}, {"price": 10**12}]:
        assert dish(client, owner, cat, **bad).status_code == 422, bad


def test_reordering(client, owner):
    cat = category(client, owner, "Drinks")
    ids = [dish(client, owner, cat, name=n).json()["id"] for n in ["a", "b", "c"]]
    url = f"{URL}/categories/{cat}/order"
    assert client.put(url, json={"ids": ids[::-1]}, headers=owner).status_code == 200
    assert [i["name"] for i in find(client, owner, cat)["items"]] == ["c", "b", "a"]
    assert client.put(url, json={"ids": ids[:2]}, headers=owner).status_code == 409

    all_ids = [c["id"] for c in client.get(URL, headers=owner).json()["categories"]]
    moved = client.put(f"{URL}/categories/order", json={"ids": all_ids[::-1]}, headers=owner).json()
    assert [c["id"] for c in moved["categories"]] == all_ids[::-1]


def test_moving_a_dish_to_another_category(client, owner):
    one, two = category(client, owner, "One"), category(client, owner, "Two")
    item = dish(client, owner, one).json()
    client.patch(f"{URL}/items/{item['id']}", json={"category_id": two}, headers=owner)
    assert find(client, owner, one)["items"] == []
    assert find(client, owner, two)["items"][0]["id"] == item["id"]


def test_photos_are_removed_with_their_dish_or_category(client, owner):
    cat = category(client, owner, "Photos")
    first, second = (dish(client, owner, cat).json()["id"] for _ in range(2))
    urls = [photo(client, owner, i).json()["photo_url"] for i in [first, second]]
    assert all(on_disk(client, u) for u in urls)
    assert client.delete(f"{URL}/items/{first}", headers=owner).status_code == 204
    assert not on_disk(client, urls[0])
    assert client.delete(f"{URL}/categories/{cat}", headers=owner).status_code == 200
    assert not on_disk(client, urls[1]) and find(client, owner, cat) is None


def test_who_can_edit_the_menu(client, shops, owner):
    assert client.get(URL).status_code == 401
    assert client.get(URL, headers=sign_in(client, "menu-waiter")).status_code == 403
    chef = sign_in(client, "menu-chef")
    assert dish(client, chef, category(client, chef, "Chef's")).status_code == 201


def test_one_restaurant_cannot_touch_anothers_menu(client, owner):
    cat = category(client, owner)
    item = dish(client, owner, cat).json()["id"]
    other = sign_in(client, "owner-m2")
    assert client.get(URL, headers=other).json()["categories"] == []
    assert client.patch(f"{URL}/items/{item}", json={"name": "x"}, headers=other).status_code == 404
    assert client.delete(f"{URL}/items/{item}", headers=other).status_code == 404
    assert client.delete(f"{URL}/categories/{cat}", headers=other).status_code == 404
    assert dish(client, other, cat).status_code == 404
    assert photo(client, other, item).status_code == 404
    # nor move their own dish into someone else's category
    mine = dish(client, other, category(client, other)).json()["id"]
    assert client.patch(f"{URL}/items/{mine}", json={"category_id": cat}, headers=other).status_code == 404


def test_changing_currency_keeps_the_shown_price(client, shops, run):
    other = sign_in(client, "owner-m2")
    cat = category(client, other, "Money")
    item = dish(client, other, cat, price=12000, addons=[{"name": "x", "price": 500}]).json()["id"]
    for currency, price, addon in [("JPY", 120, 5), ("KWD", 120000, 5000), ("INR", 12000, 500)]:
        assert client.patch("/api/restaurant", json={"currency": currency}, headers=other).status_code == 200
        saved = run(MenuItem.get, item)
        assert (saved.price, saved.addons[0].price) == (price, addon), currency
