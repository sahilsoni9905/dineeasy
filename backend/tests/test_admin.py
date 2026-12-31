"""Phase 3: Super Admin creates and manages restaurants."""

from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from beanie import PydanticObjectId

from app.models import AuditLog, MenuCategory, Restaurant, Table, User
from app.models.user import Role
from app.services.accounts import create_user

PASSWORD = "admin-pass-123"
URL = "/api/admin/restaurants"


@pytest.fixture(scope="module")
def admin(client):
    client.portal.call(
        lambda: create_user("boss", PASSWORD, Role.SUPER_ADMIN, must_change_password=False)
    )
    token = client.post("/api/auth/login", json={"username": "boss", "password": PASSWORD}).json()
    return {"Authorization": f"Bearer {token['access_token']}"}


def create(client, admin, **over):
    return client.post(URL, json={"name": "Test Cafe", **over}, headers=admin)


def login(client, username, password):
    return client.post("/api/auth/login", json={"username": username, "password": password})


def owner_of(client, admin, **over):
    """Create a restaurant, sign its owner in and replace the temporary password."""
    created = create(client, admin, **over).json()
    token = login(client, created["username"], created["temporary_password"]).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    body = {"current_password": created["temporary_password"], "new_password": "owner-own-pass"}
    assert client.post("/api/auth/change-password", json=body, headers=headers).status_code == 200
    return created, headers


def test_new_restaurant_gets_a_working_login(client, admin):
    response = create(client, admin, name="Sharma Cafe", owner_name="Ravi", phone="+919876543210")
    assert response.status_code == 201
    created = response.json()
    assert created["username"] == "sharma-cafe"
    assert created["restaurant"]["slug"] == "sharma-cafe"
    assert created["restaurant"]["state"] == "active"

    signed_in = login(client, created["username"], created["temporary_password"]).json()["user"]
    assert signed_in["role"] == "owner"
    assert signed_in["must_change_password"] is True
    assert signed_in["restaurant_name"] == "Sharma Cafe"

    listed = client.get(URL, headers=admin)
    assert created["temporary_password"] not in listed.text
    assert "password" not in listed.text


def test_same_name_gets_its_own_username_and_address(client, admin):
    first, second = (create(client, admin, name="Twin Diner").json() for _ in range(2))
    assert first["username"] != second["username"]
    assert first["restaurant"]["slug"] != second["restaurant"]["slug"]


def test_long_names_make_tidy_usernames(client, admin):
    created = create(client, admin, name="E2E Test Kitchen With A Long Name").json()
    assert created["username"] == "e2e-test-kitchen-with-a"


def test_names_in_other_scripts_work(client, admin):
    created = create(client, admin, name="शर्मा ढाबा")
    assert created.status_code == 201
    assert created.json()["restaurant"]["slug"].startswith("restaurant")


def test_bad_input_is_refused(client, admin):
    assert create(client, admin, username="taken.name").status_code == 201
    assert create(client, admin, username="Taken.Name").status_code == 409
    for bad in [{"username": "a b"}, {"phone": "98765"}, {"timezone": "Mars/Base"}, {"name": " "}]:
        assert create(client, admin, **bad).status_code == 422, bad


def test_only_super_admin_can_use_it(client, admin):
    _, owner = owner_of(client, admin)
    assert client.get(URL).status_code == 401
    assert client.get(URL, headers=owner).status_code == 403
    assert create(client, owner).status_code == 403


def test_suspend_and_activate(client, admin):
    created, owner = owner_of(client, admin)
    url = f"{URL}/{created['restaurant']['id']}"
    assert client.patch(url, json={"status": "suspended"}, headers=admin).json()["state"] == "suspended"
    assert client.get("/api/auth/me", headers=owner).status_code == 403
    assert client.patch(url, json={"status": "active"}, headers=admin).json()["state"] == "active"
    assert client.get("/api/auth/me", headers=owner).status_code == 200


def test_plan_end_date_locks_and_extending_unlocks(client, admin):
    created, owner = owner_of(client, admin)
    url = f"{URL}/{created['restaurant']['id']}"
    past = (date.today() - timedelta(days=3)).isoformat()
    assert client.patch(url, json={"plan_expires_on": past}, headers=admin).json()["state"] == "expired"
    assert client.get("/api/auth/me", headers=owner).status_code == 403
    cleared = client.patch(url, json={"plan_expires_on": None}, headers=admin).json()
    assert cleared["state"] == "active" and cleared["plan_expires_on"] is None
    assert client.get("/api/auth/me", headers=owner).status_code == 200


def test_reset_password_replaces_the_old_one(client, admin):
    created, owner = owner_of(client, admin)
    url = f"{URL}/{created['restaurant']['id']}/reset-password"
    new = client.post(url, headers=admin).json()
    assert client.get("/api/auth/me", headers=owner).status_code == 401
    assert login(client, new["username"], "owner-own-pass").status_code == 401
    assert login(client, new["username"], new["temporary_password"]).json()["user"]["must_change_password"]


def test_delete_needs_the_name_and_removes_only_that_restaurant(client, admin, run):
    gone, _ = owner_of(client, admin, name="Going Away")
    kept, _ = owner_of(client, admin, name="Staying Here")
    gone_id = PydanticObjectId(gone["restaurant"]["id"])
    kept_id = PydanticObjectId(kept["restaurant"]["id"])
    for restaurant_id, token in [(gone_id, "qr-gone"), (kept_id, "qr-kept")]:
        run(MenuCategory(restaurant_id=restaurant_id, name="Food").insert)
        run(Table(restaurant_id=restaurant_id, label="1", qr_token=token).insert)
    run(create_user, "gone-waiter", PASSWORD, Role.STAFF, restaurant_id=gone_id)

    url = f"{URL}/{gone_id}"
    assert client.delete(url, params={"confirm": "wrong"}, headers=admin).status_code == 400
    assert client.delete(url, params={"confirm": "Going Away"}, headers=admin).status_code == 204

    assert run(Restaurant.get, gone_id) is None
    for model in [MenuCategory, Table]:
        assert run(model.find({"restaurant_id": gone_id}).count) == 0
        assert run(model.find({"restaurant_id": kept_id}).count) == 1
    for username in [gone["username"], "gone-waiter"]:
        assert run(User.find_one, User.username == username) is None
    assert run(User.find_one, User.username == kept["username"]) is not None
    assert run(AuditLog.find(AuditLog.action == "restaurant.deleted").count) == 1


@pytest.mark.parametrize("days, warned", [(4, None), (3, 3), (2, 2), (1, 1), (0, 0)])
def test_owner_is_warned_three_days_before_the_plan_ends(client, admin, days, warned):
    zone = "Asia/Kolkata"
    ends = (datetime.now(ZoneInfo(zone)).date() + timedelta(days=days)).isoformat()
    _, owner = owner_of(client, admin, name=f"Warn {days}", timezone=zone, plan_expires_on=ends)
    plan = client.get("/api/restaurant/plan", headers=owner).json()
    assert plan == {"ends_on": ends if warned is not None else None, "days_left": warned}


def test_no_warning_without_an_end_date_or_for_the_admin(client, admin):
    _, owner = owner_of(client, admin, name="Forever Cafe")
    assert client.get("/api/restaurant/plan", headers=owner).json() == {"ends_on": None, "days_left": None}
    assert client.get("/api/restaurant/plan", headers=admin).status_code == 403

