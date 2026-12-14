import base64

import numpy as np
from fastapi.testclient import TestClient

from app.audio import wav
from app.main import app

client = TestClient(app)


# Vérifie que la route de santé confirme la disponibilité du backend.
def test_health():
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


# Vérifie que la démonstration renvoie les audios, les SNR et les visualisations.
def test_demo():
    response = client.post("/api/demo", data={"method": "wiener", "strength": "0.85"})
    assert response.status_code == 200
    data = response.json()
    assert data["source"]
    assert data["audio"]
    assert data["metrics"]["afterSnr"] > data["metrics"]["beforeSnr"]
    assert data["waveform"]["result"]
    assert data["spectrogram"]["result"]


# Vérifie qu’un fichier WAV envoyé à l’API est traité et renvoyé en base64.
def test_process():
    time = np.arange(16000) / 16000
    signal = 0.3 * np.sin(2 * np.pi * 330 * time)
    rng = np.random.default_rng(7)
    source = signal + 0.04 * rng.standard_normal(time.size)
    files = {"file": ("source.wav", wav.encode(source, 16000), "audio/wav")}
    response = client.post("/api/process", files=files, data={"method": "subtract"})
    assert response.status_code == 200
    data = response.json()
    decoded, rate = wav.decode(base64.b64decode(data["audio"]))
    assert rate == 16000
    assert decoded.size == source.size
