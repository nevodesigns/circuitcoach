"""CircuitCoach hint proxy.

Keeps the Gemini key server side, per spec section 4: the adaptive decision
logic stays deterministic in the browser, and the model is used only to word
the hint. Serves the static site from the same origin so the front end needs
no CORS in normal use.

    pip install -r requirements.txt
    python server/app.py          # http://127.0.0.1:5000
"""
import json
import os
import urllib.error
import urllib.request

from dotenv import load_dotenv
from flask import Flask, jsonify, request, send_from_directory

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

load_dotenv(os.path.join(ROOT, ".env"))

API_KEY = os.getenv("GEMINI_API_KEY")
ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent"

# Tried in order. ListModels advertises models a given key cannot actually
# call, and free tier per model quotas move around, so a 404 or 429 on one
# should not take the tutor down mid demo. Set GEMINI_MODEL to pin one.
MODELS = ([os.environ["GEMINI_MODEL"]] if os.getenv("GEMINI_MODEL") else
          ["gemini-flash-latest", "gemini-2.0-flash", "gemini-flash-lite-latest",
           "gemini-2.5-flash", "gemini-pro-latest"])
MODEL = MODELS[0]

app = Flask(__name__, static_folder=None)

# What each fault code actually means, so the model is not guessing at
# identifiers. Deterministic here; only the wording comes from the model.
FAULTS = {
    "no_led": "no LED is seated on the board",
    "no_resistor": "no resistor is seated, so nothing limits the current",
    "no_button": "no button is seated, so there is no digital input",
    "supply_open": "a supply terminal is unterminated, so no current can flow",
    "open_circuit": "the loop is not closed, there is no path back to the negative rail",
    "short_circuit": "the positive and negative rails are joined with no impedance between them",
    "led_shorted": "both LED legs land on the same node, so current bypasses the device",
    "resistor_shorted": "both resistor legs land on the same node, so it limits nothing",
    "led_bypassed": "a parallel path carries current around the LED",
    "led_not_in_path": "a closed loop exists but the LED is not part of it",
    "reversed_polarity": "the LED is reverse biased, current is entering at the cathode",
    "no_current_limit": "series resistance is too low, current is above the LED rating",
    "under_driven": "series resistance is too high, current is below the target band",
    "led_not_straddling": "the LED sits with both legs in one half instead of straddling the centre channel",
    "input_floating": "the input pin reaches neither rail in one button state, so its logic level is undefined",
    "input_stuck": "the input pin reads the same level in both button states, the button changes nothing",
    "logic_inverted": "the LED responds to the button the opposite way round from the stated condition",
}

TIER_TOPIC = {
    1: "completing a circuit and LED polarity",
    2: "sizing a current limiting resistor from Ohm's law",
    3: "digital inputs, pull up and pull down resistors, and conditional logic",
}

# Escalation per spec section 4. Attempt 1 never reaches here.
STYLE = {
    2: ("Ask one short Socratic question that points at the concept behind the "
        "fault. You may name the part involved, but do not state the correction."),
    3: ("Give one direct hint that names the specific component, terminal or "
        "value involved. Do not spell out the full corrected wiring."),
    4: ("State the fix plainly in one sentence, then add one short sentence "
        "explaining why it works."),
}


def build_prompt(payload):
    tier = payload.get("tier") or 1
    code = payload.get("code") or "unknown"
    attempts = payload.get("attempts") or 1
    level = max(2, min(4, int(payload.get("level") or 2)))
    previous = [h for h in (payload.get("previousHints") or []) if h]

    return "\n".join([
        "You are a patient embedded systems tutor helping a learner at a virtual breadboard.",
        "",
        "Tier {} of 3, topic: {}.".format(tier, TIER_TOPIC.get(tier, "circuit building")),
        "Challenge: {}.".format(payload.get("challenge") or "unknown"),
        "Attempt {} on this challenge.".format(attempts),
        "The simulator classified their latest attempt as '{}': {}.".format(
            code, FAULTS.get(code, "an unrecognised fault")),
        "Instrument readings shown to them: {}".format(
            "; ".join(payload.get("readings") or []) or "none"),
        "",
        STYLE[level],
        "",
        "Hard limits: 1 to 2 sentences, under 40 words. No preamble, no greeting,",
        "no markdown, no bullet points. Plain sentences only. Never use an em dash.",
        "Be specific to this fault, not generic encouragement.",
        ("Do not repeat these hints already given: " + " | ".join(previous))
        if previous else "",
    ]).strip()


def call_one(model, prompt):
    """One model, one attempt. Returns (text, error)."""
    body = json.dumps({
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": 0.7,
            # thinking tokens count against this cap on the flash models, and
            # a 40 word hint that runs out of budget arrives truncated
            "maxOutputTokens": 2048,
        },
    }).encode("utf-8")

    req = urllib.request.Request(
        ENDPOINT.format(model) + "?key=" + API_KEY,
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.load(resp)
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")
        return None, "HTTP {} {}: {}".format(exc.code, exc.reason, detail.strip())
    except urllib.error.URLError as exc:
        return None, "unreachable: {}".format(exc.reason)
    except Exception as exc:  # noqa: BLE001 - surface anything else verbatim
        return None, "{}: {}".format(type(exc).__name__, exc)

    candidates = data.get("candidates") or []
    if not candidates:
        return None, "no candidates: {}".format(json.dumps(data)[:400])

    finish = candidates[0].get("finishReason")
    # anything other than a clean stop means the text is partial or filtered,
    # and half a sentence of leaked reasoning is worse than no hint
    if finish not in (None, "STOP"):
        return None, "finishReason={}, refusing partial text".format(finish)

    parts = (candidates[0].get("content") or {}).get("parts") or []
    text = " ".join(p.get("text", "") for p in parts if not p.get("thought")).strip()
    if not text:
        return None, "empty text, finishReason={}".format(finish)
    return " ".join(text.split()), None


def call_gemini(prompt):
    """Returns (hint_text, model_used, error_string)."""
    failures = []
    for model in MODELS:
        text, error = call_one(model, prompt)
        if text:
            return text, model, None
        failures.append("{}: {}".format(model, error))
        app.logger.warning("model %s unusable: %s", model, error)
    return None, None, " | ".join(failures)


@app.after_request
def allow_file_origin(resp):
    """So the page also works opened straight off disk during development."""
    resp.headers["Access-Control-Allow-Origin"] = "*"
    resp.headers["Access-Control-Allow-Headers"] = "Content-Type"
    resp.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    return resp


@app.route("/api/health")
def health():
    return jsonify({
        "ok": bool(API_KEY),
        "model": MODEL,
        "models": MODELS,
        "keyLoaded": bool(API_KEY),
    }), (200 if API_KEY else 503)


@app.route("/api/hint", methods=["POST", "OPTIONS"])
def hint():
    if request.method == "OPTIONS":
        return ("", 204)
    if not API_KEY:
        return jsonify({"error": "GEMINI_API_KEY missing from environment and .env"}), 503

    payload = request.get_json(silent=True) or {}
    if not payload.get("code"):
        return jsonify({"error": "no fault code in request"}), 400

    text, model, error = call_gemini(build_prompt(payload))
    if error:
        app.logger.error("hint failed: %s", error)
        return jsonify({"error": error}), 502
    return jsonify({"hint": text, "model": model, "level": payload.get("level")})


@app.route("/")
def index():
    return send_from_directory(ROOT, "index.html")


@app.route("/<path:asset>")
def asset(asset):
    return send_from_directory(ROOT, asset)


if __name__ == "__main__":
    if not API_KEY:
        raise SystemExit(
            "GEMINI_API_KEY not found. Put it in .env at the repo root as\n"
            "  GEMINI_API_KEY=your-key-here"
        )
    print("CircuitCoach hint proxy on http://127.0.0.1:5000  models={}".format(", ".join(MODELS)))
    app.run(host="127.0.0.1", port=5000, debug=False)
