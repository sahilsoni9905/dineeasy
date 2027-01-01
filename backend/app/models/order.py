import secrets
from datetime import datetime
from enum import StrEnum

from beanie import PydanticObjectId
from pydantic import BaseModel, Field
from pymongo import ASCENDING, DESCENDING, IndexModel

from app.models.base import TenantDocument


class Table(TenantDocument):
    label: str
    qr_token: str  # random, goes inside the QR link; replace it to disable an old QR

    class Settings:
        name = "tables"
        indexes = [
            IndexModel([("qr_token", ASCENDING)], unique=True),
            IndexModel([("restaurant_id", ASCENDING), ("label", ASCENDING)], unique=True),
        ]


class OrderStatus(StrEnum):
    OPEN = "open"
    COMPLETED = "completed"
    CANCELLED = "cancelled"


class OrderLine(BaseModel):
    """A copy of the menu item at the time of ordering, so later menu edits don't change it."""

    id: str = Field(default_factory=lambda: secrets.token_hex(8))  # to edit one line safely
    menu_item_id: PydanticObjectId | None = None  # None for a hand-typed extra
    name: str
    unit_price: int = Field(ge=0)
    quantity: int = Field(ge=1)
    options: list[str] = []
    note: str = ""


class Order(TenantDocument):
    table_id: PydanticObjectId
    status: OrderStatus = OrderStatus.OPEN
    lines: list[OrderLine] = []
    customer_id: PydanticObjectId | None = None
    completed_at: datetime | None = None
    request_ids: list[str] = []  # sends already counted
    revision: int = 0  # goes up with every change, so a bill never misses a late item
    unseen: bool = False  # a diner ordered and no one has looked yet

    @property
    def total(self) -> int:
        return sum(line.unit_price * line.quantity for line in self.lines)

    class Settings:
        name = "orders"
        indexes = [
            # A table can have only one open order; later rounds are added to it.
            IndexModel(
                [("table_id", ASCENDING)],
                unique=True,
                partialFilterExpression={"status": OrderStatus.OPEN.value},
                name="one_open_order_per_table",
            ),
            IndexModel([("restaurant_id", ASCENDING), ("created_at", DESCENDING)]),
        ]


class Charge(BaseModel):
    """An extra percentage typed in on the bill, such as GST or a service charge."""

    name: str = Field(max_length=30)
    percent: float = Field(ge=0, le=100)
    amount: int = Field(ge=0)


class BillCoupon(BaseModel):
    """The coupon a bill gives for the next visit."""

    code: str
    amount: int = Field(gt=0)
    use_min: int = Field(default=0, ge=0)
    expires_on: str  # ISO date, the last day it works


class Bill(TenantDocument):
    order_id: PydanticObjectId
    number: int  # counts up separately for each restaurant
    table_label: str
    lines: list[OrderLine]
    subtotal: int = Field(ge=0)
    discount: int = Field(default=0, ge=0)
    coupon_code: str | None = None  # the coupon used on this bill
    coupon_off: int = Field(default=0, ge=0)
    new_coupon: BillCoupon | None = None
    charges: list[Charge] = []
    total: int = Field(ge=0)
    discount_percent: float = Field(default=0, ge=0, le=100)
    paid: bool = False
    void: bool = False  # the order was cancelled; the number is never reused
    public_token: str  # secret part of the link sent on WhatsApp
    revision: int = 0  # the order revision this bill was made from
    # Copied, so an old bill does not change when the profile does.
    restaurant_name: str = ""
    logo_url: str | None = None
    address: str = ""
    phone: str | None = None
    currency: str = "INR"
    # Optional, asked by staff. Never shown on the public bill.
    customer_phone: str | None = None
    marketing_consent: bool = False

    class Settings:
        name = "bills"
        indexes = [
            IndexModel([("restaurant_id", ASCENDING), ("number", ASCENDING)], unique=True),
            IndexModel([("order_id", ASCENDING)], unique=True),
            IndexModel([("public_token", ASCENDING)], unique=True),
        ]


class Coupon(TenantDocument):
    """Saved when the bill that gave it is completed."""

    code: str
    phone: str | None
    amount: int = Field(gt=0)
    use_min: int = Field(default=0, ge=0)
    expires_on: str
    earned_bill: int  # bill numbers, for the owner to look back
    used_bill: int | None = None
    used_at: datetime | None = None

    class Settings:
        name = "coupons"
        indexes = [
            IndexModel([("restaurant_id", ASCENDING), ("code", ASCENDING)], unique=True),
            IndexModel([("restaurant_id", ASCENDING), ("phone", ASCENDING)]),
        ]


class Counter(TenantDocument):
    """Running numbers, such as bill numbers, for each restaurant."""

    kind: str
    value: int = 0

    class Settings:
        name = "counters"
        indexes = [IndexModel([("restaurant_id", ASCENDING), ("kind", ASCENDING)], unique=True)]
