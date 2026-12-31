"""Turning what a diner picked into lines on the table's open order."""

from typing import Annotated

from beanie import PydanticObjectId
from pydantic import BaseModel, Field, StringConstraints
from pymongo.errors import DuplicateKeyError

from app.models.base import utcnow
from app.models.menu import MenuItem
from app.models.order import Order, OrderLine, OrderStatus, Table
from app.models.system import Notification

MAX_LINES_PER_TABLE = 200


class OrderProblem(ValueError):
    pass


class Choice(BaseModel):
    """What the diner picked. Prices are never accepted from the phone."""

    item_id: PydanticObjectId
    quantity: int = Field(ge=1, le=20)
    size: str | None = Field(default=None, max_length=40)
    addons: list[str] = Field(default=[], max_length=12)
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=140)] = ""


async def price_lines(restaurant_id: PydanticObjectId, choices: list[Choice]) -> list[OrderLine]:
    """Check every choice against the menu as it is now, and price it."""
    items = await MenuItem.find(
        {"restaurant_id": restaurant_id, "_id": {"$in": [c.item_id for c in choices]}}
    ).to_list()
    by_id = {item.id: item for item in items}
    lines = []
    for choice in choices:
        item = by_id.get(choice.item_id)
        if item is None:
            raise OrderProblem("A dish is no longer on the menu. Please check your order.")
        if item.sold_out:
            raise OrderProblem(f"{item.name} is sold out. Please remove it.")
        price, options = item.price, []
        sizes = {size.name: size.price for size in item.sizes}
        if sizes:
            if choice.size not in sizes:
                raise OrderProblem(f"Choose a size for {item.name}")
            price, options = sizes[choice.size], [choice.size]
        elif choice.size:
            raise OrderProblem(f"{item.name} has changed. Please add it again.")
        addons = {addon.name: addon.price for addon in item.addons}
        for name in dict.fromkeys(choice.addons):  # each extra once
            if name not in addons:
                raise OrderProblem(f"{item.name} has changed. Please add it again.")
            price += addons[name]
            options.append(name)
        lines.append(
            OrderLine(
                menu_item_id=item.id, name=item.name, unit_price=price,
                quantity=choice.quantity, options=options, note=choice.note,
            )
        )
    return lines


async def add_to_table(table: Table, lines: list[OrderLine], request_id: str) -> None:
    """Add to the table's open order, or start one.

    One database step, so two people at a table ordering together both get through.
    The request id means a repeated send (bad network, double tap) is counted once.
    """
    orders = Order.get_pymongo_collection()
    open_order = {"table_id": table.id, "status": OrderStatus.OPEN.value}
    for _ in range(3):
        current = await orders.find_one(open_order)
        if current:
            if request_id in current.get("request_ids", []):
                return
            if len(current["lines"]) + len(lines) > MAX_LINES_PER_TABLE:
                raise OrderProblem("This order is very large. Please ask our staff.")
        now = utcnow()
        try:
            result = await orders.find_one_and_update(
                {**open_order, "request_ids": {"$ne": request_id}},
                {
                    "$push": {"lines": {"$each": [l.model_dump() for l in lines]}, "request_ids": request_id},
                    "$set": {"updated_at": now, "unseen": True},
                    "$inc": {"revision": 1},
                    "$setOnInsert": {
                        "restaurant_id": table.restaurant_id, "created_at": now,
                        "customer_id": None, "completed_at": None,
                    },
                },
                upsert=True,
                return_document=True,
            )
        except DuplicateKeyError:
            continue  # someone else started the order at the same moment
        summary = ", ".join(f"{l.quantity} × {l.name}" for l in lines)
        await Notification(
            restaurant_id=table.restaurant_id, kind="order", order_id=result["_id"],
            message=f"Table {table.label}: {summary}",
        ).insert()
        return
    raise OrderProblem("Could not place the order. Please try again.")
