"""Visitors to the public home page. No cookies, and no addresses are stored."""

import hashlib
from datetime import date, datetime, timedelta
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from pymongo.errors import DuplicateKeyError

from app.api.deps import require_role
from app.api.help import VideoOut, videos
from app.models.system import SiteVisit
from app.models.user import Role, User

router = APIRouter(tags=["site"])

Admin = Annotated[User, Depends(require_role(Role.SUPER_ADMIN))]

ZONE = ZoneInfo("Asia/Kolkata")  # the calendar Super Admin reads these in
BOTS = ("bot", "crawl", "spider", "preview", "facebookexternalhit", "headless", "curl", "python")


class Event(BaseModel):
    kind: Literal["view", "whatsapp", "email"]


class Day(BaseModel):
    day: date
    visitors: int
    views: int
    whatsapp: int  # people who tapped a WhatsApp button
    email: int


class Traffic(BaseModel):
    today: Day
    visitors: int
    views: int
    whatsapp: int
    email: int
    days: list[Day]


def today() -> date:
    return datetime.now(ZONE).date()


@router.post("/site/event", status_code=204)
async def record(body: Event, request: Request) -> None:
    agent = request.headers.get("user-agent", "").lower()
    if not agent or any(word in agent for word in BOTS):
        return
    address = request.client.host if request.client else ""
    throttle = request.app.state.visit_limit
    if throttle.is_blocked(address):
        return
    throttle.record(address)

    day = today().isoformat()
    # Changes every day, so a person cannot be followed from one day to the next.
    secret = request.app.state.settings.jwt_secret
    visitor = hashlib.sha256(f"{secret}|{day}|{address}|{agent}".encode()).hexdigest()[:24]
    change = {"$inc": {"views": 1}} if body.kind == "view" else {"$set": {body.kind: True}}
    visits = SiteVisit.get_pymongo_collection()
    try:
        await visits.update_one({"day": day, "visitor": visitor}, change, upsert=True)
    except DuplicateKeyError:  # two first events at the same moment
        await visits.update_one({"day": day, "visitor": visitor}, change)


@router.get("/site/videos")
async def public_videos() -> list[VideoOut]:
    """The how-to videos, also shown on the home page to anyone."""
    return await videos()


@router.get("/admin/site")
async def traffic(admin: Admin, days: int = 30) -> Traffic:
    if days not in (7, 30, 90):
        raise HTTPException(422, "Choose 7, 30 or 90 days")
    last = today()
    wanted = [last - timedelta(days=n) for n in range(days - 1, -1, -1)]
    cursor = await SiteVisit.get_pymongo_collection().aggregate([
        {"$match": {"day": {"$gte": wanted[0].isoformat()}}},
        {"$group": {
            "_id": "$day",
            "visitors": {"$sum": 1},
            "views": {"$sum": "$views"},
            "whatsapp": {"$sum": {"$cond": [{"$eq": ["$whatsapp", True]}, 1, 0]}},
            "email": {"$sum": {"$cond": [{"$eq": ["$email", True]}, 1, 0]}},
        }},
    ])
    found = {row.pop("_id"): row async for row in cursor}
    none = {"visitors": 0, "views": 0, "whatsapp": 0, "email": 0}
    series = [Day(day=d, **found.get(d.isoformat(), none)) for d in wanted]
    totals = {key: sum(getattr(d, key) for d in series) for key in none}
    return Traffic(today=series[-1], days=series, **totals)
