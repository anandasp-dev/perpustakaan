import re
import traceback

from core import rate_limit, session
from core.request import BadRequestError
from core.response import error
from models.user import User


def _compile(pattern):
    """Ubah '/api/books/{id}' jadi regex yang menangkap {id}."""
    regex = ""
    for part in re.split(r"(\{\w+\})", pattern):
        if part.startswith("{") and part.endswith("}"):
            regex += f"(?P<{part[1:-1]}>[^/]+)"
        else:
            regex += re.escape(part)
    return re.compile(f"^{regex}$")


class Route:
    def __init__(self, method, pattern, handler, login, roles, rate_limit=None):
        self.method = method
        self.pattern = pattern
        self.regex = _compile(pattern)
        self.handler = handler
        self.login = login or bool(roles)  # rute berrole otomatis butuh login
        self.roles = roles
        self.rate_limit = rate_limit


class Router:
    def __init__(self):
        self._routes = []

    def add(self, method, pattern, handler, login=False, roles=None, rate_limit=None):
        self._routes.append(Route(method.upper(), pattern, handler, login, roles, rate_limit))

    def dispatch(self, request):
        path = request.path.rstrip("/") or "/"
        allowed = []
        for route in self._routes:
            match = route.regex.match(path)
            if not match:
                continue
            if route.method != request.method:
                allowed.append(route.method)
                continue
            request.params = match.groupdict()
            return self._run(route, request)

        if allowed:
            response = error("Method tidak diizinkan", 405)
            response.headers["Allow"] = ", ".join(sorted(set(allowed)))
            return response
        return error("Tidak ditemukan", 404)

    def _run(self, route, request):
        try:
            if route.login:
                token = request.cookies.get(session.COOKIE_NAME)
                token_ver = None
                if hasattr(session, "get_session"):
                    sess = session.get_session(token)
                    user_id, token_ver = sess if sess else (None, None)
                else:
                    user_id = session.get_user_id(token)

                user = User.find_by_id(user_id) if user_id else None
                if user is None:
                    resp = error("Silakan login terlebih dahulu", 401)
                    if token:
                        resp.clear_cookie(session.COOKIE_NAME)
                    return resp

                if token_ver is not None and int(user.get("token_version") or 1) != int(token_ver):
                    resp = error("Sesi Anda telah berakhir. Silakan login kembali.", 401)
                    resp.clear_cookie(session.COOKIE_NAME)
                    return resp

                if user.get("status") not in (None, "active"):
                    session.destroy(token)
                    resp = error("Akun Anda dinonaktifkan. Silakan hubungi administrator.", 401)
                    resp.clear_cookie(session.COOKIE_NAME)
                    return resp

                request.user = user
                if route.roles and user["role"] not in route.roles:
                    return error("Anda tidak punya akses", 403)

            if route.rate_limit:
                limit = route.rate_limit[0]
                window = route.rate_limit[1]
                bucket = route.rate_limit[2] if len(route.rate_limit) > 2 else f"{route.method}:{route.pattern}"
                user = getattr(request, "user", None)
                key = f"user:{user['id']}" if user else f"ip:{rate_limit.client_ip(request)}"
                ok, retry_after = rate_limit.hit(bucket, key, limit, window)
                if not ok:
                    resp = error(
                        f"Terlalu banyak permintaan. Silakan coba lagi dalam {retry_after} detik.",
                        429,
                    )
                    resp.headers["Retry-After"] = str(retry_after)
                    return resp

            return route.handler(request)
        except BadRequestError as e:
            return error(str(e), 400)
        except Exception:
            traceback.print_exc()
            return error("Terjadi kesalahan pada server", 500)