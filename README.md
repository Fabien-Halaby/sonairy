# Sonairy

Sonairy est un projet complet de réduction de bruit audio pour l’analyse numérique. Le front-end est écrit en HTML, CSS et JavaScript natifs. Le backend utilise FastAPI et NumPy, sans bibliothèque de réduction de bruit, sans `librosa` et sans `scikit-learn`.

## Fonctionnalités

- lecteur musical noir et blanc avec disque animé et égaliseur en temps réel ;
- comparaison A/B entre l’audio original et l’audio nettoyé, sans perdre la position de lecture ;
- import WAV ou MP3 par bouton ou glisser-déposer ;
- enregistrement microphone avec minuteur et forme d’onde en direct ;
- export du résultat en WAV PCM 16 bits ;
- soustraction spectrale et filtre de Wiener ;
- intensité, taille de trame et stratégie d’estimation du bruit réglables ;
- formes d’onde, spectrogrammes et mesures avant/après ;
- démonstration synthétique avec SNR mesuré avant et après traitement.

## Modèle mathématique

Le signal observé est modélisé par :

```text
x[n] = s[n] + b[n]
```

où `s[n]` est le signal propre recherché et `b[n]` le bruit. La chaîne de traitement est :

1. découpage en trames avec recouvrement ;
2. fenêtre de Hann codée depuis sa formule ;
3. STFT avec la FFT de NumPy ;
4. estimation du profil spectral du bruit ;
5. calcul d’un gain par soustraction spectrale ou filtre de Wiener ;
6. multiplication du spectre complexe par le gain, en conservant la phase originale ;
7. reconstruction par ISTFT et overlap-add normalisé.

Pour la soustraction spectrale :

```text
|S| estimé = max(|X| - |B| estimé, plancher)
```

Pour le filtre de Wiener :

```text
G = max(|X|² - |B| estimé², 0) / |X|²
```

Le projet vise principalement les bruits relativement stationnaires, comme un souffle ou un ventilateur. Il ne prétend pas séparer parfaitement une voix d’une musique forte ou d’une autre voix.

## Architecture

```text
sonairy/
├── backend/
│   ├── app/
│   │   ├── api/          routes FastAPI et schémas de réponse
│   │   ├── audio/        lecture et écriture WAV PCM
│   │   ├── dsp/          STFT, bruit, méthodes et mesures
│   │   ├── services/     orchestration du traitement et démonstration
│   │   └── main.py       point d’entrée FastAPI
│   ├── tests/            tests DSP et API
│   ├── requirements.txt
│   └── requirements-dev.txt
├── frontend/
│   ├── css/              design tokens, layout, lecteur et panneaux
│   ├── js/               API, audio, lecteur, enregistreur et visualisations
│   └── index.html
└── README.md
```

Le module DSP ne dépend ni de FastAPI ni du navigateur. Il peut donc être testé et expliqué séparément pendant la soutenance.

## Convention de code

- les commentaires sont professionnels et rédigés en français ;
- chaque fonction est documentée avant sa définition ;
- aucun commentaire n’est placé à l’intérieur des fonctions ;
- les fonctions et variables sont en anglais ;
- les noms sont courts, en un seul mot lorsque le sens reste clair.

## Installation et lancement

Depuis le dossier du projet :

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Ouvrir ensuite :

```text
http://127.0.0.1:8000
```

FastAPI sert à la fois l’API et le front-end. La documentation interactive de l’API est disponible sur :

```text
http://127.0.0.1:8000/docs
```

## Tests

```bash
cd backend
source .venv/bin/activate
pip install -r requirements-dev.txt
pytest
```

Les tests vérifient la reconstruction STFT/ISTFT, l’amélioration du SNR avec les deux méthodes, le cycle WAV et les routes principales de l’API.

## API

- `GET /api/health` : état du backend ;
- `POST /api/process` : traite un fichier WAV envoyé en `multipart/form-data` ;
- `POST /api/demo` : génère et traite le signal synthétique de démonstration.

Les paramètres de traitement sont `method`, `strength`, `frame` et `profile`.
