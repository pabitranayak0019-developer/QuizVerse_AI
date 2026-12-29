import json
import os
import re
import time
from collections import defaultdict, deque
from flask import Flask, request, jsonify, send_from_directory
from google import genai
from google.genai import types

app = Flask(__name__)

# Path to frontend directory (works both locally and on Vercel)
FRONTEND_DIR = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "frontend"
)

# Security: Limit request body size to 32 KB
app.config["MAX_CONTENT_LENGTH"] = 32 * 1024

ALLOWED_CATEGORIES = {
    "Interview Preparation",
    "Spirituality & Philosophy",
    "Study & General Knowledge",
    "B.Tech & Computer Science",
    "Custom",
}
ALLOWED_DIFFICULTIES = {"Easy", "Medium", "Hard"}
ALLOWED_COUNTS = {5, 10, 15, 20}
ALLOWED_TIMERS = {15, 30, 45, 60}

# Best-effort in-memory rate limiter (compatible with warm serverless containers)
RATE_LIMIT_MAX = 15
RATE_LIMIT_WINDOW = 60  # seconds
_ip_requests = defaultdict(deque)


def _is_rate_limited(client_ip: str) -> bool:
    now = time.time()
    q = _ip_requests[client_ip]
    while q and now - q[0] > RATE_LIMIT_WINDOW:
        q.popleft()
    if len(q) >= RATE_LIMIT_MAX:
        return True
    q.append(now)
    return False


def _sanitize_text(value: str, max_len: int = 120) -> str:
    if not isinstance(value, str):
        return ""
    cleaned = re.sub(r"[\x00-\x1f\x7f]+", " ", value).strip()
    return cleaned[:max_len]


def _get_allowed_origin() -> str:
    origin = request.headers.get("Origin", "")
    configured = os.environ.get("ALLOWED_ORIGIN", "").strip()
    if configured and origin == configured:
        return origin
    if origin.startswith(("http://localhost", "http://127.0.0.1")):
        return origin
    if origin.endswith(".vercel.app"):
        return origin
    return configured or origin or "*"


@app.after_request
def add_security_headers(response):
    response.headers["Access-Control-Allow-Origin"] = _get_allowed_origin()
    response.headers["Access-Control-Allow-Methods"] = "POST, GET, OPTIONS"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


# --- Frontend Routes ---
@app.route("/", methods=["GET"])
def serve_index():
    return send_from_directory(FRONTEND_DIR, "index.html")


@app.route("/<path:filename>", methods=["GET"])
def serve_static_files(filename):
    # Do not swallow API routes
    if filename.startswith("api/"):
        return jsonify({"error": "API endpoint not found."}), 404
    file_path = os.path.join(FRONTEND_DIR, filename)
    if os.path.isfile(file_path):
        return send_from_directory(FRONTEND_DIR, filename)
    return send_from_directory(FRONTEND_DIR, "index.html")


# --- API Routes ---
@app.route("/api/health", methods=["GET"])
def health_check():
    return jsonify({"status": "ok", "service": "QuizVerse AI API"}), 200


@app.route("/api/generate-quiz", methods=["POST", "OPTIONS"])
def generate_quiz():
    if request.method == "OPTIONS":
        return ("", 204)

    # Rate limit check
    client_ip = (
        request.headers.get("X-Forwarded-For", request.remote_addr or "unknown")
        .split(",")[0]
        .strip()
    )
    if _is_rate_limited(client_ip):
        return jsonify({"error": "Too many requests. Please wait a minute and try again."}), 429

    # Ensure API key is configured server-side
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return jsonify({"error": "Server AI configuration is missing. Contact the administrator."}), 500

    # Parse JSON body
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON request body."}), 400

    # Extract & validate inputs
    category = _sanitize_text(data.get("category", ""), 80)
    subject = _sanitize_text(data.get("subject", ""), 120)
    difficulty = _sanitize_text(data.get("difficulty", "Medium"), 20)

    try:
        question_count = int(data.get("question_count", 10))
        timer = int(data.get("timer", 30))
    except (ValueError, TypeError):
        return jsonify({"error": "question_count and timer must be valid integers."}), 400

    if category not in ALLOWED_CATEGORIES:
        return jsonify({"error": "Invalid category selected."}), 400
    if not subject or len(subject) < 2:
        return jsonify({"error": "Please enter a valid subject or topic (at least 2 characters)."}), 400
    if difficulty not in ALLOWED_DIFFICULTIES:
        return jsonify({"error": "Difficulty must be Easy, Medium, or Hard."}), 400
    if question_count not in ALLOWED_COUNTS:
        return jsonify({"error": "Number of questions must be 5, 10, 15, or 20."}), 400
    if timer not in ALLOWED_TIMERS:
        return jsonify({"error": "Timer must be 15, 30, 45, or 60 seconds."}), 400

    # Build strict prompt
    prompt = f"""Generate exactly {question_count} high-quality, factually accurate multiple-choice quiz questions.

Category: {category}
Topic/Subject: {subject}
Difficulty: {difficulty}

Rules:
1. Return ONLY a valid JSON object matching this exact schema:
{{
  "questions": [
    {{
      "question": "Clear question text",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctIndex": 0,
      "explanation": "Concise 1-2 sentence explanation of why the answer is correct."
    }}
  ]
}}
2. Each question must have exactly 4 distinct options.
3. correctIndex must be an integer from 0 to 3.
4. No markdown code fences, no commentary outside the JSON.
5. Make questions challenging and appropriate for the {difficulty} level."""

    try:
        client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(timeout=25000),  # 25s timeout for serverless safety
        )

        model_name = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")
        response = client.models.generate_content(
            model=model_name,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=0.7,
            ),
        )

        raw_text = (response.text or "").strip()
        if raw_text.startswith("```"):
            raw_text = re.sub(r"^```(?:json)?\s*", "", raw_text)
            raw_text = re.sub(r"\s*```$", "", raw_text)

        parsed = json.loads(raw_text)
        raw_questions = parsed.get("questions", [])

        if not isinstance(raw_questions, list) or len(raw_questions) == 0:
            return jsonify({"error": "AI returned an invalid quiz format. Please try again."}), 502

        validated_questions = []
        for idx, item in enumerate(raw_questions[:question_count]):
            if not isinstance(item, dict):
                continue
            q_text = _sanitize_text(item.get("question", ""), 500)
            options = item.get("options", [])
            correct_idx = item.get("correctIndex")
            explanation = _sanitize_text(item.get("explanation", ""), 400)

            if (
                not q_text
                or not isinstance(options, list)
                or len(options) != 4
                or not all(isinstance(o, str) and o.strip() for o in options)
                or not isinstance(correct_idx, int)
                or not (0 <= correct_idx <= 3)
            ):
                continue

            validated_questions.append(
                {
                    "id": idx + 1,
                    "question": q_text,
                    "options": [_sanitize_text(o, 220) for o in options],
                    "correctIndex": correct_idx,
                    "explanation": explanation or "Review the core concept to reinforce your understanding.",
                }
            )

        if len(validated_questions) < min(3, question_count):
            return jsonify({"error": "Could not validate enough quiz questions. Please retry."}), 502

        return jsonify(
            {
                "category": category,
                "subject": subject,
                "difficulty": difficulty,
                "timer": timer,
                "questions": validated_questions,
            }
        ), 200

    except json.JSONDecodeError:
        return jsonify({"error": "AI response could not be parsed cleanly. Please try again."}), 502
    except Exception:
        return jsonify({"error": "Unable to generate quiz right now. Please try again in a moment."}), 502


@app.errorhandler(413)
def request_too_large(_e):
    return jsonify({"error": "Request payload is too large."}), 413


@app.errorhandler(404)
def not_found(_e):
    if request.path.startswith("/api/"):
        return jsonify({"error": "API endpoint not found."}), 404
    return send_from_directory(FRONTEND_DIR, "index.html")


# For local development only
if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)
