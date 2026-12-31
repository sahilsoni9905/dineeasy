"""What anyone holding a table's QR code can do. No sign-in."""

from typing import Annotated

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, StringConstraints

from app.api.menu import CategoryOut, read_menu
from app.api.orders import PublicBill, public_bill
from app.models.order import Table
from app.models.people import Feedback
from app.models.restaurant import Restaurant
from app.services.accounts import restaurant_state
from app.services.ordering import Choice, OrderProblem, add_to_table, price_lines

router = APIRouter(prefix="/public", tags=["public"])


class TablePage(BaseModel):
    """Only what a diner needs; nothing about the owner or the plan."""

    restaurant_name: str
    logo_url: str | None
    cover_url: str | None
    is_open: bool
    table_label: str
    currency: str
    categories: list[CategoryOut]


class OrderIn(BaseModel):
    request_id: str = Field(min_length=8, max_length=64)
    items: list[Choice] = Field(min_length=1, max_length=30)


class FeedbackIn(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)] = ""
    name: Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)] = ""


async def scanned(qr_token: str) -> tuple[Table, Restaurant]:
    gone = HTTPException(404, "This QR code does not work any more. Please ask our staff.")
    table = await Table.find_one(Table.qr_token == qr_token)
    if table is None:
        raise gone
    restaurant = await Restaurant.get(table.restaurant_id)
    if restaurant is None or restaurant_state(restaurant) != "active":
        raise gone
    return table, restaurant


@router.get("/tables/{qr_token}")
async def table_page(qr_token: str) -> TablePage:
    table, restaurant = await scanned(qr_token)
    menu = await read_menu(restaurant)
    return TablePage(
        restaurant_name=restaurant.name,
        logo_url=restaurant.logo_url,
        cover_url=restaurant.cover_url,
        is_open=restaurant.is_open,
        table_label=table.label,
        currency=menu.currency,
        categories=[c for c in menu.categories if c.items],
    )


@router.post("/tables/{qr_token}/orders", status_code=201)
async def place_order(qr_token: str, body: OrderIn, request: Request) -> dict[str, str]:
    table, restaurant = await scanned(qr_token)
    if not restaurant.is_open:
        raise HTTPException(409, "We are closed right now. Please ask our staff.")
    limit = request.app.state.order_limit
    if limit.is_blocked(str(table.id)):
        raise HTTPException(429, "Too many orders in a short time. Please ask our staff.")
    try:
        await add_to_table(table, await price_lines(restaurant.id, body.items), body.request_id)
    except OrderProblem as error:
        raise HTTPException(409, str(error))
    limit.record(str(table.id))
    await request.app.state.live.changed(restaurant.id)
    return {"table_label": table.label}


@router.post("/tables/{qr_token}/feedback", status_code=201)
async def give_feedback(qr_token: str, body: FeedbackIn, request: Request) -> dict[str, str]:
    table, restaurant = await scanned(qr_token)
    limit = request.app.state.feedback_limit
    if limit.is_blocked(str(table.id)):
        raise HTTPException(429, "Thank you, we already have your feedback.")
    await Feedback(
        restaurant_id=restaurant.id, table_id=table.id, table_label=table.label, **body.model_dump()
    ).insert()
    limit.record(str(table.id))
    return {"status": "received"}


@router.get("/bills/{token}")
async def bill_page(token: str) -> PublicBill:
    """The link sent on WhatsApp. The long random token is the only key to it."""
    return await public_bill(token)
