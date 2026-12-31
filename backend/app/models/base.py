from datetime import datetime, timezone

from beanie import Document, PydanticObjectId
from pydantic import Field


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class TimestampedDocument(Document):
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


class TenantDocument(TimestampedDocument):
    """Data owned by one restaurant. Every query must filter by restaurant_id."""

    restaurant_id: PydanticObjectId
