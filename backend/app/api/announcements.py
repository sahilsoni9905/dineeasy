"""Popups and banners from Super Admin to all restaurants or chosen ones."""

from datetime import date, datetime
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel

from app.api.deps import require_role
from app.api.restaurant import my_restaurant
from app.models.base import utcnow
from app.models.restaurant import Restaurant
from app.models.system import Announcement, AuditLog
from app.models.user import Role, User
from app.services.images import MAX_BYTES, BadImage, delete_image, save_image

router = APIRouter(tags=["announcements"])

FOLDER = "announcements"

Admin = Annotated[User, Depends(require_role(Role.SUPER_ADMIN))]
Member = Annotated[User, Depends(require_role(Role.OWNER, Role.STAFF))]


class Notice(BaseModel):
    id: str
    title: str
    body: str
    image_url: str | None
    link_url: str | None
    link_label: str
    style: str


class AdminNotice(Notice):
    everyone: bool
    restaurants: list[str]  # names
    include_staff: bool
    ends_on: str | None
    active: bool
    closed: int  # how many people dismissed it
    created_at: datetime


class Patch(BaseModel):
    active: bool


def notice(a: Announcement) -> Notice:
    return Notice(id=str(a.id), **a.model_dump(include={"title", "body", "image_url", "link_url", "link_label", "style"}))


async def tell(request: Request, a: Announcement) -> None:
    hub = request.app.state.live
    rooms = list(hub.rooms) if a.everyone else [str(r) for r in a.restaurant_ids]
    for room in rooms:
        await hub.send(room, "announce")


async def shown_to(user: User, restaurant: Restaurant) -> list[Announcement]:
    query: dict = {"active": True, "closed_by": {"$ne": user.id}, "$or": [{"everyone": True}, {"restaurant_ids": restaurant.id}]}
    if user.role == Role.STAFF:
        query["include_staff"] = True
    today = datetime.now(ZoneInfo(restaurant.timezone)).date().isoformat()
    found = await Announcement.find(query).sort("-_id").limit(20).to_list()
    return [a for a in found if not a.ends_on or a.ends_on >= today]


@router.get("/announcements")
async def mine(user: Member) -> list[Notice]:
    return [notice(a) for a in await shown_to(user, await my_restaurant(user))]


@router.post("/announcements/{announcement_id}/close", status_code=204)
async def close(announcement_id: PydanticObjectId, user: Member) -> None:
    await Announcement.get_pymongo_collection().update_one({"_id": announcement_id}, {"$addToSet": {"closed_by": user.id}})


async def admin_list() -> list[AdminNotice]:
    found = await Announcement.find_all().sort("-_id").limit(100).to_list()
    names = {r.id: r.name for r in await Restaurant.find_all().to_list()}
    return [
        AdminNotice(
            **notice(a).model_dump(), restaurants=[names[r] for r in a.restaurant_ids if r in names],
            closed=len(a.closed_by), **a.model_dump(include={"everyone", "include_staff", "ends_on", "active", "created_at"}),
        )
        for a in found
    ]


@router.get("/admin/announcements")
async def list_all(admin: Admin) -> list[AdminNotice]:
    return await admin_list()


@router.post("/admin/announcements", status_code=201)
async def publish(
    request: Request,
    admin: Admin,
    title: Annotated[str, Form(max_length=80)],
    body: Annotated[str, Form(max_length=1000)] = "",
    style: Annotated[Literal["popup", "banner"], Form()] = "popup",
    everyone: Annotated[bool, Form()] = True,
    restaurant_ids: Annotated[str, Form()] = "",  # separated by commas
    include_staff: Annotated[bool, Form()] = False,
    ends_on: Annotated[date | None, Form()] = None,
    link_url: Annotated[str, Form(max_length=500)] = "",
    link_label: Annotated[str, Form(max_length=30)] = "",
    file: Annotated[UploadFile | None, File()] = None,
) -> list[AdminNotice]:
    title, body, link_url = title.strip(), body.strip(), link_url.strip()
    if not title:
        raise HTTPException(422, "Give it a title")
    if link_url and not link_url.startswith(("https://", "http://")):
        raise HTTPException(422, "The link must start with https://")
    targets: list[PydanticObjectId] = []
    if not everyone:
        ids = [value for value in restaurant_ids.split(",") if value]
        if not ids or not all(PydanticObjectId.is_valid(value) for value in ids):
            raise HTTPException(422, "Choose at least one restaurant")
        targets = [r.id for r in await Restaurant.find({"_id": {"$in": [PydanticObjectId(v) for v in ids]}}).to_list()]
        if len(targets) != len(set(ids)):
            raise HTTPException(404, "Restaurant not found")

    image_url = None
    if file is not None:
        try:
            image_url = save_image(request.app.state.settings.upload_dir, FOLDER, "chat", await file.read(MAX_BYTES + 1))
        except BadImage as error:
            raise HTTPException(400, str(error))
    made = await Announcement(
        title=title, body=body, style=style, everyone=everyone, restaurant_ids=targets, include_staff=include_staff,
        ends_on=ends_on.isoformat() if ends_on else None, link_url=link_url or None, link_label=link_label.strip(),
        image_url=image_url,
    ).insert()
    await AuditLog(actor_id=admin.id, action="announcement.published", detail=title).insert()
    await tell(request, made)
    return await admin_list()


async def find(announcement_id: PydanticObjectId) -> Announcement:
    found = await Announcement.get(announcement_id)
    if found is None:
        raise HTTPException(404, "Announcement not found")
    return found


@router.patch("/admin/announcements/{announcement_id}")
async def switch(announcement_id: PydanticObjectId, body: Patch, request: Request, admin: Admin) -> list[AdminNotice]:
    found = await find(announcement_id)
    await found.set({"active": body.active, "updated_at": utcnow()})
    await tell(request, found)
    return await admin_list()


@router.delete("/admin/announcements/{announcement_id}")
async def remove(announcement_id: PydanticObjectId, request: Request, admin: Admin) -> list[AdminNotice]:
    found = await find(announcement_id)
    delete_image(request.app.state.settings.upload_dir, found.image_url)
    await found.delete()
    await tell(request, found)
    return await admin_list()
