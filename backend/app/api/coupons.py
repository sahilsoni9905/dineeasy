"""Coupon settings and the coupon list (owner), and finding a customer's coupon while billing."""

from datetime import datetime
from typing import Annotated
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.api.deps import require_permission, require_role
from app.api.restaurant import my_restaurant
from app.models.base import utcnow
from app.models.order import Coupon
from app.models.user import Permission, Role, User
from app.services import coupons

router = APIRouter(prefix="/coupons", tags=["coupons"])

Owner = Annotated[User, Depends(require_role(Role.OWNER))]
Biller = Annotated[User, Depends(require_permission(Permission.MAKE_BILLS))]
Money = Annotated[int, Field(ge=0, le=1_000_000_000)]


class Settings(BaseModel):
    enabled: bool
    earn_min: Money
    amount: Money
    use_min: Money = 0


class CouponOut(BaseModel):
    code: str
    phone: str | None
    amount: int
    use_min: int
    expires_on: str
    status: str  # active, used or expired
    earned_bill: int
    used_bill: int | None
    used_on: str | None


class CouponList(BaseModel):
    settings: Settings
    currency: str
    valid_days: int
    coupons: list[CouponOut]  # newest first


class CheckIn(BaseModel):
    """A POST, so numbers stay out of server logs."""

    phone: str | None = Field(default=None, pattern=r"^\+[1-9]\d{6,14}$")
    code: str | None = Field(default=None, max_length=20)


def coupon_out(c: Coupon, restaurant) -> CouponOut:
    used = c.used_at.astimezone(ZoneInfo(restaurant.timezone)).date().isoformat() if c.used_at else None
    return CouponOut(
        code=c.code, phone=c.phone, amount=c.amount, use_min=c.use_min, expires_on=c.expires_on,
        status=coupons.status(c, coupons.today(restaurant)), earned_bill=c.earned_bill,
        used_bill=c.used_bill, used_on=used,
    )


@router.get("")
async def list_coupons(owner: Owner) -> CouponList:
    r = await my_restaurant(owner)
    found = await Coupon.find(Coupon.restaurant_id == r.id).sort("-created_at").limit(1000).to_list()
    return CouponList(
        settings=Settings(enabled=r.coupon_enabled, earn_min=r.coupon_earn_min, amount=r.coupon_amount, use_min=r.coupon_use_min),
        currency=r.currency,
        valid_days=coupons.VALID_DAYS,
        coupons=[coupon_out(c, r) for c in found],
    )


@router.put("/settings", status_code=204)
async def save_settings(body: Settings, owner: Owner) -> None:
    if body.enabled and not (body.earn_min and body.amount):
        raise HTTPException(422, "Enter the bill amount and the coupon value before turning coupons on")
    r = await my_restaurant(owner)
    r.coupon_enabled = body.enabled
    r.coupon_earn_min = body.earn_min
    r.coupon_amount = body.amount
    r.coupon_use_min = body.use_min
    r.updated_at = utcnow()
    await r.save()


@router.post("/check")
async def check(body: CheckIn, user: Biller) -> list[CouponOut]:
    """Coupons to offer on this bill: by code, or all that are still usable for a number."""
    r = await my_restaurant(user)
    if body.code:
        found = await Coupon.find(Coupon.restaurant_id == r.id, Coupon.code == coupons.clean_code(body.code)).to_list()
        return [coupon_out(c, r) for c in found]
    if not body.phone:
        return []
    found = await Coupon.find(Coupon.restaurant_id == r.id, Coupon.phone == body.phone).sort("expires_on").to_list()
    return [out for out in (coupon_out(c, r) for c in found) if out.status == "active"]
