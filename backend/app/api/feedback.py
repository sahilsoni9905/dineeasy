"""Reading diners' feedback."""

from datetime import datetime
from typing import Annotated

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.api.deps import require_permission, require_role
from app.api.restaurant import my_restaurant
from app.models.people import Feedback
from app.models.user import Permission, Role, User

router = APIRouter(tags=["feedback"])

Reader = Annotated[User, Depends(require_permission(Permission.VIEW_FEEDBACK))]
Admin = Annotated[User, Depends(require_role(Role.SUPER_ADMIN))]


class FeedbackOut(BaseModel):
    id: str
    rating: int
    comment: str
    name: str
    table_label: str
    created_at: datetime


async def latest(restaurant_id: PydanticObjectId) -> list[FeedbackOut]:
    found = await Feedback.find(Feedback.restaurant_id == restaurant_id).sort("-created_at").limit(100).to_list()
    return [
        FeedbackOut(id=str(f.id), **f.model_dump(include=set(FeedbackOut.model_fields) - {"id"}))
        for f in found
    ]


@router.get("/feedback")
async def my_feedback(reader: Reader) -> list[FeedbackOut]:
    return await latest((await my_restaurant(reader)).id)


@router.get("/admin/restaurants/{restaurant_id}/feedback")
async def restaurant_feedback(restaurant_id: PydanticObjectId, admin: Admin) -> list[FeedbackOut]:
    return await latest(restaurant_id)
