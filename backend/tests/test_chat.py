"""Support chat between restaurant owners and Super Admin."""

import io

import pytest
from PIL import Image

from app.models import Restaurant
from app.models.user import Permission, Role
from app.services.accounts import create_user

PASSWORD = "chat-pass-123"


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
        made[key] = run(Restaurant(name=f"Chat {key}", slug=key, owner_id=owner.id).insert)
    run(create_user, "chat-manager", PASSWORD, Role.STAFF, must_change_password=False,
        restaurant_id=made["h1"].id, permissions=list(Permission))
    run(create_user, "chat-admin", PASSWORD, Role.SUPER_ADMIN, must_change_password=False)
    return made


@pytest.fixture
def owner(client, shops):
    return sign_in(client, "owner-h1")


@pytest.fixture
def admin(client, shops):
    return sign_in(client, "chat-admin")


def photo():
    data = io.BytesIO()
    Image.new("RGB", (3000, 2000), "red").save(data, "JPEG")
    return data.getvalue()


def test_a_conversation_both_ways(client, shops, owner, admin):
    rid = str(shops["h1"].id)
    sent = client.post("/api/chat", data={"text": "  Printer नहीं चल रहा 🙏 "}, headers=owner)
    assert sent.status_code == 201 and sent.json()["text"] == "Printer नहीं चल रहा 🙏"

    listed = client.get("/api/admin/chats", headers=admin).json()
    assert listed[0]["id"] == rid and listed[0]["unread"] == 1
    assert client.post(f"/api/admin/chats/{rid}/seen", params={"upto": sent.json()["id"]}, headers=admin).status_code == 204
    assert client.get("/api/admin/chats", headers=admin).json()[0]["unread"] == 0
    assert client.get("/api/chat", headers=owner).json()["messages"][0]["seen"] is True

    answer = client.post(f"/api/admin/chats/{rid}", data={"text": "Send a photo"}, headers=admin).json()
    assert client.get("/api/chat/unread", headers=owner).json() == {"count": 1}
    client.post("/api/chat/seen", params={"upto": answer["id"]}, headers=owner)
    assert client.get("/api/chat/unread", headers=owner).json() == {"count": 0}

    with_photo = client.post("/api/chat", files={"file": ("a.jpg", photo(), "image/jpeg")}, headers=owner).json()
    stored = client.get(with_photo["image_url"])
    assert stored.status_code == 200 and Image.open(io.BytesIO(stored.content)).size == (1600, 1067)
    assert client.get("/api/admin/chats", headers=admin).json()[0]["last_text"] == "📷 Photo"
    texts = [m["text"] for m in client.get(f"/api/admin/chats/{rid}", headers=admin).json()["messages"]]
    assert texts == ["Printer नहीं चल रहा 🙏", "Send a photo", ""]


def test_bad_messages_are_refused(client, shops, owner):
    assert client.post("/api/chat", data={"text": "   "}, headers=owner).status_code == 422
    assert client.post("/api/chat", data={"text": "x" * 2001}, headers=owner).status_code == 422
    video = {"file": ("v.mp4", b"\x00\x00\x00 ftypmp42", "video/mp4")}
    assert client.post("/api/chat", files=video, headers=owner).status_code == 400


def test_older_messages_come_in_pages(client, shops, admin):
    other = sign_in(client, "owner-h2")
    rid = str(shops["h2"].id)
    for n in range(55):
        client.post(f"/api/admin/chats/{rid}", data={"text": str(n)}, headers=admin)
    newest = client.get("/api/chat", headers=other).json()
    assert newest["more"] is True and [newest["messages"][0]["text"], newest["messages"][-1]["text"]] == ["5", "54"]
    older = client.get("/api/chat", params={"before": newest["messages"][0]["id"]}, headers=other).json()
    assert older["more"] is False and [m["text"] for m in older["messages"]] == ["0", "1", "2", "3", "4"]


def test_only_owner_and_admin(client, shops, owner, admin):
    manager = sign_in(client, "chat-manager")
    assert client.get("/api/chat", headers=manager).status_code == 403
    assert client.get("/api/admin/chats", headers=owner).status_code == 403
    assert client.get(f"/api/admin/chats/{shops['h2'].id}", headers=owner).status_code == 403
    mine = client.get("/api/chat", headers=sign_in(client, "owner-h2")).json()["messages"]
    assert all("Printer" not in m["text"] for m in mine)


def test_both_sides_are_told_at_once(client, shops, owner, admin):
    with client.websocket_connect("/api/live") as theirs, client.websocket_connect("/api/live") as mine:
        for socket, headers in ((theirs, admin), (mine, owner)):
            socket.send_text(headers["Authorization"].split()[1])
            assert socket.receive_text() == "ready"
        client.post("/api/chat", data={"text": "hello"}, headers=owner)
        assert theirs.receive_text() == "chat" and mine.receive_text() == "chat"
