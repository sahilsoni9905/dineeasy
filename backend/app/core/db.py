from beanie import init_beanie
from pymongo import AsyncMongoClient

from app.core.config import Settings
from app.models import DOCUMENT_MODELS


async def connect(settings: Settings) -> AsyncMongoClient:
    """Open the MongoDB connection and register every model and its indexes."""
    client: AsyncMongoClient = AsyncMongoClient(
        settings.mongo_url, tz_aware=True, serverSelectionTimeoutMS=5000
    )
    await init_beanie(database=client[settings.mongo_db], document_models=DOCUMENT_MODELS)
    return client
