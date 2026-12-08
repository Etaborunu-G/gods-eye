from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api.routes.health import router as health_router
from app.api.routes.telemetry import router as telemetry_router, TelemetryStore

def create_app() -> FastAPI:
    app = FastAPI(title="God's Eye API", description="Backend API for the God's Eye situational awareness platform.", version="0.0.1")
    app.state.telemetry = TelemetryStore()
    app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"], allow_methods=["GET", "POST"], allow_headers=["Content-Type"])
    app.include_router(health_router)
    app.include_router(telemetry_router)
    return app

app = create_app()
