"""Who is calling, and what are they allowed to do."""

from dataclasses import dataclass
from typing import Annotated

from beanie import PydanticObjectId
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.security import read_access_token
from app.models.session import Session
from app.models.user import Permission, Role, User
from app.services.accounts import LOCKED_MESSAGE, is_locked

bearer = HTTPBearer(auto_error=False)


@dataclass
class SignedIn:
    user: User
    session: Session


async def signed_in(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> SignedIn:
    error = HTTPException(401, "Please sign in")
    if credentials is None:
        raise error
    payload = read_access_token(credentials.credentials, request.app.state.settings)
    if payload is None:
        raise error
    session = await Session.get(PydanticObjectId(payload["sid"]))
    user = await User.get(PydanticObjectId(payload["sub"]))
    if session is None or user is None or not user.is_active:
        raise error
    if await is_locked(user):
        raise HTTPException(403, LOCKED_MESSAGE)
    return SignedIn(user, session)


async def current_user(auth: Annotated[SignedIn, Depends(signed_in)]) -> User:
    """A signed-in user who has already replaced their temporary password."""
    if auth.user.must_change_password:
        raise HTTPException(403, "Change your temporary password first")
    return auth.user


def require_role(*roles: Role):
    async def check(user: Annotated[User, Depends(current_user)]) -> User:
        if user.role not in roles:
            raise HTTPException(403, "You do not have access to this")
        return user

    return check


def has_permission(user: User, permission: Permission) -> bool:
    if user.role == Role.OWNER:
        return True
    return user.role == Role.STAFF and permission in user.permissions


def require_permission(permission: Permission):
    """For restaurant routes: the owner always passes, staff only if granted."""

    async def check(user: Annotated[User, Depends(current_user)]) -> User:
        if not has_permission(user, permission):
            raise HTTPException(403, "You do not have permission for this")
        return user

    return check
