from datetime import datetime

from beanie import PydanticObjectId
from pymongo import ASCENDING, DESCENDING, IndexModel

from app.models.base import TenantDocument, TimestampedDocument


class Notification(TenantDocument):
    kind: str
    message: str
    order_id: PydanticObjectId | None = None
    read_by: list[PydanticObjectId] = []

    class Settings:
        name = "notifications"
        indexes = [IndexModel([("restaurant_id", ASCENDING), ("created_at", DESCENDING)])]


class AuditLog(TimestampedDocument):
    actor_id: PydanticObjectId
    action: str
    restaurant_id: PydanticObjectId | None = None
    detail: str = ""

    class Settings:
        name = "audit_logs"
        indexes = [IndexModel([("restaurant_id", ASCENDING), ("created_at", DESCENDING)])]


class ChatMessage(TenantDocument):
    """Support chat between one restaurant's owner and Super Admin."""

    from_admin: bool
    sender_id: PydanticObjectId
    text: str = ""
    image_url: str | None = None
    seen: bool = False  # by the other side

    class Settings:
        name = "chat_messages"
        indexes = [
            IndexModel([("restaurant_id", ASCENDING), ("_id", DESCENDING)]),
            IndexModel([("from_admin", ASCENDING), ("seen", ASCENDING)]),
        ]


class Announcement(TimestampedDocument):
    """A popup or banner from Super Admin, shown in restaurant panels."""

    title: str
    body: str = ""
    image_url: str | None = None
    link_url: str | None = None
    link_label: str = ""
    style: str = "popup"  # or "banner"
    # Said outright, so a list that empties out never turns into "everyone".
    everyone: bool = True
    restaurant_ids: list[PydanticObjectId] = []
    include_staff: bool = False
    ends_on: str | None = None  # ISO date, shown up to and including this day
    active: bool = True
    closed_by: list[PydanticObjectId] = []  # users who dismissed it

    class Settings:
        name = "announcements"
        indexes = [IndexModel([("active", ASCENDING), ("_id", DESCENDING)])]


class HelpVideo(TimestampedDocument):
    """A how-to video, added by Super Admin and shown to every restaurant."""

    title: str
    description: str = ""
    url: str

    class Settings:
        name = "help_videos"
        indexes = [IndexModel([("title", ASCENDING)])]


class MenuRequest(TenantDocument):
    """Photos of a printed menu, for Super Admin to type in."""

    photos: list[str] = []
    note: str = ""
    status: str = "draft"  # draft, sent, done
    sent_at: datetime | None = None

    class Settings:
        name = "menu_requests"
        indexes = [IndexModel([("restaurant_id", ASCENDING), ("_id", DESCENDING)])]


class SiteVisit(TimestampedDocument):
    """One home page visitor on one day. `visitor` is a one-way code, not an address."""

    day: str
    visitor: str
    views: int = 0
    whatsapp: bool = False
    email: bool = False

    class Settings:
        name = "site_visits"
        indexes = [IndexModel([("day", ASCENDING), ("visitor", ASCENDING)], unique=True)]
