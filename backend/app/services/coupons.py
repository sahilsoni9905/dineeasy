"""Coupons: a fixed amount off the next visit."""

import secrets
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from app.models.base import utcnow
from app.models.order import Bill, BillCoupon, Coupon
from app.models.restaurant import Restaurant

VALID_DAYS = 30
LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # none that look alike


class CouponProblem(Exception):
    pass


def today(restaurant: Restaurant) -> date:
    return datetime.now(ZoneInfo(restaurant.timezone)).date()


def clean_code(code: str) -> str:
    return "".join(code.split()).upper()


def status(coupon: Coupon, on: date) -> str:
    if coupon.used_at:
        return "used"
    return "expired" if coupon.expires_on < on.isoformat() else "active"


async def redeemable(restaurant: Restaurant, code: str, subtotal: int) -> Coupon:
    coupon = await Coupon.find_one(Coupon.restaurant_id == restaurant.id, Coupon.code == clean_code(code))
    if coupon is None:
        raise CouponProblem("There is no coupon with this code")
    state = status(coupon, today(restaurant))
    if state == "used":
        raise CouponProblem(f"This coupon was already used on bill #{coupon.used_bill}")
    if state == "expired":
        raise CouponProblem("This coupon has expired")
    if subtotal < coupon.use_min:
        raise CouponProblem("The bill is below the minimum for this coupon")
    return coupon


def earned(restaurant: Restaurant, total: int, phone: str | None, before: BillCoupon | None) -> BillCoupon | None:
    """What a bill gives. The code stays the same when the bill is updated, as it may have been sent."""
    if not (restaurant.coupon_enabled and restaurant.coupon_amount and phone and total >= restaurant.coupon_earn_min):
        return None
    return BillCoupon(
        code=before.code if before else "".join(secrets.choice(LETTERS) for _ in range(6)),
        amount=restaurant.coupon_amount,
        use_min=restaurant.coupon_use_min,
        expires_on=(today(restaurant) + timedelta(days=VALID_DAYS)).isoformat(),
    )


async def claim(bill: Bill) -> bool:
    """Mark the coupon on this bill used, in one step, so it cannot be used twice."""
    result = await Coupon.get_pymongo_collection().update_one(
        {"restaurant_id": bill.restaurant_id, "code": bill.coupon_code, "used_at": None},
        {"$set": {"used_at": utcnow(), "used_bill": bill.number}},
    )
    return result.modified_count == 1


async def release(bill: Bill) -> None:
    await Coupon.get_pymongo_collection().update_one(
        {"restaurant_id": bill.restaurant_id, "code": bill.coupon_code, "used_bill": bill.number},
        {"$set": {"used_at": None, "used_bill": None}},
    )


async def save_earned(bill: Bill) -> None:
    await Coupon(
        restaurant_id=bill.restaurant_id, phone=bill.customer_phone, earned_bill=bill.number,
        **bill.new_coupon.model_dump(),
    ).insert()
