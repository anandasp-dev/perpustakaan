import base64
import binascii
import os
import traceback

import config
from database.db import cursor

COVER_DIR = os.path.join(config.FRONTEND_DIR, "assets", "covers")
COVER_PREFIX = "assets/covers/"
MAX_COVER_BYTES = 800_000
MAX_AVATAR_BYTES = 800_000

# tipe gambar yang diizinkan: (ekstensi, tanda awal isi berkas)
_TYPES = {
    "image/jpeg": ("jpg", b"\xff\xd8\xff"),
    "image/png": ("png", b"\x89PNG\r\n\x1a\n"),
    "image/webp": ("webp", b"RIFF"),
}

_column_checked = False


class CoverError(Exception):
    """Gambar sampul tidak valid."""


class AvatarError(Exception):
    """Gambar foto profil tidak valid."""


def _ensure_cover_column():
    """Pastikan kolom cover di tabel buku cukup besar (MEDIUMTEXT) untuk menampung gambar Base64."""
    global _column_checked
    if _column_checked:
        return
    try:
        with cursor() as cur:
            cur.execute(
                "SELECT DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS "
                "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'buku' AND COLUMN_NAME = 'cover'"
            )
            row = cur.fetchone()
            if row and str(row.get("DATA_TYPE", "")).lower() not in ("mediumtext", "longtext"):
                cur.execute("ALTER TABLE buku MODIFY COLUMN cover MEDIUMTEXT NULL")
        _column_checked = True
    except Exception:
        traceback.print_exc()


def _validate_image_data_url(data_url, max_bytes, error_cls, label):
    """Validasi Data URL gambar (JPG/PNG/WEBP) dan kembalikan string Base64 bersih."""
    if not isinstance(data_url, str) or not data_url.startswith("data:") or ";base64," not in data_url:
        raise error_cls(f"Format {label} tidak valid")

    header, encoded = data_url.split(";base64,", 1)
    mime = header[5:].strip().lower()
    if mime not in _TYPES:
        raise error_cls(f"{label.capitalize()} harus berformat JPG, PNG, atau WEBP")

    clean_b64 = "".join(encoded.split())
    if not clean_b64:
        raise error_cls(f"Data {label} kosong")
    if len(clean_b64) > (max_bytes * 4 // 3) + 16:
        raise error_cls(f"Ukuran {label} terlalu besar (maksimal {max_bytes // 1000} KB)")

    try:
        raw = base64.b64decode(clean_b64, validate=True)
    except (binascii.Error, ValueError):
        raise error_cls(f"Data {label} rusak")

    if len(raw) > max_bytes:
        raise error_cls(f"Ukuran {label} terlalu besar (maksimal {max_bytes // 1000} KB)")

    _, magic = _TYPES[mime]
    if not raw.startswith(magic) or (mime == "image/webp" and (len(raw) < 12 or raw[8:12] != b"WEBP")):
        raise error_cls("Isi berkas bukan gambar yang valid")

    return f"data:{mime};base64,{clean_b64}"


def save_cover(book_id, data_url):
    """Validasi gambar sampul dan kembalikan Data URL Base64 untuk disimpan di database."""
    result = _validate_image_data_url(data_url, MAX_COVER_BYTES, CoverError, "gambar")
    _ensure_cover_column()
    return result


def delete_cover_file(path):
    """Hapus berkas sampul lama jika masih memakai file lokal; abaikan jika Data URL atau Read-Only."""
    if not isinstance(path, str) or not path or path.startswith("data:") or not path.startswith(COVER_PREFIX):
        return
    base_dir = os.path.abspath(COVER_DIR)
    target = os.path.abspath(os.path.join(base_dir, os.path.basename(path)))
    if not target.startswith(base_dir + os.sep):
        return
    try:
        os.remove(target)
    except OSError:
        pass


def save_avatar(user_id, data_url):
    """Validasi foto profil dan kembalikan Data URL Base64 untuk disimpan di database."""
    if not data_url:
        return None
    return _validate_image_data_url(data_url, MAX_AVATAR_BYTES, AvatarError, "foto profil")