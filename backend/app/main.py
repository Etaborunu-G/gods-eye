
import asyncio

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.health import router as health_router
from app.api.routes.telemetry import (
    router as telemetry_router,
    TelemetryStore,
)

from app.networking import (
    DEFAULT_PORT,
    start_udp_receiver,
)

from app.services.telemetry_ingestion import (
    create_packet_handler,
)


def create_app(
    enable_udp: bool = False,
    udp_port: int = DEFAULT_PORT,
) -> FastAPI:

    @asynccontextmanager
    async def lifespan(app: FastAPI):

        app.state.udp_receiver = None
        app.state.udp_transport = None

        if not enable_udp:
            yield
            return

        packet_handler = create_packet_handler(
            app.state.telemetry.upsert
        )

        transport, receiver = await start_udp_receiver(
            packet_handler=packet_handler,
            port=udp_port,
        )

        app.state.udp_receiver = receiver
        app.state.udp_transport = transport

        try:
            yield

        finally:
            transport.close()

            async def wait_for_shutdown():
                while receiver.transport is not None:
                    await asyncio.sleep(0.005)

            await asyncio.wait_for(
                wait_for_shutdown(),
                timeout=2.0,
            )

            app.state.udp_transport = None

    app = FastAPI(
        title="God's Eye API",
        description=(
            "Backend API for the God's Eye "
            "situational awareness platform."
        ),
        version="0.0.1",
        lifespan=lifespan,
    )

    app.state.telemetry = TelemetryStore()

    app.state.allowed_origins = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ]

    app.add_middleware(
        CORSMiddleware,
        allow_origins=app.state.allowed_origins,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
    )

    app.include_router(health_router)
    app.include_router(telemetry_router)

    return app


app = create_app(enable_udp=True)
