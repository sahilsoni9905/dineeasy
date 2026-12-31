"""Phase 1: database models."""

import pytest
from beanie import PydanticObjectId
from pydantic import ValidationError
from pymongo.errors import DuplicateKeyError

from app.models import DOCUMENT_MODELS, Customer, Order, Table
from app.models.order import OrderLine, OrderStatus


def test_health_reports_database_up(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "up"}


def test_every_model_creates_its_indexes(run):
    for model in DOCUMENT_MODELS:
        indexes = run(model.get_pymongo_collection().index_information)
        assert len(indexes) > 1, f"{model.__name__} has no index besides _id"


def test_table_can_have_only_one_open_order(run):
    ids = {"restaurant_id": PydanticObjectId(), "table_id": PydanticObjectId()}
    first = run(Order(**ids).insert)
    with pytest.raises(DuplicateKeyError):
        run(Order(**ids).insert)

    # Completing the order frees the table for the next diner.
    first.status = OrderStatus.COMPLETED
    run(first.save)
    run(Order(**ids).insert)


def test_table_labels_are_unique_per_restaurant(run):
    one, two = PydanticObjectId(), PydanticObjectId()
    run(Table(restaurant_id=one, label="T1", qr_token="a").insert)
    run(Table(restaurant_id=two, label="T1", qr_token="b").insert)
    with pytest.raises(DuplicateKeyError):
        run(Table(restaurant_id=one, label="T1", qr_token="c").insert)


def test_order_total_is_exact(client):
    order = Order(
        restaurant_id=PydanticObjectId(),
        table_id=PydanticObjectId(),
        lines=[
            OrderLine(name="Momos", unit_price=1010, quantity=3),
            OrderLine(name="Chai", unit_price=20, quantity=2),
        ],
    )
    assert order.total == 3070


def test_customer_phone_needs_country_code(client):
    Customer(restaurant_id=PydanticObjectId(), phone="+919876543210")
    with pytest.raises(ValidationError):
        Customer(restaurant_id=PydanticObjectId(), phone="9876543210")
