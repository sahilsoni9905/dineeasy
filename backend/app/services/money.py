"""Prices are whole numbers of the currency's smallest unit.

The website has the same two lists in src/lib/money.ts; keep them equal.
"""

from app.models.menu import MenuItem
from app.models.people import Employee, SalaryRecord
from app.models.restaurant import Restaurant

NO_DECIMALS = {"BIF", "CLP", "DJF", "GNF", "ISK", "JPY", "KMF", "KRW", "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF"}
THREE_DECIMALS = {"BHD", "IQD", "JOD", "KWD", "LYD", "OMR", "TND"}


def decimals(currency: str) -> int:
    return 0 if currency in NO_DECIMALS else 3 if currency in THREE_DECIMALS else 2


async def keep_prices_on_currency_change(restaurant: Restaurant, old_currency: str) -> None:
    """A dish priced 120 stays 120 when the currency has a different number of decimals."""
    shift = decimals(restaurant.currency) - decimals(old_currency)
    if shift == 0:
        return

    def moved(value: int) -> int:
        return value * 10**shift if shift > 0 else round(value / 10**-shift)

    for item in await MenuItem.find(MenuItem.restaurant_id == restaurant.id).to_list():
        item.price = moved(item.price)
        for option in [*item.sizes, *item.addons]:
            option.price = moved(option.price)
        await item.save()

    for employee in await Employee.find(Employee.restaurant_id == restaurant.id).to_list():
        employee.wage = moved(employee.wage)
        await employee.save()
    # Paid months keep the currency they were paid in; only open ones move.
    for record in await SalaryRecord.find({"restaurant_id": restaurant.id, "paid_at": None}).to_list():
        for entry in record.entries:
            entry.amount = moved(entry.amount)
        await record.save()
