"""Phase 8: staff accounts and permissions."""

import pytest

from app.models import Restaurant
from app.models.user import Role
from app.services.accounts import create_user

PASSWORD = "staff-pass-123"
URL = "/api/staff"


def login(client, username, password=PASSWORD):
    return client.post("/api/auth/login", json={"username": username, "password": password})


def bearer(response):
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


@pytest.fixture(scope="module")
def shops(client):
    def run(func, *args, **kwargs):
        return client.portal.call(lambda: func(*args, **kwargs))

    for key in ["s1", "s2"]:
        owner = run(create_user, f"owner-{key}", PASSWORD, Role.OWNER, must_change_password=False)
        run(Restaurant(name=key, slug=key, owner_id=owner.id).insert)


@pytest.fixture
def owner(client, shops):
    return bearer(login(client, "owner-s1"))


def hire(client, owner, **over):
    """Add a person, then sign them in and set their own password."""
    created = client.post(URL, json={"name": "Ravi Kumar", **over}, headers=owner).json()
    headers = bearer(login(client, created["username"], created["temporary_password"]))
    body = {"current_password": created["temporary_password"], "new_password": PASSWORD}
    assert client.post("/api/auth/change-password", json=body, headers=headers).status_code == 200
    return created, headers


def test_new_staff_can_only_look_at_orders(client, owner):
    created, staff = hire(client, owner, job="Waiter")
    assert created["username"] == "ravi-kumar"
    assert created["staff"]["permissions"] == ["view_orders"]
    for path in ["/api/menu", "/api/tables", "/api/staff"]:
        assert client.get(path, headers=staff).status_code == 403, path
    assert client.patch("/api/restaurant", json={"is_open": False}, headers=staff).status_code == 403
    listed = client.get(URL, headers=owner)
    assert "password" not in listed.text


def test_permissions_apply_at_once(client, owner):
    created, staff = hire(client, owner)
    url = f"{URL}/{created['staff']['id']}"
    client.patch(url, json={"permissions": ["edit_menu"]}, headers=owner)
    assert client.get("/api/menu", headers=staff).status_code == 200
    assert client.get("/api/tables", headers=staff).status_code == 403
    client.patch(url, json={"permissions": []}, headers=owner)
    assert client.get("/api/menu", headers=staff).status_code == 403


def test_needed_permissions_are_added_and_unknown_ones_refused(client, owner):
    created, _ = hire(client, owner, permissions=["give_discounts"])
    assert created["staff"]["permissions"] == ["view_orders", "make_bills", "give_discounts"]
    for bad in [["manage_staff"], ["super_admin"]]:
        assert client.post(URL, json={"name": "Bad", "permissions": bad}, headers=owner).status_code == 422


def test_disable_reset_and_delete(client, owner):
    created, staff = hire(client, owner)
    name, url = created["username"], f"{URL}/{created['staff']['id']}"

    client.patch(url, json={"is_active": False}, headers=owner)
    assert client.get("/api/auth/me", headers=staff).status_code == 401
    assert login(client, name).status_code == 401
    client.patch(url, json={"is_active": True}, headers=owner)

    new = client.post(f"{url}/reset-password", headers=owner).json()
    assert login(client, name).status_code == 401
    assert login(client, name, new["temporary_password"]).json()["user"]["must_change_password"]

    assert client.delete(url, headers=owner).status_code == 204
    assert login(client, name, new["temporary_password"]).status_code == 401


def test_usernames_are_unique_and_short_names_work(client, owner):
    first = client.post(URL, json={"name": "Al"}, headers=owner).json()
    second = client.post(URL, json={"name": "Al"}, headers=owner).json()
    assert first["username"] != second["username"] and len(first["username"]) >= 3
    assert client.post(URL, json={"name": "X Y", "username": "owner-s2"}, headers=owner).status_code == 409


def test_one_owner_cannot_touch_anothers_staff(client, owner):
    created, _ = hire(client, owner)
    url = f"{URL}/{created['staff']['id']}"
    other = bearer(login(client, "owner-s2"))
    assert client.get(URL, headers=other).json() == []
    assert client.patch(url, json={"permissions": []}, headers=other).status_code == 404
    assert client.post(f"{url}/reset-password", headers=other).status_code == 404
    assert client.delete(url, headers=other).status_code == 404
