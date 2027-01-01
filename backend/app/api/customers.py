"""Customers and the win-back list. For the owner, and staff given "view_customers".

The visit count for a number is also shown to whoever makes bills.
"""

from datetime import date, datetime
from typing import Annotated
from zoneinfo import ZoneInfo

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, StringConstraints

from app.api.deps import require_permission, require_role
from app.api.restaurant import my_restaurant
from app.models.base import utcnow
from app.models.order import Bill, Coupon
from app.models.people import Customer
from app.models.restaurant import Restaurant
from app.models.system import AuditLog
from app.models.user import Permission, Role, User

router = APIRouter(prefix="/customers", tags=["customers"])

LIMIT = 5000

Viewer = Annotated[User, Depends(require_permission(Permission.VIEW_CUSTOMERS))]
Owner = Annotated[User, Depends(require_role(Role.OWNER))]
Biller = Annotated[User, Depends(require_permission(Permission.MAKE_BILLS))]
Name = Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)]
Message = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


async def restaurant_for(user: Viewer) -> Restaurant:
    return await my_restaurant(user)


Mine = Annotated[Restaurant, Depends(restaurant_for)]


class Settings(BaseModel):
    days: int = Field(ge=1, le=365)
    percent: int = Field(ge=0, le=100)
    message: Message


class CustomerOut(BaseModel):
    id: str
    name: str
    phone: str
    marketing_consent: bool
    visits: int
    last_visit_on: date | None
    days_since: int | None
    messaged_on: date | None
    messaged_since_visit: bool  # so the same person is not messaged twice by mistake


class CustomerList(BaseModel):
    settings: Settings
    customers: list[CustomerOut]  # longest absent first


class NumberIn(BaseModel):
    phone: str = Field(pattern=r"^\+[1-9]\d{6,14}$")


class Visits(BaseModel):
    name: str
    visits: int  # finished visits, not counting the one being billed now
    last_visit_on: date | None
    days_since: int | None


class CustomerPatch(BaseModel):
    name: Name | None = None
    marketing_consent: bool | None = None


def customer_out(c: Customer, zone: ZoneInfo, today: date) -> CustomerOut:
    """Days are counted on the restaurant's calendar, not in hours."""
    visited = c.last_visit_at.astimezone(zone).date() if c.last_visit_at else None
    return CustomerOut(
        id=str(c.id), name=c.name, phone=c.phone, marketing_consent=c.marketing_consent, visits=c.visits,
        last_visit_on=visited, days_since=(today - visited).days if visited else None,
        messaged_on=c.last_messaged_at.astimezone(zone).date() if c.last_messaged_at else None,
        messaged_since_visit=bool(c.last_messaged_at and (not c.last_visit_at or c.last_messaged_at > c.last_visit_at)),
    )


async def find(restaurant: Restaurant, customer_id: PydanticObjectId) -> Customer:
    customer = await Customer.find_one(Customer.id == customer_id, Customer.restaurant_id == restaurant.id)
    if customer is None:
        raise HTTPException(404, "Customer not found")
    return customer


@router.get("")
async def list_customers(restaurant: Mine) -> CustomerList:
    zone = ZoneInfo(restaurant.timezone)
    today = datetime.now(zone).date()
    found = await Customer.find(Customer.restaurant_id == restaurant.id).sort("last_visit_at").limit(LIMIT).to_list()
    return CustomerList(
        settings=Settings(days=restaurant.followup_days, percent=restaurant.offer_percent, message=restaurant.offer_message),
        customers=[customer_out(c, zone, today) for c in found],
    )


@router.post("/visits")
async def visits_of(body: NumberIn, user: Biller) -> Visits:
    """How often this number has come. A POST, so the number stays out of server logs."""
    restaurant = await my_restaurant(user)
    customer = await Customer.find_one(Customer.restaurant_id == restaurant.id, Customer.phone == body.phone)
    if customer is None:
        return Visits(name="", visits=0, last_visit_on=None, days_since=None)
    zone = ZoneInfo(restaurant.timezone)
    found = customer_out(customer, zone, datetime.now(zone).date())
    return Visits(name=found.name, visits=found.visits, last_visit_on=found.last_visit_on, days_since=found.days_since)


@router.put("/settings", status_code=204)
async def save_settings(body: Settings, owner: Owner) -> None:
    restaurant = await my_restaurant(owner)
    restaurant.followup_days = body.days
    restaurant.offer_percent = body.percent
    restaurant.offer_message = body.message
    restaurant.updated_at = utcnow()
    await restaurant.save()


@router.patch("/{customer_id}", status_code=204)
async def update_customer(customer_id: PydanticObjectId, body: CustomerPatch, restaurant: Mine) -> None:
    customer = await find(restaurant, customer_id)
    changes = body.model_dump(exclude_none=True)
    if changes:
        await customer.set({**changes, "updated_at": utcnow()})


@router.post("/{customer_id}/messaged", status_code=204)
async def messaged(customer_id: PydanticObjectId, restaurant: Mine) -> None:
    """Called when WhatsApp is opened. Whether it was really sent cannot be known."""
    customer = await find(restaurant, customer_id)
    if not customer.marketing_consent:
        raise HTTPException(409, "This customer has not agreed to receive offers")
    await customer.set({"last_messaged_at": utcnow(), "updated_at": utcnow()})


@router.delete("/{customer_id}", status_code=204)
async def delete_customer(customer_id: PydanticObjectId, user: Viewer, restaurant: Mine) -> None:
    """For a customer who asks to be forgotten: the number goes from old bills too."""
    customer = await find(restaurant, customer_id)
    await Bill.find({"restaurant_id": restaurant.id, "customer_phone": customer.phone}).update(
        {"$set": {"customer_phone": None, "marketing_consent": False}}
    )
    await Coupon.find({"restaurant_id": restaurant.id, "phone": customer.phone}).update({"$set": {"phone": None}})
    await customer.delete()
    await AuditLog(actor_id=user.id, restaurant_id=restaurant.id, action="customer.deleted", detail="").insert()
