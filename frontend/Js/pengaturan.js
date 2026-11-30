// PENGATURAN — halaman admin, tersambung ke database lewat /api/profile
if (window.lucide) lucide.createIcons();

(function () {
  "use strict";

  const BULAN_PENUH = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"
  ];

  function dua(n) { return String(n).padStart(2, "0"); }
  function isi(id, teks) {
    const el = document.getElementById(id);
    if (el) el.textContent = teks;
  }

  function getInitials(name) {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "AD";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function safeAvatarUrl(url) {
    const raw = String(url || "").trim();
    if (!raw) return "";
    if (/^data:image\/(png|jpe?g|webp);base64,[a-z0-9+/=]+$/i.test(raw)) return raw;
    if (/^https?:\/\//i.test(raw)) return raw;
    if (raw.charAt(0) === "/" && !raw.startsWith("//")) return raw;
    return "";
  }

  function renderAvatarPengaturan(p) {
    const avEl = document.getElementById("dispAvatar");
    if (!avEl) return;

    const src = safeAvatarUrl(p && p.avatar);
    const inisial = getInitials(p && p.name);

    if (src) {
      avEl.innerHTML = "";
      const img = document.createElement("img");
      img.src = src;
      img.alt = "Foto Profil Admin";
      avEl.appendChild(img);
    } else {
      avEl.textContent = inisial;
    }
  }

  function formatWaktuDb(teks) {
    if (!teks) return "-";
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(String(teks));
    if (!m) return String(teks);
    const tgl = Number(m[3]) + " " + BULAN_PENUH[Number(m[2]) - 1] + " " + m[1];
    return m[4] && m[5] ? tgl + ", " + dua(m[4]) + ":" + dua(m[5]) + " WIB" : tgl;
  }

  function renderProfil(p) {
    if (!p) return;
    renderAvatarPengaturan(p);
    isi("dispName", p.name || "-");
    isi("dispNpm", p.npm || "-");
    isi("dispEmail", p.email || "-");
    isi("dispPhone", p.phone || "-");
    isi("dispRole", p.role === "admin" ? "Admin" : "Anggota");
    isi("dispProdi", p.program_study || p.prodi || "-");

    const aktif = String(p.status || "active").toLowerCase() === "active";
    isi("dispStatus", aktif ? "Aktif" : "Ditangguhkan");
    const dot = document.getElementById("dispStatusDot");
    if (dot) dot.style.background = aktif ? "" : "#dc2626";

    isi("dispLastLogin", formatWaktuDb(p.last_login || p.created_at));
  }

  async function muatProfil() {
    try {
      const respons = await fetch("/api/profile", { credentials: "same-origin" });
      if (respons.status === 401) {
        window.location.href = "/index";
        return;
      }
      const data = await respons.json().catch(function () { return {}; });
      if (respons.ok && data.profile) {
        renderProfil(data.profile);
      }
    } catch (galat) {
      console.warn("Gagal memuat data profil:", galat);
    }
  }

  const btnEdit = document.getElementById("editProfile");
  if (btnEdit) {
    btnEdit.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (typeof window.openAdminProfileModal === "function") {
        window.openAdminProfileModal();
        return;
      }
      const modal = document.getElementById("adminProfileModal");
      if (modal) {
        modal.classList.add("show");
        modal.style.display = "flex";
      }
    });
  }

  if (window._pengaturanProfileListener) {
    window.removeEventListener("admin:profile-updated", window._pengaturanProfileListener);
  }
  window._pengaturanProfileListener = function (e) {
    if (e && e.detail) renderProfil(e.detail);
    else muatProfil();
  };
  window.addEventListener("admin:profile-updated", window._pengaturanProfileListener);

  muatProfil();
})();