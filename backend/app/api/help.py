"""How-to videos. Super Admin keeps the list, restaurants watch."""

from typing import Annotated

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, StringConstraints, field_validator

from app.api.deps import require_role
from app.models.base import utcnow
from app.models.system import HelpVideo
from app.models.user import Role, User

router = APIRouter(tags=["help"])

Admin = Annotated[User, Depends(require_role(Role.SUPER_ADMIN))]
Member = Annotated[User, Depends(require_role(Role.OWNER, Role.STAFF))]


class VideoIn(BaseModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]
    description: str = Field(default="", max_length=300)
    url: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]

    @field_validator("url")
    @classmethod
    def web_link_only(cls, value: str) -> str:
        if not value.startswith(("https://", "http://")):
            raise ValueError("The link must start with https://")
        return value


class VideoOut(BaseModel):
    id: str
    title: str
    description: str
    url: str


async def videos() -> list[VideoOut]:
    found = await HelpVideo.find_all().sort("_id").limit(200).to_list()
    return [VideoOut(id=str(v.id), title=v.title, description=v.description, url=v.url) for v in found]


async def find(video_id: PydanticObjectId) -> HelpVideo:
    video = await HelpVideo.get(video_id)
    if video is None:
        raise HTTPException(404, "Video not found")
    return video


@router.get("/help")
async def watch(user: Member) -> list[VideoOut]:
    return await videos()


@router.get("/admin/help")
async def list_all(admin: Admin) -> list[VideoOut]:
    return await videos()


@router.post("/admin/help", status_code=201)
async def add(body: VideoIn, admin: Admin) -> list[VideoOut]:
    await HelpVideo(**body.model_dump()).insert()
    return await videos()


@router.put("/admin/help/{video_id}")
async def change(video_id: PydanticObjectId, body: VideoIn, admin: Admin) -> list[VideoOut]:
    video = await find(video_id)
    await video.set({**body.model_dump(), "updated_at": utcnow()})
    return await videos()


@router.delete("/admin/help/{video_id}")
async def remove(video_id: PydanticObjectId, admin: Admin) -> list[VideoOut]:
    await (await find(video_id)).delete()
    return await videos()
