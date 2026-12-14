import json
import os
import sqlite3
from datetime import datetime
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles

import dsp

BASE = Path(__file__).resolve().parent
DATA = Path(os.getenv("SONAIRY_DATA", BASE / "data"))
AUDIO = DATA / "audio"
DATABASE = DATA / "sonairy.db"
FRONTEND = BASE.parent / "frontend"
Method = Literal["hybrid", "wiener", "subtract"]

app = FastAPI(
    title="Sonairy",
    description="Réduction de bruit souffle et ventilateur par STFT et gain spectral.",
    version="2.0.0",
)


# Ouvre une connexion SQLite configurée pour renvoyer des lignes accessibles par nom.
# Retour :
# - Une connexion à la base locale de l’historique.
def connect():
    connection = sqlite3.connect(DATABASE)
    connection.row_factory = sqlite3.Row
    return connection


# Crée les dossiers locaux et la table de l’historique si nécessaire.
def init():
    AUDIO.mkdir(parents=True, exist_ok=True)
    with connect() as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                duration REAL NOT NULL,
                rate INTEGER NOT NULL,
                method TEXT NOT NULL,
                created TEXT NOT NULL,
                source TEXT NOT NULL,
                result TEXT NOT NULL,
                metrics TEXT NOT NULL,
                waveform TEXT NOT NULL,
                spectrogram TEXT NOT NULL,
                analysis TEXT NOT NULL DEFAULT '{}' 
            )
            """
        )
        columns = [row[1] for row in connection.execute("PRAGMA table_info(items)")]
        if "analysis" not in columns:
            connection.execute("ALTER TABLE items ADD COLUMN analysis TEXT NOT NULL DEFAULT '{}'")


# Convertit une ligne SQLite en objet simple pour le front-end.
# Paramètres :
# - row : ligne de la table des historiques.
# - detail : indique si les mesures et visualisations doivent être incluses.
# Retour :
# - Un dictionnaire contenant les informations de l’audio.
def item(row, detail=False):
    data = {
        "id": row["id"],
        "title": row["title"],
        "duration": row["duration"],
        "rate": row["rate"],
        "method": row["method"],
        "created": row["created"],
        "sourceUrl": f"/api/audio/{row['id']}/source",
        "resultUrl": f"/api/audio/{row['id']}/result",
    }
    if detail:
        data["metrics"] = json.loads(row["metrics"])
        data["waveform"] = json.loads(row["waveform"])
        data["spectrogram"] = json.loads(row["spectrogram"])
        data["analysis"] = json.loads(row["analysis"] or "{}")
    return data


# Enregistre un audio nettoyé, ses fichiers WAV et ses mesures dans l’historique.
# Paramètres :
# - title : titre affiché dans l’historique.
# - source : échantillons de l’audio original.
# - rate : fréquence d’échantillonnage en hertz.
# - method : modèle utilisé pour le nettoyage.
# - data : résultat complet produit par le moteur DSP.
# Retour :
# - L’élément d’historique complet, prêt pour le front-end.
def save(title, source, rate, method, data):
    created = datetime.now().astimezone().isoformat(timespec="seconds")
    duration = round(len(source) / rate, 3)
    with connect() as connection:
        cursor = connection.execute(
            """
            INSERT INTO items
            (title, duration, rate, method, created, source, result, metrics, waveform, spectrogram, analysis)
            VALUES (?, ?, ?, ?, ?, '', '', ?, ?, ?, ?)
            """,
            (
                title[:120] or "Audio sans titre",
                duration,
                rate,
                method,
                created,
                json.dumps(data["metrics"]),
                json.dumps(data["waveform"]),
                json.dumps(data["spectrogram"]),
                json.dumps(data["analysis"]),
            ),
        )
        item_id = cursor.lastrowid
        source_name = f"{item_id}-source.wav"
        result_name = f"{item_id}-result.wav"
        (AUDIO / source_name).write_bytes(dsp.encode(source, rate))
        (AUDIO / result_name).write_bytes(dsp.encode(data["signal"], rate))
        connection.execute(
            "UPDATE items SET source = ?, result = ? WHERE id = ?",
            (source_name, result_name, item_id),
        )
        row = connection.execute("SELECT * FROM items WHERE id = ?", (item_id,)).fetchone()
    return item(row, detail=True)


# Récupère un élément d’historique ou produit une erreur 404 claire.
# Paramètre :
# - item_id : identifiant de l’élément recherché.
# Retour :
# - La ligne SQLite correspondante.
def find(item_id):
    with connect() as connection:
        row = connection.execute("SELECT * FROM items WHERE id = ?", (item_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Cet audio n’existe plus dans l’historique.")
    return row


# Indique si le backend est disponible.
# Retour :
# - Un statut simple pour le front-end.
@app.get("/api/health")
def health():
    return {"status": "ok"}


# Nettoie un fichier WAV, l’enregistre dans l’historique et renvoie le résultat complet.
# Paramètres :
# - file : fichier WAV mono ou stéréo envoyé par le navigateur.
# - title : titre à conserver dans l’historique.
# - method : modèle de nettoyage choisi.
# Retour :
# - L’élément d’historique complet avec les adresses des audios.
@app.post("/api/clean")
async def clean(
    file: UploadFile = File(...),
    title: str = Form("Audio sans titre"),
    method: Method = Form("hybrid"),
    frame: int = Form(0),
    overlap: int = Form(75),
    strength: float = Form(1.0, ge=0.0, le=1.0),
    profile: Literal["auto", "start"] = Form("auto"),
):
    content = await file.read()
    if len(content) > 25 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Le fichier dépasse la limite de 25 Mo.")
    try:
        signal, rate = dsp.decode(content)
    except Exception as error:
        raise HTTPException(status_code=422, detail="Le fichier WAV est illisible ou non pris en charge.") from error
    if signal.size == 0 or signal.size / rate > 300:
        raise HTTPException(status_code=422, detail="La durée doit être comprise entre 0 et 5 minutes.")
    if frame not in (0, 512, 1024, 2048) or overlap not in (50, 75):
        raise HTTPException(status_code=422, detail="Paramètres STFT invalides.")
    data = dsp.clean(signal, rate, method, frame, overlap, strength, profile)
    return save(title, signal, rate, method, data)


# Génère la démonstration souffle et ventilateur, la nettoie et l’ajoute à l’historique.
# Paramètre :
# - method : modèle de nettoyage choisi.
# Retour :
# - L’élément d’historique complet, enrichi des SNR avant et après.
@app.post("/api/demo")
def demo(
    method: Method = Form("hybrid"),
    frame: int = Form(0),
    overlap: int = Form(75),
    strength: float = Form(1.0, ge=0.0, le=1.0),
    profile: Literal["auto", "start"] = Form("auto"),
):
    if frame not in (0, 512, 1024, 2048) or overlap not in (50, 75):
        raise HTTPException(status_code=422, detail="Paramètres STFT invalides.")
    reference, source, rate = dsp.demo()
    data = dsp.clean(source, rate, method, frame, overlap, strength, profile, reference)
    data["metrics"]["beforeSnr"] = round(dsp.snr(reference, source), 2)
    data["metrics"]["afterSnr"] = round(dsp.snr(reference, data["signal"]), 2)
    return save("Démo souffle et ventilateur", source, rate, method, data)


# Liste les audios nettoyés, du plus récent au plus ancien.
# Retour :
# - Les informations principales de chaque élément d’historique.
@app.get("/api/history")
def history():
    with connect() as connection:
        rows = connection.execute("SELECT * FROM items ORDER BY id DESC").fetchall()
    return [item(row) for row in rows]


# Renvoie le détail complet d’un audio de l’historique.
# Paramètre :
# - item_id : identifiant de l’élément recherché.
# Retour :
# - Les informations, mesures et visualisations de l’audio.
@app.get("/api/history/{item_id}")
def detail(item_id: int):
    return item(find(item_id), detail=True)


# Supprime un audio de l’historique ainsi que ses deux fichiers WAV.
# Paramètre :
# - item_id : identifiant de l’élément à supprimer.
# Retour :
# - Une confirmation simple de suppression.
@app.delete("/api/history/{item_id}")
def delete(item_id: int):
    row = find(item_id)
    for name in (row["source"], row["result"]):
        path = AUDIO / name
        if path.exists():
            path.unlink()
    with connect() as connection:
        connection.execute("DELETE FROM items WHERE id = ?", (item_id,))
    return {"deleted": item_id}


# Exporte la version nettoyée en MP3 lorsque le fichier original était un MP3.
# Paramètre :
# - item_id : identifiant de l’élément d’historique.
# Retour :
# - Le contenu MP3 de l’audio nettoyé.
@app.get("/api/audio/{item_id}/export")
def export(item_id: int):
    row = find(item_id)
    path = AUDIO / row["result"]
    if not path.exists():
        raise HTTPException(status_code=404, detail="Le fichier audio est introuvable.")
    try:
        import lameenc
    except ImportError as error:
        raise HTTPException(status_code=500, detail="Installez les dépendances avec pip install -r requirements.txt.") from error
    signal, rate = dsp.decode(path.read_bytes())
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(192)
    encoder.set_in_sample_rate(rate)
    encoder.set_channels(1)
    encoder.set_quality(2)
    frames = (signal * 32767).astype("<i2").tobytes()
    content = encoder.encode(frames) + encoder.flush()
    return Response(content=bytes(content), media_type="audio/mpeg")


# Sert le fichier original ou nettoyé associé à un élément d’historique.
# Paramètres :
# - item_id : identifiant de l’élément recherché.
# - kind : version demandée, source ou résultat.
# Retour :
# - Le fichier WAV correspondant.
@app.get("/api/audio/{item_id}/{kind}")
def audio(item_id: int, kind: Literal["source", "result"]):
    row = find(item_id)
    path = AUDIO / row[kind]
    if not path.exists():
        raise HTTPException(status_code=404, detail="Le fichier audio est introuvable.")
    return FileResponse(path, media_type="audio/wav")


init()
app.mount("/", StaticFiles(directory=FRONTEND, html=True), name="frontend")
