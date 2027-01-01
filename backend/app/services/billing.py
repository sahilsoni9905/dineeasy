"""Bill arithmetic and numbering."""

from decimal import ROUND_HALF_UP, Decimal

from beanie import PydanticObjectId

from app.models.order import Charge, Counter, OrderLine


def percent_of(amount: int, percent: float) -> int:
    exact = Decimal(amount) * Decimal(str(percent)) / 100
    return int(exact.quantize(Decimal(1), rounding=ROUND_HALF_UP))


def totals(lines: list[OrderLine], discount_percent: float, charges: list[tuple[str, float]], coupon: int = 0):
    """Discount, then coupon; each charge is worked out on what is left."""
    subtotal = sum(line.unit_price * line.quantity for line in lines)
    discount = percent_of(subtotal, discount_percent)
    coupon_off = min(coupon, subtotal - discount)
    rest = subtotal - discount - coupon_off
    applied = [Charge(name=name, percent=percent, amount=percent_of(rest, percent)) for name, percent in charges]
    return subtotal, discount, coupon_off, applied, rest + sum(c.amount for c in applied)


async def next_bill_number(restaurant_id: PydanticObjectId) -> int:
    counter = await Counter.get_pymongo_collection().find_one_and_update(
        {"restaurant_id": restaurant_id, "kind": "bill"},
        {"$inc": {"value": 1}},
        upsert=True,
        return_document=True,
    )
    return counter["value"]
