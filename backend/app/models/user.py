from enum import StrEnum

from beanie import PydanticObjectId
from pymongo import ASCENDING, IndexModel

from app.models.base import TimestampedDocument


class Role(StrEnum):
    SUPER_ADMIN = "super_admin"
    OWNER = "owner"
    STAFF = "staff"


class Permission(StrEnum):
    VIEW_ORDERS = "view_orders"
    EDIT_ORDERS = "edit_orders"
    MAKE_BILLS = "make_bills"
    GIVE_DISCOUNTS = "give_discounts"
    EDIT_MENU = "edit_menu"
    MANAGE_TABLES = "manage_tables"
    VIEW_SALARY = "view_salary"
    VIEW_CUSTOMERS = "view_customers"
    VIEW_REPORTS = "view_reports"
    VIEW_FEEDBACK = "view_feedback"


class User(TimestampedDocument):
    username: str
    password_hash: str
    role: Role
    name: str = ""
    job: str = ""  # staff only: Waiter, Chef ...
    # Set for staff only. An owner's restaurants are found through Restaurant.owner_id,
    # which lets one owner have several branches later.
    restaurant_id: PydanticObjectId | None = None
    permissions: list[Permission] = []
    must_change_password: bool = True
    is_active: bool = True

    class Settings:
        name = "users"
        indexes = [
            IndexModel([("username", ASCENDING)], unique=True),
            IndexModel([("restaurant_id", ASCENDING)]),
        ]
