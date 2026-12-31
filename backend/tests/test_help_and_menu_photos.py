"""Help videos, and sending menu photos for Super Admin to type in."""

import io

import pytest
from PIL import Image

from app.models import MenuRequest, Restaurant
from app.models.user import Permission, Role
from app.services.accounts import create_user

PASSWORD = "help-pass-123"


def sign_in(client, username):
    token = client.post("/api/auth/login", json={"username": username, "password": PASSWORD}).json()
    return {"Authorization": f"Bearer {token['access_token']}"}


@pytest.fixture(scope="module")
def shops(client):
    def run(func, *args, **kwargs):
        return client.portal.call(lambda: func(*args, **kwargs))

    made = {}
    for key in ["h1", "h2"]:
        owner = run(create_user, f"owner-{key}", PASSWORD, Role.OWNER, must_change_password=False)
        made[key] = run(Restaurant(name=f"Help {key}", slug=key, owner_id=owner.id).insert)
    run(create_user, "help-waiter", PASSWORD, Role.STAFF, must_change_password=False,
        restaurant_id=made["h1"].id, permissions=[Permission.VIEW_ORDERS])
    run(create_user, "help-admin", PASSWORD, Role.SUPER_ADMIN, must_change_password=False)
    return made


def photo():
    data = io.BytesIO()
    Image.new("RGB", (3000, 2000), "white").save(data, "JPEG")
    return {"file": ("menu.jpg", data.getvalue(), "image/jpeg")}


def test_only_admin_changes_videos_and_restaurants_see_them(client, shops):
    admin, owner = sign_in(client, "help-admin"), sign_in(client, "owner-h1")
    body = {"title": "How to add a QR", "url": "https://youtu.be/abc"}
    assert client.post("/api/admin/help", json=body, headers=owner).status_code == 403
    assert client.post("/api/admin/help", json={**body, "url": "javascript:alert(1)"}, headers=admin).status_code == 422
    made = client.post("/api/admin/help", json=body, headers=admin).json()[-1]
    for who in ["owner-h1", "help-waiter"]:
        assert client.get("/api/help", headers=sign_in(client, who)).json()[-1]["title"] == "How to add a QR"
    # The home page shows them too, without signing in.
    assert client.get("/api/site/videos").json()[-1]["title"] == "How to add a QR"
    changed = client.put(f"/api/admin/help/{made['id']}", json={**body, "title": "Tables and QR"}, headers=admin).json()
    assert changed[-1]["title"] == "Tables and QR"
    assert client.delete(f"/api/admin/help/{made['id']}", headers=admin).json() == []


def test_menu_photos_from_owner_to_admin(client, shops):
    admin, owner = sign_in(client, "help-admin"), sign_in(client, "owner-h1")
    assert client.get("/api/menu-request", headers=owner).json() is None
    assert client.post("/api/menu-request/send", json={}, headers=owner).status_code == 404
    client.post("/api/menu-request/photos", files=photo(), headers=owner)
    made = client.post("/api/menu-request/photos", files=photo(), headers=owner).json()
    assert made["status"] == "draft" and len(made["photos"]) == 2
    assert client.get("/api/admin/menu-requests", headers=admin).json() == []  # not sent yet

    removed = client.post("/api/menu-request/photos/remove", json={"url": made["photos"][0]}, headers=owner).json()
    assert removed["photos"] == made["photos"][1:]
    assert client.get(made["photos"][0]).status_code == 404
    client.post("/api/menu-request/send", json={"note": " Half plates too "}, headers=owner)
    waiting = client.get("/api/admin/menu-requests", headers=admin).json()
    assert [(w["restaurant_name"], w["note"], w["status"]) for w in waiting] == [("Help h1", "Half plates too", "sent")]

    done = client.post(f"/api/admin/menu-requests/{waiting[0]['id']}/done", headers=admin).json()
    assert done[0]["status"] == "done"
    assert client.get("/api/menu-request", headers=owner).json()["status"] == "done"
    fresh = client.post("/api/menu-request/photos", files=photo(), headers=owner).json()
    assert fresh["id"] != made["id"]


def test_admin_edits_a_chosen_menu_and_nobody_else_can_choose(client, shops):
    admin = sign_in(client, "help-admin")
    one = {**admin, "X-Restaurant-Id": str(shops["h1"].id)}
    assert client.post("/api/menu/categories", json={"name": "Typed by admin"}, headers=one).status_code == 201
    assert client.get("/api/menu", headers=admin).status_code == 404
    assert client.get("/api/menu", headers={**admin, "X-Restaurant-Id": "0" * 24}).status_code == 404
    # an owner naming another restaurant still only gets their own
    other = {**sign_in(client, "owner-h2"), "X-Restaurant-Id": str(shops["h1"].id)}
    assert client.get("/api/menu", headers=other).json()["categories"] == []
    waiter = {**sign_in(client, "help-waiter"), "X-Restaurant-Id": str(shops["h1"].id)}
    assert client.get("/api/menu", headers=waiter).status_code == 403
    assert client.post("/api/menu-request/photos", files=photo(), headers=waiter).status_code == 403
