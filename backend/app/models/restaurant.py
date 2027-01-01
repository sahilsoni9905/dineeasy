from enum import StrEnum

from beanie import PydanticObjectId
from pydantic import BaseModel, Field
from pymongo import ASCENDING, IndexModel

from app.models.base import TimestampedDocument


class RestaurantStatus(StrEnum):
    ACTIVE = "active"
    SUSPENDED = "suspended"


class OpeningHours(BaseModel):
    day: int = Field(ge=0, le=6)  # 0 = Monday
    opens: str  # "HH:MM" in the restaurant's time zone
    closes: str
    closed: bool = False


class Restaurant(TimestampedDocument):
    name: str
    slug: str
    owner_id: PydanticObjectId
    status: RestaurantStatus = RestaurantStatus.ACTIVE
    plan_expires_on: str | None = None  # ISO date
    # Profile
    description: str = ""
    logo_url: str | None = None
    cover_url: str | None = None
    gallery_urls: list[str] = []
    address: str = ""
    map_url: str | None = None
    phone: str | None = None
    hours: list[OpeningHours] = []
    is_open: bool = True
    # Win-back messages (phase 12). The words in braces are filled in when sending.
    followup_days: int = 30
    offer_percent: int = 10
    offer_message: str = "Hi {name}, we miss you at {restaurant}! Come back and enjoy {discount}% off on your next visit."
    # Coupons sent with a bill. Amounts are in the currency's smallest unit.
    coupon_enabled: bool = False
    coupon_earn_min: int = 0  # a bill of this total or more earns one
    coupon_amount: int = 0  # fixed amount off the next visit
    coupon_use_min: int = 0  # 0 = no minimum to use it
    # Locale
    country: str = "IN"
    currency: str = "INR"
    timezone: str = "Asia/Kolkata"
    # Customer follow-up
    inactive_after_days: int = Field(default=30, ge=1)
    followup_message: str = "Hi {name}, we miss you at {restaurant}! Enjoy 10% off on your next visit."

    class Settings:
        name = "restaurants"
        indexes = [
            IndexModel([("slug", ASCENDING)], unique=True),
            IndexModel([("owner_id", ASCENDING)]),
        ]
