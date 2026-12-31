"""Popups and banners from Super Admin."""

from datetime import date, timedelta

import pytest

from app.models import Restaurant
from app.models.user import Permission, Role
from app.services.accounts import create_user

PASSWORD = "notice-pass-123"
ADMIN_URL = "/api/admin/announcements"


def sign_in(client, username):
    token = client.post("/api/auth/login", json={"username": username, "password": PASSWORD}).json()
    return {"Authorization": f"Bearer {token['access_token']}"}


@pytest.fixture(scope="module")
def shops(client):
    def run(func, *args, **kwargs):
        return client.portal.call(lambda: func(*args, **kwargs))

    made = {}
    for key in ["n1", "n2"]:
        owner = run(create_user, f"owner-{key}", PASSWORD, Role.OWNER, must_change_password=False)
        made[key] = run(Restaurant(name=f"Notice {key}", slug=key, owner_id=owner.id).insert)
    run(create_user, "notice-waiter", PASSWORD, Role.STAFF, must_change_password=False,
        restaurant_id=made["n1"].id, permissions=[Permission.VIEW_ORDERS])
    run(create_user, "notice-admin", PASSWORD, Role.SUPER_ADMIN, must_change_password=False)
    return made


@pytest.fixture
def admin(client, shops):
    return sign_in(client, "notice-admin")


def publish(client, admin, title, **data):
    response = client.post(ADMIN_URL, data={"title": title, **data}, headers=admin)
    assert response.status_code == 201, response.text
    return next(a for a in response.json() if a["title"] == title)


def titles(client, username):
    return [a["title"] for a in client.get("/api/announcements", headers=sign_in(client, username)).json()]


def test_everyone_or_chosen_restaurants(client, shops, admin):
    publish(client, admin, "For all")
    chosen = publish(client, admin, "Only n2", everyone="false", restaurant_ids=str(shops["n2"].id))
    assert chosen["restaurants"] == ["Notice n2"]
    assert titles(client, "owner-n1") == ["For all"]
    assert titles(client, "owner-n2") == ["Only n2", "For all"]
    assert titles(client, "notice-waiter") == []
    publish(client, admin, "Team news", include_staff="true", style="banner")
    assert titles(client, "notice-waiter") == ["Team news"]


def test_closing_and_stopping(client, shops, admin):
    made = publish(client, admin, "Close me", everyone="false", restaurant_ids=str(shops["n1"].id))
    owner = sign_in(client, "owner-n1")
    assert client.post(f"/api/announcements/{made['id']}/close", headers=owner).status_code == 204
    assert "Close me" not in titles(client, "owner-n1")
    listed = client.get(ADMIN_URL, headers=admin).json()
    assert next(a for a in listed if a["id"] == made["id"])["closed"] == 1

    other = publish(client, admin, "Stop me", everyone="false", restaurant_ids=str(shops["n1"].id))
    client.patch(f"{ADMIN_URL}/{other['id']}", json={"active": False}, headers=admin)
    assert "Stop me" not in titles(client, "owner-n1")
    client.patch(f"{ADMIN_URL}/{other['id']}", json={"active": True}, headers=admin)
    assert "Stop me" in titles(client, "owner-n1")
    client.delete(f"{ADMIN_URL}/{other['id']}", headers=admin)
    assert "Stop me" not in titles(client, "owner-n1")


def test_end_date(client, shops, admin):
    publish(client, admin, "Over", ends_on=(date.today() - timedelta(days=2)).isoformat())
    publish(client, admin, "Running", ends_on=(date.today() + timedelta(days=2)).isoformat())
    seen = titles(client, "owner-n1")
    assert "Running" in seen and "Over" not in seen


def test_bad_input_and_other_people(client, shops, admin):
    post = lambda **data: client.post(ADMIN_URL, data={"title": "x", **data}, headers=admin).status_code
    assert post(title="   ") == 422
    assert post(everyone="false") == 422
    assert post(everyone="false", restaurant_ids="nonsense") == 422
    assert post(everyone="false", restaurant_ids="0" * 24) == 404
    assert post(link_url="javascript:alert(1)") == 422
    owner = sign_in(client, "owner-n1")
    assert client.get(ADMIN_URL, headers=owner).status_code == 403
    assert client.post(ADMIN_URL, data={"title": "x"}, headers=owner).status_code == 403


def test_open_panels_are_told(client, shops, admin):
    owner = sign_in(client, "owner-n1")
    with client.websocket_connect("/api/live") as socket:
        socket.send_text(owner["Authorization"].split()[1])
        assert socket.receive_text() == "ready"
        publish(client, admin, "Live one")
        assert socket.receive_text() == "announce"
