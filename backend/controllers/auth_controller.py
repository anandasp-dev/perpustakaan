from datetime import datetime
import re
import traceback
from zoneinfo import ZoneInfo

from config import PRODUCTION, APP_BASE_URL
from core import rate_limit, session, reset_store
from core.response import Response, error
from database.db import cursor
from models.user import User, DuplicateUserError
from utils import mailer
from utils.security import hash_password, verify_password, fake_verify
from views import auth_view

WIB = ZoneInfo("Asia/Jakarta")

# Pakai [0-9], bukan \d, karena \d ikut menerima angka dari aksara lain
NPM_RE = re.compile(r"[0-9]{12}")
PHONE_RE = re.compile(r"08[0-9]{8,11}")  # 08 + 8..11 angka = 10..13 digit
NAME_RE = re.compile(r"(?=(?:[^\W\d_]|[ .'\-]){3,100}$)[ .'\-]*[^\W\d_](?:[^\W\d_]|[ .'\-])*")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
MIN_PASSWORD = 8
MAX_PASSWORD = 128

FORGOT_MESSAGE = "Jika email terdaftar, tautan pengaturan ulang password sudah dikirim. Cek juga folder Spam."
BAD_LINK_MESSAGE = "Tautan tidak valid atau sudah kedaluwarsa. Silakan minta tautan baru."
FORGOT_COOLDOWN = 60  # detik

LOGIN_WINDOW = 300          # 5 menit
LOGIN_MAX_PER_ACCOUNT = 5   # maksimal gagal per kombinasi IP + identifier
LOGIN_MAX_PER_IP = 15       # maksimal gagal per IP (cegah password spraying)


def _now_wib():
    return datetime.now(WIB).replace(tzinfo=None)


def _today_wib():
    return datetime.now(WIB).date()


def _text(value):
    """Ambil teks yang sudah dirapikan, selain string dianggap kosong."""
    return value.strip() if isinstance(value, str) else ""


def _too_many_requests(retry_after, message=None):
    resp = error(
        message or f"Terlalu banyak percobaan. Silakan coba lagi dalam {retry_after} detik.",
        429,
    )
    resp.headers["Retry-After"] = str(retry_after)
    return resp


def _record_daily_login_visit(user):
    """Catat kunjungan daring anggota maksimal 1 kali per hari (WIB) saat login."""
    if user.get("role") != "member":
        return
    now = _now_wib()
    today = now.date()
    time_in = now.strftime("%H:%M:%S")
    visitor_name = (user.get("full_name") or "Anggota").strip()[:100]

    try:
        with cursor() as cur:
            cur.execute(
                "SELECT id FROM kunjungan "
                "WHERE user_id = %s AND visit_date = %s "
                "LIMIT 1 FOR UPDATE",
                (user["id"], today),
            )
            if cur.fetchone() is None:
                cur.execute(
                    "INSERT IGNORE INTO kunjungan "
                    "(user_id, visitor_name, visit_date, time_in, purpose) "
                    "VALUES (%s, %s, %s, %s, 'Login portal anggota')",
                    (user["id"], visitor_name, today, time_in),
                )
    except Exception:
        traceback.print_exc()


def register(request):
    body = request.json()
    full_name = " ".join(_text(body.get("full_name")).split())  # rapikan spasi ganda
    npm = _text(body.get("npm"))
    email = _text(body.get("email")).lower()
    phone = _text(body.get("phone"))
    password = body.get("password")
    program_study = " ".join(_text(body.get("program_study") or body.get("prodi")).split()) or None

    if not NAME_RE.fullmatch(full_name):
        return error("Nama lengkap 3-100 karakter: huruf, spasi, titik, apostrof, atau tanda hubung", 400)
    if not NPM_RE.fullmatch(npm):
        return error("NPM harus 12 digit angka", 400)
    if len(email) > 255 or not EMAIL_RE.match(email):
        return error("Format email tidak valid", 400)
    if not PHONE_RE.fullmatch(phone):
        return error("Nomor HP harus diawali 08, hanya angka, 10-13 digit", 400)
    if program_study and len(program_study) > 100:
        return error("Program studi maksimal 100 karakter", 400)
    if not isinstance(password, str) or not (MIN_PASSWORD <= len(password) <= MAX_PASSWORD) or not password.strip():
        return error(f"Password harus {MIN_PASSWORD}-{MAX_PASSWORD} karakter dan tidak boleh hanya spasi", 400)

    try:
        user_id = User.create(
            email=email,
            password_hash=hash_password(password),
            npm=npm,
            full_name=full_name,
            phone=phone,
            program_study=program_study,
        )
    except DuplicateUserError as e:
        return error(str(e), 409)

    return Response(201, auth_view.register_ok(User.find_by_id(user_id)))


def login(request):
    body = request.json()
    identifier = _text(body.get("identifier"))
    password = body.get("password")

    if not identifier or not isinstance(password, str) or not password:
        return error("Isi NPM/email dan password", 400)

    ip = rate_limit.client_ip(request)
    acct_key = f"{ip}:{identifier.lower()}"

    ok_ip, retry_ip = rate_limit.check("login_ip", ip, LOGIN_MAX_PER_IP, LOGIN_WINDOW)
    if not ok_ip:
        return _too_many_requests(
            retry_ip,
            f"Terlalu banyak percobaan login gagal. Coba lagi dalam {retry_ip} detik.",
        )

    ok_acct, retry_acct = rate_limit.check("login_acct", acct_key, LOGIN_MAX_PER_ACCOUNT, LOGIN_WINDOW)
    if not ok_acct:
        return _too_many_requests(
            retry_acct,
            f"Terlalu banyak percobaan login untuk akun ini. Coba lagi dalam {retry_acct} detik.",
        )

    gagal = error("NPM/email atau password salah", 401)
    if len(password) > MAX_PASSWORD:
        rate_limit.hit("login_ip", ip, LOGIN_MAX_PER_IP, LOGIN_WINDOW)
        rate_limit.hit("login_acct", acct_key, LOGIN_MAX_PER_ACCOUNT, LOGIN_WINDOW)
        return gagal

    user = User.find_by_identifier(identifier)
    if user is None:
        fake_verify(password)
        rate_limit.hit("login_ip", ip, LOGIN_MAX_PER_IP, LOGIN_WINDOW)
        rate_limit.hit("login_acct", acct_key, LOGIN_MAX_PER_ACCOUNT, LOGIN_WINDOW)
        return gagal
    if not verify_password(password, user["password_hash"]):
        rate_limit.hit("login_ip", ip, LOGIN_MAX_PER_IP, LOGIN_WINDOW)
        rate_limit.hit("login_acct", acct_key, LOGIN_MAX_PER_ACCOUNT, LOGIN_WINDOW)
        return gagal

    token_version = 1
    with cursor() as cur:
        cur.execute("SELECT status, token_version FROM `user` WHERE id = %s", (user["id"],))
        st = cur.fetchone()
        if st:
            if st.get("status") not in (None, "active"):
                return error("Akun Anda sedang dinonaktifkan atau ditangguhkan. Hubungi administrator.", 403)
            token_version = int(st.get("token_version") or 1)

    rate_limit.reset("login_acct", acct_key)
    _record_daily_login_visit(user)

    session.destroy(request.cookies.get(session.COOKIE_NAME))
    token = session.create(user["id"], token_version=token_version)
    response = Response(200, auth_view.login_ok(user))
    response.set_cookie(
        session.COOKIE_NAME, token, max_age=session.SESSION_TTL, secure=PRODUCTION
    )
    return response


def logout(request):
    if request.user and request.user.get("id"):
        session.destroy_user(request.user["id"])
    session.destroy(request.cookies.get(session.COOKIE_NAME))
    response = Response(200, auth_view.logout_ok())
    response.clear_cookie(session.COOKIE_NAME)
    return response


def me(request):
    return Response(200, auth_view.me(request.user))


def forgot(request):
    body = request.json()
    email = _text(body.get("email")).lower()
    if len(email) > 255 or not EMAIL_RE.match(email):
        return error("Format email tidak valid", 400)

    user = User.find_by_email(email)
    allowed, _ = rate_limit.hit("forgot_email", email, 1, FORGOT_COOLDOWN)
    if allowed and user and user.get("status") in (None, "active"):
        token = reset_store.create(user["id"])
        link = f"{APP_BASE_URL}/Pages/reset?token={token}"
        try:
            mailer.send_reset_email(user["email"], user["full_name"], link)
        except Exception:
            traceback.print_exc()

    return Response(200, {"message": FORGOT_MESSAGE})


def reset_check(request):
    body = request.json()
    if reset_store.peek(body.get("token")) is None:
        return error(BAD_LINK_MESSAGE, 400)
    return Response(200, {"message": "Tautan valid"})


def reset(request):
    body = request.json()
    token = body.get("token")
    password = body.get("password")

    if not isinstance(password, str) or not (MIN_PASSWORD <= len(password) <= MAX_PASSWORD) or not password.strip():
        return error(f"Password harus {MIN_PASSWORD}-{MAX_PASSWORD} karakter dan tidak boleh hanya spasi", 400)

    user_id = reset_store.consume(token)
    if user_id is None:
        return error(BAD_LINK_MESSAGE, 400)

    with cursor() as cur:
        cur.execute(
            "UPDATE `user` SET password_hash = %s, token_version = COALESCE(token_version, 1) + 1 WHERE id = %s",
            (hash_password(password), user_id),
        )
    session.destroy_user(user_id)
    return Response(200, {"message": "Password berhasil diubah. Silakan login."})