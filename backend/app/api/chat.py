"""Support chat. The restaurant owner writes to Super Admin, with text, emoji and photos."""

from datetime import datetime
from typing import Annotated

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel

from app.api.admin import find_restaurant
from app.api.deps import require_role
from app.api.live import ADMIN_ROOM
from app.api.restaurant import my_restaurant
from app.core.throttle import LoginThrottle
from app.models.restaurant import Restaurant
from app.models.system import ChatMessage
from app.models.user import Role, User
from app.services.accounts import restaurant_state
from app.services.images import MAX_BYTES, BadImage, save_image

router = APIRouter(tags=["chat"])

PAGE = 50
MAX_TEXT = 2000
limit = LoginThrottle(limit=30, window_seconds=300)

Owner = Annotated[User, Depends(require_role(Role.OWNER))]
Admin = Annotated[User, Depends(require_role(Role.SUPER_ADMIN))]
Text = Annotated[str, Form()]
Photo = Annotated[UploadFile | None, File()]


class MessageOut(BaseModel):
    id: str
    from_admin: bool
    text: str
    image_url: str | None
    seen: bool
    created_at: datetime


class Thread(BaseModel):
    messages: list[MessageOut]  # oldest first
    more: bool  # there are older ones


class Unread(BaseModel):
    count: int


class Conversation(BaseModel):
    id: str
    name: str
    state: str
    last_text: str
    last_at: datetime | None
    unread: int


def message_out(m: ChatMessage) -> MessageOut:
    return MessageOut(id=str(m.id), **m.model_dump(include={"from_admin", "text", "image_url", "seen", "created_at"}))


async def thread(restaurant: Restaurant, before: PydanticObjectId | None) -> Thread:
    query: dict = {"restaurant_id": restaurant.id}
    if before:
        query["_id"] = {"$lt": before}  # ids grow with time, so none are skipped or repeated
    found = await ChatMessage.find(query).sort("-_id").limit(PAGE + 1).to_list()
    return Thread(messages=[message_out(m) for m in reversed(found[:PAGE])], more=len(found) > PAGE)


async def tell(request: Request, restaurant: Restaurant) -> None:
    await request.app.state.live.send(str(restaurant.id), "chat")
    await request.app.state.live.send(ADMIN_ROOM, "chat")


async def add(request: Request, restaurant: Restaurant, user: User, text: str, file: UploadFile | None) -> MessageOut:
    text = text.strip()
    if len(text) > MAX_TEXT:
        raise HTTPException(422, f"A message can have up to {MAX_TEXT} letters")
    if not text and file is None:
        raise HTTPException(422, "Write something or add a photo")
    from_admin = user.role == Role.SUPER_ADMIN
    if not from_admin and limit.is_blocked(str(restaurant.id)):
        raise HTTPException(429, "Too many messages. Please wait a few minutes.")
    image_url = None
    if file is not None:
        try:
            image_url = save_image(request.app.state.settings.upload_dir, str(restaurant.id), "chat", await file.read(MAX_BYTES + 1))
        except BadImage as error:
            raise HTTPException(400, str(error))
    message = await ChatMessage(
        restaurant_id=restaurant.id, from_admin=from_admin, sender_id=user.id, text=text, image_url=image_url
    ).insert()
    limit.record(str(restaurant.id))
    await tell(request, restaurant)
    return message_out(message)


async def mark_seen(request: Request, restaurant: Restaurant, sent_by_admin: bool, upto: PydanticObjectId) -> None:
    """Only up to the newest message on screen, so a later one is not marked unread-and-gone."""
    result = await ChatMessage.get_pymongo_collection().update_many(
        {"restaurant_id": restaurant.id, "from_admin": sent_by_admin, "seen": False, "_id": {"$lte": upto}},
        {"$set": {"seen": True}},
    )
    if result.modified_count:
        await tell(request, restaurant)


# The restaurant owner's side.


@router.get("/chat")
async def my_thread(owner: Owner, before: PydanticObjectId | None = None) -> Thread:
    return await thread(await my_restaurant(owner), before)


@router.post("/chat", status_code=201)
async def write_to_support(request: Request, owner: Owner, text: Text = "", file: Photo = None) -> MessageOut:
    return await add(request, await my_restaurant(owner), owner, text, file)


@router.post("/chat/seen", status_code=204)
async def owner_saw(request: Request, owner: Owner, upto: PydanticObjectId) -> None:
    await mark_seen(request, await my_restaurant(owner), True, upto)


@router.get("/chat/unread")
async def unread(owner: Owner) -> Unread:
    restaurant = await my_restaurant(owner)
    return Unread(count=await ChatMessage.find({"restaurant_id": restaurant.id, "from_admin": True, "seen": False}).count())


# Super Admin's side.


@router.get("/admin/chats")
async def conversations(admin: Admin) -> list[Conversation]:
    """Every restaurant, those with the newest messages first."""
    cursor = await ChatMessage.get_pymongo_collection().aggregate([
        {"$sort": {"restaurant_id": 1, "_id": -1}},
        {"$group": {
            "_id": "$restaurant_id",
            "text": {"$first": "$text"},
            "at": {"$first": "$created_at"},
            "newest": {"$first": "$_id"},
            "unread": {"$sum": {"$cond": [{"$and": [{"$eq": ["$from_admin", False]}, {"$eq": ["$seen", False]}]}, 1, 0]}},
        }},
    ])
    last = {row["_id"]: row async for row in cursor}
    restaurants = await Restaurant.find_all().to_list()
    restaurants.sort(key=lambda r: r.name.lower())
    restaurants.sort(key=lambda r: str(last[r.id]["newest"]) if r.id in last else "", reverse=True)
    return [
        Conversation(
            id=str(r.id), name=r.name, state=restaurant_state(r),
            last_text=(last[r.id]["text"] or "📷 Photo") if r.id in last else "",
            last_at=last[r.id]["at"] if r.id in last else None,
            unread=last[r.id]["unread"] if r.id in last else 0,
        )
        for r in restaurants
    ]


@router.get("/admin/chats/{restaurant_id}")
async def their_thread(restaurant_id: PydanticObjectId, admin: Admin, before: PydanticObjectId | None = None) -> Thread:
    return await thread(await find_restaurant(restaurant_id), before)


@router.post("/admin/chats/{restaurant_id}", status_code=201)
async def reply(restaurant_id: PydanticObjectId, request: Request, admin: Admin, text: Text = "", file: Photo = None) -> MessageOut:
    return await add(request, await find_restaurant(restaurant_id), admin, text, file)


@router.post("/admin/chats/{restaurant_id}/seen", status_code=204)
async def admin_saw(restaurant_id: PydanticObjectId, request: Request, admin: Admin, upto: PydanticObjectId) -> None:
    await mark_seen(request, await find_restaurant(restaurant_id), False, upto)
