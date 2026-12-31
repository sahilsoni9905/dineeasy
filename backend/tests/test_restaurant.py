"""Phase 4: the restaurant profile and its photos."""

import io

import pytest
from beanie import PydanticObjectId
from PIL import Image

from app.models.user import Role
from app.services.accounts import create_user

PASSWORD = "owner-pass-123"
URL = "/api/restaurant"


def sign_in(client, username):
    token = client.post("/api/auth/login", json={"username": username, "password": PASSWORD}).json()
    return {"Authorization": f"Bearer {token['access_token']}"}


@pytest.fixture(scope="module")
def people(client):
    """Two restaurants with their owners, and a waiter in the first."""
    from app.models import Restaurant

    def run(func, *args, **kwargs):
        return client.portal.call(lambda: func(*args, **kwargs))

    made = {}
    for key in ["one", "two"]:
        owner = run(create_user, f"owner-{key}", PASSWORD, Role.OWNER, must_change_password=False)
        made[key] = run(Restaurant(name=f"Cafe {key}", slug=f"cafe-{key}", owner_id=owner.id).insert)
    run(create_user, "waiter-one", PASSWORD, Role.STAFF, must_change_password=False, restaurant_id=made["one"].id)
    return made


@pytest.fixture
def owner(client, people):
    return sign_in(client, "owner-one")


def picture(size=(2000, 1000), fmt="JPEG"):
    out = io.BytesIO()
    exif = Image.Exif()
    exif[0x010F] = "SecretCameraMaker"
    Image.new("RGB", size, "orange").save(out, fmt, exif=exif)
    return out.getvalue()


def upload(client, headers, kind, data):
    return client.post(f"{URL}/images/{kind}", files={"file": ("photo.jpg", data, "image/jpeg")}, headers=headers)


def stored(client, url):
    return client.app.state.settings.upload_dir / url.removeprefix("/api/uploads/")


def test_owner_sets_up_the_profile(client, owner):
    hours = [{"day": d, "opens": "09:00", "closes": "23:00", "closed": d == 6} for d in range(7)]
    body = {
        "description": "Fresh chai", "address": "12 MG Road", "phone": "+919876543210",
        "map_url": "https://maps.google.com/?q=jaipur", "hours": hours, "is_open": False,
        "currency": "AED", "timezone": "Asia/Dubai", "country": "AE",
    }
    assert client.patch(URL, json=body, headers=owner).status_code == 200
    saved = client.get(URL, headers=owner).json()
    assert {key: saved[key] for key in body} == body


def test_bad_or_forbidden_fields_are_refused(client, owner):
    monday = {"day": 0, "opens": "09:00", "closes": "23:00"}
    for bad in [
        {"status": "active"},
        {"plan_expires_on": "2030-01-01"},
        {"slug": "other"},
        {"map_url": "javascript:alert(1)"},
        {"phone": "12345"},
        {"hours": [monday, monday]},
        {"hours": [{**monday, "opens": "25:00"}]},
    ]:
        assert client.patch(URL, json=bad, headers=owner).status_code == 422, bad


def test_staff_can_look_but_not_change(client, people):
    waiter = sign_in(client, "waiter-one")
    assert client.get(URL, headers=waiter).json()["name"] == "Cafe one"
    assert client.patch(URL, json={"is_open": True}, headers=waiter).status_code == 403
    assert upload(client, waiter, "logo", picture()).status_code == 403


def test_photo_is_shrunk_cleaned_and_served(client, owner):
    url = upload(client, owner, "cover", picture((3000, 1500))).json()["cover_url"]
    served = client.get(url)
    assert served.status_code == 200
    image = Image.open(io.BytesIO(served.content))
    assert image.format == "WEBP" and image.size == (1600, 800)
    assert b"SecretCameraMaker" not in served.content


def test_replacing_and_removing_deletes_the_old_file(client, owner):
    first = upload(client, owner, "logo", picture()).json()["logo_url"]
    second = upload(client, owner, "logo", picture(fmt="PNG")).json()["logo_url"]
    assert first != second and not stored(client, first).exists() and stored(client, second).exists()
    removed = client.delete(f"{URL}/images", params={"url": second}, headers=owner)
    assert removed.json()["logo_url"] is None and not stored(client, second).exists()


def test_only_real_photos_are_accepted(client, owner):
    for data in [b"<script>alert(1)</script>", picture(fmt="GIF"), b"x" * (10 * 1024 * 1024 + 1)]:
        assert upload(client, owner, "logo", data).status_code == 400


def test_gallery_has_a_limit(client, owner):
    for _ in range(12):
        assert upload(client, owner, "gallery", picture((50, 50))).status_code == 200
    assert upload(client, owner, "gallery", picture((50, 50))).status_code == 400


def test_one_owner_cannot_touch_anothers_photos(client, owner):
    theirs = upload(client, sign_in(client, "owner-two"), "logo", picture()).json()["logo_url"]
    assert client.delete(f"{URL}/images", params={"url": theirs}, headers=owner).status_code == 404
    assert stored(client, theirs).exists()
