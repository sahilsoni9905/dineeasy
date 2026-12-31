"""Server commands. There is no sign-up page, so the first account is made here.

    python -m app.cli create-admin     your own Super Admin account
    python -m app.cli seed-demo        demo accounts to try (development only)
"""

import asyncio
import getpass
import sys

from app.core.config import get_settings
from app.core.db import connect
from app.core.security import hash_password, new_temporary_password
from app.models.restaurant import Restaurant
from app.models.session import Session
from app.models.user import Permission, Role, User
from app.services.accounts import create_user, normalise_username


async def create_admin() -> None:
    username = normalise_username(input("Username: "))
    if not username:
        sys.exit("A username is needed.")
    if await User.find_one(User.username == username):
        sys.exit("That username already exists.")
    password = getpass.getpass("Password (at least 8 characters, hidden while typing): ")
    if len(password) < 8:
        sys.exit("Password is too short.")
    if password != getpass.getpass("Repeat password: "):
        sys.exit("The passwords do not match.")
    await create_user(username, password, Role.SUPER_ADMIN, must_change_password=False)
    print(f"Super Admin '{username}' created.")


async def reset_demo_user(username: str, role: Role, **fields) -> tuple[User, str]:
    """Create the demo account, or give the existing one a new temporary password."""
    password = new_temporary_password()
    user = await User.find_one(User.username == username)
    if user is None:
        return await create_user(username, password, role, **fields), password
    user.password_hash = hash_password(password)
    user.must_change_password = True
    user.permissions = fields.get("permissions", [])
    await user.save()
    await Session.find(Session.user_id == user.id).delete()
    return user, password


async def seed_demo() -> None:
    if not get_settings().is_development:
        sys.exit("Demo accounts are only for development.")
    admin, admin_password = await reset_demo_user("demo-admin", Role.SUPER_ADMIN)
    owner, owner_password = await reset_demo_user("demo-owner", Role.OWNER, name="Demo Owner")
    restaurant = await Restaurant.find_one(Restaurant.slug == "demo")
    if restaurant is None:
        restaurant = await Restaurant(name="Sharma Family Cafe", slug="demo", owner_id=owner.id).insert()
    waiter, waiter_password = await reset_demo_user(
        "demo-waiter",
        Role.STAFF,
        name="Demo Waiter",
        restaurant_id=restaurant.id,
        permissions=[Permission.VIEW_ORDERS],  # a waiter only looks at the orders
    )
    print("\nTemporary passwords (each must be changed at first sign-in):")
    for user, password in [(admin, admin_password), (owner, owner_password), (waiter, waiter_password)]:
        print(f"  {user.username:12} {password}")


async def main() -> None:
    commands = {"create-admin": create_admin, "seed-demo": seed_demo}
    if len(sys.argv) != 2 or sys.argv[1] not in commands:
        sys.exit(__doc__)
    client = await connect(get_settings())
    try:
        await commands[sys.argv[1]]()
    finally:
        await client.close()


if __name__ == "__main__":
    asyncio.run(main())
