"""Attendance and salary. For the owner, and staff given "view_salary"."""

import secrets
from datetime import date, datetime
from typing import Annotated
from zoneinfo import ZoneInfo

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, HTTPException, Path, Query
from pydantic import BaseModel, Field, StringConstraints
from pymongo.errors import DuplicateKeyError

from app.api.admin import Phone
from app.api.deps import require_permission
from app.api.restaurant import my_restaurant
from app.api.tables import natural
from app.models.base import utcnow
from app.models.people import (
    Attendance, AttendanceStatus, Employee, EntryKind, SalaryEntry, SalaryRecord, WageType,
)
from app.models.restaurant import Restaurant
from app.models.system import AuditLog
from app.models.user import Permission, Role, User
from app.services.payroll import base_pay, count, days_in

router = APIRouter(prefix="/payroll", tags=["payroll"])

EMPLOYEE_LIMIT = 200
ENTRY_LIMIT = 60
MAX_MONEY = 100_000_000_000
MONTH = r"^20\d{2}-(0[1-9]|1[0-2])$"

Manager = Annotated[User, Depends(require_permission(Permission.VIEW_SALARY))]
MonthQuery = Annotated[str, Query(pattern=MONTH)]
MonthPath = Annotated[str, Path(pattern=MONTH)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=60)]
Job = Annotated[str, StringConstraints(strip_whitespace=True, max_length=30)]
Note = Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)]


async def restaurant_for(user: Manager) -> Restaurant:
    return await my_restaurant(user)


Mine = Annotated[Restaurant, Depends(restaurant_for)]


class EmployeeIn(BaseModel):
    name: Name
    job_title: Job = ""
    phone: Phone | None = None
    wage_type: WageType = WageType.MONTHLY
    wage: int = Field(ge=0, le=MAX_MONEY)
    joined_on: date
    user_id: PydanticObjectId | None = None  # their staff login, if they have one


class EmployeePatch(BaseModel):
    name: Name | None = None
    job_title: Job | None = None
    phone: Phone | None = None
    wage_type: WageType | None = None
    wage: int | None = Field(default=None, ge=0, le=MAX_MONEY)
    joined_on: date | None = None
    is_active: bool | None = None


class Mark(BaseModel):
    employee_id: PydanticObjectId
    status: AttendanceStatus | None  # None clears the mark


class MarksIn(BaseModel):
    day: date
    marks: list[Mark] = Field(min_length=1, max_length=EMPLOYEE_LIMIT)


class EntryIn(BaseModel):
    kind: EntryKind
    amount: int = Field(gt=0, le=MAX_MONEY)
    note: Note = ""


class SalaryOut(BaseModel):
    wage: int
    wage_type: WageType
    currency: str
    present: int
    half_day: int
    absent: int
    leave: int
    base: int
    bonus: int
    deductions: int
    advance: int
    net: int  # below zero when advances are more than was earned
    entries: list[SalaryEntry]
    paid_at: datetime | None


class PersonOut(BaseModel):
    id: str
    name: str
    job_title: str
    phone: str | None
    wage_type: WageType
    wage: int
    joined_on: str | None
    is_active: bool
    attendance: dict[str, AttendanceStatus]
    salary: SalaryOut


class Login(BaseModel):
    id: str
    name: str
    job: str


class MonthOut(BaseModel):
    month: str
    today: str  # in the restaurant's time zone
    currency: str
    days: int
    people: list[PersonOut]
    logins: list[Login]  # staff logins not yet on the payroll, to add them quickly


def today_at(restaurant: Restaurant) -> date:
    return datetime.now(ZoneInfo(restaurant.timezone)).date()


def total(entries: list[SalaryEntry], kind: EntryKind) -> int:
    return sum(e.amount for e in entries if e.kind == kind)


def salary_of(employee: Employee, month: str, marks: dict, record: SalaryRecord | None, currency: str) -> SalaryOut:
    """A paid month shows what was paid; an open one is worked out now."""
    entries = record.entries if record else []
    sums = {
        "bonus": total(entries, EntryKind.BONUS),
        "deductions": total(entries, EntryKind.DEDUCTION),
        "advance": total(entries, EntryKind.ADVANCE),
    }
    if record and record.paid_at:
        kept = record.model_dump(include={"wage", "wage_type", "currency", "present", "half_day", "absent", "leave", "base", "net", "paid_at"})
        return SalaryOut(**kept, **sums, entries=entries)
    base = base_pay(employee, month, marks)
    return SalaryOut(
        wage=employee.wage, wage_type=employee.wage_type, currency=currency, **count(marks), base=base, **sums,
        net=base + sums["bonus"] - sums["deductions"] - sums["advance"], entries=entries, paid_at=None,
    )


async def month_view(restaurant: Restaurant, month: str) -> MonthOut:
    employees = await Employee.find(Employee.restaurant_id == restaurant.id).to_list()
    marks: dict[PydanticObjectId, dict[str, AttendanceStatus]] = {}
    for mark in await Attendance.find({"restaurant_id": restaurant.id, "day": {"$regex": f"^{month}-"}}).to_list():
        marks.setdefault(mark.employee_id, {})[mark.day] = mark.status
    records = {r.employee_id: r for r in await SalaryRecord.find({"restaurant_id": restaurant.id, "month": month}).to_list()}

    people = []
    for e in sorted(employees, key=lambda e: natural(e.name.lower())):
        record = records.get(e.id)
        used = e.id in marks or (record is not None and (record.entries or record.paid_at))
        joined_later = bool(e.joined_on) and e.joined_on[:7] > month
        if not used and (not e.is_active or joined_later):
            continue
        mine = marks.get(e.id, {})
        people.append(PersonOut(
            id=str(e.id), **e.model_dump(include={"name", "job_title", "phone", "wage_type", "wage", "joined_on", "is_active"}),
            attendance=mine, salary=salary_of(e, month, mine, record, restaurant.currency),
        ))

    taken = {e.user_id for e in employees if e.user_id}
    staff = await User.find(User.restaurant_id == restaurant.id, User.role == Role.STAFF).sort("name").to_list()
    return MonthOut(
        month=month, today=today_at(restaurant).isoformat(), currency=restaurant.currency, days=days_in(month),
        people=people, logins=[Login(id=str(u.id), name=u.name or u.username, job=u.job) for u in staff if u.id not in taken],
    )


async def find_employee(restaurant: Restaurant, employee_id: PydanticObjectId) -> Employee:
    employee = await Employee.find_one(Employee.id == employee_id, Employee.restaurant_id == restaurant.id)
    if employee is None:
        raise HTTPException(404, "Person not found")
    return employee


async def log(user: User, restaurant: Restaurant, action: str, detail: str) -> None:
    await AuditLog(actor_id=user.id, restaurant_id=restaurant.id, action=action, detail=detail).insert()


def check_not_future(restaurant: Restaurant, joined_on: date | None) -> None:
    if joined_on and (joined_on - today_at(restaurant)).days > 366:
        raise HTTPException(422, "Check the joining date")


@router.get("")
async def read_month(restaurant: Mine, month: MonthQuery) -> MonthOut:
    return await month_view(restaurant, month)


@router.post("/employees", status_code=201)
async def add_employee(body: EmployeeIn, user: Manager, restaurant: Mine) -> None:
    check_not_future(restaurant, body.joined_on)
    if await Employee.find(Employee.restaurant_id == restaurant.id).count() >= EMPLOYEE_LIMIT:
        raise HTTPException(400, f"You can add up to {EMPLOYEE_LIMIT} people")
    if body.user_id:
        login = await User.find_one(User.id == body.user_id, User.restaurant_id == restaurant.id, User.role == Role.STAFF)
        if login is None:
            raise HTTPException(404, "Staff login not found")
        if await Employee.find_one(Employee.restaurant_id == restaurant.id, Employee.user_id == body.user_id):
            raise HTTPException(409, "That person is already on the list")
    values = body.model_dump(exclude={"joined_on", "user_id"})
    await Employee(restaurant_id=restaurant.id, joined_on=body.joined_on.isoformat(), user_id=body.user_id, **values).insert()
    await log(user, restaurant, "employee.added", body.name)


@router.patch("/employees/{employee_id}", status_code=204)
async def update_employee(employee_id: PydanticObjectId, body: EmployeePatch, user: Manager, restaurant: Mine) -> None:
    employee = await find_employee(restaurant, employee_id)
    check_not_future(restaurant, body.joined_on)
    before = employee.wage
    for field in body.model_fields_set:
        value = getattr(body, field)
        if field == "joined_on" and value:
            employee.joined_on = value.isoformat()
        elif value is not None or field == "phone":
            setattr(employee, field, value)
    employee.updated_at = utcnow()
    await employee.save()
    detail = f"{employee.name}: wage {before} -> {employee.wage}" if before != employee.wage else employee.name
    await log(user, restaurant, "employee.updated", detail)


@router.delete("/employees/{employee_id}", status_code=204)
async def delete_employee(employee_id: PydanticObjectId, user: Manager, restaurant: Mine) -> None:
    """Only for someone added by mistake. A paid salary is history that stays."""
    employee = await find_employee(restaurant, employee_id)
    if await SalaryRecord.find_one({"employee_id": employee.id, "paid_at": {"$ne": None}}):
        raise HTTPException(409, "This person has paid salaries. Mark them as left instead.")
    await Attendance.find(Attendance.employee_id == employee.id).delete()
    await SalaryRecord.find(SalaryRecord.employee_id == employee.id).delete()
    await employee.delete()
    await log(user, restaurant, "employee.deleted", employee.name)


@router.put("/attendance", status_code=204)
async def mark_attendance(body: MarksIn, restaurant: Mine) -> None:
    day = body.day.isoformat()
    if body.day > today_at(restaurant):
        raise HTTPException(422, "You cannot mark a day that has not come yet")
    ids = [m.employee_id for m in body.marks]
    employees = {e.id: e for e in await Employee.find({"restaurant_id": restaurant.id, "_id": {"$in": ids}}).to_list()}
    # Check everyone first, so a mistake changes nothing.
    for mark in body.marks:
        employee = employees.get(mark.employee_id)
        if employee is None:
            raise HTTPException(404, "Person not found")
        if employee.joined_on and day < employee.joined_on:
            raise HTTPException(422, f"{employee.name} had not joined on that day")
    paid = await SalaryRecord.find_one({"employee_id": {"$in": ids}, "month": day[:7], "paid_at": {"$ne": None}})
    if paid:
        name = employees[paid.employee_id].name
        raise HTTPException(409, f"{name}'s salary for that month is paid. Undo the payment to change it.")

    collection = Attendance.get_pymongo_collection()
    for mark in body.marks:
        key = {"restaurant_id": restaurant.id, "employee_id": mark.employee_id, "day": day}
        if mark.status is None:
            await collection.delete_one(key)
        else:
            now = utcnow()
            await collection.update_one(
                key, {"$set": {"status": mark.status.value, "updated_at": now}, "$setOnInsert": {"created_at": now}}, upsert=True
            )


def months_ahead(restaurant: Restaurant, month: str) -> int:
    today = today_at(restaurant)
    year, number = map(int, month.split("-"))
    return (year - today.year) * 12 + number - today.month


async def change_open_record(restaurant: Restaurant, employee: Employee, month: str, update: dict, match: dict) -> None:
    """Change a month that is not paid yet. One database step, so it cannot slip past a payment."""
    now = utcnow()
    update.setdefault("$set", {})["updated_at"] = now
    update["$setOnInsert"] = {"created_at": now}
    try:
        await SalaryRecord.get_pymongo_collection().update_one(
            {"restaurant_id": restaurant.id, "employee_id": employee.id, "month": month, "paid_at": None, **match},
            update, upsert=True,
        )
    except DuplicateKeyError:
        raise HTTPException(409, "This month is already paid. Undo the payment to change it.")


@router.post("/{employee_id}/{month}/entries", status_code=201)
async def add_entry(employee_id: PydanticObjectId, month: MonthPath, body: EntryIn, restaurant: Mine) -> None:
    employee = await find_employee(restaurant, employee_id)
    if months_ahead(restaurant, month) > 1:
        raise HTTPException(422, "Too far ahead")
    record = await SalaryRecord.find_one(SalaryRecord.employee_id == employee.id, SalaryRecord.month == month)
    if record and len(record.entries) >= ENTRY_LIMIT:
        raise HTTPException(400, "Too many entries for one month")
    entry = SalaryEntry(id=secrets.token_hex(8), day=today_at(restaurant).isoformat(), **body.model_dump())
    await change_open_record(restaurant, employee, month, {"$push": {"entries": entry.model_dump(mode="json")}}, {})


@router.delete("/{employee_id}/{month}/entries/{entry_id}", status_code=204)
async def remove_entry(employee_id: PydanticObjectId, month: MonthPath, entry_id: str, restaurant: Mine) -> None:
    employee = await find_employee(restaurant, employee_id)
    record = await SalaryRecord.find_one(SalaryRecord.employee_id == employee.id, SalaryRecord.month == month)
    if record is None or all(e.id != entry_id for e in record.entries):
        raise HTTPException(404, "Entry not found")
    if record.paid_at:
        raise HTTPException(409, "This month is already paid. Undo the payment to change it.")
    await change_open_record(restaurant, employee, month, {"$pull": {"entries": {"id": entry_id}}}, {})


@router.post("/{employee_id}/{month}/pay", status_code=204)
async def pay(employee_id: PydanticObjectId, month: MonthPath, user: Manager, restaurant: Mine, net: int) -> None:
    """`net` is the amount the person paying was shown, so a late change cannot go unnoticed."""
    employee = await find_employee(restaurant, employee_id)
    if months_ahead(restaurant, month) > 0:
        raise HTTPException(422, "That month has not started")
    marks = {
        m.day: m.status
        for m in await Attendance.find({"employee_id": employee.id, "day": {"$regex": f"^{month}-"}}).to_list()
    }
    record = await SalaryRecord.find_one(SalaryRecord.employee_id == employee.id, SalaryRecord.month == month)
    if record and record.paid_at:
        raise HTTPException(409, "This month is already paid")
    salary = salary_of(employee, month, marks, record, restaurant.currency)
    if salary.net != net:
        raise HTTPException(409, "The amount changed. Please check it again.")
    if salary.net < 0:
        raise HTTPException(409, "Advances are more than the salary. Move part of them to next month.")
    kept = salary.model_dump(include={"wage", "currency", "present", "half_day", "absent", "leave", "base", "net"})
    await change_open_record(
        restaurant, employee, month,
        {"$set": {**kept, "wage_type": salary.wage_type.value, "paid_at": utcnow()}},
        {"entries": {"$size": len(salary.entries)}} if record else {},
    )
    await log(user, restaurant, "salary.paid", f"{employee.name} {month}: {salary.net}")


@router.delete("/{employee_id}/{month}/pay", status_code=204)
async def undo_pay(employee_id: PydanticObjectId, month: MonthPath, user: Manager, restaurant: Mine) -> None:
    employee = await find_employee(restaurant, employee_id)
    record = await SalaryRecord.find_one(SalaryRecord.employee_id == employee.id, SalaryRecord.month == month)
    if record is None or record.paid_at is None:
        raise HTTPException(409, "This month is not marked as paid")
    record.paid_at = None
    record.updated_at = utcnow()
    await record.save()
    await log(user, restaurant, "salary.payment_undone", f"{employee.name} {month}: {record.net}")
