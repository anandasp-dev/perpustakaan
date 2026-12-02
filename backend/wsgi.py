import json
import os
import sys
import traceback
from http import HTTPStatus

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import CONTENT_TYPES, LOGIN_PAGE, access_level, resolve_static
from config import PRODUCTION
from core import session
from core.request import Request
from core.response import Response, _serialize, error
from models.user import User
from routes import router


class _CaseInsensitiveHeaders(dict):
    def get(self, key, default=None):
        return super().get(key.lower(), default)


class _WsgiHandlerAdapter:
    def __init__(self, environ):
        self.command = environ.get("REQUEST_METHOD", "GET").upper()
        raw_path = environ.get("PATH_INFO", "/")
        qs = environ.get("QUERY_STRING", "")
        self.path = f"{raw_path}?{qs}" if qs else raw_path
        self.rfile = environ.get("wsgi.input")
        self.ip = environ.get("REMOTE_ADDR")

        headers = _CaseInsensitiveHeaders()
        for k, v in environ.items():
            if k.startswith("HTTP_"):
                header_name = k[5:].replace("_", "-").lower()
                headers[header_name] = v
        if environ.get("CONTENT_TYPE"):
            headers["content-type"] = environ["CONTENT_TYPE"]
        if environ.get("CONTENT_LENGTH"):
            headers["content-length"] = environ["CONTENT_LENGTH"]
        self.headers = headers


def _security_headers():
    headers = [
        ("X-Content-Type-Options", "nosniff"),
        ("X-Frame-Options", "DENY"),
        ("Referrer-Policy", "strict-origin-when-cross-origin"),
        ("Permissions-Policy", "camera=(), microphone=(), geolocation=()"),
        ("Content-Security-Policy", "frame-ancestors 'none'"),
    ]
    if PRODUCTION:
        headers.append(("Strict-Transport-Security", "max-age=31536000; includeSubDomains"))
    return headers


def _status_line(code):
    try:
        phrase = HTTPStatus(code).phrase
    except ValueError:
        phrase = "OK"
    return f"{code} {phrase}"


def _send_json_response(res: Response, method: str, start_response):
    body = b""
    if res.data is not None:
        body = json.dumps(res.data, default=_serialize, ensure_ascii=False).encode("utf-8")

    headers = []
    if res.data is not None:
        headers.append(("Content-Type", "application/json; charset=utf-8"))
    headers.append(("Content-Length", str(len(body))))
    headers.append(("Cache-Control", "no-store"))
    headers.extend(_security_headers())
    for k, v in res.headers.items():
        headers.append((k, str(v)))
    for cookie in res.cookies:
        headers.append(("Set-Cookie", cookie))

    start_response(_status_line(res.status), headers)
    return [b"" if method == "HEAD" else body]


def _redirect(location: str, start_response, clear_session=False):
    clean = location.replace("\r", "").replace("\n", "")
    if not clean.startswith("/") or clean.startswith("//"):
        clean = LOGIN_PAGE
    headers = [
        ("Location", clean),
        ("Content-Length", "0"),
        ("Cache-Control", "no-store"),
    ]
    if clear_session:
        cookie = f"{session.COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"
        if PRODUCTION:
            cookie += "; Secure"
        headers.append(("Set-Cookie", cookie))
    headers.extend(_security_headers())
    start_response("302 Found", headers)
    return [b""]


def _current_user(request: Request):
    token = request.cookies.get(session.COOKIE_NAME)
    sess = session.get_session(token)
    if not sess:
        return None
    user_id, token_ver = sess
    user = User.find_by_id(user_id)
    if user is None or user.get("status") not in (None, "active"):
        session.destroy(token)
        return None
    if int(user.get("token_version") or 1) != int(token_ver):
        return None
    return user


def application(environ, start_response):
    try:
        adapter = _WsgiHandlerAdapter(environ)
        request = Request(adapter)

        if request.path.startswith("/api/"):
            if not request.is_same_origin():
                res = error("Permintaan lintas-origin tidak diizinkan", 403)
                return _send_json_response(res, request.method, start_response)
            res = router.dispatch(request)
            return _send_json_response(res, request.method, start_response)

        if request.method not in ("GET", "HEAD"):
            return _send_json_response(error("Method tidak diizinkan", 405), request.method, start_response)

        if request.path == "/":
            qs = environ.get("QUERY_STRING", "")
            return _redirect(LOGIN_PAGE + (f"?{qs}" if qs else ""), start_response)

        full = resolve_static(request.path)
        if full is None:
            # Jika file tidak ditemukan, alih-alih error, mental ke halaman login
            return _redirect(LOGIN_PAGE, start_response)

        if request.path.lower().endswith(".html"):
            qs = environ.get("QUERY_STRING", "")
            target = request.path[:-5] + (f"?{qs}" if qs else "")
            return _redirect(target, start_response)

        level = access_level(full)
        if level != "public":
            has_cookie = bool(request.cookies.get(session.COOKIE_NAME))
            user = _current_user(request)
            if user is None:
                return _redirect(LOGIN_PAGE, start_response, clear_session=has_cookie)
            if level == "admin" and user["role"] != "admin":
                return _send_json_response(error("Anda tidak punya akses", 403), request.method, start_response)

        ext = os.path.splitext(full)[1].lower()
        with open(full, "rb") as f:
            data = f.read()

        cache_ctrl = "no-store, no-cache, must-revalidate" if level != "public" else "no-cache"
        headers = [
            ("Content-Type", CONTENT_TYPES.get(ext, "application/octet-stream")),
            ("Content-Length", str(len(data))),
            ("Cache-Control", cache_ctrl),
        ]
        headers.extend(_security_headers())
        start_response("200 OK", headers)
        return [b"" if request.method == "HEAD" else data]

    except Exception:
        traceback.print_exc()
        # Jika terjadi error tak terduga saat akses URL langsung, amankan dengan mental ke login page!
        return _redirect(LOGIN_PAGE, start_response)