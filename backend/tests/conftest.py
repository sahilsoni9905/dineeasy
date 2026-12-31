"""Tests need the MongoDB container: docker compose up -d"""

import uuid

import pytest
from fastapi.testclient import TestClient
from pymongo import MongoClient

from app.core.config import Settings
from app.main import create_app


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    settings = Settings(mongo_db=f"test_{uuid.uuid4().hex[:8]}", upload_dir=tmp_path_factory.mktemp("uploads"))
    with TestClient(create_app(settings)) as test_client:
        yield test_client
    with MongoClient(settings.mongo_url) as mongo:
        mongo.drop_database(settings.mongo_db)


@pytest.fixture
def run(client):
    """Run an async database call on the app's own event loop."""

    def call(func, *args, **kwargs):
        return client.portal.call(lambda: func(*args, **kwargs))

    return call
