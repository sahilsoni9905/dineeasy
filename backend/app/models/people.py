from datetime import datetime
from enum import StrEnum

from beanie import PydanticObjectId
from pydantic import BaseModel, Field
from pymongo import ASCENDING, DESCENDING, IndexModel

from app.models.base import TenantDocument


class Customer(TenantDocument):
    name: str = ""
    phone: str = Field(pattern=r"^\+[1-9]\d{6,14}$")  # international format, e.g. +919876543210
    marketing_consent: bool = False
    visits: int = 0
    last_visit_at: datetime | None = None
    last_messaged_at: datetime | None = None

    class Settings:
        name = "customers"
        indexes = [
            IndexModel([("restaurant_id", ASCENDING), ("phone", ASCENDING)], unique=True),
            IndexModel([("restaurant_id", ASCENDING), ("last_visit_at", ASCENDING)]),
        ]


class Feedback(TenantDocument):
    rating: int = Field(ge=1, le=5)
    comment: str = Field(default="", max_length=1000)
    name: str = Field(default="", max_length=80)
    table_id: PydanticObjectId | None = None
    table_label: str = ""  # kept even if the table is later removed

    class Settings:
        name = "feedback"
        indexes = [IndexModel([("restaurant_id", ASCENDING), ("created_at", DESCENDING)])]


class WageType(StrEnum):
    MONTHLY = "monthly"
    DAILY = "daily"


class Employee(TenantDocument):
    """A person on the payroll. Not everyone needs a login, so user_id is optional."""

    name: str
    job_title: str = ""
    phone: str | None = None
    user_id: PydanticObjectId | None = None
    wage_type: WageType = WageType.MONTHLY
    wage: int = Field(ge=0)
    joined_on: str | None = None  # ISO date
    is_active: bool = True

    class Settings:
        name = "employees"
        indexes = [IndexModel([("restaurant_id", ASCENDING), ("name", ASCENDING)])]


class AttendanceStatus(StrEnum):
    PRESENT = "present"
    ABSENT = "absent"
    HALF_DAY = "half_day"
    LEAVE = "leave"


class Attendance(TenantDocument):
    employee_id: PydanticObjectId
    day: str  # ISO date in the restaurant's time zone
    status: AttendanceStatus

    class Settings:
        name = "attendance"
        indexes = [IndexModel([("employee_id", ASCENDING), ("day", ASCENDING)], unique=True)]


class EntryKind(StrEnum):
    BONUS = "bonus"
    DEDUCTION = "deduction"
    ADVANCE = "advance"  # money already given, taken off the month's salary


class SalaryEntry(BaseModel):
    id: str
    kind: EntryKind
    amount: int = Field(gt=0)
    note: str = ""
    day: str  # when it was written down


class SalaryRecord(TenantDocument):
    """One person's month. The figures below `entries` are filled in when it is paid."""

    employee_id: PydanticObjectId
    month: str  # "2027-01"
    entries: list[SalaryEntry] = []
    paid_at: datetime | None = None
    # A copy taken on payment, so later changes to wage or attendance do not rewrite history.
    wage: int = 0
    wage_type: WageType = WageType.MONTHLY
    currency: str = "INR"
    present: int = 0
    half_day: int = 0
    absent: int = 0
    leave: int = 0
    base: int = 0
    net: int = 0

    class Settings:
        name = "salary_records"
        indexes = [IndexModel([("employee_id", ASCENDING), ("month", ASCENDING)], unique=True)]
