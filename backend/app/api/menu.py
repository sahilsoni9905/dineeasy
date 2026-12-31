"""The restaurant's menu. For the owner, and staff allowed to edit it."""

from typing import Annotated

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, Header, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field, StringConstraints

from app.api.deps import current_user, has_permission
from app.api.restaurant import my_restaurant
from app.models.base import utcnow
from app.models.menu import ItemOption, MenuCategory, MenuItem
from app.models.restaurant import Restaurant
from app.models.user import Permission, Role, User
from app.services.images import MAX_BYTES, BadImage, delete_image, save_image

CATEGORY_LIMIT = 50
ITEM_LIMIT = 500
MAX_PRICE = 1_000_000_000



async def editable_restaurant(
    user: Annotated[User, Depends(current_user)],
    x_restaurant_id: Annotated[str | None, Header()] = None,
) -> Restaurant:
    # Only Super Admin can name a restaurant. For everyone else the header is ignored.
    if user.role == Role.SUPER_ADMIN:
        valid = x_restaurant_id and PydanticObjectId.is_valid(x_restaurant_id)
        restaurant = await Restaurant.get(PydanticObjectId(x_restaurant_id)) if valid else None
        if restaurant is None:
            raise HTTPException(404, "Restaurant not found")
        return restaurant
    if not has_permission(user, Permission.EDIT_MENU):
        raise HTTPException(403, "You do not have permission for this")
    return await my_restaurant(user)


Mine = Annotated[Restaurant, Depends(editable_restaurant)]
router = APIRouter(prefix="/menu", tags=["menu"])

CategoryName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]
ItemName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
OptionName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]


class Option(BaseModel):
    name: OptionName
    price: int = Field(ge=0, le=MAX_PRICE)


class CategoryIn(BaseModel):
    name: CategoryName


class ItemIn(BaseModel):
    category_id: PydanticObjectId
    name: ItemName
    description: str = Field(default="", max_length=300)
    price: int = Field(default=0, ge=0, le=MAX_PRICE)  # ignored when there are sizes
    is_veg: bool = True
    sizes: list[Option] = Field(default=[], max_length=6)
    addons: list[Option] = Field(default=[], max_length=12)
    sold_out: bool = False


class ItemPatch(BaseModel):
    category_id: PydanticObjectId | None = None
    name: ItemName | None = None
    description: str | None = Field(default=None, max_length=300)
    price: int | None = Field(default=None, ge=0, le=MAX_PRICE)
    is_veg: bool | None = None
    sizes: list[Option] | None = Field(default=None, max_length=6)
    addons: list[Option] | None = Field(default=None, max_length=12)
    sold_out: bool | None = None


class OrderIn(BaseModel):
    ids: list[PydanticObjectId] = Field(max_length=ITEM_LIMIT)


class ItemOut(BaseModel):
    id: str
    category_id: str
    name: str
    description: str
    price: int
    photo_url: str | None
    is_veg: bool
    sizes: list[Option]
    addons: list[Option]
    sold_out: bool


class CategoryOut(BaseModel):
    id: str
    name: str
    items: list[ItemOut]


class MenuOut(BaseModel):
    currency: str
    categories: list[CategoryOut]


def item_out(item: MenuItem) -> ItemOut:
    data = item.model_dump(include=set(ItemOut.model_fields) - {"id", "category_id"})
    return ItemOut(id=str(item.id), category_id=str(item.category_id), **data)


async def read_menu(restaurant: Restaurant) -> MenuOut:
    categories = await MenuCategory.find(MenuCategory.restaurant_id == restaurant.id).sort("position").to_list()
    items = await MenuItem.find(MenuItem.restaurant_id == restaurant.id).sort("position").to_list()
    return MenuOut(
        currency=restaurant.currency,
        categories=[
            CategoryOut(id=str(c.id), name=c.name, items=[item_out(i) for i in items if i.category_id == c.id])
            for c in categories
        ],
    )


# Every lookup includes restaurant_id, so another restaurant's ids are simply "not found".
async def find_category(restaurant: Restaurant, category_id: PydanticObjectId) -> MenuCategory:
    category = await MenuCategory.find_one(
        MenuCategory.id == category_id, MenuCategory.restaurant_id == restaurant.id
    )
    if category is None:
        raise HTTPException(404, "Category not found")
    return category


async def find_item(restaurant: Restaurant, item_id: PydanticObjectId) -> MenuItem:
    item = await MenuItem.find_one(MenuItem.id == item_id, MenuItem.restaurant_id == restaurant.id)
    if item is None:
        raise HTTPException(404, "Dish not found")
    return item


async def next_position(model, *filters) -> int:
    last = await model.find(*filters).sort("-position").first_or_none()
    return last.position + 1 if last else 0


async def reorder(documents: list, ids: list[PydanticObjectId]) -> None:
    by_id = {d.id: d for d in documents}
    if len(ids) != len(by_id) or set(ids) != set(by_id):
        raise HTTPException(409, "The menu changed. Reload and try again.")
    for position, document_id in enumerate(ids):
        by_id[document_id].position = position
        await by_id[document_id].save()


def priced(item: MenuItem) -> MenuItem:
    """With sizes, the item's price is the cheapest one (shown as "from")."""
    if item.sizes:
        item.price = min(size.price for size in item.sizes)
    return item


@router.get("")
async def menu(restaurant: Mine) -> MenuOut:
    return await read_menu(restaurant)


@router.post("/categories", status_code=201)
async def add_category(body: CategoryIn, restaurant: Mine) -> MenuOut:
    mine = MenuCategory.restaurant_id == restaurant.id
    if await MenuCategory.find(mine).count() >= CATEGORY_LIMIT:
        raise HTTPException(400, f"A menu can have up to {CATEGORY_LIMIT} categories")
    position = await next_position(MenuCategory, mine)
    await MenuCategory(restaurant_id=restaurant.id, name=body.name, position=position).insert()
    return await read_menu(restaurant)


@router.put("/categories/order")
async def order_categories(body: OrderIn, restaurant: Mine) -> MenuOut:
    await reorder(await MenuCategory.find(MenuCategory.restaurant_id == restaurant.id).to_list(), body.ids)
    return await read_menu(restaurant)


@router.patch("/categories/{category_id}")
async def rename_category(category_id: PydanticObjectId, body: CategoryIn, restaurant: Mine) -> MenuOut:
    category = await find_category(restaurant, category_id)
    category.name = body.name
    await category.save()
    return await read_menu(restaurant)


@router.delete("/categories/{category_id}")
async def delete_category(category_id: PydanticObjectId, request: Request, restaurant: Mine) -> MenuOut:
    """Deletes the category together with its dishes."""
    category = await find_category(restaurant, category_id)
    items = MenuItem.find(MenuItem.restaurant_id == restaurant.id, MenuItem.category_id == category.id)
    for item in await items.to_list():
        delete_image(request.app.state.settings.upload_dir, item.photo_url)
        await item.delete()
    await category.delete()
    return await read_menu(restaurant)


@router.put("/categories/{category_id}/order")
async def order_items(category_id: PydanticObjectId, body: OrderIn, restaurant: Mine) -> MenuOut:
    category = await find_category(restaurant, category_id)
    items = MenuItem.find(MenuItem.restaurant_id == restaurant.id, MenuItem.category_id == category.id)
    await reorder(await items.to_list(), body.ids)
    return await read_menu(restaurant)


@router.post("/items", status_code=201)
async def add_item(body: ItemIn, restaurant: Mine) -> ItemOut:
    await find_category(restaurant, body.category_id)
    if await MenuItem.find(MenuItem.restaurant_id == restaurant.id).count() >= ITEM_LIMIT:
        raise HTTPException(400, f"A menu can have up to {ITEM_LIMIT} dishes")
    position = await next_position(
        MenuItem, MenuItem.restaurant_id == restaurant.id, MenuItem.category_id == body.category_id
    )
    item = MenuItem(restaurant_id=restaurant.id, position=position, **body.model_dump())
    return item_out(await priced(item).insert())


@router.patch("/items/{item_id}")
async def update_item(item_id: PydanticObjectId, body: ItemPatch, restaurant: Mine) -> ItemOut:
    item = await find_item(restaurant, item_id)
    if body.category_id and body.category_id != item.category_id:
        await find_category(restaurant, body.category_id)
        item.position = await next_position(
            MenuItem, MenuItem.restaurant_id == restaurant.id, MenuItem.category_id == body.category_id
        )
    for field in body.model_fields_set:
        value = getattr(body, field)
        if value is None:
            continue
        if field in {"sizes", "addons"}:
            value = [ItemOption(**option.model_dump()) for option in value]
        setattr(item, field, value)
    item.updated_at = utcnow()
    await priced(item).save()
    return item_out(item)


@router.delete("/items/{item_id}", status_code=204)
async def delete_item(item_id: PydanticObjectId, request: Request, restaurant: Mine) -> None:
    item = await find_item(restaurant, item_id)
    delete_image(request.app.state.settings.upload_dir, item.photo_url)
    await item.delete()


@router.post("/items/{item_id}/photo")
async def add_photo(item_id: PydanticObjectId, file: UploadFile, request: Request, restaurant: Mine) -> ItemOut:
    item = await find_item(restaurant, item_id)
    root = request.app.state.settings.upload_dir
    try:
        url = save_image(root, str(restaurant.id), "dish", await file.read(MAX_BYTES + 1))
    except BadImage as error:
        raise HTTPException(400, str(error))
    delete_image(root, item.photo_url)
    item.photo_url = url
    await item.save()
    return item_out(item)


@router.delete("/items/{item_id}/photo")
async def remove_photo(item_id: PydanticObjectId, request: Request, restaurant: Mine) -> ItemOut:
    item = await find_item(restaurant, item_id)
    delete_image(request.app.state.settings.upload_dir, item.photo_url)
    item.photo_url = None
    await item.save()
    return item_out(item)
