from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from app.api.routes import router

app = FastAPI(
    title="Sonairy",
    description="Réduction de bruit audio par STFT, soustraction spectrale et filtre de Wiener.",
    version="1.0.0",
)
app.include_router(router)

frontend = Path(__file__).resolve().parents[2] / "frontend"
app.mount("/", StaticFiles(directory=frontend, html=True), name="frontend")
