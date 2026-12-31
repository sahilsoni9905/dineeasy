from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from app.api.deps import SignedIn, signed_in
from app.core.config import Settings
from app.core.security import (
    DUMMY_HASH,
    create_access_token,
    hash_password,
    hash_token,
    new_refresh_token,
    verify_password,
)
from app.models.base import utcnow
from app.models.session import Session
from app.models.user import Permission, Role, User
from app.services.accounts import LOCKED_MESSAGE, is_locked, normalise_username, restaurants_of

router = APIRouter(prefix="/auth", tags=["auth"])

COOKIE = "refresh_token"
COOKIE_PATH = "/api/auth"


class LoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)


class ChangePasswordIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class UserOut(BaseModel):
    id: str
    username: str
    name: str
    role: Role
    permissions: list[Permission]
    must_change_password: bool
    restaurant_name: str | None = None


class TokenOut(BaseModel):
    access_token: str
    user: UserOut


async def user_out(user: User) -> UserOut:
    restaurants = await restaurants_of(user)
    fields = set(UserOut.model_fields) - {"id", "restaurant_name"}
    return UserOut(
        id=str(user.id),
        restaurant_name=restaurants[0].name if restaurants else None,
        **user.model_dump(include=fields),
    )


async def token_out(user: User, session: Session, settings: Settings) -> TokenOut:
    token = create_access_token(str(user.id), str(session.id), settings)
    return TokenOut(access_token=token, user=await user_out(user))


@router.post("/login")
async def login(body: LoginIn, request: Request, response: Response) -> TokenOut:
    settings: Settings = request.app.state.settings
    throttle = request.app.state.login_throttle
    username = normalise_username(body.username)
    key = f"{username}|{request.client.host if request.client else ''}"
    if throttle.is_blocked(key):
        raise HTTPException(429, "Too many wrong attempts. Try again in 15 minutes.")

    user = await User.find_one(User.username == username)
    valid = verify_password(user.password_hash if user else DUMMY_HASH, body.password)
    if user is None or not valid or not user.is_active:
        throttle.record(key)
        raise HTTPException(401, "Wrong username or password")
    throttle.succeeded(key)
    if await is_locked(user):
        raise HTTPException(403, LOCKED_MESSAGE)

    refresh = new_refresh_token()
    lifetime = timedelta(days=settings.session_days)
    session = await Session(
        user_id=user.id, token_hash=hash_token(refresh), expires_at=utcnow() + lifetime
    ).insert()
    response.set_cookie(
        COOKIE,
        refresh,
        max_age=int(lifetime.total_seconds()),
        path=COOKIE_PATH,
        httponly=True,  # page scripts cannot read it
        samesite="strict",
        secure=not settings.is_development,
    )
    return await token_out(user, session, settings)


async def session_from_cookie(request: Request) -> Session | None:
    token = request.cookies.get(COOKIE)
    if not token:
        return None
    return await Session.find_one(Session.token_hash == hash_token(token))


@router.post("/refresh")
async def refresh(request: Request) -> TokenOut:
    session = await session_from_cookie(request)
    # The expiry is checked here too: MongoDB's cleanup can run a minute late.
    if session is None or session.expires_at <= utcnow():
        raise HTTPException(401, "Please sign in")
    user = await User.get(session.user_id)
    if user is None or not user.is_active or await is_locked(user):
        raise HTTPException(401, "Please sign in")
    return await token_out(user, session, request.app.state.settings)


@router.post("/logout", status_code=204)
async def logout(request: Request, response: Response) -> None:
    session = await session_from_cookie(request)
    if session:
        await session.delete()
    response.delete_cookie(COOKIE, path=COOKIE_PATH)


@router.get("/me")
async def me(auth: Annotated[SignedIn, Depends(signed_in)]) -> UserOut:
    return await user_out(auth.user)


@router.post("/change-password")
async def change_password(
    body: ChangePasswordIn, request: Request, auth: Annotated[SignedIn, Depends(signed_in)]
) -> UserOut:
    user = auth.user
    throttle = request.app.state.login_throttle
    key = f"change|{user.id}"
    if throttle.is_blocked(key):
        raise HTTPException(429, "Too many wrong attempts. Try again in 15 minutes.")
    if not verify_password(user.password_hash, body.current_password):
        throttle.record(key)
        raise HTTPException(400, "Current password is wrong")
    if body.new_password == body.current_password:
        raise HTTPException(400, "Choose a password different from the current one")
    throttle.succeeded(key)

    user.password_hash = hash_password(body.new_password)
    user.must_change_password = False
    user.updated_at = utcnow()
    await user.save()
    # Sign out every other device.
    await Session.find(Session.user_id == user.id, Session.id != auth.session.id).delete()
    return await user_out(user)
