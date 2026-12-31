"""Home page visitor counts."""

from app.models.user import Role
from app.services.accounts import create_user

PASSWORD = "site-pass-123"
PHONE = {"User-Agent": "Mozilla/5.0 (Linux; Android 14)"}
LAPTOP = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0)"}


def test_visitors_views_and_taps(client):
    client.portal.call(lambda: create_user("site-admin", PASSWORD, Role.SUPER_ADMIN, must_change_password=False))
    token = client.post("/api/auth/login", json={"username": "site-admin", "password": PASSWORD}).json()["access_token"]
    admin = {"Authorization": f"Bearer {token}"}
    assert client.get("/api/admin/site").status_code == 401

    def send(kind, headers):
        return client.post("/api/site/event", json={"kind": kind}, headers=headers).status_code

    for kind, who in [("view", PHONE), ("view", PHONE), ("view", LAPTOP), ("whatsapp", PHONE), ("whatsapp", PHONE)]:
        assert send(kind, who) == 204
    assert send("view", {"User-Agent": "Googlebot/2.1"}) == 204  # not counted
    assert send("other", PHONE) == 422

    found = client.get("/api/admin/site?days=7", headers=admin).json()
    assert (found["visitors"], found["views"], found["whatsapp"], found["email"]) == (2, 3, 1, 0)
    assert len(found["days"]) == 7 and found["today"] == found["days"][-1]
    assert client.get("/api/admin/site?days=8", headers=admin).status_code == 422
