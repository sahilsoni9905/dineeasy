"""Tables and their QR codes. For the owner, and staff allowed to manage tables."""

import re
import secrets
from typing import Annotated

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, StringConstraints
from pymongo.errors import DuplicateKeyError

from app.api.deps import require_permission
from app.api.restaurant import my_restaurant
from app.models.order import Order, OrderStatus, Table
from app.models.restaurant import Restaurant
from app.models.user import Permission, User

TABLE_LIMIT = 200

Manager = Annotated[User, Depends(require_permission(Permission.MANAGE_TABLES))]


async def managed_restaurant(user: Manager) -> Restaurant:
    return await my_restaurant(user)


Mine = Annotated[Restaurant, Depends(managed_restaurant)]
router = APIRouter(prefix="/tables", tags=["tables"])

Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20)]


class TableIn(BaseModel):
    label: Label


class ManyIn(BaseModel):
    count: int = Field(ge=1, le=50)


class TableOut(BaseModel):
    id: str
    label: str
    qr_token: str


def new_token() -> str:
    return secrets.token_urlsafe(12)


def natural(label: str) -> list:
    """So that table 2 comes before table 10."""
    return [(0, int(part)) if part.isdigit() else (1, part.lower()) for part in re.split(r"(\d+)", label) if part]


async def list_of(restaurant: Restaurant) -> list[TableOut]:
    tables = await Table.find(Table.restaurant_id == restaurant.id).to_list()
    return [
        TableOut(id=str(t.id), label=t.label, qr_token=t.qr_token)
        for t in sorted(tables, key=lambda t: natural(t.label))
    ]


async def find_table(restaurant: Restaurant, table_id: PydanticObjectId) -> Table:
    table = await Table.find_one(Table.id == table_id, Table.restaurant_id == restaurant.id)
    if table is None:
        raise HTTPException(404, "Table not found")
    return table


async def check_room(restaurant: Restaurant, adding: int) -> None:
    if await Table.find(Table.restaurant_id == restaurant.id).count() + adding > TABLE_LIMIT:
        raise HTTPException(400, f"A restaurant can have up to {TABLE_LIMIT} tables")


@router.get("")
async def tables(restaurant: Mine) -> list[TableOut]:
    return await list_of(restaurant)


@router.post("", status_code=201)
async def add_table(body: TableIn, restaurant: Mine) -> list[TableOut]:
    await check_room(restaurant, 1)
    try:
        await Table(restaurant_id=restaurant.id, label=body.label, qr_token=new_token()).insert()
    except DuplicateKeyError:
        raise HTTPException(409, f"Table {body.label} already exists")
    return await list_of(restaurant)


@router.post("/many", status_code=201)
async def add_many(body: ManyIn, restaurant: Mine) -> list[TableOut]:
    """Numbered tables, continuing after the highest number already there."""
    await check_room(restaurant, body.count)
    existing = await Table.find(Table.restaurant_id == restaurant.id).to_list()
    highest = max((int(t.label) for t in existing if t.label.isdecimal()), default=0)
    await Table.insert_many(
        [
            Table(restaurant_id=restaurant.id, label=str(highest + n), qr_token=new_token())
            for n in range(1, body.count + 1)
        ]
    )
    return await list_of(restaurant)


@router.patch("/{table_id}")
async def rename_table(table_id: PydanticObjectId, body: TableIn, restaurant: Mine) -> list[TableOut]:
    table = await find_table(restaurant, table_id)
    table.label = body.label  # the QR stays the same
    try:
        await table.save()
    except DuplicateKeyError:
        raise HTTPException(409, f"Table {body.label} already exists")
    return await list_of(restaurant)


@router.post("/{table_id}/new-qr")
async def new_qr(table_id: PydanticObjectId, restaurant: Mine) -> list[TableOut]:
    table = await find_table(restaurant, table_id)
    table.qr_token = new_token()  # the printed code stops working at once
    await table.save()
    return await list_of(restaurant)


@router.delete("/{table_id}")
async def delete_table(table_id: PydanticObjectId, restaurant: Mine) -> list[TableOut]:
    table = await find_table(restaurant, table_id)
    if await Order.find_one(Order.table_id == table.id, Order.status == OrderStatus.OPEN):
        raise HTTPException(409, "This table has an open order. Complete it first.")
    await table.delete()
    return await list_of(restaurant)
