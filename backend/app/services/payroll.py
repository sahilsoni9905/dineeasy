"""Working out a month's salary.

Monthly wage: each day of the month is worth wage / days in the month. Absent days are
taken off and half days count half. Paid leave and unmarked days are paid. Days before
joining are not.

Daily wage: only marked days are paid: present and paid leave in full, half days half.
"""

from calendar import monthrange
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from app.models.people import AttendanceStatus, Employee, WageType


def days_in(month: str) -> int:
    year, number = map(int, month.split("-"))
    return monthrange(year, number)[1]


def count(marks: dict[str, AttendanceStatus]) -> dict[str, int]:
    return {status.value: sum(1 for m in marks.values() if m == status) for status in AttendanceStatus}


def base_pay(employee: Employee, month: str, marks: dict[str, AttendanceStatus]) -> int:
    days = days_in(month)
    joined = date.fromisoformat(employee.joined_on) if employee.joined_on else None
    first = 1
    if joined and f"{joined:%Y-%m}" == month:
        first = joined.day
    elif joined and f"{joined:%Y-%m}" > month:
        return 0
    n = count({day: status for day, status in marks.items() if int(day[-2:]) >= first})
    half = Decimal(n["half_day"]) / 2
    if employee.wage_type == WageType.DAILY:
        exact = employee.wage * (n["present"] + n["leave"] + half)
    else:
        exact = Decimal(employee.wage) * (days - first + 1 - n["absent"] - half) / days
    return int(Decimal(exact).quantize(Decimal(1), rounding=ROUND_HALF_UP))
