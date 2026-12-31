from datetime import date, datetime
from zoneinfo import ZoneInfo

from app.core.security import hash_password
from app.models.restaurant import Restaurant, RestaurantStatus
from app.models.user import Role, User


def normalise_username(username: str) -> str:
    return username.strip().lower()


async def create_user(username: str, password: str, role: Role, **fields) -> User:
    user = User(
        username=normalise_username(username),
        password_hash=hash_password(password),
        role=role,
        **fields,
    )
    return await user.insert()


def restaurant_state(restaurant: Restaurant) -> str:
    """'active', 'suspended' or 'expired'. A plan lasts to the end of its expiry day, local time."""
    if restaurant.status == RestaurantStatus.SUSPENDED:
        return "suspended"
    if restaurant.plan_expires_on:
        today = datetime.now(ZoneInfo(restaurant.timezone)).date()
        if date.fromisoformat(restaurant.plan_expires_on) < today:
            return "expired"
    return "active"


async def restaurants_of(user: User) -> list[Restaurant]:
    if user.role == Role.OWNER:
        return await Restaurant.find(Restaurant.owner_id == user.id).to_list()
    if user.role == Role.STAFF and user.restaurant_id:
        restaurant = await Restaurant.get(user.restaurant_id)
        return [restaurant] if restaurant else []
    return []


async def is_locked(user: User) -> bool:
    """Owners and staff are locked out when their restaurant is suspended or its plan has ended."""
    if user.role == Role.SUPER_ADMIN:
        return False
    owned = await restaurants_of(user)
    if not owned:
        return user.role == Role.STAFF
    return all(restaurant_state(r) != "active" for r in owned)


LOCKED_MESSAGE = "Access to this restaurant is paused. Contact your provider."
