from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api import admin, announcements, site, help, menu_requests, auth, chat, coupons, customers, reports, usage, feedback, health, live, menu, orders, payroll, public, restaurant, staff, tables
from app.core.config import Settings, get_settings
from app.core.db import connect
from app.core.throttle import LoginThrottle
from app.services.images import URL_PREFIX


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.mongo = await connect(settings)
        await orders.give_old_lines_an_id()
        yield
        await app.state.mongo.close()

    app = FastAPI(title=settings.app_name, lifespan=lifespan)
    app.state.settings = settings
    app.state.live = live.LiveHub()
    app.state.login_throttle = LoginThrottle()
    app.state.order_limit = LoginThrottle(limit=6, window_seconds=300)  # per table
    app.state.feedback_limit = LoginThrottle(limit=3, window_seconds=600)  # per table
    app.state.visit_limit = LoginThrottle(limit=60, window_seconds=600)  # per address
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(health.router, prefix="/api")
    app.include_router(auth.router, prefix="/api")
    app.include_router(admin.router, prefix="/api")
    app.include_router(restaurant.router, prefix="/api")
    app.include_router(menu.router, prefix="/api")
    app.include_router(tables.router, prefix="/api")
    app.include_router(staff.router, prefix="/api")
    app.include_router(feedback.router, prefix="/api")
    app.include_router(orders.router, prefix="/api")
    app.include_router(payroll.router, prefix="/api")
    app.include_router(customers.router, prefix="/api")
    app.include_router(coupons.router, prefix="/api")
    app.include_router(reports.router, prefix="/api")
    app.include_router(usage.router, prefix="/api")
    app.include_router(chat.router, prefix="/api")
    app.include_router(announcements.router, prefix="/api")
    app.include_router(help.router, prefix="/api")
    app.include_router(site.router, prefix="/api")
    app.include_router(menu_requests.router, prefix="/api")
    app.include_router(live.router, prefix="/api")
    app.include_router(public.router, prefix="/api")
    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    app.mount(URL_PREFIX, StaticFiles(directory=settings.upload_dir), name="uploads")
    return app


app = create_app()
