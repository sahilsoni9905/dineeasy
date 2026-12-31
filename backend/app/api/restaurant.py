"""The signed-in user's own restaurant. Only the owner can change it."""

from datetime import date, datetime
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

from app.api.admin import Country, Currency, Name, Phone, check_timezone
from app.api.deps import require_role
from app.models.base import utcnow
from app.models.restaurant import OpeningHours, Restaurant
from app.models.user import Role, User
from app.services.accounts import restaurants_of
from app.services.images import MAX_BYTES, BadImage, delete_image, save_image
from app.services.money import keep_prices_on_currency_change

router = APIRouter(prefix="/restaurant", tags=["restaurant"])

GALLERY_LIMIT = 12
ImageKind = Literal["logo", "cover", "gallery"]
Owner = Annotated[User, Depends(require_role(Role.OWNER))]
Member = Annotated[User, Depends(require_role(Role.OWNER, Role.STAFF))]
Time = Annotated[str, StringConstraints(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")]


class Hours(OpeningHours):
    opens: Time
    closes: Time  # earlier than opens means it closes after midnight


class ProfileOut(BaseModel):
    name: str
    slug: str
    description: str
    logo_url: str | None
    cover_url: str | None
    gallery_urls: list[str]
    address: str
    map_url: str | None
    phone: str | None
    hours: list[OpeningHours]
    is_open: bool
    country: str
    currency: str
    timezone: str


class ProfileIn(BaseModel):
    # Anything else, such as status or plan date, is refused: those belong to Super Admin.
    model_config = ConfigDict(extra="forbid")

    name: Name | None = None
    description: str | None = Field(default=None, max_length=1000)
    address: str | None = Field(default=None, max_length=300)
    map_url: str | None = Field(default=None, max_length=500)
    phone: Phone | None = None
    hours: list[Hours] | None = Field(default=None, max_length=7)
    is_open: bool | None = None
    country: Country | None = None
    currency: Currency | None = None
    timezone: str | None = None

    _timezone = field_validator("timezone")(check_timezone)

    @field_validator("map_url")
    @classmethod
    def web_link_only(cls, value: str | None) -> str | None:
        if value and not value.startswith(("https://", "http://")):
            raise ValueError("The map link must start with https://")
        return value

    @field_validator("hours")
    @classmethod
    def one_entry_per_day(cls, value: list[Hours] | None):
        if value and len({h.day for h in value}) != len(value):
            raise ValueError("Each day can appear only once")
        return value


async def my_restaurant(user: Member) -> Restaurant:
    restaurants = await restaurants_of(user)
    if not restaurants:
        raise HTTPException(404, "No restaurant is linked to this account")
    return restaurants[0]  # branches come in version 2


Mine = Annotated[Restaurant, Depends(my_restaurant)]

WARN_DAYS = 3


class PlanOut(BaseModel):
    ends_on: str | None  # both empty until the warning period starts
    days_left: int | None  # 0 means today is the last day


@router.get("/plan")
async def plan(owner: Owner, restaurant: Mine) -> PlanOut:
    if restaurant.plan_expires_on:
        today = datetime.now(ZoneInfo(restaurant.timezone)).date()
        days = (date.fromisoformat(restaurant.plan_expires_on) - today).days
        if 0 <= days <= WARN_DAYS:
            return PlanOut(ends_on=restaurant.plan_expires_on, days_left=days)
    return PlanOut(ends_on=None, days_left=None)


def profile(restaurant: Restaurant) -> ProfileOut:
    return ProfileOut(**restaurant.model_dump(include=set(ProfileOut.model_fields)))


async def save(restaurant: Restaurant) -> ProfileOut:
    restaurant.updated_at = utcnow()
    await restaurant.save()
    return profile(restaurant)


@router.get("")
async def read(restaurant: Mine) -> ProfileOut:
    return profile(restaurant)


@router.patch("")
async def update(body: ProfileIn, owner: Owner, restaurant: Mine) -> ProfileOut:
    old_currency = restaurant.currency
    for field in body.model_fields_set:
        value = getattr(body, field)
        if value is None and field not in {"phone", "map_url"}:
            continue  # only these two can be cleared
        setattr(restaurant, field, value or None if field == "map_url" else value)
    await keep_prices_on_currency_change(restaurant, old_currency)
    return await save(restaurant)


@router.post("/images/{kind}")
async def upload(kind: ImageKind, file: UploadFile, request: Request, owner: Owner, restaurant: Mine) -> ProfileOut:
    if kind == "gallery" and len(restaurant.gallery_urls) >= GALLERY_LIMIT:
        raise HTTPException(400, f"You can add up to {GALLERY_LIMIT} gallery photos")
    root = request.app.state.settings.upload_dir
    data = await file.read(MAX_BYTES + 1)
    try:
        url = save_image(root, str(restaurant.id), kind, data)
    except BadImage as error:
        raise HTTPException(400, str(error))

    if kind == "gallery":
        restaurant.gallery_urls.append(url)
    else:
        delete_image(root, getattr(restaurant, f"{kind}_url"))
        setattr(restaurant, f"{kind}_url", url)
    return await save(restaurant)


@router.delete("/images")
async def remove(url: str, request: Request, owner: Owner, restaurant: Mine) -> ProfileOut:
    # Only a photo that belongs to this restaurant can be removed.
    if url == restaurant.logo_url:
        restaurant.logo_url = None
    elif url == restaurant.cover_url:
        restaurant.cover_url = None
    elif url in restaurant.gallery_urls:
        restaurant.gallery_urls.remove(url)
    else:
        raise HTTPException(404, "Photo not found")
    delete_image(request.app.state.settings.upload_dir, url)
    return await save(restaurant)
