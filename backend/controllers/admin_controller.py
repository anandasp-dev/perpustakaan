from datetime import date, datetime, timedelta
from math import ceil
import re
from zoneinfo import ZoneInfo

from core import session
from controllers.loan_controller import loan_data
from core.response import Response, error
from models.book import CATEGORIES, Book, BookNotFoundError, BookRuleError
from models.loan import MAX_DUE_DAYS, Loan, LoanNotFoundError, LoanRuleError
from models.member import Member, MemberNotFoundError, MemberRuleError
from models.stats import Stats
from models.user import User
from utils.files import CoverError, delete_cover_file, save_cover
from utils.security import hash_password
from utils.text import initials

WIB = ZoneInfo("Asia/Jakarta")
PER_PAGE = 8
BOOKS_PER_PAGE = 8
MEMBERS_PER_PAGE = 8

NAME_RE = re.compile(r"(?=(?:[^\W\d_]|[ .'\-]){3,100}$)[ .'\-]*[^\W\d_](?:[^\W\d_]|[ .'\-])*")
NPM_RE = re.compile(r"[0-9]{12}")
PHONE_RE = re.compile(r"08[0-9]{8,11}")
EMAIL_RE = re.compile(r"[^@\s]{1,64}@[^@\s]+\.[^@\s]+")

_has_notif_col = None


def _now_wib():
    return datetime.now(WIB).replace(tzinfo=None)


def _today_wib():
    return datetime.now(WIB).date()


def _member_row(row):
    name = row["full_name"]
    return {
        "id": row["id"],
        "code": f"MB-{row['id']:04d}",
        "name": name,
        "initials": initials(name),
        "npm": row["npm"],
        "program_study": row.get("program_study"),
        "email": row["email"],
        "phone": row["phone"],
        "loans_total": row["loans_total"],
        "visits_total": row["visits_total"],
        "last_visit": row["last_visit"],
        "status": row.get("status") or "active",
    }


def _check_profile(body):
    name = " ".join(str(body.get("name") or "").split())
    email = str(body.get("email") or "").strip().lower()
    phone = str(body.get("phone") or "").replace(" ", "").replace("-", "")
    raw_prodi = body.get("program_study") if body.get("program_study") is not None else body.get("prodi")
    program_study = " ".join(str(raw_prodi or "").split()) or None

    if not NAME_RE.fullmatch(name):
        return None, "Nama 3-100 karakter: huruf, spasi, titik, apostrof, dan tanda hubung"
    if len(email) > 255 or not EMAIL_RE.fullmatch(email):
        return None, "Format email tidak valid"
    if phone and not PHONE_RE.fullmatch(phone):
        return None, "Nomor HP harus diawali 08 dan 10-13 digit angka"
    if program_study and len(program_study) > 100:
        return None, "Program Studi maksimal 100 karakter"
    return (name, email, phone or None, program_study), None


def _check_notif_column(cur):
    global _has_notif_col
    if _has_notif_col is None:
        cur.execute("SHOW COLUMNS FROM `user` LIKE 'notif_seen_at'")
        _has_notif_col = cur.fetchone() is not None
    return _has_notif_col


ALLOWED_PRODI = {
    "Bimbingan dan Konseling (S1)",
    "Pendidikan Ekonomi (S1)",
    "Pendidikan Sejarah (S1)",
    "Bisnis Digital (S1)",
    "Manajemen Ritel (S1)",
    "Pendidikan Matematika (S1)",
    "Biologi (S1)",
    "Fisika (S1)",
    "Teknik Informatika (S1)",
    "Sistem Informasi (S1)",
    "Teknik Industri (S1)",
    "Arsitektur (S1)",
    "Pendidikan Bahasa Indonesia (S1)",
    "Pendidikan Bahasa Inggris (S1)",
    "Desain Komunikasi Visual (S1)",
    "Program Magister (S2)",
    "Program Doktor (S3)",
}


def _admin_account_row(row, current_user_id):
    return {
        "id": row["id"],
        "code": f"ADM-{row['id']:03d}",
        "name": row["full_name"] or "Admin",
        "npm": row.get("npm") or "",
        "email": row["email"],
        "phone": row.get("phone") or "",
        "program_study": row.get("program_study") or "",
        "role": row["role"],
        "status": row.get("status") or "active",
        "created_at": row["created_at"],
        "deactivated_at": row.get("deactivated_at"),
        "is_self": row["id"] == current_user_id,
    }


def admins(request):
    from database.db import cursor

    q = str(request.query.get("q") or "").strip()

    with cursor() as cur:
        where = ["u.role = 'admin'"]
        params = []
        if q:
            like = f"%{q}%"
            where.append(
                "(u.full_name LIKE %s OR u.email LIKE %s OR u.npm LIKE %s "
                "OR CONCAT('ADM-', LPAD(u.id, 3, '0')) LIKE %s)"
            )
            params.extend([like, like, like, like])

        cur.execute(
            "SELECT u.id, u.npm, u.full_name, u.program_study, u.email, u.phone, "
            "u.role, u.status, u.created_at, u.deactivated_at "
            "FROM `user` u "
            f"WHERE {' AND '.join(where)} "
            "ORDER BY u.id ASC",
            tuple(params),
        )
        rows = cur.fetchall()

        cur.execute(
            "SELECT COUNT(*) AS total, "
            "COALESCE(SUM(status = 'active'), 0) AS active_total, "
            "COALESCE(SUM(status <> 'active'), 0) AS inactive_total "
            "FROM `user` WHERE role = 'admin'"
        )
        srow = cur.fetchone()

    uid = request.user["id"]
    return Response(200, {
        "admins": [_admin_account_row(r, uid) for r in rows],
        "summary": {
            "total": int(srow["total"]),
            "active": int(srow["active_total"]),
            "inactive": int(srow["inactive_total"]),
        },
    })


def create_admin(request):
    from database.db import cursor

    body = request.json()
    profile, problem = _check_profile(body)
    if problem:
        return error(problem, 400)

    name, email, phone, program_study = profile

    npm = str(body.get("npm") or "").strip()
    if not NPM_RE.fullmatch(npm):
        return error("NPM harus 12 digit angka", 400)
    if not phone:
        return error("Nomor telepon wajib diisi", 400)
    if (program_study or "") not in ALLOWED_PRODI:
        return error("Pilih program studi yang tersedia pada daftar", 400)

    password = body.get("password")
    if not isinstance(password, str) or not (8 <= len(password) <= 128) or not password.strip():
        return error("Kata sandi harus 8-128 karakter", 400)

    with cursor() as cur:
        cur.execute(
            "SELECT npm, email FROM `user` WHERE npm = %s OR email = %s LIMIT 1",
            (npm, email),
        )
        clash = cur.fetchone()
        if clash is not None:
            if clash["email"] and clash["email"].lower() == email:
                return error("Email sudah terdaftar pada akun lain", 409)
            return error("NPM sudah terdaftar pada akun lain", 409)

        cur.execute(
            "INSERT INTO `user` (npm, full_name, program_study, email, phone, password_hash, role, status, deactivated_at) "
            "VALUES (%s, %s, %s, %s, %s, %s, 'admin', 'active', NULL)",
            (npm, name, program_study, email, phone, hash_password(password)),
        )
        new_id = cur.lastrowid

    return Response(201, {
        "id": new_id,
        "code": f"ADM-{new_id:03d}",
        "message": "Admin baru berhasil ditambahkan.",
    })


def update_admin(request):
    from database.db import cursor

    admin_id = _path_id(request)
    if admin_id is None:
        return error("Admin tidak ditemukan", 404)

    body = request.json()
    profile, problem = _check_profile(body)
    if problem:
        return error(problem, 400)

    status = _check_member_status(body.get("status", "active"))
    if status is None:
        return error("Status akun tidak valid", 400)

    if admin_id == request.user["id"] and status != "active":
        return error("Anda tidak dapat menonaktifkan akun sendiri", 400)

    name, email, phone, program_study = profile

    npm = str(body.get("npm") or "").strip()
    if not NPM_RE.fullmatch(npm):
        return error("NPM harus 12 digit angka", 400)
    if not phone:
        return error("Nomor telepon wajib diisi", 400)
    if (program_study or "") not in ALLOWED_PRODI:
        return error("Pilih program studi yang tersedia pada daftar", 400)

    with cursor() as cur:
        cur.execute(
            "SELECT id, status FROM `user` WHERE id = %s AND role = 'admin' FOR UPDATE",
            (admin_id,),
        )
        target = cur.fetchone()
        if target is None:
            return error("Admin tidak ditemukan", 404)

        if target["status"] == "active" and status != "active":
            cur.execute("SELECT COUNT(*) AS cnt FROM `user` WHERE role = 'admin' AND status = 'active'")
            if int(cur.fetchone()["cnt"]) <= 1:
                return error("Minimal harus tersisa satu akun admin yang aktif", 409)

        cur.execute(
            "SELECT npm, email FROM `user` WHERE (npm = %s OR email = %s) AND id <> %s LIMIT 1",
            (npm, email, admin_id),
        )
        clash = cur.fetchone()
        if clash is not None:
            if clash["email"] and clash["email"].lower() == email:
                return error("Email sudah dipakai akun lain", 409)
            return error("NPM sudah dipakai akun lain", 409)

        cur.execute(
            "UPDATE `user` "
            "SET npm = %s, full_name = %s, program_study = %s, email = %s, phone = %s, status = %s, "
            "deactivated_at = IF(%s = 'active', NULL, COALESCE(deactivated_at, NOW())) "
            "WHERE id = %s",
            (npm, name, program_study, email, phone, status, status, admin_id),
        )

    if status != "active":
        session.destroy_user(admin_id)

    return Response(200, {"message": "Data admin berhasil diperbarui"})


def delete_admin(request):
    from database.db import cursor

    admin_id = _path_id(request)
    if admin_id is None:
        return error("Admin tidak ditemukan", 404)

    if admin_id == request.user["id"]:
        return error("Anda tidak dapat menghapus akun sendiri", 400)

    with cursor() as cur:
        cur.execute(
            "SELECT id, status FROM `user` WHERE id = %s AND role = 'admin' FOR UPDATE",
            (admin_id,),
        )
        target = cur.fetchone()
        if target is None:
            return error("Admin tidak ditemukan", 404)

        if target["status"] == "active":
            cur.execute("SELECT COUNT(*) AS cnt FROM `user` WHERE role = 'admin' AND status = 'active'")
            if int(cur.fetchone()["cnt"]) <= 1:
                return error("Minimal harus tersisa satu akun admin yang aktif", 409)

        cur.execute("SELECT COUNT(*) AS total FROM peminjaman WHERE user_id = %s", (admin_id,))
        if cur.fetchone()["total"] > 0:
            return error("Akun admin memiliki riwayat peminjaman sehingga tidak dapat dihapus", 409)

        cur.execute("UPDATE kunjungan SET user_id = NULL WHERE user_id = %s", (admin_id,))
        cur.execute("DELETE FROM `user` WHERE id = %s", (admin_id,))

    session.destroy_user(admin_id)
    return Response(200, {"message": "Akun admin berhasil dihapus"})


def _check_member_status(raw):
    val = str(raw or "active").strip().lower()
    if val in ("inactive", "suspended"):
        return "suspended"
    if val == "active":
        return "active"
    return None


def members(request):
    q = request.query.get("q", "")
    status = request.query.get("status", "all")
    sort = request.query.get("sort", "recent")
    raw_page = request.query.get("page", "1")
    page = int(raw_page) if raw_page.isdigit() and int(raw_page) > 0 else 1

    rows, total = Member.admin_search(q, status, sort, page, MEMBERS_PER_PAGE)
    return Response(200, {
        "members": [_member_row(row) for row in rows],
        "total": total,
        "page": page,
        "per_page": MEMBERS_PER_PAGE,
        "pages": max(1, ceil(total / MEMBERS_PER_PAGE)),
        "summary": Member.admin_summary(),
    })


def create_member(request):
    body = request.json()
    profile, problem = _check_profile(body)
    if problem:
        return error(problem, 400)

    npm = str(body.get("npm") or "").strip()
    if not NPM_RE.fullmatch(npm):
        return error("NPM harus 12 digit angka", 400)

    password = body.get("password")
    if not isinstance(password, str) or not (8 <= len(password) <= 128) or not password.strip():
        return error("Kata sandi harus 8-128 karakter", 400)

    try:
        row = Member.admin_create(profile[0], npm, profile[1], profile[2], profile[3], password, status="active")
        return Response(201, {"member": _member_row(row)})
    except MemberRuleError as exc:
        return error(str(exc), 409)


def update_member(request):
    member_id = _path_id(request)
    if member_id is None:
        return error("Anggota tidak ditemukan", 404)

    body = request.json()
    profile, problem = _check_profile(body)
    if problem:
        return error(problem, 400)

    status = _check_member_status(body.get("status")) if "status" in body else None
    if "status" in body and status is None:
        return error("Status keanggotaan tidak valid", 400)

    try:
        row = Member.admin_update(member_id, *profile, status=status)
        return Response(200, {"member": _member_row(row)})
    except MemberNotFoundError as exc:
        return error(str(exc), 404)
    except MemberRuleError as exc:
        return error(str(exc), 409)


def delete_member(request):
    member_id = _path_id(request)
    if member_id is None:
        return error("Anggota tidak ditemukan", 404)

    Loan.expire_stale()
    try:
        Member.admin_delete(member_id)
        return Response(200, {"message": "Anggota dihapus"})
    except MemberNotFoundError as exc:
        return error(str(exc), 404)
    except MemberRuleError as exc:
        return error(str(exc), 409)


def _path_id(request):
    raw = request.params.get("id", "")
    return int(raw) if raw.isdigit() else None


def _canonical_category(text):
    for name in CATEGORIES:
        if name.lower() == str(text).strip().lower():
            return name
    return None


ISBN_CLEAN_RE = re.compile(r"^(?:\d{9}[\dX]|\d{13})$")


def _normalize_isbn(raw):
    text = str(raw or "").strip().upper()
    if not text:
        return None, None
    if len(text) > 20 or not re.fullmatch(r"[0-9X\- ]+", text):
        return None, "ISBN harus 10 atau 13 digit (boleh menggunakan tanda hubung)"
    compact = text.replace("-", "").replace(" ", "")
    if not ISBN_CLEAN_RE.fullmatch(compact):
        return None, "ISBN harus 10 atau 13 digit angka"
    return text.replace(" ", ""), None


def _book_row(row):
    available = row["stock"]
    return {
        "id": row["id"],
        "code": f"BK-{row['id']:03d}",
        "title": row["title"],
        "author": row["author"],
        "synopsis": row.get("synopsis") or "",
        "category": row["category"],
        "isbn": row.get("isbn") or "",
        "cover": row["cover"],
        "total": available + row["active"],
        "available": available,
        "status": "available" if available > 0 else "on-loan",
    }


def _book_fields(body):
    title = str(body.get("title") or "").strip()
    author = str(body.get("author") or "").strip()
    synopsis = str(body.get("synopsis") or "").strip()
    category = _canonical_category(body.get("category") or "")
    isbn, isbn_err = _normalize_isbn(body.get("isbn"))

    try:
        total = int(body.get("total"))
    except (TypeError, ValueError):
        total = -1

    if not title or len(title) > 255:
        return None, "Judul wajib diisi (maksimal 255 karakter)"

    if not author or len(author) > 255:
        return None, "Penulis wajib diisi (maksimal 255 karakter)"

    if len(synopsis) > 10000:
        return None, "Sinopsis maksimal 10.000 karakter"

    if category is None:
        return None, "Kategori tidak valid"

    if isbn_err:
        return None, isbn_err

    if not 0 <= total <= 9999:
        return None, "Stok harus berupa angka 0 sampai 9999"

    return (
        title,
        author,
        category,
        total,
        isbn,
        synopsis
    ), None


def books(request):
    Loan.expire_stale()

    q = request.query.get("q", "")
    category = _canonical_category(request.query.get("category", "")) or "all"
    status = request.query.get("status", "all")
    raw_page = request.query.get("page", "1")
    page = int(raw_page) if raw_page.isdigit() and int(raw_page) > 0 else 1

    rows, total = Book.admin_search(q, category, status, page, BOOKS_PER_PAGE)
    return Response(200, {
        "books": [_book_row(row) for row in rows],
        "total": total,
        "page": page,
        "per_page": BOOKS_PER_PAGE,
        "pages": max(1, ceil(total / BOOKS_PER_PAGE)),
        "summary": Book.admin_summary(),
    })


def create_book(request):
    fields, problem = _book_fields(request.json())
    if problem:
        return error(problem, 400)
    if fields[3] < 1:
        return error("Stok minimal 1 untuk buku baru", 400)

    try:
        row = Book.admin_create(*fields)
        return Response(201, {"book": _book_row(row)})
    except BookRuleError as exc:
        return error(str(exc), 409)


def update_book(request):
    book_id = _path_id(request)
    if book_id is None:
        return error("Buku tidak ditemukan", 404)
    fields, problem = _book_fields(request.json())
    if problem:
        return error(problem, 400)

    Loan.expire_stale()
    try:
        row = Book.admin_update(book_id, *fields)
        return Response(200, {"book": _book_row(row)})
    except BookNotFoundError as exc:
        return error(str(exc), 404)
    except BookRuleError as exc:
        return error(str(exc), 409)


def delete_book(request):
    book_id = _path_id(request)
    if book_id is None:
        return error("Buku tidak ditemukan", 404)

    Loan.expire_stale()
    try:
        cover = Book.admin_delete(book_id)
    except BookNotFoundError as exc:
        return error(str(exc), 404)
    except BookRuleError as exc:
        return error(str(exc), 409)

    delete_cover_file(cover)
    return Response(200, {"message": "Buku dihapus"})


def set_book_cover(request):
    book_id = _path_id(request)
    if book_id is None:
        return error("Buku tidak ditemukan", 404)

    try:
        path = save_cover(book_id, request.json().get("image"))
    except CoverError as exc:
        return error(str(exc), 400)

    try:
        row, old_cover = Book.admin_set_cover(book_id, path)
    except BookNotFoundError as exc:
        delete_cover_file(path)
        return error(str(exc), 404)

    delete_cover_file(old_cover)
    return Response(200, {"book": _book_row(row)})


def dashboard(request):
    raw = request.query.get("date", "")
    try:
        ref = date.fromisoformat(raw) if raw else _today_wib()
    except ValueError:
        return error("Format tanggal harus YYYY-MM-DD", 400)

    Loan.expire_stale()
    return Response(200, Stats.dashboard(ref))


def reports(request):
    today = _today_wib()
    period = str(request.query.get("period") or "7").strip().lower()
    raw_start = str(request.query.get("start") or "").strip()
    raw_end = str(request.query.get("end") or "").strip()

    if period == "30":
        end_date = today
        start_date = today - timedelta(days=29)
    elif period == "month":
        end_date = today
        start_date = today.replace(day=1)
    elif period == "custom" and raw_start and raw_end:
        try:
            start_date = date.fromisoformat(raw_start)
            end_date = date.fromisoformat(raw_end)
        except ValueError:
            return error("Format tanggal harus YYYY-MM-DD", 400)
        if start_date > end_date:
            return error("Tanggal mulai tidak boleh melebihi tanggal akhir", 400)
        if (end_date - start_date).days > 365:
            return error("Rentang laporan maksimal 365 hari", 400)
    else:
        end_date = today
        start_date = today - timedelta(days=6)

    Loan.expire_stale()
    return Response(200, Stats.reports(start_date, end_date, today))


def _display_status(row):
    if row["status"] == "borrowed" and row["due_date"] and row["due_date"] < _today_wib():
        return "overdue"
    return row["status"]


def _loan_row(row):
    name = row["full_name"]
    return {
        "id": row["id"],
        "code": f"PN-{row['id']:04d}",
        "book_id": row["book_id"],
        "title": row["title"],
        "borrower": {
            "id": row["user_id"],
            "name": name,
            "initials": initials(name),
            "member_id": f"MB-{row['user_id']:04d}",
            "phone": row.get("phone"),
        },
        "status": row["status"],
        "display_status": _display_status(row),
        "borrowed_at": row["borrowed_at"],
        "confirmed_at": row["confirmed_at"],
        "due_date": row["due_date"],
        "returned_at": row["returned_at"],
    }


def loans(request):
    Loan.expire_stale()

    status = request.query.get("status", "all")
    period = request.query.get("period", "all")
    q = request.query.get("q", "")
    raw_page = request.query.get("page", "1")
    page = int(raw_page) if raw_page.isdigit() and int(raw_page) > 0 else 1

    rows, total = Loan.admin_search(status, q, period, page, PER_PAGE)
    return Response(200, {
        "loans": [_loan_row(row) for row in rows],
        "total": total,
        "page": page,
        "per_page": PER_PAGE,
        "pages": max(1, ceil(total / PER_PAGE)),
        "summary": Loan.admin_summary(),
    })


def create_loan(request):
    body = request.json()
    member_text = str(body.get("member") or "").strip()
    book_text = str(body.get("book") or "").strip()
    raw_due = body.get("due_date")

    if not member_text or not book_text:
        return error("Peminjam dan judul buku wajib diisi", 400)

    matched_members = User.find_for_admin(member_text)
    if not matched_members:
        return error(
            "Anggota tidak ditemukan. Gunakan NPM, ID anggota (MB-0008), atau nama lengkap", 404
        )
    if len(matched_members) > 1:
        return error("Ada lebih dari satu anggota yang cocok, gunakan NPM atau ID anggota", 409)

    matched_books = Book.find_for_admin(book_text)
    if not matched_books:
        return error("Buku tidak ditemukan. Gunakan judul persis atau kode BK-007", 404)
    if len(matched_books) > 1:
        return error("Ada lebih dari satu buku yang cocok, gunakan kode BK-007", 409)

    due = None
    if raw_due:
        try:
            due = date.fromisoformat(str(raw_due))
        except ValueError:
            return error("Format jatuh tempo harus YYYY-MM-DD", 400)
        today = _today_wib()
        if due <= today or due > today + timedelta(days=MAX_DUE_DAYS):
            return error(
                f"Jatuh tempo minimal besok (1 hari) dan maksimal {MAX_DUE_DAYS} hari ke depan", 400
            )

    Loan.expire_stale()
    try:
        loan = Loan.create(matched_members[0]["id"], book_id=matched_books[0]["id"], confirmed=True, due_date=due)
        return Response(201, {"loan": loan_data(loan)})
    except LoanNotFoundError as exc:
        return error(str(exc), 404)
    except LoanRuleError as exc:
        return error(str(exc), 409)


def _as_dt(val):
    if val is None:
        return None
    if isinstance(val, datetime):
        return val.replace(tzinfo=None)
    if isinstance(val, date):
        return datetime(val.year, val.month, val.day, 0, 0, 0)
    text = str(val).strip()
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d"):
        try:
            return datetime.strptime(text[:19], fmt)
        except ValueError:
            continue
    return None


def _rel_time(dt, now):
    if dt is None:
        return "-"
    diff = int((now - dt).total_seconds())
    if diff < 60:
        return "Baru saja"
    if diff < 3600:
        return f"{diff // 60} menit lalu"
    if diff < 86400:
        return f"{diff // 3600} jam lalu"
    days = diff // 86400
    if days == 1:
        return "Kemarin"
    if days < 7:
        return f"{days} hari lalu"
    return dt.strftime("%d %b %Y")


def notifications(request):
    from database.db import cursor

    Loan.expire_stale()
    now = _now_wib()
    today = _today_wib()
    tomorrow = today + timedelta(days=1)
    uid = request.user["id"]

    with cursor() as cur:
        seen_at = None
        if _check_notif_column(cur):
            cur.execute("SELECT notif_seen_at FROM `user` WHERE id = %s", (uid,))
            urow = cur.fetchone()
            seen_at = _as_dt(urow["notif_seen_at"]) if urow else None

        cur.execute(
            "SELECT p.id, p.status, p.borrowed_at, p.confirmed_at, p.due_date, p.returned_at, "
            "u.full_name, b.title "
            "FROM peminjaman p "
            "JOIN `user` u ON u.id = p.user_id "
            "JOIN buku b ON b.id = p.book_id "
            "ORDER BY (p.status = 'borrowed' AND p.due_date < %s) DESC, "
            "COALESCE(p.returned_at, p.confirmed_at, p.borrowed_at) DESC, p.id DESC "
            "LIMIT 10",
            (today,),
        )
        loan_rows = cur.fetchall()

        cur.execute(
            "SELECT id, full_name, npm, created_at "
            "FROM `user` "
            "WHERE role = 'member' "
            "ORDER BY created_at DESC, id DESC "
            "LIMIT 5"
        )
        member_rows = cur.fetchall()

        cur.execute(
            "SELECT k.id, COALESCE(u.full_name, k.visitor_name, 'Anggota') AS name, "
            "k.visit_date, k.created_at, k.purpose "
            "FROM kunjungan k "
            "LEFT JOIN `user` u ON u.id = k.user_id "
            "ORDER BY k.visit_date DESC, k.id DESC "
            "LIMIT 5"
        )
        visit_rows = cur.fetchall()

    raw_items = []

    for r in loan_rows:
        st = r["status"]
        member_name = r["full_name"] or "Anggota"
        book_title = r["title"] or "Buku"
        due = r["due_date"]
        if isinstance(due, datetime):
            due = due.date()

        if st == "returned":
            dt = _as_dt(r["returned_at"] or r["confirmed_at"] or r["borrowed_at"])
            title = "Buku dikembalikan"
            desc = f"Pengembalian • {book_title} sudah kembali ke rak."
            icon = "book"
            tone = "blue"
        elif st == "overdue" or (st == "borrowed" and due and due < today):
            dt = _as_dt(due + timedelta(days=1)) if isinstance(due, date) else _as_dt(due)
            title = "Buku terlambat"
            desc = f"Terlambat • {book_title} perlu diingatkan."
            icon = "alert"
            tone = "red"
        elif st == "borrowed" and due and today <= due <= tomorrow:
            dt = _as_dt(r["confirmed_at"] or r["borrowed_at"])
            title = "Peminjaman hampir jatuh tempo"
            kapan = "hari ini" if due == today else "besok"
            desc = f"Segera jatuh tempo • {book_title} jatuh tempo {kapan}."
            icon = "clock"
            tone = "blue"
        elif st == "pending":
            dt = _as_dt(r["borrowed_at"])
            title = "Permintaan peminjaman baru"
            desc = f"Peminjaman • {member_name} mengajukan pinjaman {book_title}."
            icon = "book"
            tone = "blue"
        else:
            dt = _as_dt(r["confirmed_at"] or r["borrowed_at"])
            title = "Peminjaman baru"
            desc = f"Peminjaman • {member_name} meminjam {book_title}."
            icon = "book"
            tone = "blue"

        raw_items.append({
            "id": f"loan-{r['id']}-{st}",
            "icon": icon,
            "tone": tone,
            "type": "danger" if tone == "red" else "info",
            "title": title,
            "desc": desc,
            "page": "peminjaman",
            "dt": dt,
        })

    for m in member_rows:
        dt = _as_dt(m["created_at"])
        name = m["full_name"] or "Anggota"
        desc = f"Anggota • {name} bergabung di perpustakaan."
        raw_items.append({
            "id": f"member-{m['id']}",
            "icon": "user",
            "tone": "blue",
            "type": "info",
            "title": "Anggota baru terdaftar",
            "desc": desc,
            "page": "anggota",
            "dt": dt,
        })

    for v in visit_rows:
        dt = _as_dt(v.get("created_at") or v["visit_date"])
        name = v["name"] or "Anggota"
        desc = f"Pengunjung • {name} check-in."
        raw_items.append({
            "id": f"visit-{v['id']}",
            "icon": "footprints",
            "tone": "gray",
            "type": "neutral",
            "title": "Pengunjung check-in",
            "desc": desc,
            "page": "pengunjung",
            "dt": dt,
        })

    raw_items.sort(key=lambda x: x["dt"] or datetime.min, reverse=True)
    items = []
    unread_count = 0

    for item in raw_items[:12]:
        dt = item.pop("dt")
        is_unread = True if seen_at is None else (dt is not None and dt > seen_at)
        if is_unread:
            unread_count += 1
        item["unread"] = is_unread
        item["is_read"] = not is_unread
        item["time"] = _rel_time(dt, now)
        items.append(item)

    return Response(200, {
        "notifications": items,
        "unread": unread_count,
    })


def mark_notifications_read(request):
    from database.db import cursor

    uid = request.user["id"]
    now = _now_wib()

    with cursor() as cur:
        if _check_notif_column(cur):
            cur.execute("UPDATE `user` SET notif_seen_at = %s WHERE id = %s", (now, uid))

    return Response(200, {"message": "OK", "unread": 0})


VISITORS_PER_PAGE = 8
ALLOWED_VISITOR_PURPOSES = {
    "meminjam buku": "Meminjam buku",
    "membaca buku": "Membaca buku",
    "login portal anggota": "Login portal anggota",
    "login portal web": "Login portal anggota",
    "mengerjakan tugas": "Mengerjakan tugas",
    "other": "Other",
}


def _visitor_row(row):
    uid = row.get("user_id")
    member_ref = (row.get("npm") or f"MB-{int(uid):04d}") if uid else None
    return {
        "id": row["id"],
        "code": f"VS-{row['id']:04d}",
        "user_id": uid,
        "member_code": f"MB-{int(uid):04d}" if uid else None,
        "npm": row.get("npm"),
        "member_ref": member_ref,
        "name": row.get("name") or "Anggota",
        "visit_date": str(row["visit_date"])[:10] if row.get("visit_date") else None,
        "purpose": row.get("purpose"),
    }


def _parse_visitor_payload(body):
    raw_member = str(body.get("member") or "").strip()
    if not raw_member:
        return None, "Anggota wajib dipilih dari daftar"

    candidates = User.find_for_admin(raw_member)
    if not candidates:
        return None, "Anggota tidak ditemukan. Pilih anggota dari daftar"
    if len(candidates) > 1:
        return None, "Ada lebih dari satu anggota yang cocok, pilih langsung dari daftar"

    member = candidates[0]
    if member.get("role") and member["role"] != "member":
        return None, "Hanya akun anggota (member) yang dapat dicatat sebagai pengunjung"

    raw_date = str(body.get("visit_date") or "").strip()
    try:
        vdate = date.fromisoformat(raw_date) if raw_date else _today_wib()
    except ValueError:
        return None, "Format tanggal kunjungan harus YYYY-MM-DD"

    raw_purpose = str(body.get("purpose") or "").strip().lower()
    if raw_purpose not in ALLOWED_VISITOR_PURPOSES:
        return None, (
            "Tujuan kunjungan hanya boleh 'Meminjam buku', 'Membaca buku', "
            "'Login portal web', 'Mengerjakan tugas', atau 'Other'"
        )

    visitor_name = (member.get("full_name") or member.get("name") or "Anggota").strip()[:100]

    return {
        "user_id": member["id"],
        "visitor_name": visitor_name,
        "visit_date": vdate,
        "purpose": ALLOWED_VISITOR_PURPOSES[raw_purpose],
    }, None


def visitors(request):
    from database.db import cursor

    q = str(request.query.get("q") or "").strip()
    raw_page = request.query.get("page", "1")
    page = int(raw_page) if raw_page.isdigit() and int(raw_page) > 0 else 1
    today = _today_wib()
    week_start = today - timedelta(days=6)
    month_start = today.replace(day=1)

    with cursor() as cur:
        where = ["1=1"]
        params = []

        if q:
            like = f"%{q}%"
            where.append(
                "(COALESCE(u.full_name, k.visitor_name) LIKE %s OR u.npm LIKE %s "
                "OR CONCAT('VS-', LPAD(k.id, 4, '0')) LIKE %s "
                "OR CONCAT('MB-', LPAD(k.user_id, 4, '0')) LIKE %s "
                "OR k.purpose LIKE %s)"
            )
            params.extend([like, like, like, like, like])

        where_sql = " AND ".join(where)

        cur.execute(
            f"SELECT COUNT(*) AS total FROM kunjungan k LEFT JOIN `user` u ON u.id = k.user_id WHERE {where_sql}",
            tuple(params),
        )
        total = int(cur.fetchone()["total"])

        offset = (page - 1) * VISITORS_PER_PAGE
        cur.execute(
            f"SELECT k.id, k.user_id, u.npm, COALESCE(u.full_name, k.visitor_name, 'Anggota') AS name, "
            f"k.visit_date, k.purpose "
            f"FROM kunjungan k "
            f"LEFT JOIN `user` u ON u.id = k.user_id "
            f"WHERE {where_sql} "
            f"ORDER BY k.visit_date DESC, k.id DESC "
            f"LIMIT %s OFFSET %s",
            tuple(params) + (VISITORS_PER_PAGE, offset),
        )
        rows = cur.fetchall()

        cur.execute(
            "SELECT "
            "COALESCE(SUM(visit_date = %s), 0) AS today_total, "
            "COALESCE(SUM(visit_date BETWEEN %s AND %s), 0) AS week_total, "
            "COALESCE(SUM(visit_date BETWEEN %s AND %s), 0) AS month_total "
            "FROM kunjungan",
            (today, week_start, today, month_start, today),
        )
        srow = cur.fetchone()

    return Response(200, {
        "visitors": [_visitor_row(r) for r in rows],
        "total": total,
        "page": page,
        "per_page": VISITORS_PER_PAGE,
        "pages": max(1, ceil(total / VISITORS_PER_PAGE)),
        "summary": {
            "today": int(srow["today_total"]),
            "week": int(srow["week_total"]),
            "month": int(srow["month_total"]),
            "today_date": str(today),
            "week_start": str(week_start),
        },
    })


def create_visitor(request):
    from database.db import cursor

    data, problem = _parse_visitor_payload(request.json())
    if problem:
        return error(problem, 400)

    now_time = _now_wib().strftime("%H:%M:%S")
    with cursor() as cur:
        cur.execute(
            "SELECT id FROM kunjungan WHERE user_id = %s AND visit_date = %s LIMIT 1",
            (data["user_id"], data["visit_date"]),
        )
        if cur.fetchone():
            return error("Anggota tersebut sudah tercatat berkunjung pada tanggal tersebut", 409)

        cur.execute("SELECT full_name FROM `user` WHERE id = %s", (data["user_id"],))
        urow = cur.fetchone()
        vname = ((urow["full_name"] if urow and urow.get("full_name") else data["visitor_name"]) or "Anggota").strip()[:100]

        cur.execute(
            "INSERT INTO kunjungan (user_id, visitor_name, visit_date, time_in, purpose) VALUES (%s, %s, %s, %s, %s)",
            (data["user_id"], vname, data["visit_date"], now_time, data["purpose"]),
        )
        new_id = cur.lastrowid

    return Response(201, {"id": new_id, "code": f"VS-{new_id:04d}", "message": "Pengunjung ditambahkan"})


def update_visitor(request):
    from database.db import cursor

    visitor_id = _path_id(request)
    if visitor_id is None:
        return error("Data pengunjung tidak ditemukan", 404)

    data, problem = _parse_visitor_payload(request.json())
    if problem:
        return error(problem, 400)

    with cursor() as cur:
        cur.execute("SELECT id FROM kunjungan WHERE id = %s FOR UPDATE", (visitor_id,))
        if not cur.fetchone():
            return error("Data pengunjung tidak ditemukan", 404)

        cur.execute(
            "SELECT id FROM kunjungan WHERE user_id = %s AND visit_date = %s AND id <> %s LIMIT 1",
            (data["user_id"], data["visit_date"], visitor_id),
        )
        if cur.fetchone():
            return error("Anggota tersebut sudah memiliki catatan kunjungan pada tanggal tersebut", 409)

        cur.execute("SELECT full_name FROM `user` WHERE id = %s", (data["user_id"],))
        urow = cur.fetchone()
        vname = ((urow["full_name"] if urow and urow.get("full_name") else data["visitor_name"]) or "Anggota").strip()[:100]

        cur.execute(
            "UPDATE kunjungan SET user_id = %s, visitor_name = %s, visit_date = %s, purpose = %s WHERE id = %s",
            (data["user_id"], vname, data["visit_date"], data["purpose"], visitor_id),
        )

    return Response(200, {"id": visitor_id, "code": f"VS-{visitor_id:04d}", "message": "Data pengunjung diperbarui"})


def delete_visitor(request):
    from database.db import cursor

    visitor_id = _path_id(request)
    if visitor_id is None:
        return error("Data pengunjung tidak ditemukan", 404)

    with cursor() as cur:
        cur.execute("SELECT id FROM kunjungan WHERE id = %s", (visitor_id,))
        if not cur.fetchone():
            return error("Data pengunjung tidak ditemukan", 404)

        cur.execute("DELETE FROM kunjungan WHERE id = %s", (visitor_id,))

    return Response(200, {"message": "Catatan kunjungan berhasil dihapus"})


def delete_loan(request):
    from database.db import cursor

    loan_id = _path_id(request)
    if loan_id is None:
        return error("Data peminjaman tidak ditemukan", 404)

    with cursor() as cur:
        cur.execute("SELECT id, book_id, status FROM peminjaman WHERE id = %s FOR UPDATE", (loan_id,))
        loan = cur.fetchone()
        if not loan:
            return error("Data peminjaman tidak ditemukan", 404)

        if loan["status"] in ("borrowed", "overdue", "pending"):
            cur.execute("UPDATE buku SET stock = stock + 1 WHERE id = %s", (loan["book_id"],))

        cur.execute("DELETE FROM peminjaman WHERE id = %s", (loan_id,))

    return Response(200, {"message": "Catatan peminjaman berhasil dihapus"})

def public_stats(request):
    return Response(200, Stats.public_summary())