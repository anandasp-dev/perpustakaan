import threading
import time


class RateLimiter:
    def __init__(self):
        self._lock = threading.Lock()
        self._buckets = {}
        self._last_cleanup = time.monotonic()

    def _prune(self, now):
        if now - self._last_cleanup < 60:
            return
        self._last_cleanup = now
        empty_buckets = []
        for bucket, entries in self._buckets.items():
            dead_keys = [k for k, (expires_at, _) in entries.items() if expires_at <= now]
            for k in dead_keys:
                del entries[k]
            if not entries:
                empty_buckets.append(bucket)
        for bucket in empty_buckets:
            del self._buckets[bucket]

    def check(self, bucket, key, limit, window):
        """Cek apakah kuota masih tersedia tanpa menambah hitungan. Return (allowed, retry_after)."""
        now = time.monotonic()
        with self._lock:
            self._prune(now)
            entries = self._buckets.get(bucket)
            if not entries or key not in entries:
                return True, 0
            expires_at, count = entries[key]
            if expires_at <= now:
                del entries[key]
                return True, 0
            if count >= limit:
                return False, max(1, int(expires_at - now) + 1)
            return True, 0

    def hit(self, bucket, key, limit, window):
        """Catat 1 percobaan dan cek batas kuota. Return (allowed, retry_after)."""
        now = time.monotonic()
        with self._lock:
            self._prune(now)
            entries = self._buckets.setdefault(bucket, {})
            expires_at, count = entries.get(key, (0, 0))
            if expires_at <= now:
                entries[key] = (now + window, 1)
                return 1 <= limit, 0
            new_count = count + 1
            entries[key] = (expires_at, new_count)
            if new_count > limit:
                return False, max(1, int(expires_at - now) + 1)
            return True, 0

    def reset(self, bucket, key):
        """Hapus catatan percobaan (dipakai saat login berhasil)."""
        with self._lock:
            entries = self._buckets.get(bucket)
            if entries and key in entries:
                del entries[key]


_limiter = RateLimiter()


def client_ip(request):
    """Ambil IP klien dari objek request tanpa rawan pemalsuan header."""
    ip = getattr(request, "ip", None) or getattr(request, "remote_addr", None)
    if not ip:
        addr = getattr(request, "client_address", None)
        if isinstance(addr, (tuple, list)) and addr:
            ip = addr[0]

    if not ip or ip in ("127.0.0.1", "::1"):
        headers = getattr(request, "headers", None) or {}
        forwarded = ""
        if hasattr(headers, "get"):
            forwarded = headers.get("X-Forwarded-For") or headers.get("x-forwarded-for") or ""
        if forwarded:
            first_ip = forwarded.split(",")[0].strip()
            if first_ip:
                return first_ip

    return str(ip or "unknown")


def check(bucket, key, limit, window):
    return _limiter.check(bucket, key, limit, window)


def hit(bucket, key, limit, window):
    return _limiter.hit(bucket, key, limit, window)


def reset(bucket, key):
    _limiter.reset(bucket, key)