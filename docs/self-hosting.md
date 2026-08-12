# Self-hosting

## Simulator only

No AI key is required.

```bash
python3 -m http.server 8000
```

Open `http://localhost:8000`.

## Optional tutor backend

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Create `.env` with `GEMINI_API_KEY` and optionally `GEMINI_MODEL`.

Run `python server/app.py`.

Never commit `.env`.
