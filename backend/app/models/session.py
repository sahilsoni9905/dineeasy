from datetime import datetime

from beanie import PydanticObjectId
from pymongo import ASCENDING, IndexModel

from app.models.base import TimestampedDocument


class Session(TimestampedDocument):
    """One signed-in device. Deleting it signs that device out immediately."""

    user_id: PydanticObjectId
    token_hash: str  # only a hash of the refresh token is stored
    expires_at: datetime

    class Settings:
        name = "sessions"
        indexes = [
            IndexModel([("token_hash", ASCENDING)], unique=True),
            IndexModel([("user_id", ASCENDING)]),
            # MongoDB removes expired sessions by itself.
            IndexModel([("expires_at", ASCENDING)], expireAfterSeconds=0),
        ]
