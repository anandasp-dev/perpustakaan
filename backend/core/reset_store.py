import base64
import hashlib
import hmac
import json
import os
import time

from config import PRODUCTION
from database.db import cursor

RESET_TTL = 30 * 60  # 30 menit (detik)

_RAW_SECRET = os.environ.get("SECRET_KEY", "").strip()
if not _RAW_SECRET:
    if PRODUCTION:
        raise RuntimeError("Environment variable SECRET_KEY wajib diatur saat PRODUCTION aktif.")
    _RAW_SECRET = "perpustakaan-local-dev-secret-key"

_SECRET = (_RAW_SECRET + ":reset").encode("utf-8")


def _sign(payload_b64: str) -> str:
    return hmac.new(_SECRET, payload_b64.encode("utf-8"), hashlib.sha256).hexdigest()


def _pw_tag(password_hash: str) -> str:
    return hashlib.sha256((password_hash or "").encode("utf-8")).hexdigest()[:16]


def _load_user_security(user_id):
    if not isinstance(user_id, int) or isinstance(user_id, bool):
        return None
    with cursor() as cur:
        cur.execute(
            "SELECT id, password_hash, status FROM `user` WHERE id = %s",
            (user_id,),
        )
        return cur.fetchone()


def create(user_id, ttl=RESET_TTL):
    """Buat token reset password bertanda tangan (stateless, sekali pakai)."""
    user = _load_user_security(user_id)
    if not user or user.get("status") not in (None, "active"):
        return None
    payload = {
        "uid": int(user["id"]),
        "exp": int(time.time() + ttl),
        "pwh": _pw_tag(user.get("password_hash") or ""),
    }
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    payload_b64 = base64.urlsafe_b64encode(raw).decode("utf-8")
    return f"{payload_b64}.{_sign(payload_b64)}"


def peek(token):
    """Periksa validitas token tanpa menghanguskannya; kembalikan user_id atau None."""
    if not token or not isinstance(token, str) or "." not in token:
        return None
    try:
        payload_b64, sig = token.rsplit(".", 1)
        if not hmac.compare_digest(_sign(payload_b64), sig):
            return None
        raw = base64.urlsafe_b64decode(payload_b64.encode("utf-8"))
        data = json.loads(raw.decode("utf-8"))
        if not isinstance(data, dict):
            return None
        if data.get("exp", 0) <= time.time():
            return None

        user = _load_user_security(data.get("uid"))
        if not user or user.get("status") not in (None, "active"):
            return None

        expected_tag = _pw_tag(user.get("password_hash") or "")
        given_tag = data.get("pwh")
        if not isinstance(given_tag, str) or not hmac.compare_digest(expected_tag, given_tag):
            return None

        return user["id"]
    except Exception:
        return None


def consume(token):
    """Validasi token saat submit reset password (otomatis hangus setelah password berubah)."""
    return peek(token)