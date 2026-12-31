"""Phase 2: login, passwords and who can reach what."""

import itertools
from datetime import timedelta
from typing import Annotated

import pytest
from beanie import PydanticObjectId
from fastapi import Depends

from app.api.deps import require_permission, require_role
from app.core.config import Settings
from app.models.base import utcnow
from app.models.restaurant import Restaurant, RestaurantStatus
from app.models.session import Session
from app.models.user import Permission, Role, User
from app.services.accounts import create_user

PASSWORD = "temp-pass-123"
NEW_PASSWORD = "my-own-pass-456"
names = itertools.count()


@pytest.fixture(scope="module", autouse=True)
def area_routes(client):
    """Small routes that exist only in tests, to exercise the access rules."""
    app = client.app

    @app.get("/t/admin")
    async def admin_area(user: Annotated[User, Depends(require_role(Role.SUPER_ADMIN))]):
        return {}

    @app.get("/t/panel")
    async def panel_area(user: Annotated[User, Depends(require_role(Role.OWNER, Role.STAFF))]):
        return {}

    @app.get("/t/salary")
    async def salary_area(user: Annotated[User, Depends(require_permission(Permission.VIEW_SALARY))]):
        return {}


@pytest.fixture(autouse=True)
def fresh_cookies(client):
    client.cookies.clear()


@pytest.fixture
def make_user(run):
    def make(role=Role.OWNER, **fields):
        return run(create_user, f"user{next(names)}", PASSWORD, role, **fields)

    return make


def login(client, username, password=PASSWORD):
    return client.post("/api/auth/login", json={"username": username, "password": password})


def bearer(response):
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def change(client, headers, current=PASSWORD, new=NEW_PASSWORD):
    body = {"current_password": current, "new_password": new}
    return client.post("/api/auth/change-password", json=body, headers=headers)


def test_login_returns_token_and_protected_cookie(client, make_user):
    user = make_user()
    response = login(client, f"  {user.username.upper()} ")
    assert response.status_code == 200
    assert response.json()["user"]["role"] == "owner"
    assert "password_hash" not in response.text
    cookie = response.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=strict" in cookie


def test_password_is_not_stored_in_plain_text(make_user):
    assert make_user().password_hash.startswith("$argon2")


def test_wrong_password_and_unknown_user_look_the_same(client, make_user):
    wrong = login(client, make_user().username, "nope")
    unknown = login(client, "nobody-here", "nope")
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()


def test_guessing_is_blocked(client, make_user):
    user = make_user()
    for _ in range(5):
        assert login(client, user.username, "guess").status_code == 401
    assert login(client, user.username).status_code == 429


def test_there_is_no_sign_up(client):
    for path in ["/api/auth/register", "/api/auth/signup", "/api/users"]:
        assert client.post(path, json={}).status_code == 404


def test_temporary_password_must_be_changed_first(client, make_user):
    user = make_user()
    headers = bearer(login(client, user.username))
    assert client.get("/t/panel", headers=headers).status_code == 403
    assert client.get("/api/auth/me", headers=headers).json()["must_change_password"] is True

    assert change(client, headers, current="wrong").status_code == 400
    assert change(client, headers, new="short").status_code == 422
    assert change(client, headers, new=PASSWORD).status_code == 400
    assert change(client, headers).status_code == 200

    assert client.get("/t/panel", headers=headers).status_code == 200
    assert login(client, user.username).status_code == 401
    assert login(client, user.username, NEW_PASSWORD).status_code == 200


def test_changing_password_signs_out_other_devices(client, make_user):
    user = make_user()
    other_device = bearer(login(client, user.username))
    this_device = bearer(login(client, user.username))
    assert change(client, this_device).status_code == 200
    assert client.get("/api/auth/me", headers=other_device).status_code == 401
    assert client.get("/api/auth/me", headers=this_device).status_code == 200


def test_refresh_keeps_you_signed_in_and_logout_ends_it(client, make_user):
    headers = bearer(login(client, make_user().username))
    refreshed = client.post("/api/auth/refresh")
    assert refreshed.status_code == 200
    old_cookie = client.cookies.get("refresh_token")

    assert client.post("/api/auth/logout").status_code == 204
    # Neither the old token nor the old cookie works any more.
    assert client.get("/api/auth/me", headers=headers).status_code == 401
    client.cookies.set("refresh_token", old_cookie, path="/api/auth")
    assert client.post("/api/auth/refresh").status_code == 401


def test_expired_session_cannot_refresh(client, make_user, run):
    user = make_user()
    login(client, user.username)
    session = run(Session.find_one, Session.user_id == user.id)
    session.expires_at = utcnow() - timedelta(seconds=1)
    run(session.save)
    assert client.post("/api/auth/refresh").status_code == 401


def test_each_role_reaches_only_its_area(client, make_user, run):
    restaurant = run(Restaurant(name="A", slug="area", owner_id=PydanticObjectId()).insert)
    users = {
        "admin": make_user(Role.SUPER_ADMIN, must_change_password=False),
        "owner": make_user(Role.OWNER, must_change_password=False),
        "waiter": make_user(Role.STAFF, must_change_password=False, restaurant_id=restaurant.id),
        "manager": make_user(
            Role.STAFF,
            must_change_password=False,
            restaurant_id=restaurant.id,
            permissions=[Permission.VIEW_SALARY],
        ),
    }
    expected = {  # /t/admin, /t/panel, /t/salary
        "admin": [200, 403, 403],
        "owner": [403, 200, 200],
        "waiter": [403, 200, 403],
        "manager": [403, 200, 200],
    }
    for who, user in users.items():
        headers = bearer(login(client, user.username))
        got = [client.get(f"/t/{area}", headers=headers).status_code for area in ["admin", "panel", "salary"]]
        assert got == expected[who], who
    assert client.get("/t/panel").status_code == 401
    assert client.get("/t/panel", headers={"Authorization": "Bearer junk"}).status_code == 401


def test_suspended_restaurant_locks_owner_and_staff_at_once(client, make_user, run):
    owner = make_user(must_change_password=False)
    restaurant = run(Restaurant(name="B", slug="suspend", owner_id=owner.id).insert)
    staff = make_user(Role.STAFF, must_change_password=False, restaurant_id=restaurant.id)
    owner_headers = bearer(login(client, owner.username))

    restaurant.status = RestaurantStatus.SUSPENDED
    run(restaurant.save)

    assert client.get("/t/panel", headers=owner_headers).status_code == 403
    assert login(client, owner.username).status_code == 403
    assert login(client, staff.username).status_code == 403


def test_disabled_account_is_locked_at_once(client, make_user, run):
    user = make_user(must_change_password=False)
    headers = bearer(login(client, user.username))
    user.is_active = False
    run(user.save)
    assert client.get("/api/auth/me", headers=headers).status_code == 401
    assert login(client, user.username).status_code == 401


def test_production_refuses_to_start_without_a_secret():
    with pytest.raises(ValueError):
        Settings(environment="production", jwt_secret="")
