"""Staff logins. Only the owner can create them or decide what they may do."""

import re
from typing import Annotated

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, StringConstraints
from pymongo.errors import DuplicateKeyError

from app.api.admin import CredentialsOut, free_value, slugify
from app.api.deps import require_role
from app.api.restaurant import my_restaurant
from app.core.security import hash_password, new_temporary_password
from app.models.base import utcnow
from app.models.restaurant import Restaurant
from app.models.session import Session
from app.models.system import AuditLog
from app.models.user import Permission, Role, User
from app.services.accounts import create_user, normalise_username

STAFF_LIMIT = 50

Owner = Annotated[User, Depends(require_role(Role.OWNER))]


async def owned_restaurant(owner: Owner) -> Restaurant:
    return await my_restaurant(owner)


Mine = Annotated[Restaurant, Depends(owned_restaurant)]
router = APIRouter(prefix="/staff", tags=["staff"])

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=60)]
Job = Annotated[str, StringConstraints(strip_whitespace=True, max_length=30)]


class CreateIn(BaseModel):
    name: Name
    job: Job = ""
    username: str = Field(default="", max_length=30)
    # A new person can only look at orders unless the owner says otherwise.
    permissions: list[Permission] = [Permission.VIEW_ORDERS]


class UpdateIn(BaseModel):
    name: Name | None = None
    job: Job | None = None
    permissions: list[Permission] | None = None
    is_active: bool | None = None


class StaffOut(BaseModel):
    id: str
    username: str
    name: str
    job: str
    permissions: list[Permission]
    is_active: bool
    signed_in_once: bool


class CreatedOut(CredentialsOut):
    staff: StaffOut


def complete(permissions: list[Permission]) -> list[Permission]:
    """Some permissions are useless without another, so add what they need."""
    chosen = set(permissions)
    if Permission.GIVE_DISCOUNTS in chosen:
        chosen.add(Permission.MAKE_BILLS)
    if chosen & {Permission.MAKE_BILLS, Permission.EDIT_ORDERS}:
        chosen.add(Permission.VIEW_ORDERS)
    return [p for p in Permission if p in chosen]


def staff_out(user: User) -> StaffOut:
    return StaffOut(
        id=str(user.id),
        signed_in_once=not user.must_change_password,
        **user.model_dump(include={"username", "name", "job", "permissions", "is_active"}),
    )


async def find_staff(restaurant: Restaurant, staff_id: PydanticObjectId) -> User:
    user = await User.find_one(User.id == staff_id, User.restaurant_id == restaurant.id, User.role == Role.STAFF)
    if user is None:
        raise HTTPException(404, "Staff member not found")
    return user


async def log(owner: User, restaurant: Restaurant, action: str, username: str) -> None:
    await AuditLog(actor_id=owner.id, restaurant_id=restaurant.id, action=action, detail=username).insert()


@router.get("")
async def list_staff(restaurant: Mine) -> list[StaffOut]:
    people = await User.find(User.restaurant_id == restaurant.id, User.role == Role.STAFF).sort("name").to_list()
    return [staff_out(p) for p in people]


@router.post("", status_code=201)
async def add_staff(body: CreateIn, owner: Owner, restaurant: Mine) -> CreatedOut:
    if await User.find(User.restaurant_id == restaurant.id, User.role == Role.STAFF).count() >= STAFF_LIMIT:
        raise HTTPException(400, f"You can add up to {STAFF_LIMIT} staff")

    username = normalise_username(body.username)
    if not username:
        base = slugify(body.name)[:20].rstrip("-")

        async def taken(value: str) -> bool:
            return await User.find_one(User.username == value) is not None

        username = await free_value(base if len(base) >= 3 else f"{base}-staff", taken)
    if not re.fullmatch(r"[a-z0-9._-]{3,30}", username):
        raise HTTPException(422, "Username: 3 to 30 letters, numbers, dot, dash or underscore")

    password = new_temporary_password()
    try:
        user = await create_user(
            username, password, Role.STAFF,
            name=body.name, job=body.job, restaurant_id=restaurant.id, permissions=complete(body.permissions),
        )
    except DuplicateKeyError:
        raise HTTPException(409, "That username is already used")
    await log(owner, restaurant, "staff.created", username)
    return CreatedOut(username=username, temporary_password=password, staff=staff_out(user))


@router.patch("/{staff_id}")
async def update_staff(staff_id: PydanticObjectId, body: UpdateIn, owner: Owner, restaurant: Mine) -> StaffOut:
    user = await find_staff(restaurant, staff_id)
    for field in body.model_fields_set:
        value = getattr(body, field)
        if value is not None:
            setattr(user, field, complete(value) if field == "permissions" else value)
    user.updated_at = utcnow()
    await user.save()
    if not user.is_active:
        await Session.find(Session.user_id == user.id).delete()
    await log(owner, restaurant, "staff.updated", user.username)
    return staff_out(user)


@router.post("/{staff_id}/reset-password")
async def reset_password(staff_id: PydanticObjectId, owner: Owner, restaurant: Mine) -> CredentialsOut:
    user = await find_staff(restaurant, staff_id)
    password = new_temporary_password()
    user.password_hash = hash_password(password)
    user.must_change_password = True
    await user.save()
    await Session.find(Session.user_id == user.id).delete()
    await log(owner, restaurant, "staff.password_reset", user.username)
    return CredentialsOut(username=user.username, temporary_password=password)


@router.delete("/{staff_id}", status_code=204)
async def delete_staff(staff_id: PydanticObjectId, owner: Owner, restaurant: Mine) -> None:
    user = await find_staff(restaurant, staff_id)
    await Session.find(Session.user_id == user.id).delete()
    await user.delete()
    await log(owner, restaurant, "staff.deleted", user.username)
