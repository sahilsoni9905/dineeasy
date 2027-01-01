"""Open orders, bills and table reset.

Who may do what:
  view_orders    see what is on each table
  edit_orders    change quantities and remove lines
  make_bills     also add items, change prices, bill, cancel and reset
  give_discounts add a discount
"""

import secrets
from datetime import datetime
from typing import Annotated

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, StringConstraints

from app.api.deps import has_permission, require_permission
from app.api.restaurant import my_restaurant
from app.api.tables import natural
from app.models.base import utcnow
from app.models.menu import MenuItem
from app.models.order import Bill, BillCoupon, Charge, Order, OrderLine, OrderStatus, Table
from app.models.people import Customer
from app.models.restaurant import Restaurant
from app.models.user import Permission, User
from app.services import coupons
from app.services.billing import next_bill_number, totals
from app.services.ordering import MAX_LINES_PER_TABLE

router = APIRouter(tags=["orders"])

Viewer = Annotated[User, Depends(require_permission(Permission.VIEW_ORDERS))]
Biller = Annotated[User, Depends(require_permission(Permission.MAKE_BILLS))]
OPEN = OrderStatus.OPEN.value
MAX_PRICE = 1_000_000_000

LineName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
ChargeName = Annotated[str, StringConstraints(strip_whitespace=True, max_length=30)]
Phone = Annotated[str, StringConstraints(pattern=r"^\+[1-9]\d{6,14}$")]


class NewLine(BaseModel):
    name: LineName
    unit_price: int = Field(ge=0, le=MAX_PRICE)
    quantity: int = Field(default=1, ge=1, le=99)


class LinePatch(BaseModel):
    quantity: int | None = Field(default=None, ge=1, le=99)
    unit_price: int | None = Field(default=None, ge=0, le=MAX_PRICE)


class ChargeIn(BaseModel):
    name: ChargeName = ""
    percent: float = Field(ge=0, le=100)


class BillIn(BaseModel):
    revision: int  # what the person was looking at
    discount_percent: float = Field(default=0, ge=0, le=100)
    charges: list[ChargeIn] = Field(default=[], max_length=6)
    customer_phone: Phone | None = None
    marketing_consent: bool = False
    coupon_code: str | None = Field(default=None, max_length=20)


class CompleteIn(BaseModel):
    revision: int
    paid: bool = True


class PaidIn(BaseModel):
    paid: bool


class PublicBill(BaseModel):
    number: int
    table_label: str
    lines: list[OrderLine]
    subtotal: int
    discount: int
    discount_percent: float
    coupon_code: str | None
    coupon_off: int
    new_coupon: BillCoupon | None
    charges: list[Charge]
    total: int
    paid: bool
    void: bool
    currency: str
    restaurant_name: str
    logo_url: str | None
    address: str
    phone: str | None
    created_at: datetime


class BillOut(PublicBill):
    """For staff who make bills."""

    id: str
    public_token: str
    revision: int
    customer_phone: str | None
    marketing_consent: bool


class OrderOut(BaseModel):
    id: str
    revision: int
    lines: list[OrderLine]
    total: int
    unseen: bool
    sends: int  # how many times diners have ordered, to sound the alert once each
    opened_at: datetime
    bill: BillOut | None  # only for people who make bills


class TableOrder(BaseModel):
    id: str
    label: str
    order: OrderOut | None


class Dish(BaseModel):
    name: str
    price: int


class Board(BaseModel):
    currency: str
    tables: list[TableOrder]
    dishes: list[Dish]  # to add an item at the counter


def bill_out(bill: Bill) -> BillOut:
    return BillOut(id=str(bill.id), **bill.model_dump(include=set(BillOut.model_fields) - {"id"}))


def order_out(order: Order, user: User, bill: Bill | None) -> OrderOut:
    return OrderOut(
        id=str(order.id), revision=order.revision, lines=order.lines, total=order.total,
        unseen=order.unseen, sends=len(order.request_ids), opened_at=order.created_at,
        bill=bill_out(bill) if bill and has_permission(user, Permission.MAKE_BILLS) else None,
    )


async def current(order_id: PydanticObjectId, user: User) -> OrderOut | None:
    """The order as it is now, or None once the table is free."""
    order = await Order.get(order_id)
    if order is None or order.status != OrderStatus.OPEN:
        return None
    return order_out(order, user, await Bill.find_one(Bill.order_id == order.id))


async def find_open(restaurant: Restaurant, order_id: PydanticObjectId) -> Order:
    order = await Order.find_one(Order.id == order_id, Order.restaurant_id == restaurant.id)
    if order is None:
        raise HTTPException(404, "Order not found")
    if order.status != OrderStatus.OPEN:
        raise HTTPException(409, "This table has already been reset")
    return order


def check_editor(user: User) -> None:
    if not (has_permission(user, Permission.EDIT_ORDERS) or has_permission(user, Permission.MAKE_BILLS)):
        raise HTTPException(403, "You do not have permission for this")


async def change(order: Order, query: dict, update: dict) -> None:
    """One database step, so it cannot undo an item a diner is adding right now."""
    update.setdefault("$set", {})["updated_at"] = utcnow()
    update["$inc"] = {"revision": 1}
    result = await Order.get_pymongo_collection().update_one({"_id": order.id, "status": OPEN, **query}, update)
    if result.matched_count == 0:
        raise HTTPException(409, "The order changed. Please check it again.")


async def cancel(order: Order) -> None:
    await change(order, {}, {"$set": {"status": OrderStatus.CANCELLED.value}})
    await Bill.find(Bill.order_id == order.id).update({"$set": {"void": True}})


async def give_old_lines_an_id() -> None:
    """Orders saved before lines had ids (phase 9) get them once."""
    orders = Order.get_pymongo_collection()
    async for raw in orders.find({"status": OPEN, "lines": {"$elemMatch": {"id": {"$exists": False}}}}):
        for line in raw["lines"]:
            line.setdefault("id", secrets.token_hex(8))
        await orders.update_one({"_id": raw["_id"]}, {"$set": {"lines": raw["lines"]}})


async def restaurant_for(user: Viewer) -> Restaurant:
    return await my_restaurant(user)


Mine = Annotated[Restaurant, Depends(restaurant_for)]


async def notify(request: Request, restaurant: Restaurant) -> None:
    await request.app.state.live.changed(restaurant.id)


@router.get("/orders/board")
async def board(user: Viewer, restaurant: Mine) -> Board:
    tables = await Table.find(Table.restaurant_id == restaurant.id).to_list()
    orders = await Order.find({"restaurant_id": restaurant.id, "status": OPEN}).to_list()
    bills = await Bill.find({"order_id": {"$in": [o.id for o in orders]}}).to_list()
    bill_by_order = {b.order_id: b for b in bills}
    by_table = {o.table_id: o for o in orders}
    dishes = []
    if has_permission(user, Permission.MAKE_BILLS):
        dishes = [Dish(name=i.name, price=i.price) for i in await MenuItem.find(MenuItem.restaurant_id == restaurant.id).sort("name").to_list()]
    rows = []
    for table in sorted(tables, key=lambda t: natural(t.label)):
        order = by_table.get(table.id)
        rows.append(TableOrder(
            id=str(table.id), label=table.label,
            order=order_out(order, user, bill_by_order.get(order.id)) if order else None,
        ))
    return Board(currency=restaurant.currency, tables=rows, dishes=dishes)


@router.post("/orders/tables/{table_id}/lines", status_code=201)
async def add_line(table_id: PydanticObjectId, body: NewLine, request: Request, user: Biller, restaurant: Mine) -> OrderOut:
    """Add something at the counter. Starts an order if the table is free."""
    table = await Table.find_one(Table.id == table_id, Table.restaurant_id == restaurant.id)
    if table is None:
        raise HTTPException(404, "Table not found")
    order = await Order.find_one({"table_id": table.id, "status": OPEN})
    if order is None:
        order = await Order(restaurant_id=restaurant.id, table_id=table.id).insert()
    if len(order.lines) >= MAX_LINES_PER_TABLE:
        raise HTTPException(409, "This order is too large")
    await change(order, {}, {"$push": {"lines": OrderLine(**body.model_dump()).model_dump()}})
    await notify(request, restaurant)
    return await current(order.id, user)


@router.patch("/orders/{order_id}/lines/{line_id}")
async def edit_line(order_id: PydanticObjectId, line_id: str, body: LinePatch, request: Request, user: Viewer, restaurant: Mine) -> OrderOut:
    check_editor(user)
    if body.unit_price is not None and not has_permission(user, Permission.MAKE_BILLS):
        raise HTTPException(403, "You cannot change prices")
    order = await find_open(restaurant, order_id)
    updates = {f"lines.$.{field}": value for field, value in body.model_dump(exclude_none=True).items()}
    if updates:
        await change(order, {"lines.id": line_id}, {"$set": updates})
        await notify(request, restaurant)
    return await current(order.id, user)


@router.delete("/orders/{order_id}/lines/{line_id}")
async def remove_line(order_id: PydanticObjectId, line_id: str, request: Request, user: Viewer, restaurant: Mine) -> OrderOut | None:
    check_editor(user)
    order = await find_open(restaurant, order_id)
    await change(order, {"lines.id": line_id}, {"$pull": {"lines": {"id": line_id}}})
    order = await Order.get(order.id)
    if not order.lines:
        await cancel(order)  # nothing left, so the table is free
    await notify(request, restaurant)
    return await current(order.id, user)


@router.post("/orders/{order_id}/seen", status_code=204)
async def seen(order_id: PydanticObjectId, request: Request, restaurant: Mine) -> None:
    result = await Order.get_pymongo_collection().update_one(
        {"_id": order_id, "restaurant_id": restaurant.id, "unseen": True}, {"$set": {"unseen": False}}
    )
    if result.modified_count:
        await notify(request, restaurant)


@router.post("/orders/{order_id}/cancel", status_code=204)
async def cancel_order(order_id: PydanticObjectId, request: Request, user: Biller, restaurant: Mine) -> None:
    """For a wrong or fake order."""
    await cancel(await find_open(restaurant, order_id))
    await notify(request, restaurant)


@router.post("/orders/{order_id}/bill")
async def make_bill(order_id: PydanticObjectId, body: BillIn, request: Request, user: Biller, restaurant: Mine) -> BillOut:
    """Make the bill, or bring it up to date. The number and link stay the same."""
    order = await find_open(restaurant, order_id)
    if order.revision != body.revision:
        raise HTTPException(409, "The order changed. Please check it again.")
    if not order.lines:
        raise HTTPException(409, "There is nothing to bill")
    bill = await Bill.find_one(Bill.order_id == order.id)
    already = bill.discount_percent if bill else 0
    if body.discount_percent not in (0, already) and not has_permission(user, Permission.GIVE_DISCOUNTS):
        raise HTTPException(403, "You cannot give discounts")

    table = await Table.get(order.table_id)
    coupon = None
    if body.coupon_code:
        try:
            coupon = await coupons.redeemable(restaurant, body.coupon_code, order.total)
        except coupons.CouponProblem as error:
            raise HTTPException(409, str(error))
    subtotal, discount, coupon_off, charges, total = totals(
        order.lines, body.discount_percent, [(c.name, c.percent) for c in body.charges], coupon.amount if coupon else 0
    )
    values = {
        "table_label": table.label if table else "", "lines": order.lines, "subtotal": subtotal,
        "discount": discount, "discount_percent": body.discount_percent, "charges": charges, "total": total,
        "revision": order.revision, "restaurant_name": restaurant.name, "logo_url": restaurant.logo_url,
        "address": restaurant.address, "phone": restaurant.phone, "currency": restaurant.currency,
        "customer_phone": body.customer_phone, "marketing_consent": body.marketing_consent,
        "coupon_code": coupon.code if coupon else None, "coupon_off": coupon_off,
        "new_coupon": coupons.earned(restaurant, total, body.customer_phone, bill.new_coupon if bill else None),
    }
    if bill is None:
        bill = await Bill(
            restaurant_id=restaurant.id, order_id=order.id, number=await next_bill_number(restaurant.id),
            public_token=secrets.token_urlsafe(18), **values,
        ).insert()
    else:
        for field, value in values.items():
            setattr(bill, field, value)
        bill.updated_at = utcnow()
        await bill.save()
    await notify(request, restaurant)
    return bill_out(bill)


async def remember_customer(bill: Bill) -> None:
    now = utcnow()
    update = {
        "$inc": {"visits": 1},
        "$set": {"last_visit_at": now, "updated_at": now},
        "$setOnInsert": {"name": "", "created_at": now, "last_messaged_at": None},
    }
    # Agreement is only ever switched on here; opting out is done on the customer list.
    if bill.marketing_consent:
        update["$set"]["marketing_consent"] = True
    else:
        update["$setOnInsert"]["marketing_consent"] = False
    await Customer.get_pymongo_collection().update_one(
        {"restaurant_id": bill.restaurant_id, "phone": bill.customer_phone}, update, upsert=True
    )


@router.post("/orders/{order_id}/complete", status_code=204)
async def complete(order_id: PydanticObjectId, body: CompleteIn, request: Request, user: Biller, restaurant: Mine) -> None:
    """Save to history and free the table."""
    order = await find_open(restaurant, order_id)
    bill = await Bill.find_one(Bill.order_id == order.id)
    if bill is None or bill.revision != order.revision or body.revision != order.revision:
        raise HTTPException(409, "The order changed. Please check the bill again.")
    if bill.coupon_code and not await coupons.claim(bill):
        raise HTTPException(409, "This coupon has just been used. Remove it and update the bill.")
    try:
        await change(order, {"revision": body.revision}, {"$set": {"status": OrderStatus.COMPLETED.value, "completed_at": utcnow(), "unseen": False}})
    except HTTPException:
        if bill.coupon_code:
            await coupons.release(bill)
        raise
    bill.paid = body.paid
    await bill.save()
    if bill.new_coupon:
        await coupons.save_earned(bill)
    if bill.customer_phone:
        await remember_customer(bill)
    await notify(request, restaurant)


@router.get("/bills")
async def bills(user: Biller, restaurant: Mine) -> list[BillOut]:
    found = await Bill.find(Bill.restaurant_id == restaurant.id).sort("-number").limit(100).to_list()
    return [bill_out(b) for b in found]


@router.patch("/bills/{bill_id}")
async def set_paid(bill_id: PydanticObjectId, body: PaidIn, user: Biller, restaurant: Mine) -> BillOut:
    bill = await Bill.find_one(Bill.id == bill_id, Bill.restaurant_id == restaurant.id)
    if bill is None:
        raise HTTPException(404, "Bill not found")
    bill.paid = body.paid
    await bill.save()
    return bill_out(bill)


async def public_bill(token: str) -> PublicBill:
    bill = await Bill.find_one(Bill.public_token == token)
    if bill is None:
        raise HTTPException(404, "Bill not found")
    return PublicBill(**bill.model_dump(include=set(PublicBill.model_fields)))
