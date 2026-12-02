import base64
import hashlib
import hmac
import json
import os
import time

from config import PRODUCTION
from database.db import cursor

COOKIE_NAME = "session_id"
SESSION_TTL = 2 * 60 * 60  # 2 jam (detik)

_RAW_SECRET = os.environ.get("SECRET_KEY", "").strip()
if not _RAW_SECRET:
    if PRODUCTION:
        raise RuntimeError("Environment variable SECRET_KEY wajib diatur saat PRODUCTION aktif.")
    _RAW_SECRET = "perpustakaan-local-dev-secret-key"

_SECRET = _RAW_SECRET.encode("utf-8")


def _sign(payload_b64: str) -> str:
    return hmac.new(_SECRET, payload_b64.encode("utf-8"), hashlib.sha256).hexdigest()


def create(user_id, token_version=1, ttl=SESSION_TTL):
    """Buat token sesi bertanda tangan (stateless) beserta versi token untuk dikirim lewat cookie."""
    payload = {
        "uid": int(user_id),
        "ver": int(token_version or 1),
        "exp": int(time.time() + ttl),
    }
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    payload_b64 = base64.urlsafe_b64encode(raw).decode("utf-8")
    return f"{payload_b64}.{_sign(payload_b64)}"


def get_session(token):
    """Kembalikan (user_id, token_version) jika token valid dan belum kedaluwarsa, selain itu None."""
    if not isinstance(token, str) or "." not in token:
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
        uid = data.get("uid")
        if not isinstance(uid, int) or isinstance(uid, bool):
            return None
        ver = data.get("ver", 1)
        if not isinstance(ver, int) or isinstance(ver, bool):
            return None
        return uid, ver
    except Exception:
        return None


def get_user_id(token):
    """Kembalikan user_id kalau tanda tangan token valid dan belum kedaluwarsa, selain itu None."""
    sess = get_session(token)
    return sess[0] if sess else None


def destroy(token):
    """Logout ditangani dengan menghapus cookie di browser dan menaikkan token_version."""
    pass


def destroy_user(user_id):
    """Cabut seluruh sesi aktif milik user dengan menaikkan token_version di database."""
    if not user_id:
        return
    with cursor() as cur:
        cur.execute(
            "UPDATE `user` SET token_version = COALESCE(token_version, 1) + 1 WHERE id = %s",
            (user_id,),
        )