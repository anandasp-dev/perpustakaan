/* Kerangka admin: sidebar, topbar, profil admin, footer tetap; isi ditukar lewat ?page= tanpa reload */
(function () {
  "use strict";

  const DEFAULT_PAGE = "home";
  const BRAND = "Keyto Perpustakaan";

  const PAGES = {
    home:        { file: "/Pages/home",        title: "Home",         scripts: ["/Js/kalender.js", "/Js/script.js", "/Js/admin-dashboard.js"] },
    anggota:     { file: "/Pages/anggota",     title: "Anggota",      scripts: ["/Js/anggota.js", "/Js/script.js"] },
    KAdmin:      { file: "/Pages/KAdmin",      title: "Administrasi", scripts: ["/Js/KAdmin.js", "/Js/script.js"] },
    bukustorage: { file: "/Pages/bukustorage", title: "Buku",         scripts: ["/Js/buku.js", "/Js/script.js"] },
    peminjaman:  { file: "/Pages/peminjaman",  title: "Peminjaman",   scripts: ["/Js/peminjaman.js", "/Js/script.js"] },
    pengunjung:  { file: "/Pages/pengunjung",  title: "Pengunjung",   scripts: ["/Js/pengunjung.js", "/Js/script.js"] },
    laporan:     { file: "/Pages/laporan",     title: "Laporan",      scripts: ["/Js/laporan.js", "/Js/script.js"] },
    pengaturan:  { file: "/Pages/pengaturan",  title: "Pengaturan",   scripts: ["/Js/pengaturan.js", "/Js/script.js"] }
  };

  const view = document.getElementById("pageView");
  const crumb = document.querySelector(".crumb");
  const sidebar = document.getElementById("adminSidebar");
  const sidebarToggle = document.getElementById("sidebarToggle");
  const sidebarClose = document.getElementById("sidebarClose");
  const sidebarBackdrop = document.getElementById("sidebarBackdrop");
  let currentLoad = 0;
  let currentProfile = null;

  const hasPage = (key) => Object.prototype.hasOwnProperty.call(PAGES, key);

  function closeSidebar() {
    if (sidebar) sidebar.classList.remove("open");
    if (sidebarBackdrop) sidebarBackdrop.classList.remove("show");
    if (sidebarToggle) sidebarToggle.setAttribute("aria-expanded", "false");
  }

  function toggleSidebar() {
    if (!sidebar) return;
    const willOpen = !sidebar.classList.contains("open");
    sidebar.classList.toggle("open", willOpen);
    if (sidebarBackdrop) sidebarBackdrop.classList.toggle("show", willOpen);
    if (sidebarToggle) sidebarToggle.setAttribute("aria-expanded", String(willOpen));
  }

  if (sidebarToggle) sidebarToggle.addEventListener("click", toggleSidebar);
  if (sidebarClose) sidebarClose.addEventListener("click", closeSidebar);
  if (sidebarBackdrop) sidebarBackdrop.addEventListener("click", closeSidebar);
  window.addEventListener("resize", function () {
    if (window.innerWidth > 960) closeSidebar();
  });

  function keyFromUrl() {
    const key = new URLSearchParams(window.location.search).get("page");
    return hasPage(key) ? key : DEFAULT_PAGE;
  }

  function toastShell(teks, galat) {
    let kotak = document.getElementById("admin-toast");
    if (!kotak) {
      kotak = document.createElement("div");
      kotak.id = "admin-toast";
      kotak.style.cssText = "position:fixed;right:24px;bottom:24px;z-index:9999;padding:12px 18px;" +
        "border-radius:12px;font-size:13px;font-weight:600;color:#fff;max-width:360px;" +
        "box-shadow:0 8px 24px rgba(15,23,42,.25);transition:opacity .25s;opacity:0;";
      document.body.appendChild(kotak);
    }
    kotak.style.background = galat ? "#dc2626" : "#16325c";
    kotak.textContent = teks;
    kotak.style.opacity = "1";
    clearTimeout(kotak._timer);
    kotak._timer = setTimeout(function () { kotak.style.opacity = "0"; }, 3500);
  }

  function getInitials(name) {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "AD";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function renderTopbarProfile(profile) {
    if (!profile) return;
    currentProfile = profile;
    const avatar = document.getElementById("topbarAvatar");
    const nameEl = document.getElementById("topbarName");
    const roleEl = document.getElementById("topbarRole");
    if (avatar) avatar.textContent = getInitials(profile.name);
    if (nameEl) nameEl.textContent = profile.name || "Admin";
    if (roleEl) roleEl.textContent = profile.role === "admin" ? "Admin" : "Anggota";
  }

  async function syncProfile() {
    try {
      const res = await fetch("/api/profile", { credentials: "same-origin" });
      if (res.status === 401) {
        window.location.href = "/index";
        return null;
      }
      const data = await res.json().catch(function () { return {}; });
      if (res.ok && data.profile) {
        renderTopbarProfile(data.profile);
        return data.profile;
      }
    } catch (e) {
      console.warn("Gagal memuat profil:", e);
    }
    return null;
  }

  // ---------------- Modal Profil Admin ----------------
  const profileBtn = document.getElementById("openAdminProfile");
  const profileModal = document.getElementById("adminProfileModal");
  const profileForm = document.getElementById("adminProfileForm");

  function toggleSandiModal(tampil) {
    ["sandiLama", "sandiBaru", "sandiKonfirmasi"].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.type = tampil ? "text" : "password";
    });
  }

  function openProfileModal() {
    if (!profileModal) return;
    const p = currentProfile;
    if (p) {
      const setVal = function (id, val) {
        const el = document.getElementById(id);
        if (el) el.value = val || "";
      };
      setVal("nama", p.name);
      setVal("npm", p.npm);
      setVal("email", p.email);
      setVal("telepon", p.phone);
      setVal("prodi", p.program_study || p.prodi || "");
    }

    ["sandiLama", "sandiBaru", "sandiKonfirmasi"].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.value = "";
    });

    const showPwCheck = document.getElementById("showPassword");
    if (showPwCheck) showPwCheck.checked = false;
    toggleSandiModal(false);

    profileModal.classList.add("show");
  }

  function closeProfileModal() {
    if (profileModal) profileModal.classList.remove("show");
  }

  if (profileBtn) {
    profileBtn.addEventListener("click", async function () {
      if (!currentProfile) await syncProfile();
      openProfileModal();
    });
    profileBtn.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        profileBtn.click();
      }
    });
  }

  if (profileModal) {
    profileModal.querySelectorAll("[data-close]").forEach(function (btn) {
      btn.addEventListener("click", closeProfileModal);
    });
    profileModal.addEventListener("click", function (e) {
      if (e.target === profileModal) closeProfileModal();
    });
  }

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      closeSidebar();
      if (profileModal && profileModal.classList.contains("show")) {
        closeProfileModal();
      }
    }
  });

  // Hanya angka di kolom NPM & Nomor Telepon
  const npmInput = document.getElementById("npm");
  if (npmInput) {
    npmInput.addEventListener("input", function (e) {
      e.target.value = e.target.value.replace(/\D/g, "").slice(0, 12);
    });
  }

  const teleponInput = document.getElementById("telepon");
  if (teleponInput) {
    teleponInput.addEventListener("input", function (e) {
      e.target.value = e.target.value.replace(/\D/g, "").slice(0, 13);
    });
  }

  // Checkbox tampilkan/sembunyikan kata sandi
  const showPasswordCheck = document.getElementById("showPassword");
  if (showPasswordCheck) {
    showPasswordCheck.addEventListener("change", function () {
      toggleSandiModal(showPasswordCheck.checked);
    });
  }

  if (profileForm) {
    profileForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      const nama = document.getElementById("nama").value.trim();
      const npm = document.getElementById("npm").value.trim();
      const email = document.getElementById("email").value.trim();
      const phone = document.getElementById("telepon").value.trim();
      const prodi = document.getElementById("prodi").value.trim();

      if (nama.length < 3) {
        toastShell("Nama lengkap minimal 3 karakter.", true);
        return;
      }
      if (!/^[0-9]{12}$/.test(npm)) {
        toastShell("NPM harus 12 digit angka.", true);
        return;
      }
      if (phone && !/^08[0-9]{8,11}$/.test(phone)) {
        toastShell("Nomor HP harus diawali 08 dan terdiri dari 10-13 digit angka.", true);
        return;
      }

      const curPw = document.getElementById("sandiLama").value;
      const newPw = document.getElementById("sandiBaru").value;
      const confPw = document.getElementById("sandiKonfirmasi").value;
      const inginUbahPw = Boolean(curPw || newPw || confPw);

      if (inginUbahPw) {
        if (!curPw) {
          toastShell("Masukkan kata sandi saat ini terlebih dahulu.", true);
          return;
        }
        if (newPw.length < 8) {
          toastShell("Kata sandi baru minimal 8 karakter.", true);
          return;
        }
        if (newPw !== confPw) {
          toastShell("Konfirmasi kata sandi baru tidak cocok.", true);
          return;
        }
      }

      const submitBtn = profileForm.querySelector('button[type="submit"]');
      submitBtn.disabled = true;

      try {
        // 1. Simpan perubahan data profil umum
        const resProf = await fetch("/api/profile", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: nama,
            npm: npm,
            email: email,
            phone: phone,
            program_study: prodi
          })
        });
        if (resProf.status === 401) {
          window.location.href = "/index";
          return;
        }
        const dataProf = await resProf.json().catch(function () { return {}; });
        if (!resProf.ok) {
          toastShell(dataProf.message || "Gagal memperbarui profil.", true);
          return;
        }
        if (dataProf.profile) {
          renderTopbarProfile(dataProf.profile);
        }

        // 2. Jika kolom password diisi, simpan perubahan kata sandi
        if (inginUbahPw) {
          const resPw = await fetch("/api/profile/password", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              current_password: curPw,
              new_password: newPw
            })
          });
          if (resPw.status === 401) {
            window.location.href = "/index";
            return;
          }
          const dataPw = await resPw.json().catch(function () { return {}; });
          if (!resPw.ok) {
            toastShell(dataPw.message || "Profil disimpan, tetapi kata sandi gagal diubah.", true);
            return;
          }
        }

        closeProfileModal();
        toastShell(inginUbahPw ? "Profil dan kata sandi berhasil diperbarui." : "Profil berhasil diperbarui.");
      } catch (err) {
        toastShell("Tidak bisa terhubung ke server.", true);
      } finally {
        submitBtn.disabled = false;
      }
    });
  }

  // ---------------- Navigasi Halaman SPA ----------------
  function showNotice(text) {
    const p = document.createElement("p");
    p.className = "meta";
    p.textContent = text;
    view.replaceChildren(p);
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      const script = document.createElement("script");
      script.src = src + "?v=" + Date.now();
      script.dataset.pageScript = "1";
      script.onload = resolve;
      script.onerror = reject;
      document.body.appendChild(script);
    });
  }

  async function loadPage(key) {
    const page = PAGES[key];
    const myLoad = ++currentLoad;

    document.querySelectorAll(".menu a[data-page]").forEach(function (a) {
      a.classList.toggle("active", a.dataset.page === key);
    });
    if (crumb) crumb.textContent = "Workspace / " + page.title;
    document.title = BRAND + " - " + page.title;
    document.querySelectorAll("script[data-page-script]").forEach(function (s) { s.remove(); });
    showNotice("Memuat...");

    try {
      const response = await fetch(page.file, {
        credentials: "same-origin"
      });
      if (myLoad !== currentLoad) return;
      if (response.redirected) { window.location.href = "/index"; return; }
      if (response.status === 404) return showNotice("Halaman ini belum tersedia.");
      if (response.status === 403) return showNotice("Anda tidak punya akses ke halaman ini.");
      if (!response.ok) return showNotice("Tidak bisa memuat halaman.");

      const html = await response.text();
      if (myLoad !== currentLoad) return;
      view.innerHTML = html;
      if (window.lucide) window.lucide.createIcons();
      window.scrollTo(0, 0);

      for (const src of page.scripts || []) {
        if (myLoad !== currentLoad) return;
        try {
          await loadScript(src);
        } catch (err) {
          console.warn("Script gagal dimuat:", src);
        }
      }
    } catch (error) {
      if (myLoad === currentLoad) showNotice("Tidak bisa terhubung ke server.");
    }
  }

  // Klik menu: ganti isi dan alamat tanpa reload
  document.addEventListener("click", function (e) {
    const link = e.target.closest("a[data-page]");
    if (!link || e.defaultPrevented || e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const key = link.dataset.page;
    if (!hasPage(key)) return;
    e.preventDefault();
    closeSidebar();
    if (key !== keyFromUrl()) {
      history.pushState({}, "", "?page=" + key);
      loadPage(key);
    }
  });

  window.addEventListener("popstate", function () {
    closeSidebar();
    loadPage(keyFromUrl());
  });

  const logout = document.getElementById("btnLogout");
  if (logout) {
    logout.addEventListener("click", async function (e) {
      e.preventDefault();
      closeSidebar();
      try {
        await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
      } catch (error) {}
      window.location.href = "/index";
    });
  }

  // Sinkronkan profil topbar dan muat halaman awal
  syncProfile();
  const first = keyFromUrl();
  if (new URLSearchParams(window.location.search).get("page") !== first) {
    history.replaceState({}, "", "?page=" + first);
  }
  loadPage(first);
})();

/* =========================================================
   RESPONSIVE TABLE ACCORDION (OTOMATIS SEMUA HALAMAN ADMIN)
   ========================================================= */
(function () {
  "use strict";

  const CHEVRON_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<polyline points="6 9 12 15 18 9"></polyline></svg>';

  function bersihkanTeks(el) {
    return String(el ? el.textContent : "").replace(/\s+/g, " ").trim();
  }

  function tentukanKolomUtama(headers, cells) {
    for (let i = 0; i < cells.length; i++) {
      if (cells[i].querySelector(".book-title, .admin-name")) return i;
    }
    if (
      cells.length >= 3 &&
      /^(kode|id|no|#)/i.test(headers[0] || "") &&
      !/^aksi$/i.test(headers[1] || "")
    ) {
      return 1;
    }
    return 0;
  }

  function prosesTabel(table) {
    if (!table || table.dataset.noAccordion === "1") return;

    const theadCells = Array.from(table.querySelectorAll("thead th"));
    if (!theadCells.length) return;

    const headers = theadCells.map(function (th, idx) {
      const label = bersihkanTeks(th);
      return label || (idx === theadCells.length - 1 ? "Aksi" : "Kolom " + (idx + 1));
    });

    const rows = Array.from(table.querySelectorAll("tbody tr"));
    rows.forEach(function (tr) {
      if (tr.dataset.accInit === "1") return;

      const cells = Array.from(tr.children).filter(function (el) {
        return el.tagName === "TD";
      });
      if (!cells.length) return;

      tr.dataset.accInit = "1";

      if (cells.length === 1 && cells[0].hasAttribute("colspan")) {
        tr.classList.add("is-empty-row");
        return;
      }

      const idxUtama = tentukanKolomUtama(headers, cells);

      cells.forEach(function (td, i) {
        if (!td.getAttribute("data-label")) {
          td.setAttribute("data-label", headers[i] || "");
        }
        if (i === idxUtama) {
          td.classList.add("is-primary");
        }
        if (!td.querySelector(":scope > .acc-val")) {
          const wrap = document.createElement("div");
          wrap.className = "acc-val";
          while (td.firstChild) {
            wrap.appendChild(td.firstChild);
          }
          td.appendChild(wrap);
        }
      });

      if (!tr.querySelector(":scope > .row-accordion-toggle")) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "row-accordion-toggle";
        btn.setAttribute("aria-expanded", "false");
        btn.setAttribute("aria-label", "Tampilkan detail baris");
        btn.innerHTML = CHEVRON_SVG;
        tr.insertBefore(btn, tr.firstChild);
      }
    });
  }

  function prosesSemuaTabel() {
    document.querySelectorAll("table").forEach(prosesTabel);
  }

  function toggleBaris(tr) {
    if (!tr || tr.classList.contains("is-empty-row")) return;
    const terbuka = tr.classList.toggle("is-expanded");
    const btn = tr.querySelector(":scope > .row-accordion-toggle");
    if (btn) {
      btn.setAttribute("aria-expanded", terbuka ? "true" : "false");
      btn.setAttribute("aria-label", terbuka ? "Sembunyikan detail baris" : "Tampilkan detail baris");
    }
  }

  document.addEventListener("click", function (e) {
    const tombolPanah = e.target.closest(".row-accordion-toggle");
    if (tombolPanah) {
      e.preventDefault();
      e.stopPropagation();
      toggleBaris(tombolPanah.closest("tr"));
      return;
    }

    if (window.innerWidth > 768) return;
    const selUtama = e.target.closest("td.is-primary");
    if (!selUtama) return;
    if (e.target.closest("button, a, input, select, label")) return;

    toggleBaris(selUtama.closest("tr"));
  });

  const observer = new MutationObserver(function (mutations) {
    for (let i = 0; i < mutations.length; i++) {
      if (mutations[i].addedNodes.length > 0) {
        prosesSemuaTabel();
        break;
      }
    }
  });

  function mulai() {
    prosesSemuaTabel();
    observer.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mulai);
  } else {
    mulai();
  }
})();

/* =========================================================
   CUSTOM DROPDOWN (TOOLBAR, FILTER & MODAL ADMIN)
   ========================================================= */
(function () {
  "use strict";

  const CHEVRON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<polyline points="6 9 12 15 18 9"></polyline></svg>';

  function tutupSemua(kecuali) {
    document.querySelectorAll(".c-select.open").forEach(function (el) {
      if (el !== kecuali) {
        el.classList.remove("open");
        const btn = el.querySelector(".c-select-btn");
        if (btn) btn.setAttribute("aria-expanded", "false");
      }
    });
  }

  function posisikanMenu(btn, menu) {
    const rect = btn.getBoundingClientRect();
    const ruangBawah = window.innerHeight - rect.bottom - 12;
    const ruangAtas = rect.top - 12;

    menu.style.left = rect.left + "px";
    menu.style.width = rect.width + "px";

    if (ruangBawah >= 180 || ruangBawah >= ruangAtas) {
      menu.style.top = rect.bottom + 6 + "px";
      menu.style.bottom = "auto";
      menu.style.maxHeight = Math.min(250, Math.max(120, ruangBawah)) + "px";
    } else {
      menu.style.bottom = window.innerHeight - rect.top + 6 + "px";
      menu.style.top = "auto";
      menu.style.maxHeight = Math.min(250, Math.max(120, ruangAtas)) + "px";
    }
  }

  function sinkronDropdown(select, wrap) {
    const btn = wrap.querySelector(".c-select-btn");
    const btnText = wrap.querySelector(".c-select-label");
    const menu = wrap.querySelector(".c-select-menu");
    const terpilih = select.options[select.selectedIndex];

    btn.disabled = !!select.disabled;
    btnText.textContent = terpilih ? terpilih.textContent : "";
    btnText.classList.toggle("is-placeholder", !terpilih || terpilih.value === "");

    menu.innerHTML = "";
    Array.from(select.options).forEach(function (opt, idx) {
      if (opt.hidden) return;
      const item = document.createElement("button");
      item.type = "button";
      item.className = "c-select-opt" + (idx === select.selectedIndex ? " is-selected" : "");
      item.textContent = opt.textContent;
      item.disabled = !!opt.disabled;
      item.addEventListener("click", function (e) {
        e.stopPropagation();
        if (opt.disabled) return;
        if (select.selectedIndex !== idx) {
          select.selectedIndex = idx;
          select.dispatchEvent(new Event("change", { bubbles: true }));
        }
        sinkronDropdown(select, wrap);
        tutupSemua();
      });
      menu.appendChild(item);
    });
  }

  function kaitkanPropertiSelect(select, wrap) {
    const proto = HTMLSelectElement.prototype;
    ["value", "selectedIndex", "disabled"].forEach(function (prop) {
      const desc = Object.getOwnPropertyDescriptor(proto, prop);
      if (!desc || !desc.get || !desc.set) return;
      Object.defineProperty(select, prop, {
        configurable: true,
        get: function () { return desc.get.call(this); },
        set: function (val) {
          desc.set.call(this, val);
          sinkronDropdown(select, wrap);
        }
      });
    });
  }

  function tingkatkanSelect(select) {
    if (!select || select.dataset.cSelectInit === "1" || select.multiple) return;
    select.dataset.cSelectInit = "1";

    const wrap = document.createElement("div");
    wrap.className = "c-select";

    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(select);
    select.classList.add("c-select-native");

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "c-select-btn";
    btn.setAttribute("aria-haspopup", "listbox");
    btn.setAttribute("aria-expanded", "false");
    btn.innerHTML = '<span class="c-select-label"></span>' + CHEVRON;

    const menu = document.createElement("div");
    menu.className = "c-select-menu";
    menu.setAttribute("role", "listbox");

    wrap.appendChild(btn);
    wrap.appendChild(menu);

    kaitkanPropertiSelect(select, wrap);

    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      if (btn.disabled) return;
      const akanBuka = !wrap.classList.contains("open");
      tutupSemua(wrap);
      if (akanBuka) {
        sinkronDropdown(select, wrap);
        posisikanMenu(btn, menu);
        wrap.classList.add("open");
        btn.setAttribute("aria-expanded", "true");
        const aktif = menu.querySelector(".is-selected");
        if (aktif) aktif.scrollIntoView({ block: "nearest" });
      } else {
        wrap.classList.remove("open");
        btn.setAttribute("aria-expanded", "false");
      }
    });

    select.addEventListener("change", function () {
      sinkronDropdown(select, wrap);
    });

    if (select.form) {
      select.form.addEventListener("reset", function () {
        setTimeout(function () { sinkronDropdown(select, wrap); }, 0);
      });
    }

    const optObserver = new MutationObserver(function () {
      sinkronDropdown(select, wrap);
    });
    optObserver.observe(select, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["disabled", "selected"]
    });

    sinkronDropdown(select, wrap);
  }

  function prosesSemuaSelect() {
    document.querySelectorAll("select").forEach(tingkatkanSelect);
  }

  document.addEventListener("click", function () { tutupSemua(); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") tutupSemua();
  });
  window.addEventListener("resize", function () { tutupSemua(); });
  window.addEventListener("scroll", function (e) {
    if (e.target && e.target.closest && e.target.closest(".c-select-menu")) return;
    tutupSemua();
  }, true);

  const observer = new MutationObserver(function (mutations) {
    for (let i = 0; i < mutations.length; i++) {
      if (mutations[i].addedNodes.length > 0) {
        prosesSemuaSelect();
        break;
      }
    }
  });

  function mulai() {
    prosesSemuaSelect();
    observer.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mulai);
  } else {
    mulai();
  }
})();

/* =========================================================
   CUSTOM DATE PICKER (OTOMATIS SEMUA HALAMAN ADMIN)
   ========================================================= */
(function () {
  "use strict";

  const BULAN = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"
  ];
  const BULAN_PENDEK = [
    "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
    "Jul", "Agu", "Sep", "Okt", "Nov", "Des"
  ];
  const HARI = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

  const CAL_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>' +
    '<line x1="16" y1="2" x2="16" y2="6"></line>' +
    '<line x1="8" y1="2" x2="8" y2="6"></line>' +
    '<line x1="3" y1="10" x2="21" y2="10"></line></svg>';

  const PREV_ICON =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
    '<polyline points="15 18 9 12 15 6"></polyline></svg>';

  const NEXT_ICON =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
    '<polyline points="9 18 15 12 9 6"></polyline></svg>';

  const valDesc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");

  function getNativeVal(input) {
    return valDesc && valDesc.get ? valDesc.get.call(input) : input.value;
  }

  function setNativeVal(input, v) {
    if (valDesc && valDesc.set) valDesc.set.call(input, v);
    else input.value = v;
  }

  function parseISO(str) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || ""));
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }

  function toISO(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + d;
  }

  function formatTampil(str) {
    const d = parseISO(str);
    if (!d) return "Pilih tanggal";
    return d.getDate() + " " + BULAN_PENDEK[d.getMonth()] + " " + d.getFullYear();
  }

  function tutupSemuaDate(kecuali) {
    document.querySelectorAll(".c-date.open").forEach(function (el) {
      if (el !== kecuali) {
        el.classList.remove("open");
        const btn = el.querySelector(".c-date-btn");
        if (btn) btn.setAttribute("aria-expanded", "false");
      }
    });
  }

  function posisikanKalender(btn, pop) {
    const rect = btn.getBoundingClientRect();
    const popW = Math.min(304, window.innerWidth - 24);
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - popW - 12));
    const ruangBawah = window.innerHeight - rect.bottom - 12;
    const ruangAtas = rect.top - 12;

    pop.style.left = left + "px";
    if (ruangBawah >= 295 || ruangBawah >= ruangAtas) {
      pop.style.top = rect.bottom + 6 + "px";
      pop.style.bottom = "auto";
    } else {
      pop.style.bottom = window.innerHeight - rect.top + 6 + "px";
      pop.style.top = "auto";
    }
  }

  function tingkatkanDateInput(input) {
    if (!input || input.type !== "date" || input.dataset.cDateInit === "1") return;
    input.dataset.cDateInit = "1";

    const wrap = document.createElement("div");
    wrap.className = "c-date";

    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    input.classList.add("c-date-native");

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "c-date-btn";
    btn.setAttribute("aria-haspopup", "dialog");
    btn.setAttribute("aria-expanded", "false");
    btn.innerHTML = '<span class="c-date-label"></span>' + CAL_ICON;

    const pop = document.createElement("div");
    pop.className = "c-date-pop";
    pop.setAttribute("role", "dialog");

    wrap.appendChild(btn);
    wrap.appendChild(pop);

    let viewDate = parseISO(getNativeVal(input)) || new Date();
    viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth(), 1);

    function sinkronLabel() {
      const val = getNativeVal(input);
      const lbl = btn.querySelector(".c-date-label");
      btn.disabled = !!input.disabled;
      lbl.textContent = formatTampil(val);
      lbl.classList.toggle("is-placeholder", !parseISO(val));
    }

    function pilihTanggal(isoStr) {
      setNativeVal(input, isoStr);
      sinkronLabel();
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      tutupSemuaDate();
    }

    function renderKalender() {
      const terpilihISO = getNativeVal(input);
      const hariIniISO = toISO(new Date());
      const minISO = input.min || "";
      const maxISO = input.max || "";

      const tahun = viewDate.getFullYear();
      const bulan = viewDate.getMonth();
      const hariPertama = new Date(tahun, bulan, 1).getDay();
      const jumlahHari = new Date(tahun, bulan + 1, 0).getDate();
      const jumlahHariLalu = new Date(tahun, bulan, 0).getDate();

      pop.innerHTML = "";

      const head = document.createElement("div");
      head.className = "c-date-head";

      const title = document.createElement("div");
      title.className = "c-date-month";
      title.textContent = BULAN[bulan] + " " + tahun;

      const nav = document.createElement("div");
      nav.className = "c-date-nav";

      const prevBtn = document.createElement("button");
      prevBtn.type = "button";
      prevBtn.setAttribute("aria-label", "Bulan sebelumnya");
      prevBtn.innerHTML = PREV_ICON;
      prevBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        viewDate = new Date(tahun, bulan - 1, 1);
        renderKalender();
      });

      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.setAttribute("aria-label", "Bulan berikutnya");
      nextBtn.innerHTML = NEXT_ICON;
      nextBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        viewDate = new Date(tahun, bulan + 1, 1);
        renderKalender();
      });

      nav.appendChild(prevBtn);
      nav.appendChild(nextBtn);
      head.appendChild(title);
      head.appendChild(nav);
      pop.appendChild(head);

      const wk = document.createElement("div");
      wk.className = "c-date-weekdays";
      HARI.forEach(function (h) {
        const s = document.createElement("span");
        s.textContent = h;
        wk.appendChild(s);
      });
      pop.appendChild(wk);

      const grid = document.createElement("div");
      grid.className = "c-date-days";

      const totalSel = Math.ceil((hariPertama + jumlahHari) / 7) * 7;
      for (let i = 0; i < totalSel; i++) {
        let dObj;
        let luar = false;
        if (i < hariPertama) {
          dObj = new Date(tahun, bulan - 1, jumlahHariLalu - hariPertama + i + 1);
          luar = true;
        } else if (i >= hariPertama + jumlahHari) {
          dObj = new Date(tahun, bulan + 1, i - (hariPertama + jumlahHari) + 1);
          luar = true;
        } else {
          dObj = new Date(tahun, bulan, i - hariPertama + 1);
        }

        const iso = toISO(dObj);
        const dayBtn = document.createElement("button");
        dayBtn.type = "button";
        dayBtn.className = "c-date-day";
        if (luar) dayBtn.classList.add("is-outside");
        if (iso === hariIniISO) dayBtn.classList.add("is-today");
        if (iso === terpilihISO) dayBtn.classList.add("is-selected");
        if ((minISO && iso < minISO) || (maxISO && iso > maxISO)) {
          dayBtn.disabled = true;
        }
        dayBtn.textContent = String(dObj.getDate());
        dayBtn.addEventListener("click", function (e) {
          e.stopPropagation();
          if (!dayBtn.disabled) pilihTanggal(iso);
        });
        grid.appendChild(dayBtn);
      }
      pop.appendChild(grid);

      const foot = document.createElement("div");
      foot.className = "c-date-foot";

      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "is-clear";
      clearBtn.textContent = "Hapus";
      clearBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        pilihTanggal("");
      });

      const todayBtn = document.createElement("button");
      todayBtn.type = "button";
      todayBtn.textContent = "Hari ini";
      todayBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        const now = new Date();
        viewDate = new Date(now.getFullYear(), now.getMonth(), 1);
        pilihTanggal(toISO(now));
      });

      foot.appendChild(clearBtn);
      foot.appendChild(todayBtn);
      pop.appendChild(foot);
    }

    if (valDesc && valDesc.get && valDesc.set) {
      Object.defineProperty(input, "value", {
        configurable: true,
        get: function () { return valDesc.get.call(this); },
        set: function (v) {
          valDesc.set.call(this, v);
          sinkronLabel();
        }
      });
    }

    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      if (btn.disabled) return;
      const akanBuka = !wrap.classList.contains("open");
      document.querySelectorAll(".c-select.open").forEach(function (el) {
        el.classList.remove("open");
      });
      tutupSemuaDate(wrap);
      if (akanBuka) {
        const cur = parseISO(getNativeVal(input)) || new Date();
        viewDate = new Date(cur.getFullYear(), cur.getMonth(), 1);
        renderKalender();
        posisikanKalender(btn, pop);
        wrap.classList.add("open");
        btn.setAttribute("aria-expanded", "true");
      } else {
        wrap.classList.remove("open");
        btn.setAttribute("aria-expanded", "false");
      }
    });

    pop.addEventListener("click", function (e) { e.stopPropagation(); });
    input.addEventListener("change", sinkronLabel);
    input.addEventListener("input", sinkronLabel);

    sinkronLabel();
  }

  function prosesSemuaDate() {
    document.querySelectorAll('input[type="date"]').forEach(tingkatkanDateInput);
  }

  document.addEventListener("click", function () { tutupSemuaDate(); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") tutupSemuaDate();
  });
  window.addEventListener("resize", function () { tutupSemuaDate(); });
  window.addEventListener("scroll", function (e) {
    if (e.target && e.target.closest && e.target.closest(".c-date-pop")) return;
    tutupSemuaDate();
  }, true);

  const observer = new MutationObserver(function (mutations) {
    for (let i = 0; i < mutations.length; i++) {
      if (mutations[i].addedNodes.length > 0) {
        prosesSemuaDate();
        break;
      }
    }
  });

  function mulai() {
    prosesSemuaDate();
    observer.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mulai);
  } else {
    mulai();
  }
})();