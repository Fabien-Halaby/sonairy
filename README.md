# Sonairy

Sonairy nettoie principalement le **souffle** et le **bruit de ventilateur** en gardant une voix aussi naturelle que possible.

Le projet est volontairement simple :

- front-end en HTML, CSS et JavaScript natifs ;
- backend FastAPI ;
- traitement audio avec NumPy uniquement ;
- historique local SQLite ;
- aucune bibliothèque de réduction de bruit, aucun `librosa`, aucun `scikit-learn`.

## Utilisation

1. Cliquer sur **Importer** ou **Enregistrer**.
2. Écouter la source avec le bouton lecture.
3. Choisir un modèle : **Hybride**, **Wiener** ou **Soustraction**.
4. Cliquer sur **Nettoyer**. Le bouton reste désactivé tant qu’aucune source n’est chargée.
5. Comparer **Original** et **Nettoyé** dans le même lecteur, sans perdre la position de lecture.
6. Exporter le résultat si nécessaire. Le nom original est conservé avec `_cleaned` à la fin, par exemple `hira.mp3` devient `hira_cleaned.mp3`.

Les mesures et spectrogrammes sont rangés dans **Détails** pour garder l’interface principale minimaliste.

## Historique

Chaque audio nettoyé est ajouté automatiquement à l’historique à droite avec :

- titre ;
- durée ;
- date et heure ;
- modèle utilisé.

Un clic recharge l’original et le nettoyé. Le bouton `×` supprime l’élément, ses informations SQLite et ses fichiers WAV.

SQLite conserve les informations et les mesures. Les fichiers audio sont stockés dans `backend/data/audio/` pour éviter de rendre la base de données lourde.

## Modèles

- **Hybride** : recommandé pour un souffle ou un ventilateur fort, avec protection de la voix.
- **Wiener** : plus doux, préserve davantage la voix.
- **Soustraction** : plus agressive, vise un silence maximal.

## Principe mathématique

Le signal observé est modélisé par :

```text
x[n] = s[n] + b[n]
```

La chaîne de traitement est :

1. découpage en trames avec recouvrement ;
2. fenêtre de Hann codée depuis sa formule ;
3. STFT avec la FFT de NumPy ;
4. estimation du profil du ventilateur depuis les trames les plus faibles ;
5. estimation des zones de voix pour les protéger ;
6. calcul du gain hybride, Wiener ou par soustraction spectrale ;
7. seconde passe douce dans les silences pour retirer le souffle restant ;
8. reconstruction par ISTFT et overlap-add normalisé ;
9. correction prudente du niveau final.

## Structure

```text
sonairy/
├── backend/
│   ├── main.py              API FastAPI et historique SQLite
│   ├── dsp.py               mathématiques et traitement audio
│   ├── tests/
│   ├── requirements.txt
│   └── requirements-dev.txt
├── frontend/
│   ├── index.html
│   ├── style.css
│   └── app.js
└── README.md
```

## Convention de code

- commentaires professionnels en français ;
- documentation placée avant chaque fonction ;
- aucun commentaire à l’intérieur des fonctions ;
- fonctions et variables en anglais ;
- noms courts, en un seul mot lorsque le sens reste clair.

## Lancement

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload
```

Ouvrir ensuite :

```text
http://127.0.0.1:8000
```

Documentation interactive de l’API :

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

## API

- `GET /api/health` : état du backend ;
- `POST /api/clean` : nettoie un WAV et l’ajoute à l’historique ;
- `POST /api/demo` : génère, nettoie et enregistre la démonstration ;
- `GET /api/history` : liste l’historique ;
- `GET /api/history/{id}` : recharge un élément complet ;
- `DELETE /api/history/{id}` : supprime un élément ;
- `GET /api/audio/{id}/source` : fichier original ;
- `GET /api/audio/{id}/result` : fichier nettoyé.
