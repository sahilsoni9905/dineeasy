"""Super Admin: create and manage restaurants. There is no other way to get an account."""

import re
from datetime import date, datetime
from typing import Annotated
from zoneinfo import available_timezones

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, StringConstraints, field_validator
from pymongo.errors import DuplicateKeyError

from app.api.deps import require_role
from app.core.security import hash_password, new_temporary_password
from app.models import DOCUMENT_MODELS
from app.models.base import TenantDocument, utcnow
from app.models.restaurant import Restaurant, RestaurantStatus
from app.models.session import Session
from app.models.system import AuditLog
from app.models.user import Role, User
from app.services.accounts import create_user, normalise_username, restaurant_state
from app.services.images import delete_folder
from app.services.money import keep_prices_on_currency_change

Admin = Annotated[User, Depends(require_role(Role.SUPER_ADMIN))]
router = APIRouter(prefix="/admin/restaurants", tags=["super admin"])

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=80)]
Phone = Annotated[str, StringConstraints(pattern=r"^\+[1-9]\d{6,14}$")]
Country = Annotated[str, StringConstraints(pattern=r"^[A-Z]{2}$")]
Currency = Annotated[str, StringConstraints(pattern=r"^[A-Z]{3}$")]


def check_timezone(value: str | None) -> str | None:
    if value is not None and value not in available_timezones():
        raise ValueError("Unknown time zone")
    return value


class CreateIn(BaseModel):
    name: Name
    owner_name: str = Field(default="", max_length=80)
    username: str = Field(default="", max_length=30)  # made from the name when empty
    phone: Phone | None = None
    country: Country = "IN"
    currency: Currency = "INR"
    timezone: str = "Asia/Kolkata"
    plan_expires_on: date | None = None

    _timezone = field_validator("timezone")(check_timezone)


class UpdateIn(BaseModel):
    name: Name | None = None
    owner_name: str | None = Field(default=None, max_length=80)
    phone: Phone | None = None
    country: Country | None = None
    currency: Currency | None = None
    timezone: str | None = None
    plan_expires_on: date | None = None
    status: RestaurantStatus | None = None

    _timezone = field_validator("timezone")(check_timezone)


class RestaurantOut(BaseModel):
    id: str
    name: str
    slug: str
    state: str  # active, suspended or expired
    status: RestaurantStatus
    plan_expires_on: date | None
    phone: str | None
    country: str
    currency: str
    timezone: str
    created_at: datetime
    owner_name: str
    owner_username: str
    owner_signed_in_once: bool


class CredentialsOut(BaseModel):
    """Shown once. Only a hash of the password is kept."""

    username: str
    temporary_password: str


class CreatedOut(CredentialsOut):
    restaurant: RestaurantOut


def to_out(restaurant: Restaurant, owner: User | None) -> RestaurantOut:
    copied = ["name", "slug", "status", "plan_expires_on", "phone", "country", "currency", "timezone", "created_at"]
    return RestaurantOut(
        id=str(restaurant.id),
        state=restaurant_state(restaurant),
        owner_name=owner.name if owner else "",
        owner_username=owner.username if owner else "",
        owner_signed_in_once=bool(owner and not owner.must_change_password),
        **{field: getattr(restaurant, field) for field in copied},
    )


def slugify(name: str) -> str:
    # Names in other scripts may leave nothing behind, so there is a fallback.
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:40].rstrip("-") or "restaurant"


async def free_value(base: str, taken) -> str:
    """base, base-2, base-3 ... whichever is not used yet."""
    value, number = base, 1
    while await taken(value):
        number += 1
        value = f"{base}-{number}"
    return value


async def find_restaurant(restaurant_id: PydanticObjectId) -> Restaurant:
    restaurant = await Restaurant.get(restaurant_id)
    if restaurant is None:
        raise HTTPException(404, "Restaurant not found")
    return restaurant


async def log(admin: User, action: str, restaurant: Restaurant, detail: str = "") -> None:
    await AuditLog(actor_id=admin.id, action=action, restaurant_id=restaurant.id, detail=detail).insert()


@router.get("")
async def list_restaurants(admin: Admin) -> list[RestaurantOut]:
    restaurants = await Restaurant.find_all().sort("-created_at").to_list()
    owners = await User.find({"_id": {"$in": [r.owner_id for r in restaurants]}}).to_list()
    by_id = {o.id: o for o in owners}
    return [to_out(r, by_id.get(r.owner_id)) for r in restaurants]


@router.post("", status_code=201)
async def create_restaurant(body: CreateIn, admin: Admin) -> CreatedOut:
    async def username_taken(value: str) -> bool:
        return await User.find_one(User.username == value) is not None

    async def slug_taken(value: str) -> bool:
        return await Restaurant.find_one(Restaurant.slug == value) is not None

    username = normalise_username(body.username)
    if not username:
        username = await free_value(slugify(body.name)[:24].rstrip("-"), username_taken)
    if not re.fullmatch(r"[a-z0-9._-]{3,30}", username):
        raise HTTPException(422, "Username: 3 to 30 letters, numbers, dot, dash or underscore")

    password = new_temporary_password()
    try:
        owner = await create_user(username, password, Role.OWNER, name=body.owner_name.strip())
    except DuplicateKeyError:
        raise HTTPException(409, "That username is already used")

    details = body.model_dump(exclude={"username", "owner_name", "plan_expires_on"})
    try:
        restaurant = await Restaurant(
            owner_id=owner.id,
            slug=await free_value(slugify(body.name), slug_taken),
            plan_expires_on=body.plan_expires_on.isoformat() if body.plan_expires_on else None,
            **details,
        ).insert()
    except Exception:
        await owner.delete()  # don't leave an account without a restaurant
        raise
    await log(admin, "restaurant.created", restaurant, restaurant.name)
    return CreatedOut(username=username, temporary_password=password, restaurant=to_out(restaurant, owner))


@router.patch("/{restaurant_id}")
async def update_restaurant(restaurant_id: PydanticObjectId, body: UpdateIn, request: Request, admin: Admin) -> RestaurantOut:
    restaurant = await find_restaurant(restaurant_id)
    owner = await User.get(restaurant.owner_id)
    changes = body.model_dump(exclude_unset=True)

    if "owner_name" in changes:
        owner_name = changes.pop("owner_name")
        if owner and owner_name is not None:
            owner.name = owner_name.strip()
            await owner.save()
    old_currency = restaurant.currency
    for field, value in changes.items():
        if value is None and field not in {"phone", "plan_expires_on"}:
            continue  # only these two can be cleared
        setattr(restaurant, field, value.isoformat() if isinstance(value, date) else value)
    restaurant.updated_at = utcnow()
    await keep_prices_on_currency_change(restaurant, old_currency)
    await restaurant.save()
    await log(admin, "restaurant.updated", restaurant, ", ".join(sorted(body.model_fields_set)))
    await request.app.state.live.send(str(restaurant.id), "announce")
    return to_out(restaurant, owner)


@router.post("/{restaurant_id}/reset-password")
async def reset_password(restaurant_id: PydanticObjectId, admin: Admin) -> CredentialsOut:
    restaurant = await find_restaurant(restaurant_id)
    owner = await User.get(restaurant.owner_id)
    if owner is None:
        raise HTTPException(404, "This restaurant has no owner account")
    password = new_temporary_password()
    owner.password_hash = hash_password(password)
    owner.must_change_password = True
    owner.updated_at = utcnow()
    await owner.save()
    await Session.find(Session.user_id == owner.id).delete()
    await log(admin, "owner.password_reset", restaurant, owner.username)
    return CredentialsOut(username=owner.username, temporary_password=password)


@router.delete("/{restaurant_id}", status_code=204)
async def delete_restaurant(
    restaurant_id: PydanticObjectId, confirm: str, request: Request, admin: Admin
) -> None:
    """Removes the restaurant and everything in it. It cannot be undone."""
    restaurant = await find_restaurant(restaurant_id)
    if confirm.strip() != restaurant.name:
        raise HTTPException(400, "Type the restaurant name exactly to delete it")
    await log(admin, "restaurant.deleted", restaurant, restaurant.name)

    people = await User.find(User.restaurant_id == restaurant.id).to_list()
    others = await Restaurant.find(
        Restaurant.owner_id == restaurant.owner_id, Restaurant.id != restaurant.id
    ).count()
    owner = await User.get(restaurant.owner_id)
    if owner and others == 0:
        people.append(owner)

    await restaurant.delete()
    delete_folder(request.app.state.settings.upload_dir, str(restaurant.id))
    for model in DOCUMENT_MODELS:
        if issubclass(model, TenantDocument):
            await model.find({"restaurant_id": restaurant.id}).delete()
    for person in people:
        await Session.find(Session.user_id == person.id).delete()
        await person.delete()
