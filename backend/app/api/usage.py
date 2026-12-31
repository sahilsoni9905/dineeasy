"""How much each restaurant uses the software. Super Admin only."""

from datetime import date, datetime, timedelta, timezone
from typing import Annotated
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.api.deps import require_role
from app.models.base import utcnow
from app.models.menu import MenuItem
from app.models.order import Bill, Order, Table
from app.models.people import Customer
from app.models.restaurant import Restaurant
from app.models.user import Role, User
from app.services.accounts import restaurant_state

router = APIRouter(prefix="/admin/usage", tags=["admin"])

Admin = Annotated[User, Depends(require_role(Role.SUPER_ADMIN))]


class Day(BaseModel):
    day: date
    qr_orders: int
    bills: int


class ShopUsage(BaseModel):
    id: str
    name: str
    state: str
    currency: str
    qr_orders: int
    bills: int
    sales: int  # in the restaurant's own currency, so never added across restaurants
    menu_items: int
    tables: int
    staff: int
    customers: int
    last_used_on: date | None  # latest order, ever
    days: list[Day]


class Usage(BaseModel):
    days: list[Day]
    qr_orders: int
    bills: int
    restaurants_used: int  # had an order or bill in the period
    restaurants: list[ShopUsage]


async def rows(model, pipeline: list) -> list[dict]:
    cursor = await model.get_pymongo_collection().aggregate(pipeline)
    return [row async for row in cursor]


async def counts(model, match: dict | None = None) -> dict:
    found = await rows(model, [{"$match": match or {}}, {"$group": {"_id": "$restaurant_id", "n": {"$sum": 1}}}])
    return {r["_id"]: r["n"] for r in found}


def quarter_hour(field: str) -> dict:
    # Fine enough for every time zone, including +5:30 and +5:45.
    return {"$dateTrunc": {"date": field, "unit": "minute", "binSize": 15}}


@router.get("")
async def usage(admin: Admin, days: int = 30) -> Usage:
    if days not in (7, 30, 90):
        raise HTTPException(422, "Choose 7, 30 or 90 days")
    restaurants = await Restaurant.find_all().to_list()
    now = utcnow()
    since = now - timedelta(days=days + 1)  # one spare day for time zones
    orders = await rows(Order, [
        {"$match": {"created_at": {"$gte": since}}},
        {"$group": {
            "_id": {"r": "$restaurant_id", "t": quarter_hour("$created_at")},
            "n": {"$sum": {"$size": {"$ifNull": ["$request_ids", []]}}},
        }},
    ])
    bills = await rows(Bill, [
        {"$match": {"created_at": {"$gte": since}, "void": {"$ne": True}}},
        {"$group": {
            "_id": {"r": "$restaurant_id", "t": quarter_hour("$created_at"), "c": "$currency"},
            "n": {"$sum": 1}, "total": {"$sum": "$total"},
        }},
    ])
    latest = {r["_id"]: r["at"] for r in await rows(Order, [{"$group": {"_id": "$restaurant_id", "at": {"$max": "$updated_at"}}}])}
    menu, tables, customers = await counts(MenuItem), await counts(Table), await counts(Customer)
    staff = await counts(User, {"role": Role.STAFF.value})

    shops: dict = {}
    for r in restaurants:
        zone = ZoneInfo(r.timezone)
        today = now.astimezone(zone).date()
        last = latest.get(r.id)
        shops[r.id] = {
            "zone": zone,
            "days": {today - timedelta(days=n): [0, 0] for n in range(days - 1, -1, -1)},
            "sales": 0,
            "out": {
                "id": str(r.id), "name": r.name, "state": restaurant_state(r), "currency": r.currency,
                "menu_items": menu.get(r.id, 0), "tables": tables.get(r.id, 0), "staff": staff.get(r.id, 0),
                "customers": customers.get(r.id, 0),
                "last_used_on": last.replace(tzinfo=last.tzinfo or timezone.utc).astimezone(zone).date() if last else None,
            },
        }

    def place(row: dict) -> tuple[dict, list] | None:
        shop = shops.get(row["_id"]["r"])
        if shop is None:
            return None
        at: datetime = row["_id"]["t"]
        day = shop["days"].get(at.replace(tzinfo=at.tzinfo or timezone.utc).astimezone(shop["zone"]).date())
        return None if day is None else (shop, day)

    for row in orders:
        if found := place(row):
            found[1][0] += row["n"]
    for row in bills:
        if found := place(row):
            shop, day = found
            day[1] += row["n"]
            if row["_id"]["c"] == shop["out"]["currency"]:
                shop["sales"] += row["total"]

    # Each restaurant counts by its own calendar; the overall chart adds up matching dates.
    overall: dict[date, list[int]] = {}
    result = []
    for shop in shops.values():
        for day, (qr, made) in shop["days"].items():
            total = overall.setdefault(day, [0, 0])
            total[0] += qr
            total[1] += made
        result.append(ShopUsage(
            **shop["out"], sales=shop["sales"],
            qr_orders=sum(v[0] for v in shop["days"].values()), bills=sum(v[1] for v in shop["days"].values()),
            days=[Day(day=d, qr_orders=v[0], bills=v[1]) for d, v in shop["days"].items()],
        ))
    result.sort(key=lambda s: (-(s.qr_orders + s.bills), s.name.lower()))
    return Usage(
        days=[Day(day=d, qr_orders=v[0], bills=v[1]) for d, v in sorted(overall.items())[-days:]],
        qr_orders=sum(s.qr_orders for s in result), bills=sum(s.bills for s in result),
        restaurants_used=sum(1 for s in result if s.qr_orders or s.bills), restaurants=result,
    )
