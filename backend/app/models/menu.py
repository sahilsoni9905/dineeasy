from beanie import PydanticObjectId
from pydantic import BaseModel, Field
from pymongo import ASCENDING, IndexModel

from app.models.base import TenantDocument

# All money is a whole number in the smallest unit of the restaurant's currency
# (paise, cents, fils), so totals never suffer rounding errors.


class MenuCategory(TenantDocument):
    name: str
    position: int = 0

    class Settings:
        name = "menu_categories"
        indexes = [IndexModel([("restaurant_id", ASCENDING), ("position", ASCENDING)])]


class ItemOption(BaseModel):
    """A size (Half, Full) or an add-on (Extra cheese)."""

    name: str
    price: int = Field(ge=0)


class MenuItem(TenantDocument):
    category_id: PydanticObjectId
    name: str
    description: str = ""
    price: int = Field(ge=0)
    photo_url: str | None = None
    is_veg: bool = True
    sizes: list[ItemOption] = []
    addons: list[ItemOption] = []
    sold_out: bool = False
    position: int = 0

    class Settings:
        name = "menu_items"
        indexes = [
            IndexModel(
                [("restaurant_id", ASCENDING), ("category_id", ASCENDING), ("position", ASCENDING)]
            )
        ]
