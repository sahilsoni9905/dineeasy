"""Phase 11: attendance and salary."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from app.models import Restaurant
from app.models.people import Employee
from app.models.user import Permission, Role
from app.services.accounts import create_user
from app.services.payroll import base_pay

PASSWORD = "pay-pass-123"
URL = "/api/payroll"
TODAY = datetime.now(ZoneInfo("Asia/Kolkata")).date()
MONTH = f"{TODAY:%Y-%m}"
LAST = f"{TODAY.replace(day=1) - timedelta(days=1):%Y-%m}"


def sign_in(client, username):
    token = client.post("/api/auth/login", json={"username": username, "password": PASSWORD}).json()
    return {"Authorization": f"Bearer {token['access_token']}"}


@pytest.fixture(scope="module")
def shops(client):
    def run(func, *args, **kwargs):
        return client.portal.call(lambda: func(*args, **kwargs))

    made = {}
    for key in ["p1", "p2"]:
        owner = run(create_user, f"owner-{key}", PASSWORD, Role.OWNER, must_change_password=False)
        made[key] = run(Restaurant(name=key, slug=key, owner_id=owner.id, timezone="Asia/Kolkata").insert)
    for name, permissions in {"pay-clerk": [Permission.VIEW_SALARY], "pay-waiter": [Permission.VIEW_ORDERS]}.items():
        made[name] = run(create_user, name, PASSWORD, Role.STAFF, must_change_password=False,
                         restaurant_id=made["p1"].id, permissions=permissions)
    return made


@pytest.fixture
def owner(client, shops):
    return sign_in(client, "owner-p1")


def month(client, headers, which=LAST):
    return client.get(URL, params={"month": which}, headers=headers).json()


def hire(client, headers, name, **over):
    body = {"name": name, "wage": 3_000_000, "joined_on": "2025-01-01", **over}
    assert client.post(f"{URL}/employees", json=body, headers=headers).status_code == 201
    return next(p for p in month(client, headers, MONTH)["people"] if p["name"] == name)["id"]


def person(client, headers, pid, which=LAST):
    return next(p for p in month(client, headers, which)["people"] if p["id"] == pid)


def mark(client, headers, pid, day, status):
    return client.put(f"{URL}/attendance", json={"day": day, "marks": [{"employee_id": pid, "status": status}]}, headers=headers)


def entry(client, headers, pid, kind, amount, which=LAST):
    return client.post(f"{URL}/{pid}/{which}/entries", json={"kind": kind, "amount": amount}, headers=headers)


def pay(client, headers, pid, net, which=LAST):
    return client.post(f"{URL}/{pid}/{which}/pay", params={"net": net}, headers=headers)


@pytest.mark.parametrize("wage_type, wage, joined, month_, marks, base", [
    ("monthly", 3000000, "2025-01-01", "2026-04", {}, 3000000),
    ("monthly", 3000000, "2025-01-01", "2026-04", {"01": "absent", "02": "half_day", "03": "leave"}, 2850000),
    ("monthly", 3100000, "2026-01-17", "2026-01", {}, 1500000),  # joined mid month
    ("monthly", 3100000, "2026-02-01", "2026-01", {}, 0),
    ("monthly", 100, "2025-01-01", "2026-04", {"01": "absent"}, 97),
    ("daily", 50000, "2025-01-01", "2026-04", {"01": "present", "02": "half_day", "03": "leave", "04": "absent"}, 125000),
    ("daily", 50000, "2025-01-01", "2026-04", {}, 0),
])
def test_salary_arithmetic(client, wage_type, wage, joined, month_, marks, base):
    async def work_out():
        employee = Employee(restaurant_id="0" * 24, name="x", wage_type=wage_type, wage=wage, joined_on=joined)
        return base_pay(employee, month_, {f"{month_}-{day}": status for day, status in marks.items()})

    assert client.portal.call(work_out) == base


def test_a_month_from_attendance_to_payslip(client, shops, owner):
    pid = hire(client, owner, "Asha")
    days = month(client, owner)["days"]
    assert mark(client, owner, pid, f"{LAST}-02", "absent").status_code == 204
    assert mark(client, owner, pid, f"{LAST}-03", "half_day").status_code == 204
    assert mark(client, owner, pid, f"{LAST}-03", "present").status_code == 204  # corrected
    assert entry(client, owner, pid, "bonus", 100000).status_code == 201
    assert entry(client, owner, pid, "advance", 500000).status_code == 201
    assert entry(client, owner, pid, "deduction", 20000).status_code == 201

    salary = person(client, owner, pid)["salary"]
    base = (3_000_000 * (days - 1) * 2 + days) // (days * 2)
    assert (salary["absent"], salary["present"], salary["base"]) == (1, 1, base)
    assert salary["net"] == base + 100000 - 500000 - 20000

    assert pay(client, owner, pid, salary["net"] + 1).status_code == 409  # not what is owed now
    assert pay(client, owner, pid, salary["net"]).status_code == 204
    assert pay(client, owner, pid, salary["net"]).status_code == 409

    # Paid months do not move.
    assert mark(client, owner, pid, f"{LAST}-04", "absent").status_code == 409
    assert entry(client, owner, pid, "bonus", 1).status_code == 409
    first = person(client, owner, pid)["salary"]["entries"][0]["id"]
    assert client.delete(f"{URL}/{pid}/{LAST}/entries/{first}", headers=owner).status_code == 409
    client.patch(f"{URL}/employees/{pid}", json={"wage": 9_000_000}, headers=owner)
    assert person(client, owner, pid)["salary"]["net"] == salary["net"]
    assert client.delete(f"{URL}/employees/{pid}", headers=owner).status_code == 409

    assert client.delete(f"{URL}/{pid}/{LAST}/pay", headers=owner).status_code == 204
    assert person(client, owner, pid)["salary"]["base"] > salary["base"]  # new wage applies again
    assert client.delete(f"{URL}/{pid}/{LAST}/entries/{first}", headers=owner).status_code == 204
    assert person(client, owner, pid)["salary"]["bonus"] == 0


def test_advance_bigger_than_salary_cannot_be_paid(client, shops, owner):
    pid = hire(client, owner, "Bina", wage=1000)
    entry(client, owner, pid, "advance", 5000)
    net = person(client, owner, pid)["salary"]["net"]
    assert net == -4000
    assert "Advances" in pay(client, owner, pid, net).json()["detail"]


def test_dates_are_checked(client, shops, owner):
    pid = hire(client, owner, "Chetan", joined_on=f"{LAST}-10")
    tomorrow = (TODAY + timedelta(days=1)).isoformat()
    assert mark(client, owner, pid, tomorrow, "present").status_code == 422
    assert mark(client, owner, pid, f"{LAST}-09", "present").status_code == 422
    assert entry(client, owner, pid, "bonus", 1, "2099-01").status_code == 422
    assert pay(client, owner, pid, 0, "2099-01").status_code == 422
    assert client.get(URL, params={"month": "2026-13"}, headers=owner).status_code == 422
    assert all(p["id"] != pid for p in month(client, owner, "2025-01")["people"])  # not yet joined


def test_leaving_and_deleting(client, shops, owner):
    gone = hire(client, owner, "Deepa")
    mistake = hire(client, owner, "Extra")
    mark(client, owner, gone, f"{LAST}-05", "present")
    assert client.patch(f"{URL}/employees/{gone}", json={"is_active": False}, headers=owner).status_code == 204
    assert any(p["id"] == gone for p in month(client, owner, LAST)["people"])  # worked that month
    assert all(p["id"] != gone for p in month(client, owner, MONTH)["people"])
    assert client.delete(f"{URL}/employees/{mistake}", headers=owner).status_code == 204
    assert all(p["id"] != mistake for p in month(client, owner, MONTH)["people"])


def test_adding_from_a_staff_login_once(client, shops, owner):
    logins = month(client, owner, MONTH)["logins"]
    waiter = next(x for x in logins if x["id"] == str(shops["pay-waiter"].id))
    hire(client, owner, "Waiter Person", user_id=waiter["id"])
    assert all(x["id"] != waiter["id"] for x in month(client, owner, MONTH)["logins"])
    again = {"name": "Twice", "wage": 1, "joined_on": "2025-01-01", "user_id": waiter["id"]}
    assert client.post(f"{URL}/employees", json=again, headers=owner).status_code == 409


def test_who_may_see_salaries(client, shops, owner):
    pid = hire(client, owner, "Esha")
    assert client.get(URL, params={"month": MONTH}, headers=sign_in(client, "pay-clerk")).status_code == 200
    waiter = sign_in(client, "pay-waiter")
    assert client.get(URL, params={"month": MONTH}, headers=waiter).status_code == 403
    assert mark(client, waiter, pid, f"{LAST}-01", "present").status_code == 403

    other = sign_in(client, "owner-p2")
    assert month(client, other, MONTH)["people"] == []
    assert mark(client, other, pid, f"{LAST}-01", "present").status_code == 404
    assert entry(client, other, pid, "bonus", 1).status_code == 404
    assert client.patch(f"{URL}/employees/{pid}", json={"wage": 1}, headers=other).status_code == 404
    assert client.delete(f"{URL}/employees/{pid}", headers=other).status_code == 404


def test_wages_follow_a_change_of_currency(client, shops):
    other = sign_in(client, "owner-p2")
    client.post(f"{URL}/employees", json={"name": "Fay", "wage": 500000, "joined_on": "2025-01-01"}, headers=other)
    assert client.patch("/api/restaurant", json={"currency": "JPY"}, headers=other).status_code == 200
    assert month(client, other, MONTH)["people"][0]["wage"] == 5000
