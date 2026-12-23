import json
import os
import re
import secrets
import sqlite3
import time
import urllib.error
import urllib.request
from contextlib import contextmanager
from datetime import datetime, timezone
from functools import wraps

from flask import Flask, jsonify, request, send_from_directory, session
from werkzeug.security import check_password_hash, generate_password_hash

app = Flask(__name__, static_folder='.', static_url_path='')
app.secret_key = os.environ.get('FLASK_SECRET_KEY') or secrets.token_hex(32)
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE='Lax',
    MAX_CONTENT_LENGTH=2 * 1024 * 1024,  # 2 MB cap per API request
)

DB_PATH = os.environ.get('CAREER_DB_PATH') or os.path.join(os.path.dirname(os.path.abspath(__file__)), 'career_platform.db')
EMAIL_RE = re.compile(r'^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$')
_RATE_BUCKETS = {}


def now_iso():
    return datetime.now(timezone.utc).isoformat()


@contextmanager
def get_db():
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute('PRAGMA foreign_keys = ON;')
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db():
    """Create initial SQLite tables for optional SaaS cloud sync, auth & admin metrics."""
    with get_db() as db:
        db.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT NOT NULL UNIQUE,
                full_name TEXT NOT NULL DEFAULT '',
                password_hash TEXT NOT NULL,
                plan TEXT NOT NULL DEFAULT 'free',
                is_admin INTEGER NOT NULL DEFAULT 0,
                verified INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS resumes (
                id TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                name TEXT NOT NULL,
                role_track TEXT NOT NULL DEFAULT '',
                payload_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS applications (
                id TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                payload_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS cover_letters (
                id TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                title TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS feedback (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_email TEXT NOT NULL DEFAULT '',
                category TEXT NOT NULL DEFAULT 'general',
                message TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            """
        )


def check_rate_limit(bucket_key, limit=30, window_seconds=60):
    now = time.monotonic()
    hits = [ts for ts in _RATE_BUCKETS.get(bucket_key, []) if now - ts < window_seconds]
    if len(hits) >= limit:
        _RATE_BUCKETS[bucket_key] = hits
        return False
    hits.append(now)
    _RATE_BUCKETS[bucket_key] = hits
    return True


def require_csrf(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        expected = session.get('csrf_token')
        provided = request.headers.get('X-CSRF-Token') or ''
        if not expected or not secrets.compare_digest(expected, provided):
            return jsonify({'error': 'Invalid or missing CSRF token'}), 403
        return fn(*args, **kwargs)
    return wrapper


def require_auth(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        uid = session.get('user_id')
        if not uid:
            return jsonify({'error': 'Authentication required'}), 401
        return fn(*args, **kwargs)
    return wrapper


@app.after_request
def add_security_headers(resp):
    resp.headers.setdefault('X-Content-Type-Options', 'nosniff')
    resp.headers.setdefault('X-Frame-Options', 'SAMEORIGIN')
    resp.headers.setdefault('Referrer-Policy', 'strict-origin-when-cross-origin')
    return resp


# ---------------------------------------------------------------------------
# Static Frontend Routes (Preserved)
# ---------------------------------------------------------------------------
@app.route('/')
def index():
    return send_from_directory('.', 'index.html')


@app.route('/resume-editor')
def editor():
    return send_from_directory('.', 'resume-editor.html')


@app.route('/<path:filename>')
def serve_file(filename):
    return send_from_directory('.', filename)


# ---------------------------------------------------------------------------
# Auth & Account Lifecycle API
# ---------------------------------------------------------------------------
@app.route('/api/health')
def api_health():
    ai_configured = bool(os.environ.get('OPENAI_API_KEY') or os.environ.get('GEMINI_API_KEY'))
    return jsonify({
        'status': 'ok',
        'backend': 'flask-sqlite',
        'aiConfigured': ai_configured,
        'timestamp': now_iso()
    })


@app.route('/api/auth/me', methods=['GET'])
def auth_me():
    csrf = session.get('csrf_token') or secrets.token_urlsafe(24)
    session['csrf_token'] = csrf
    uid = session.get('user_id')
    if not uid:
        return jsonify({'authenticated': False, 'csrfToken': csrf})
    with get_db() as db:
        row = db.execute(
            'SELECT id, email, full_name, plan, is_admin, verified, created_at FROM users WHERE id = ?',
            (uid,)
        ).fetchone()
    if not row:
        session.clear()
        new_csrf = secrets.token_urlsafe(24)
        session['csrf_token'] = new_csrf
        return jsonify({'authenticated': False, 'csrfToken': new_csrf})
    return jsonify({
        'authenticated': True,
        'csrfToken': csrf,
        'user': {
            'id': row['id'],
            'email': row['email'],
            'fullName': row['full_name'],
            'plan': row['plan'],
            'isAdmin': bool(row['is_admin']),
            'verified': bool(row['verified']),
            'createdAt': row['created_at']
        }
    })


@app.route('/api/auth/register', methods=['POST'])
def auth_register():
    ip = request.remote_addr or 'local'
    if not check_rate_limit(f'reg:{ip}', limit=15, window_seconds=300):
        return jsonify({'error': 'Too many registration attempts. Please try again later.'}), 429

    data = request.get_json(silent=True) or {}
    email = str(data.get('email') or '').strip().lower()
    password = str(data.get('password') or '')
    full_name = str(data.get('fullName') or '').strip()[:100]

    if not EMAIL_RE.match(email):
        return jsonify({'error': 'Please enter a valid email address.'}), 400
    if len(password) < 8:
        return jsonify({'error': 'Password must be at least 8 characters long.'}), 400

    admin_email = (os.environ.get('ADMIN_EMAIL') or '').strip().lower()
    is_admin = 1 if (admin_email and email == admin_email) else 0
    pw_hash = generate_password_hash(password, method='pbkdf2:sha256')

    try:
        with get_db() as db:
            cur = db.execute(
                'INSERT INTO users (email, full_name, password_hash, plan, is_admin, created_at) VALUES (?, ?, ?, ?, ?, ?)',
                (email, full_name, pw_hash, 'free', is_admin, now_iso())
            )
            uid = cur.lastrowid
    except sqlite3.IntegrityError:
        return jsonify({'error': 'An account with this email already exists.'}), 409

    csrf = secrets.token_urlsafe(24)
    session['user_id'] = uid
    session['csrf_token'] = csrf
    return jsonify({
        'ok': True,
        'csrfToken': csrf,
        'user': {'id': uid, 'email': email, 'fullName': full_name, 'plan': 'free', 'isAdmin': bool(is_admin)}
    }), 201


@app.route('/api/auth/login', methods=['POST'])
def auth_login():
    ip = request.remote_addr or 'local'
    if not check_rate_limit(f'login:{ip}', limit=20, window_seconds=300):
        return jsonify({'error': 'Too many login attempts. Please wait a few minutes.'}), 429

    data = request.get_json(silent=True) or {}
    email = str(data.get('email') or '').strip().lower()
    password = str(data.get('password') or '')

    with get_db() as db:
        row = db.execute('SELECT * FROM users WHERE email = ?', (email,)).fetchone()
    if not row or not check_password_hash(row['password_hash'], password):
        return jsonify({'error': 'Invalid email or password.'}), 401

    csrf = secrets.token_urlsafe(24)
    session['user_id'] = row['id']
    session['csrf_token'] = csrf
    return jsonify({
        'ok': True,
        'csrfToken': csrf,
        'user': {
            'id': row['id'],
            'email': row['email'],
            'fullName': row['full_name'],
            'plan': row['plan'],
            'isAdmin': bool(row['is_admin'])
        }
    })


@app.route('/api/auth/logout', methods=['POST'])
@require_csrf
def auth_logout():
    session.clear()
    return jsonify({'ok': True})


@app.route('/api/auth/export', methods=['GET'])
@require_auth
def auth_export():
    uid = session['user_id']
    with get_db() as db:
        user = db.execute('SELECT id, email, full_name, plan, created_at FROM users WHERE id = ?', (uid,)).fetchone()
        resumes = [json.loads(r['payload_json']) for r in db.execute('SELECT payload_json FROM resumes WHERE user_id = ?', (uid,))]
        apps = [json.loads(r['payload_json']) for r in db.execute('SELECT payload_json FROM applications WHERE user_id = ?', (uid,))]
        letters = [json.loads(r['payload_json']) for r in db.execute('SELECT payload_json FROM cover_letters WHERE user_id = ?', (uid,))]
    return jsonify({
        'exportedAt': now_iso(),
        'user': dict(user) if user else None,
        'resumes': resumes,
        'applications': apps,
        'coverLetters': letters
    })


@app.route('/api/auth/delete', methods=['POST'])
@require_auth
@require_csrf
def auth_delete():
    uid = session['user_id']
    with get_db() as db:
        db.execute('DELETE FROM users WHERE id = ?', (uid,))
    session.clear()
    return jsonify({'ok': True})


# ---------------------------------------------------------------------------
# Cloud Sync Routes (Resumes, Job Applications, Cover Letters)
# ---------------------------------------------------------------------------
@app.route('/api/resumes', methods=['GET', 'POST'])
@require_auth
def cloud_resumes():
    uid = session['user_id']
    if request.method == 'GET':
        with get_db() as db:
            rows = db.execute(
                'SELECT id, name, role_track, payload_json, updated_at FROM resumes WHERE user_id = ? ORDER BY updated_at DESC',
                (uid,)
            ).fetchall()
        return jsonify({
            'resumes': [
                {
                    'id': r['id'],
                    'name': r['name'],
                    'roleTrack': r['role_track'],
                    'updatedAt': r['updated_at'],
                    'payload': json.loads(r['payload_json'])
                }
                for r in rows
            ]
        })

    if not session.get('csrf_token') or not secrets.compare_digest(session.get('csrf_token', ''), request.headers.get('X-CSRF-Token', '')):
        return jsonify({'error': 'Invalid or missing CSRF token'}), 403

    data = request.get_json(silent=True) or {}
    rid = str(data.get('id') or secrets.token_hex(8))[:64]
    name = str(data.get('name') or 'Untitled Resume').strip()[:120]
    role_track = str(data.get('roleTrack') or '')[:64]
    payload = data.get('payload')
    if not isinstance(payload, dict):
        return jsonify({'error': 'Resume payload must be a JSON object.'}), 400

    ts = now_iso()
    with get_db() as db:
        db.execute(
            """
            INSERT INTO resumes (id, user_id, name, role_track, payload_json, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                role_track = excluded.role_track,
                payload_json = excluded.payload_json,
                updated_at = excluded.updated_at
            WHERE user_id = excluded.user_id
            """,
            (rid, uid, name, role_track, json.dumps(payload), ts)
        )
    return jsonify({'ok': True, 'id': rid, 'updatedAt': ts})


@app.route('/api/resumes/<rid>', methods=['DELETE'])
@require_auth
@require_csrf
def cloud_resume_delete(rid):
    uid = session['user_id']
    with get_db() as db:
        db.execute('DELETE FROM resumes WHERE id = ? AND user_id = ?', (rid[:64], uid))
    return jsonify({'ok': True})


@app.route('/api/applications', methods=['GET', 'POST'])
@require_auth
def cloud_applications():
    uid = session['user_id']
    if request.method == 'GET':
        with get_db() as db:
            rows = db.execute('SELECT id, payload_json, updated_at FROM applications WHERE user_id = ? ORDER BY updated_at DESC', (uid,)).fetchall()
        return jsonify({'applications': [json.loads(r['payload_json']) for r in rows]})

    if not session.get('csrf_token') or not secrets.compare_digest(session.get('csrf_token', ''), request.headers.get('X-CSRF-Token', '')):
        return jsonify({'error': 'Invalid or missing CSRF token'}), 403

    data = request.get_json(silent=True) or {}
    aid = str(data.get('id') or secrets.token_hex(8))[:64]
    ts = now_iso()
    data['id'] = aid
    with get_db() as db:
        db.execute(
            """
            INSERT INTO applications (id, user_id, payload_json, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at
            WHERE user_id = excluded.user_id
            """,
            (aid, uid, json.dumps(data), ts)
        )
    return jsonify({'ok': True, 'id': aid, 'updatedAt': ts})


@app.route('/api/applications/<aid>', methods=['DELETE'])
@require_auth
@require_csrf
def cloud_application_delete(aid):
    uid = session['user_id']
    with get_db() as db:
        db.execute('DELETE FROM applications WHERE id = ? AND user_id = ?', (aid[:64], uid))
    return jsonify({'ok': True})


# ---------------------------------------------------------------------------
# Honest AI Proxy Endpoint (Zero Client Keys, Zero Fabricated Outputs)
# ---------------------------------------------------------------------------
@app.route('/api/ai/assist', methods=['POST'])
def ai_assist():
    ip = request.remote_addr or 'local'
    if not check_rate_limit(f'ai:{ip}', limit=30, window_seconds=60):
        return jsonify({'error': 'AI rate limit reached. Please slow down.'}), 429

    openai_key = os.environ.get('OPENAI_API_KEY') or ''
    gemini_key = os.environ.get('GEMINI_API_KEY') or ''
    if not openai_key and not gemini_key:
        return jsonify({
            'configured': False,
            'mode': 'local-deterministic',
            'message': 'Neither GEMINI_API_KEY nor OPENAI_API_KEY is configured in server environment variables.'
        })

    body = request.get_json(silent=True) or {}
    action = str(body.get('action') or 'assist')[:40]
    payload = body.get('payload') or {}
    preferred = str(body.get('provider') or '').lower()
    system_prompt = (
        'You are an honest, practical career coach and resume editor. '
        'Only use facts, companies, dates, skills, projects, and certifications present in the user resume payload. '
        'Never invent metrics, employers, degrees, or unverified claims.'
    )

    history = payload.get('history') if isinstance(payload, dict) else None
    clean_history = []
    if isinstance(history, list):
        for turn in history[-8:]:
            if isinstance(turn, dict) and turn.get('role') in ('user', 'assistant'):
                clean_history.append({'role': turn['role'], 'content': str(turn.get('text') or turn.get('content') or '')[:1500]})

    resume_ctx = json.dumps(payload.get('resume') if isinstance(payload, dict) and 'resume' in payload else payload)[:5000]
    message_txt = str(payload.get('message') or '')[:1500] if isinstance(payload, dict) else ''
    user_prompt = f'Task: {action}\nResume Context:\n{resume_ctx}\n\nUser Message: {message_txt}'.strip()

    use_gemini = bool(gemini_key and (preferred == 'gemini' or not openai_key))

    if use_gemini:
        gemini_model = os.environ.get('GEMINI_MODEL') or 'gemini-2.5-flash'
        g_contents = [
            {'role': 'model' if t['role'] == 'assistant' else 'user', 'parts': [{'text': t['content']}]}
            for t in clean_history
        ]
        g_contents.append({'role': 'user', 'parts': [{'text': user_prompt}]})
        req = urllib.request.Request(
            f'https://generativelanguage.googleapis.com/v1beta/models/{gemini_model}:generateContent?key={gemini_key}',
            data=json.dumps({
                'systemInstruction': {'parts': [{'text': system_prompt}]},
                'contents': g_contents,
                'generationConfig': {'temperature': 0.25, 'maxOutputTokens': 700}
            }).encode('utf-8'),
            headers={'Content-Type': 'application/json'},
            method='POST'
        )
        try:
            with urllib.request.urlopen(req, timeout=18) as resp:
                parsed = json.loads(resp.read().decode('utf-8'))
                reply = parsed['candidates'][0]['content']['parts'][0]['text']
                return jsonify({'configured': True, 'mode': 'server-gemini', 'reply': reply})
        except (urllib.error.URLError, KeyError, IndexError, ValueError) as exc:
            return jsonify({'configured': True, 'error': f'Gemini server proxy failed: {str(exc)[:140]}'}), 502

    messages = [{'role': 'system', 'content': system_prompt}] + clean_history + [{'role': 'user', 'content': user_prompt}]
    req = urllib.request.Request(
        'https://api.openai.com/v1/chat/completions',
        data=json.dumps({
            'model': os.environ.get('OPENAI_MODEL') or 'gpt-4o-mini',
            'temperature': 0.25,
            'max_tokens': 700,
            'messages': messages
        }).encode('utf-8'),
        headers={
            'Content-Type': 'application/json',
            'Authorization': f'Bearer {openai_key}'
        },
        method='POST'
    )
    try:
        with urllib.request.urlopen(req, timeout=18) as resp:
            parsed = json.loads(resp.read().decode('utf-8'))
            text = parsed['choices'][0]['message']['content']
            return jsonify({'configured': True, 'mode': 'server-openai', 'reply': text})
    except (urllib.error.URLError, KeyError, IndexError, ValueError) as exc:
        return jsonify({'configured': True, 'error': f'Upstream AI request failed cleanly: {str(exc)[:140]}'}), 502


# ---------------------------------------------------------------------------
# Feedback & Admin Endpoints
# ---------------------------------------------------------------------------
@app.route('/api/feedback', methods=['POST'])
def submit_feedback():
    ip = request.remote_addr or 'local'
    if not check_rate_limit(f'fb:{ip}', limit=10, window_seconds=300):
        return jsonify({'error': 'Rate limit exceeded'}), 429

    data = request.get_json(silent=True) or {}
    msg = str(data.get('message') or '').strip()[:2000]
    cat = str(data.get('category') or 'general').strip()[:40]
    email = str(data.get('email') or '').strip()[:120]
    if len(msg) < 5:
        return jsonify({'error': 'Please enter at least 5 characters of feedback.'}), 400
    with get_db() as db:
        db.execute(
            'INSERT INTO feedback (user_email, category, message, created_at) VALUES (?, ?, ?, ?)',
            (email, cat, msg, now_iso())
        )
    return jsonify({'ok': True}), 201


@app.route('/api/admin/overview', methods=['GET'])
@require_auth
def admin_overview():
    uid = session['user_id']
    with get_db() as db:
        user = db.execute('SELECT is_admin FROM users WHERE id = ?', (uid,)).fetchone()
        if not user or not user['is_admin']:
            return jsonify({'error': 'Administrator access required'}), 403
        stats = {
            'users': db.execute('SELECT COUNT(*) FROM users').fetchone()[0],
            'resumes': db.execute('SELECT COUNT(*) FROM resumes').fetchone()[0],
            'applications': db.execute('SELECT COUNT(*) FROM applications').fetchone()[0],
            'feedbackCount': db.execute('SELECT COUNT(*) FROM feedback').fetchone()[0],
            'recentFeedback': [
                dict(r) for r in db.execute('SELECT id, category, message, created_at FROM feedback ORDER BY id DESC LIMIT 10')
            ]
        }
    return jsonify(stats)


init_db()

if __name__ == '__main__':
    print('Modern Resume Builder 2.0 is running!')
    print('Open your browser at: http://localhost:5000')
    app.run(debug=False, port=int(os.environ.get('PORT', 5000)))
