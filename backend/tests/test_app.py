import os
import re
import tempfile
from pathlib import Path

os.environ["SONAIRY_DATA"] = tempfile.mkdtemp(prefix="sonairy-test-")

import numpy as np
from fastapi.testclient import TestClient

import dsp
import main

client = TestClient(main.app)


# Vérifie que la STFT suivie de l’ISTFT reconstruit le signal sans perte significative.
def test_roundtrip():
    time = np.arange(16000) / 16000
    signal = 0.4 * np.sin(2 * np.pi * 440 * time)
    result = dsp.istft(dsp.stft(signal, 1024, 256), 1024, 256, signal.size)
    assert np.max(np.abs(result - signal)) < 1e-10


# Vérifie que les trois modèles améliorent nettement le SNR de la démo ventilateur.
def test_methods():
    reference, source, rate = dsp.demo()
    before = dsp.snr(reference, source)
    for method in ("hybrid", "wiener", "subtract"):
        data = dsp.clean(source, rate, method)
        assert dsp.snr(reference, data["signal"]) > before + 3


# Vérifie le nettoyage, l’ajout à l’historique, le rechargement et la suppression.
def test_history():
    reference, source, rate = dsp.demo()
    files = {"file": ("source.wav", dsp.encode(source, rate), "audio/wav")}
    response = client.post(
        "/api/clean",
        files=files,
        data={
            "title": "Test ventilateur",
            "method": "hybrid",
            "frame": "512",
            "overlap": "50",
            "strength": "0.8",
            "profile": "start",
        },
    )
    assert response.status_code == 200
    item = response.json()
    assert item["title"] == "Test ventilateur"
    assert item["resultUrl"].endswith("/result")
    history = client.get("/api/history").json()
    assert history[0]["id"] == item["id"]
    detail = client.get(f"/api/history/{item['id']}").json()
    assert detail["waveform"]["result"]
    assert detail["waveform"]["residual"]
    assert detail["spectrogram"]["result"]
    assert detail["spectrogram"]["min"] == -80
    assert detail["spectrogram"]["max"] == 0
    analysis = detail["analysis"]
    assert analysis["params"]["frame"] == 512
    assert analysis["params"]["hop"] == 256
    assert analysis["params"]["profile"] == "start"
    assert analysis["gain"]
    assert analysis["voice"]
    assert analysis["window"]
    assert analysis["profile"]["frequency"]
    assert len(analysis["compare"]) == 3
    assert analysis["error"]["max"] < 1e-10
    audio = client.get(item["resultUrl"])
    assert audio.status_code == 200
    exported = client.get(f"/api/audio/{item['id']}/export")
    assert exported.status_code == 200
    assert exported.headers["content-type"].startswith("audio/mpeg")
    assert len(exported.content) > 1000
    deleted = client.delete(f"/api/history/{item['id']}")
    assert deleted.status_code == 200
    assert client.get(f"/api/history/{item['id']}").status_code == 404


# Vérifie que la démonstration renvoie un SNR amélioré et entre dans l’historique.
def test_demo():
    response = client.post("/api/demo", data={"method": "hybrid"})
    assert response.status_code == 200
    item = response.json()
    assert item["metrics"]["afterSnr"] > item["metrics"]["beforeSnr"] + 3
    assert all(row["snr"] is not None for row in item["analysis"]["compare"])
    assert client.get("/api/history").json()[0]["id"] == item["id"]


# Vérifie que le JavaScript ne contient pas deux fonctions portant le même nom.
def test_frontend():
    path = Path(__file__).resolve().parents[2] / "frontend" / "app.js"
    text = path.read_text()
    names = re.findall(r"^(?:async )?function ([A-Za-z]+)", text, re.M)
    assert len(names) == len(set(names))
    assert "if (state.icon !== playing)" in text
    assert "Math.floor(view.width / 5)" in text
    assert "appendParams(form)" in text
    assert "has-data" in text
    html = (path.parent / "index.html").read_text()
    for identifier in ("overlay", "profile-chart", "gain-chart", "voice-chart", "window-chart", "compare-body", "recalc"):
        assert f'id="{identifier}"' in html
    for term in ("SQLite", "STFT", "ISTFT", "x[n]", "overlap-add"):
        assert term not in html
    for term in (
        "Le bouton Nettoyer s’activera",
        "Souffle · Ventilateur · Voix naturelle",
        "Importez un fichier ou enregistrez votre voix",
        "Vos audios",
    ):
        assert term not in html
        assert term not in text
    assert "Résultat en images" in html
    assert "—" not in html
    assert "—" not in text
    assert "removed-bar" in text
    assert 'id="cancel"' in html
    assert 'id="state"' not in html
    assert "function cancel" in text
    assert "elements.cancel.disabled = !(state.sourceUrl || state.resultUrl)" in text
    assert "function cancel" in text
    assert "resetPlayer();" in text
    assert "elements.import.disabled = blocked || !empty" in text
    assert "elements.record.disabled = !state.media && (blocked || !empty)" in text
    assert "Voir comment le nettoyage fonctionne" not in html
    assert "Dans l’enregistrement" not in html
    css = (path.parent / "style.css").read_text()
    assert "position: sticky" in css
    assert "backdrop-filter" in css
    assert "overflow-x: clip" in css
    assert "repeat(2, minmax(0, 1fr))" in css
