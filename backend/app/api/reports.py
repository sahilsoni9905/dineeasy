"""Sales reports for the owner, and staff given "view_reports".

A sale is a bill of a completed order, counted on the day the table was reset, on the
restaurant's calendar. So the totals match the bills.
"""

from collections import defaultdict
from datetime import date, datetime, time, timedelta
from typing import Annotated
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.api.deps import require_permission
from app.api.restaurant import my_restaurant
from app.models.order import Bill, Order, OrderStatus
from app.models.people import Customer
from app.models.restaurant import Restaurant
from app.models.user import Permission, User

router = APIRouter(prefix="/reports", tags=["reports"])

MAX_DAYS = 366
TOP_ITEMS = 10

Viewer = Annotated[User, Depends(require_permission(Permission.VIEW_REPORTS))]


async def restaurant_for(user: Viewer) -> Restaurant:
    return await my_restaurant(user)


Mine = Annotated[Restaurant, Depends(restaurant_for)]


class Totals(BaseModel):
    sales: int
    bills: int
    average: int
    discount: int
    unpaid: int
    unpaid_bills: int
    qr_orders: int  # times a diner sent an order from a table
    cancelled: int
    other_currency_bills: int  # left out of the money figures


class Day(BaseModel):
    day: date
    sales: int
    bills: int


class ItemSold(BaseModel):
    name: str
    quantity: int
    amount: int  # before discount and charges


class Customers(BaseModel):
    known: int  # billed in this period with a number
    returning: int  # of those, visited more than once


class Report(BaseModel):
    currency: str
    start: date
    end: date
    today: date
    totals: Totals
    days: list[Day]
    items: list[ItemSold]
    hours: list[int]  # orders started in each hour of the day
    customers: Customers


class BillRow(BaseModel):
    number: int
    day: date
    time: str
    table: str
    items: str
    currency: str
    subtotal: int
    discount: int
    charges: int
    total: int
    paid: bool


def period(restaurant: Restaurant, start: date | None, end: date | None):
    zone = ZoneInfo(restaurant.timezone)
    today = datetime.now(zone).date()
    end = end or today
    start = start or end - timedelta(days=29)
    if start > end or (end - start).days >= MAX_DAYS:
        raise HTTPException(422, "Choose a period of up to one year")
    from_time = datetime.combine(start, time.min, zone)
    to_time = datetime.combine(end + timedelta(days=1), time.min, zone)
    return zone, today, start, end, {"$gte": from_time, "$lt": to_time}


async def sold(restaurant: Restaurant, between: dict) -> list[tuple[Order, Bill]]:
    orders = await Order.find(
        {"restaurant_id": restaurant.id, "status": OrderStatus.COMPLETED.value, "completed_at": between}
    ).sort("completed_at").to_list()
    bills = {b.order_id: b for b in await Bill.find({"order_id": {"$in": [o.id for o in orders]}}).to_list()}
    return [(o, bills[o.id]) for o in orders if o.id in bills]


@router.get("")
async def report(restaurant: Mine, start: date | None = None, end: date | None = None) -> Report:
    zone, today, start, end, between = period(restaurant, start, end)
    pairs = await sold(restaurant, between)
    money = [(o, b) for o, b in pairs if b.currency == restaurant.currency]
    started = await Order.find({"restaurant_id": restaurant.id, "created_at": between}).to_list()

    by_day = {start + timedelta(days=n): [0, 0] for n in range((end - start).days + 1)}
    items: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    for order, bill in money:
        day = by_day[order.completed_at.astimezone(zone).date()]
        day[0] += bill.total
        day[1] += 1
        for line in bill.lines:
            items[line.name][0] += line.quantity
            items[line.name][1] += line.quantity * line.unit_price

    hours = [0] * 24
    for order in started:
        if order.status != OrderStatus.CANCELLED:
            hours[order.created_at.astimezone(zone).hour] += 1

    phones = {b.customer_phone for _, b in pairs if b.customer_phone}
    returning = 0
    if phones:
        returning = await Customer.find(
            {"restaurant_id": restaurant.id, "phone": {"$in": list(phones)}, "visits": {"$gte": 2}}
        ).count()

    total = sum(b.total for _, b in money)
    unpaid = [b for _, b in money if not b.paid]
    top = sorted(items.items(), key=lambda pair: (-pair[1][0], -pair[1][1], pair[0]))[:TOP_ITEMS]
    return Report(
        currency=restaurant.currency, start=start, end=end, today=today,
        totals=Totals(
            sales=total, bills=len(money), average=round(total / len(money)) if money else 0,
            discount=sum(b.discount for _, b in money), unpaid=sum(b.total for b in unpaid), unpaid_bills=len(unpaid),
            qr_orders=sum(len(o.request_ids) for o in started),
            cancelled=sum(1 for o in started if o.status == OrderStatus.CANCELLED),
            other_currency_bills=len(pairs) - len(money),
        ),
        days=[Day(day=d, sales=s, bills=n) for d, (s, n) in by_day.items()],
        items=[ItemSold(name=name, quantity=q, amount=a) for name, (q, a) in top],
        hours=hours,
        customers=Customers(known=len(phones), returning=returning),
    )


@router.get("/bills")
async def bill_rows(restaurant: Mine, start: date | None = None, end: date | None = None) -> list[BillRow]:
    """Every sale in the period, for the spreadsheet download. No customer numbers."""
    zone, _, _, _, between = period(restaurant, start, end)
    rows = []
    for order, bill in await sold(restaurant, between):
        done = order.completed_at.astimezone(zone)
        rows.append(BillRow(
            number=bill.number, day=done.date(), time=f"{done:%H:%M}", table=bill.table_label,
            items="; ".join(f"{l.quantity} x {l.name}" for l in bill.lines), currency=bill.currency,
            subtotal=bill.subtotal, discount=bill.discount, charges=sum(c.amount for c in bill.charges),
            total=bill.total, paid=bill.paid,
        ))
    return rows
