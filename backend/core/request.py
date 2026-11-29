import json
from http.cookies import CookieError, SimpleCookie
from urllib.parse import parse_qs, urlsplit

try:
    from config import APP_BASE_URL
except ImportError:
    APP_BASE_URL = ""

MAX_BODY = 1_000_000  # 1 MB
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


class BadRequestError(Exception):
    """Body permintaan tidak valid (nanti jadi respons 400)."""


class Request:
    def __init__(self, handler):
        self._handler = handler
        self.method = handler.command
        parts = urlsplit(handler.path)
        self.path = parts.path
        self.query = {k: v[0] for k, v in parse_qs(parts.query).items()}
        self.headers = handler.headers
        self.params = {}   # diisi router, contoh {"id": "5"}
        self.user = None   # diisi nanti kalau sudah login
        self._body = None

    @property
    def cookies(self):
        jar = SimpleCookie()
        try:
            jar.load(self.headers.get("Cookie", ""))
        except CookieError:
            return {}
        return {name: morsel.value for name, morsel in jar.items()}

    def is_same_origin(self):
        """Validasi Origin/Referer untuk mencegah serangan CSRF pada metode ubah data."""
        if self.method in SAFE_METHODS:
            return True

        sec_fetch_site = (self.headers.get("Sec-Fetch-Site") or "").strip().lower()
        if sec_fetch_site == "cross-site":
            return False

        allowed_hosts = set()
        for raw_host in (self.headers.get("Host"), self.headers.get("X-Forwarded-Host")):
            if raw_host:
                first_host = raw_host.split(",")[0].strip().lower()
                if first_host:
                    allowed_hosts.add(first_host)
        if APP_BASE_URL:
            configured_host = urlsplit(APP_BASE_URL).netloc.strip().lower()
            if configured_host:
                allowed_hosts.add(configured_host)

        origin = (self.headers.get("Origin") or "").strip()
        if origin:
            if origin.lower() == "null":
                return False
            origin_host = urlsplit(origin).netloc.strip().lower()
            return bool(origin_host and origin_host in allowed_hosts)

        referer = (self.headers.get("Referer") or "").strip()
        if referer:
            referer_host = urlsplit(referer).netloc.strip().lower()
            return bool(referer_host and referer_host in allowed_hosts)

        return True

    def json(self):
        """Baca body sebagai JSON (harus berupa objek). Salah format -> BadRequestError."""
        if self._body is None:
            if self.headers.get("Transfer-Encoding"):
                raise BadRequestError("Transfer-Encoding tidak didukung")
            try:
                length = int(self.headers.get("Content-Length", 0))
            except ValueError:
                raise BadRequestError("Content-Length tidak valid")
            if length < 0:
                raise BadRequestError("Content-Length tidak valid")
            if length > MAX_BODY:
                raise BadRequestError("Data terlalu besar")
            raw = self._handler.rfile.read(length) if length > 0 else b""
            if len(raw) != length:
                raise BadRequestError("Body permintaan tidak lengkap")
            try:
                self._body = json.loads(raw.decode("utf-8")) if raw else {}
            except (ValueError, UnicodeDecodeError):
                raise BadRequestError("Body harus berupa JSON yang valid")
            if not isinstance(self._body, dict):
                raise BadRequestError("Body harus berupa objek JSON")
        return self._body