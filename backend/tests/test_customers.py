"""Phase 12: customer follow-up."""

import itertools
from datetime import timedelta

import pytest

from app.models import Bill, Customer, Restaurant
from app.models.base import utcnow
from app.models.user import Permission, Role
from app.services.accounts import create_user

PASSWORD = "cust-pass-123"
URL = "/api/customers"
numbers = itertools.count(100)


def sign_in(client, username):
    token = client.post("/api/auth/login", json={"username": username, "password": PASSWORD}).json()
    return {"Authorization": f"Bearer {token['access_token']}"}


@pytest.fixture(scope="module")
def shops(client):
    def run(func, *args, **kwargs):
        return client.portal.call(lambda: func(*args, **kwargs))

    made = {}
    for key in ["c1", "c2"]:
        owner = run(create_user, f"owner-{key}", PASSWORD, Role.OWNER, must_change_password=False)
        made[key] = run(Restaurant(name=key, slug=key, owner_id=owner.id).insert)
    for name, permissions in {"cust-manager": [Permission.VIEW_CUSTOMERS], "cust-waiter": [Permission.VIEW_ORDERS]}.items():
        run(create_user, name, PASSWORD, Role.STAFF, must_change_password=False,
            restaurant_id=made["c1"].id, permissions=permissions)
    return made


@pytest.fixture
def owner(client, shops):
    return sign_in(client, "owner-c1")


def add(run, shop, days_ago, consent=True, **over):
    return run(Customer(
        restaurant_id=shop.id, phone=f"+9198000{next(numbers)}", visits=over.pop("visits", 1), marketing_consent=consent,
        last_visit_at=utcnow() - timedelta(days=days_ago), **over,
    ).insert)


def listed(client, headers, customer):
    found = client.get(URL, headers=headers).json()["customers"]
    return next((c for c in found if c["id"] == str(customer.id)), None)


def test_longest_absent_comes_first_with_days_counted(client, shops, owner, run):
    recent, old = add(run, shops["c1"], 3), add(run, shops["c1"], 45)
    data = client.get(URL, headers=owner).json()
    ids = [c["id"] for c in data["customers"]]
    assert ids.index(str(old.id)) < ids.index(str(recent.id))
    assert listed(client, owner, old)["days_since"] == 45
    assert data["settings"]["days"] == 30 and "{name}" in data["settings"]["message"]


def test_messaging_is_remembered_until_they_visit_again(client, shops, owner, run):
    customer = add(run, shops["c1"], 40)
    assert client.post(f"{URL}/{customer.id}/messaged", headers=owner).status_code == 204
    shown = listed(client, owner, customer)
    assert shown["messaged_since_visit"] and shown["messaged_on"]
    fresh = run(Customer.get, customer.id)
    run(fresh.set, {"last_visit_at": utcnow() + timedelta(seconds=1)})
    assert listed(client, owner, customer)["messaged_since_visit"] is False


def test_no_offer_without_agreement(client, shops, owner, run):
    customer = add(run, shops["c1"], 40, consent=False)
    assert client.post(f"{URL}/{customer.id}/messaged", headers=owner).status_code == 409
    client.patch(f"{URL}/{customer.id}", json={"marketing_consent": True, "name": "  Priya "}, headers=owner)
    assert listed(client, owner, customer)["name"] == "Priya"
    assert client.post(f"{URL}/{customer.id}/messaged", headers=owner).status_code == 204


def test_owner_changes_the_message_and_days(client, shops, owner):
    body = {"days": 45, "percent": 15, "message": "Hello {name}, {discount}% off at {restaurant}"}
    assert client.put(f"{URL}/settings", json=body, headers=owner).status_code == 204
    assert client.get(URL, headers=owner).json()["settings"] == body
    manager = sign_in(client, "cust-manager")
    assert client.get(URL, headers=manager).status_code == 200
    assert client.put(f"{URL}/settings", json=body, headers=manager).status_code == 403
    assert client.put(f"{URL}/settings", json={**body, "days": 0}, headers=owner).status_code == 422
    assert client.put(f"{URL}/settings", json={**body, "message": "  "}, headers=owner).status_code == 422


def test_forgetting_a_customer_clears_old_bills_too(client, shops, owner, run):
    customer = add(run, shops["c1"], 10)
    bill = run(Bill(
        restaurant_id=shops["c1"].id, order_id="1" * 24, number=1, table_label="1", lines=[], subtotal=0, total=0,
        public_token="forget-me", customer_phone=customer.phone, marketing_consent=True,
    ).insert)
    assert client.delete(f"{URL}/{customer.id}", headers=owner).status_code == 204
    assert listed(client, owner, customer) is None
    assert run(Bill.get, bill.id).customer_phone is None


def test_only_the_right_people(client, shops, owner, run):
    customer = add(run, shops["c1"], 40)
    assert client.get(URL, headers=sign_in(client, "cust-waiter")).status_code == 403
    other = sign_in(client, "owner-c2")
    assert client.get(URL, headers=other).json()["customers"] == []
    assert client.post(f"{URL}/{customer.id}/messaged", headers=other).status_code == 404
    assert client.patch(f"{URL}/{customer.id}", json={"name": "x"}, headers=other).status_code == 404
    assert client.delete(f"{URL}/{customer.id}", headers=other).status_code == 404


def test_whoever_bills_is_told_how_often_a_number_has_come(client, shops, owner, run):
    customer = add(run, shops["c1"], days_ago=3, visits=4, name="Asha")
    url = f"{URL}/visits"
    body = {"phone": customer.phone}
    assert client.post(url, json=body, headers=owner).json() == {
        "name": "Asha", "visits": 4, "days_since": 3, "last_visit_on": client.post(url, json=body, headers=owner).json()["last_visit_on"],
    }
    assert client.post(url, json={"phone": "+919999999999"}, headers=owner).json()["visits"] == 0
    assert client.post(url, json={"phone": "98765"}, headers=owner).status_code == 422
    # Another restaurant knows nothing about this number.
    other = sign_in(client, "owner-c2")
    assert client.post(url, json=body, headers=other).json()["visits"] == 0
    assert client.post(url, json=body).status_code == 401
    for name in ["cust-waiter", "cust-manager"]:  # neither makes bills
        assert client.post(url, json=body, headers=sign_in(client, name)).status_code == 403
