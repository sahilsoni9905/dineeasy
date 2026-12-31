"""Tells open panels that something changed. It sends no data: the panel then asks for it."""

from beanie import PydanticObjectId
from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.api.deps import has_permission
from app.core.security import read_access_token
from app.models.session import Session
from app.models.user import Permission, Role, User
from app.services.accounts import is_locked, restaurants_of

router = APIRouter()

ADMIN_ROOM = "admin"


class LiveHub:
    """Open connections per restaurant. Kept in memory, so run one server process."""

    def __init__(self) -> None:
        self.rooms: dict[str, set[WebSocket]] = {}

    async def changed(self, restaurant_id: PydanticObjectId) -> None:
        await self.send(str(restaurant_id), "changed")

    async def send(self, room: str, message: str) -> None:
        for socket in list(self.rooms.get(room, ())):
            try:
                await socket.send_text(message)
            except Exception:
                self.rooms[room].discard(socket)


async def allowed_room(token: str, websocket: WebSocket) -> str | None:
    payload = read_access_token(token, websocket.app.state.settings)
    if payload is None:
        return None
    session = await Session.get(PydanticObjectId(payload["sid"]))
    user = await User.get(PydanticObjectId(payload["sub"]))
    if session is None or user is None or not user.is_active or user.must_change_password:
        return None
    if user.role == Role.SUPER_ADMIN:
        return ADMIN_ROOM  # only told that some chat changed
    if not has_permission(user, Permission.VIEW_ORDERS) or await is_locked(user):
        return None
    restaurants = await restaurants_of(user)
    return str(restaurants[0].id) if restaurants else None


@router.websocket("/live")
async def live(websocket: WebSocket) -> None:
    await websocket.accept()
    hub: LiveHub = websocket.app.state.live
    room = None
    try:
        # The token comes as the first message, so it never appears in an address or a log.
        room = await allowed_room(await websocket.receive_text(), websocket)
        if room is None:
            await websocket.close(code=4401)
            return
        hub.rooms.setdefault(room, set()).add(websocket)
        await websocket.send_text("ready")
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        if room:
            hub.rooms.get(room, set()).discard(websocket)
