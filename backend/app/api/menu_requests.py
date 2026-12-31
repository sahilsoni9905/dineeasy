"""A restaurant sends photos of its menu and Super Admin types it in."""

from datetime import datetime
from typing import Annotated

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field

from app.api.deps import require_role
from app.api.live import ADMIN_ROOM
from app.api.menu import Mine
from app.models.base import utcnow
from app.models.restaurant import Restaurant
from app.models.system import MenuRequest
from app.models.user import Role, User
from app.services.images import MAX_BYTES, BadImage, delete_image, save_image

router = APIRouter(tags=["menu requests"])

PHOTO_LIMIT = 20

Admin = Annotated[User, Depends(require_role(Role.SUPER_ADMIN))]


class RequestOut(BaseModel):
    id: str
    status: str
    photos: list[str]
    note: str
    sent_at: datetime | None


class AdminRequestOut(RequestOut):
    restaurant_id: str
    restaurant_name: str


class SendIn(BaseModel):
    note: str = Field(default="", max_length=500)


class RemoveIn(BaseModel):
    url: str


def out(found: MenuRequest) -> RequestOut:
    return RequestOut(id=str(found.id), **found.model_dump(include={"status", "photos", "note", "sent_at"}))


async def latest(restaurant: Restaurant) -> MenuRequest | None:
    return await MenuRequest.find(MenuRequest.restaurant_id == restaurant.id).sort("-_id").first_or_none()


async def open_request(restaurant: Restaurant) -> MenuRequest:
    found = await latest(restaurant)
    if found is None or found.status == "done":
        raise HTTPException(404, "Add a photo of your menu first")
    return found


async def tell(request: Request, restaurant_id: PydanticObjectId) -> None:
    for room in (ADMIN_ROOM, str(restaurant_id)):
        await request.app.state.live.send(room, "menu")


@router.get("/menu-request")
async def mine(restaurant: Mine) -> RequestOut | None:
    found = await latest(restaurant)
    return out(found) if found else None


# One photo at a time, so a slow connection never has to send them all again.
@router.post("/menu-request/photos", status_code=201)
async def add_photo(file: UploadFile, request: Request, restaurant: Mine) -> RequestOut:
    found = await latest(restaurant)
    if found is None or found.status == "done":
        found = await MenuRequest(restaurant_id=restaurant.id).insert()
    if len(found.photos) >= PHOTO_LIMIT:
        raise HTTPException(400, f"You can send up to {PHOTO_LIMIT} photos")
    try:
        url = save_image(request.app.state.settings.upload_dir, str(restaurant.id), "menu", await file.read(MAX_BYTES + 1))
    except BadImage as error:
        raise HTTPException(400, str(error))
    found.photos.append(url)
    await found.save()
    if found.status == "sent":
        await tell(request, restaurant.id)
    return out(found)


@router.post("/menu-request/photos/remove")
async def remove_photo(body: RemoveIn, request: Request, restaurant: Mine) -> RequestOut:
    found = await open_request(restaurant)
    if body.url not in found.photos:
        raise HTTPException(404, "Photo not found")
    found.photos.remove(body.url)
    delete_image(request.app.state.settings.upload_dir, body.url)
    if not found.photos:
        found.status = "draft"  # nothing left to work from
    await found.save()
    await tell(request, restaurant.id)
    return out(found)


@router.post("/menu-request/send")
async def send(body: SendIn, request: Request, restaurant: Mine) -> RequestOut:
    found = await open_request(restaurant)
    if not found.photos:
        raise HTTPException(400, "Add a photo of your menu first")
    found.status, found.note, found.sent_at = "sent", body.note.strip(), utcnow()
    await found.save()
    await tell(request, restaurant.id)
    return out(found)


async def admin_list() -> list[AdminRequestOut]:
    """Waiting ones first (oldest at the top), then the last few finished."""
    waiting = await MenuRequest.find(MenuRequest.status == "sent").sort("sent_at").to_list()
    done = await MenuRequest.find(MenuRequest.status == "done").sort("-_id").limit(20).to_list()
    names = {r.id: r.name for r in await Restaurant.find_all().to_list()}
    return [
        AdminRequestOut(**out(r).model_dump(), restaurant_id=str(r.restaurant_id), restaurant_name=names[r.restaurant_id])
        for r in waiting + done
        if r.restaurant_id in names
    ]


@router.get("/admin/menu-requests")
async def list_all(admin: Admin) -> list[AdminRequestOut]:
    return await admin_list()


@router.post("/admin/menu-requests/{request_id}/done")
async def finish(request_id: PydanticObjectId, request: Request, admin: Admin) -> list[AdminRequestOut]:
    found = await MenuRequest.get(request_id)
    if found is None or found.status != "sent":
        raise HTTPException(404, "Request not found")
    found.status = "done"
    await found.save()
    await tell(request, found.restaurant_id)
    return await admin_list()
