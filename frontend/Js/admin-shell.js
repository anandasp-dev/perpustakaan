/* Kerangka admin: sidebar, topbar, profil admin, footer tetap; isi ditukar lewat ?page= tanpa reload */
(function () {
  "use strict";

  const DEFAULT_PAGE = "home";
  const BRAND = "Keyto Perpustakaan";
  const ALLOWED_AVATAR_TYPES = ["image/jpeg", "image/png", "image/webp"];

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
  let pendingAvatarDataUrl = undefined; // undefined = tetap, null = hapus, string = foto baru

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

  function toastShell(teks, galat) {
    let kotak = document.getElementById("admin-toast");
    if (!kotak) {
      kotak = document.createElement("div");
      kotak.id = "admin-toast";
      kotak.style.cssText = "position:fixed;right:24px;bottom:24px;z-index:10100;padding:12px 18px;" +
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

  function safeAvatarUrl(url) {
    const raw = String(url || "").trim();
    if (!raw) return "";
    if (/^data:image\/(png|jpe?g|webp);base64,[a-z0-9+/=]+$/i.test(raw)) return raw;
    if (/^https?:\/\//i.test(raw)) return raw;
    if (raw.charAt(0) === "/" && !raw.startsWith("//")) return raw;
    return "";
  }

  function renderAvatarContainer(el, avatarUrl, initials) {
    if (!el) return;
    const src = safeAvatarUrl(avatarUrl);
    if (src) {
      el.innerHTML = "";
      const img = document.createElement("img");
      img.src = src;
      img.alt = "Foto Profil";
      el.appendChild(img);
    } else {
      el.textContent = initials;
    }
  }

  function compressSquareImage(file, size) {
    return new Promise(function (resolve, reject) {
      if (!ALLOWED_AVATAR_TYPES.includes(file.type)) {
        reject(new Error("Format gambar harus JPG, PNG, atau WEBP."));
        return;
      }
      const reader = new FileReader();
      reader.onerror = function () { reject(new Error("Gagal membaca file gambar.")); };
      reader.onload = function () {
        const img = new Image();
        img.onerror = function () { reject(new Error("File bukan gambar yang valid.")); };
        img.onload = function () {
          const canvas = document.createElement("canvas");
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext("2d");

          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;

          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
          const outMime = file.type === "image/png" ? "image/png" : "image/jpeg";
          resolve(canvas.toDataURL(outMime, 0.85));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function renderTopbarProfile(profile) {
    if (!profile) return;
    currentProfile = profile;
    const initials = getInitials(profile.name);
    const avatarUrl = profile.avatar || "";

    const avatar = document.getElementById("topbarAvatar");
    const nameEl = document.getElementById("topbarName");
    const roleEl = document.getElementById("topbarRole");
    renderAvatarContainer(avatar, avatarUrl, initials);
    if (nameEl) nameEl.textContent = profile.name || "Admin";
    if (roleEl) roleEl.textContent = profile.role === "admin" ? "Admin" : "Anggota";

    renderAvatarContainer(document.querySelector(".admin-profile-av"), avatarUrl, initials);
    renderAvatarContainer(document.getElementById("adminAvatarPreview"), avatarUrl, initials);
    const removeBtn = document.getElementById("adminAvatarRemoveBtn");
    if (removeBtn) removeBtn.hidden = !safeAvatarUrl(avatarUrl);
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

  // ---------------- Modal Portal (Pastikan Modal Selalu di Atas Topbar & Tengah Layar) ----------------
  function isModalShown(el) {
    if (!el) return false;
    if (el.classList.contains("show") || el.classList.contains("open") || el.classList.contains("active")) {
      return true;
    }
    const inlineDisp = el.style && el.style.display;
    return Boolean(inlineDisp && inlineDisp !== "none");
  }

  function tutupModalOverlay(overlay) {
    if (!overlay) return;
    overlay.classList.remove("show", "open", "active");
    if (overlay.style && overlay.style.display && overlay.style.display !== "none") {
      overlay.style.display = "none";
    }
  }

  function sinkronModalOverlay(overlay) {
    if (!overlay) return;
    if (isModalShown(overlay)) {
      if (overlay.parentNode !== document.body) {
        if (view && view.contains(overlay)) {
          overlay.dataset.fromPageView = "1";
        }
        document.body.appendChild(overlay);
      }
      if (overlay.style.display === "block") {
        overlay.style.display = "flex";
      }
    }
  }

  document.addEventListener("click", function (e) {
    const overlay = e.target.closest(".modal-overlay");
    if (!overlay) return;
    if (e.target === overlay) {
      tutupModalOverlay(overlay);
      return;
    }
    const closeTrigger = e.target.closest("[data-close], .modal-close, .close-modal");
    const btn = e.target.closest("button");
    const isBatalBtn = btn && btn.type === "button" && /^batal$/i.test(btn.textContent.trim());
    if (closeTrigger || isBatalBtn) {
      setTimeout(function () {
        if (isModalShown(overlay)) tutupModalOverlay(overlay);
      }, 0);
    }
  });

  const modalObserver = new MutationObserver(function (mutations) {
    for (let i = 0; i < mutations.length; i++) {
      const m = mutations[i];
      if (m.type === "attributes" && m.target && m.target.classList && m.target.classList.contains("modal-overlay")) {
        sinkronModalOverlay(m.target);
      } else if (m.type === "childList" && m.addedNodes.length > 0) {
        document.querySelectorAll(".modal-overlay").forEach(sinkronModalOverlay);
      }
    }
  });

  modalObserver.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["class", "style"]
  });

  // ---------------- Modal Edit Profil Admin & Avatar Uploader ----------------
  async function openAdminProfileModal() {
    const modal = document.getElementById("adminProfileModal");
    if (!modal) return;

    const p = currentProfile || (await syncProfile()) || {};
    pendingAvatarDataUrl = undefined;

    const namaEl = document.getElementById("nama");
    const npmEl = document.getElementById("npm");
    const emailEl = document.getElementById("email");
    const teleponEl = document.getElementById("telepon");
    const prodiEl = document.getElementById("prodi");
    const sandiLamaEl = document.getElementById("sandiLama");
    const sandiBaruEl = document.getElementById("sandiBaru");
    const sandiKonfEl = document.getElementById("sandiKonfirmasi");
    const showPwEl = document.getElementById("showPassword");

    if (namaEl) namaEl.value = p.name || "";
    if (npmEl) {
      npmEl.value = p.npm || "";
      npmEl.readOnly = Boolean(p.npm);
    }
    if (emailEl) emailEl.value = p.email || "";
    if (teleponEl) teleponEl.value = p.phone || "";
    if (prodiEl) prodiEl.value = p.program_study || p.prodi || "";

    if (sandiLamaEl) { sandiLamaEl.value = ""; sandiLamaEl.type = "password"; }
    if (sandiBaruEl) { sandiBaruEl.value = ""; sandiBaruEl.type = "password"; }
    if (sandiKonfEl) { sandiKonfEl.value = ""; sandiKonfEl.type = "password"; }
    if (showPwEl) showPwEl.checked = false;

    const initials = getInitials(p.name);
    const avatarUrl = p.avatar || "";
    renderAvatarContainer(document.getElementById("adminAvatarPreview"), avatarUrl, initials);
    const removeBtn = document.getElementById("adminAvatarRemoveBtn");
    if (removeBtn) removeBtn.hidden = !safeAvatarUrl(avatarUrl);

    modal.classList.add("show");
    modal.style.display = "flex";
  }

  window.openAdminProfileModal = openAdminProfileModal;

  function initAdminProfileModalControls() {
    const input = document.getElementById("adminAvatarInput");
    const removeBtn = document.getElementById("adminAvatarRemoveBtn");
    const preview = document.getElementById("adminAvatarPreview");
    const form = document.getElementById("adminProfileForm");
    const teleponEl = document.getElementById("telepon");
    const showPwEl = document.getElementById("showPassword");

    if (teleponEl) {
      teleponEl.addEventListener("input", function () {
        teleponEl.value = teleponEl.value.replace(/\D/g, "");
      });
    }

    if (showPwEl) {
      showPwEl.addEventListener("change", function () {
        const tipe = showPwEl.checked ? "text" : "password";
        ["sandiLama", "sandiBaru", "sandiKonfirmasi"].forEach(function (id) {
          const el = document.getElementById(id);
          if (el) el.type = tipe;
        });
      });
    }

    if (input) {
      input.addEventListener("change", async function () {
        const file = input.files && input.files[0];
        if (!file) return;
        try {
          const dataUrl = await compressSquareImage(file, 360);
          pendingAvatarDataUrl = dataUrl;
          const namaVal = (document.getElementById("nama") || {}).value;
          renderAvatarContainer(preview, dataUrl, getInitials(namaVal));
          if (removeBtn) removeBtn.hidden = false;
        } catch (err) {
          toastShell(err.message || "Gagal memproses foto profil.", true);
        } finally {
          input.value = "";
        }
      });
    }

    if (removeBtn) {
      removeBtn.addEventListener("click", function () {
        pendingAvatarDataUrl = null;
        const namaVal = (document.getElementById("nama") || {}).value || (currentProfile && currentProfile.name) || "Admin";
        renderAvatarContainer(preview, "", getInitials(namaVal));
        removeBtn.hidden = true;
      });
    }

    if (form) {
      form.addEventListener("submit", async function (e) {
        e.preventDefault();

        const namaVal = (document.getElementById("nama") || {}).value.trim();
        const emailVal = (document.getElementById("email") || {}).value.trim();
        const teleponVal = (document.getElementById("telepon") || {}).value.trim();
        const prodiVal = (document.getElementById("prodi") || {}).value.trim();

        const sandiLama = (document.getElementById("sandiLama") || {}).value || "";
        const sandiBaru = (document.getElementById("sandiBaru") || {}).value || "";
        const sandiKonf = (document.getElementById("sandiKonfirmasi") || {}).value || "";

        if (namaVal.length < 3) {
          toastShell("Nama lengkap minimal 3 karakter.", true);
          return;
        }
        if (teleponVal && !/^08[0-9]{8,11}$/.test(teleponVal)) {
          toastShell("Nomor telepon harus diawali 08 dan terdiri dari 10-13 digit.", true);
          return;
        }

        const inginUbahSandi = Boolean(sandiLama || sandiBaru || sandiKonf);
        if (inginUbahSandi) {
          if (!sandiLama || !sandiBaru || !sandiKonf) {
            toastShell("Lengkapi ketiga kolom kata sandi untuk mengganti password.", true);
            return;
          }
          if (sandiBaru.length < 8) {
            toastShell("Kata sandi baru minimal 8 karakter.", true);
            return;
          }
          if (sandiBaru !== sandiKonf) {
            toastShell("Konfirmasi kata sandi baru tidak cocok.", true);
            return;
          }
        }

        const payload = {
          name: namaVal,
          email: emailVal,
          phone: teleponVal,
          program_study: prodiVal
        };
        if (pendingAvatarDataUrl === null) {
          payload.remove_avatar = true;
        } else if (typeof pendingAvatarDataUrl === "string") {
          payload.avatar = pendingAvatarDataUrl;
        }

        const submitBtn = form.querySelector("button[type='submit']");
        if (submitBtn) submitBtn.disabled = true;

        try {
          const res = await fetch("/api/profile", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
          });
          if (res.status === 401) {
            window.location.href = "/index";
            return;
          }
          const body = await res.json().catch(function () { return {}; });
          if (!res.ok) {
            toastShell(body.message || "Gagal memperbarui profil.", true);
            return;
          }

          if (inginUbahSandi) {
            const pwRes = await fetch("/api/profile/password", {
              method: "POST",
              credentials: "same-origin",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                current_password: sandiLama,
                new_password: sandiBaru
              })
            });
            const pwBody = await pwRes.json().catch(function () { return {}; });
            if (!pwRes.ok) {
              if (body.profile) {
                renderTopbarProfile(body.profile);
                window.dispatchEvent(new CustomEvent("admin:profile-updated", { detail: body.profile }));
              }
              toastShell(pwBody.message || "Profil tersimpan, tetapi gagal mengubah kata sandi.", true);
              return;
            }
          }

          pendingAvatarDataUrl = undefined;
          if (body.profile) {
            renderTopbarProfile(body.profile);
            renderProfilePop();
            window.dispatchEvent(new CustomEvent("admin:profile-updated", { detail: body.profile }));
          }
          tutupModalOverlay(document.getElementById("adminProfileModal"));
          toastShell(inginUbahSandi ? "Profil dan kata sandi berhasil diperbarui." : "Profil berhasil diperbarui.");
        } catch (err) {
          toastShell("Tidak dapat terhubung ke server.", true);
        } finally {
          if (submitBtn) submitBtn.disabled = false;
        }
      });
    }
  }

  // ---------------- Popover Profil Admin (Topbar Kanan Atas) ----------------
  const profileBtn = document.getElementById("openAdminProfile") || document.querySelector(".topbar .user");

  function escHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function pastikanProfilePop() {
    let pop = document.getElementById("adminProfilePop");
    if (!pop) {
      pop = document.createElement("div");
      pop.id = "adminProfilePop";
      pop.className = "admin-profile-pop";
      pop.setAttribute("role", "dialog");
      pop.setAttribute("aria-label", "Menu Profil");
      document.body.appendChild(pop);
    }
    return pop;
  }

  function tutupProfilePop() {
    const pop = document.getElementById("adminProfilePop");
    if (pop) pop.classList.remove("open");
  }

  function posisikanProfilePop(trigger, pop) {
    if (!trigger || !pop) return;
    const rect = trigger.getBoundingClientRect();
    const right = Math.max(12, window.innerWidth - rect.right);
    pop.style.top = rect.bottom + 10 + "px";
    pop.style.right = right + "px";
  }

  function renderProfilePop() {
    const pop = pastikanProfilePop();
    const p = currentProfile || {};
    const nama = p.name || "Admin";
    const infoSingkat = p.email || p.npm || "Perpustakaan Keyto";
    const roleLabel = p.role === "admin" ? "Admin" : "Anggota";
    const inisial = getInitials(nama);

    pop.innerHTML =
      '<div class="admin-profile-summary">' +
        '<div class="admin-profile-av"></div>' +
        '<div class="admin-profile-meta">' +
          '<div class="admin-profile-name">' + escHtml(nama) + '</div>' +
          '<div class="admin-profile-sub">' + escHtml(infoSingkat) + '</div>' +
          '<span class="admin-profile-role">' + escHtml(roleLabel) + '</span>' +
        '</div>' +
      '</div>' +
      '<div class="admin-profile-actions">' +
        '<button type="button" class="admin-profile-btn" id="btnPopEditProfil">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>' +
          '</svg>' +
          '<span>Edit Profil</span>' +
        '</button>' +
        '<button type="button" class="admin-profile-btn is-danger" id="btnPopLogout">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>' +
          '</svg>' +
          '<span>Logout</span>' +
        '</button>' +
      '</div>';

    renderAvatarContainer(pop.querySelector(".admin-profile-av"), p.avatar || "", inisial);

    const btnEdit = pop.querySelector("#btnPopEditProfil");
    if (btnEdit) {
      btnEdit.addEventListener("click", function (e) {
        e.stopPropagation();
        tutupProfilePop();
        closeSidebar();
        if (keyFromUrl() !== "pengaturan") {
          history.pushState({}, "", "?page=pengaturan");
          loadPage("pengaturan");
        }
      });
    }

    const btnOut = pop.querySelector("#btnPopLogout");
    if (btnOut) {
      btnOut.addEventListener("click", async function (e) {
        e.stopPropagation();
        tutupProfilePop();
        closeSidebar();
        try {
          await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
        } catch (error) {}
        window.location.href = "/index";
      });
    }
  }

  if (profileBtn) {
    profileBtn.addEventListener("click", async function (e) {
      if (e.target.closest(".bell, #bellBtn, #notifBtn")) return;
      e.preventDefault();
      e.stopPropagation();

      const notifPop = document.getElementById("adminNotifPop");
      if (notifPop) notifPop.classList.remove("open");
      const oldNotifPanel = document.getElementById("notifPanel");
      if (oldNotifPanel) oldNotifPanel.classList.remove("show");

      const pop = pastikanProfilePop();
      const akanBuka = !pop.classList.contains("open");
      if (akanBuka) {
        renderProfilePop();
        posisikanProfilePop(profileBtn, pop);
        pop.classList.add("open");
        if (!currentProfile) {
          await syncProfile();
          if (pop.classList.contains("open")) renderProfilePop();
        }
      } else {
        tutupProfilePop();
      }
    });

    profileBtn.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        profileBtn.click();
      }
    });
  }

  document.addEventListener("click", function (e) {
    if (!e.target.closest("#adminProfilePop") && !e.target.closest("#openAdminProfile, .topbar .user")) {
      tutupProfilePop();
    }
  });

  window.addEventListener("resize", function () {
    const pop = document.getElementById("adminProfilePop");
    if (pop && pop.classList.contains("open") && profileBtn) {
      posisikanProfilePop(profileBtn, pop);
    }
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      closeSidebar();
      tutupProfilePop();
      tutupModalOverlay(document.getElementById("adminProfileModal"));
    }
  });

  // ---------------- Navigasi Halaman SPA ----------------
  function keyFromUrl() {
    const key = new URLSearchParams(window.location.search).get("page");
    return hasPage(key) ? key : DEFAULT_PAGE;
  }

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

    document.querySelectorAll('.modal-overlay[data-from-page-view="1"]').forEach(function (el) {
      el.remove();
    });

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

  initAdminProfileModalControls();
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
      const sudahPunyaToggle = Boolean(tr.querySelector(":scope > .row-accordion-toggle"));
      if (tr.dataset.accInit === "1" && (sudahPunyaToggle || tr.classList.contains("is-empty-row"))) return;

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
        if (el._menu && el._menu.parentNode === document.body) {
          el._menu.style.display = "none";
          el.appendChild(el._menu);
        }
      }
    });
  }

  function posisikanMenu(btn, menu) {
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const ruangBawah = vh - rect.bottom - 10;
    const ruangAtas = rect.top - 10;
    const lebar = Math.min(rect.width, vw - 24);
    const kiri = Math.max(12, Math.min(rect.left, vw - lebar - 12));

    menu.style.position = "fixed";
    menu.style.left = kiri + "px";
    menu.style.width = lebar + "px";
    menu.style.display = "block";

    if (ruangBawah >= 160 || ruangBawah >= ruangAtas) {
      menu.style.top = rect.bottom + 6 + "px";
      menu.style.bottom = "auto";
      menu.style.maxHeight = Math.min(250, Math.max(120, ruangBawah)) + "px";
    } else {
      menu.style.bottom = vh - rect.top + 6 + "px";
      menu.style.top = "auto";
      menu.style.maxHeight = Math.min(250, Math.max(120, ruangAtas)) + "px";
    }
  }

  function sinkronDropdown(select, wrap) {
    const btn = wrap.querySelector(".c-select-btn");
    const btnText = wrap.querySelector(".c-select-label");
    const menu = wrap._menu;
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
    wrap._menu = menu;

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
        document.body.appendChild(menu);
        posisikanMenu(btn, menu);
        wrap.classList.add("open");
        btn.setAttribute("aria-expanded", "true");
        const aktif = menu.querySelector(".is-selected");
        if (aktif) aktif.scrollIntoView({ block: "nearest" });
      } else {
        tutupSemua();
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
  window.addEventListener("resize", function () {
    const terbuka = document.querySelector(".c-select.open");
    if (terbuka && terbuka._menu) {
      posisikanMenu(terbuka.querySelector(".c-select-btn"), terbuka._menu);
    }
  });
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
        if (el._pop && el._pop.parentNode === document.body) {
          el._pop.style.display = "none";
          el.appendChild(el._pop);
        }
      }
    });
  }

  function posisikanKalender(btn, pop) {
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popW = Math.min(304, vw - 24);
    const left = Math.max(12, Math.min(rect.left, vw - popW - 12));
    const ruangBawah = vh - rect.bottom - 10;
    const ruangAtas = rect.top - 10;

    pop.style.position = "fixed";
    pop.style.left = left + "px";
    pop.style.width = popW + "px";
    pop.style.display = "block";

    if (ruangBawah >= 295 || ruangBawah >= ruangAtas) {
      pop.style.top = rect.bottom + 6 + "px";
      pop.style.bottom = "auto";
    } else {
      pop.style.bottom = vh - rect.top + 6 + "px";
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
    wrap._pop = pop;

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
        if (el._menu && el._menu.parentNode === document.body) {
          el._menu.style.display = "none";
          el.appendChild(el._menu);
        }
      });
      tutupSemuaDate(wrap);
      if (akanBuka) {
        const cur = parseISO(getNativeVal(input)) || new Date();
        viewDate = new Date(cur.getFullYear(), cur.getMonth(), 1);
        renderKalender();
        document.body.appendChild(pop);
        posisikanKalender(btn, pop);
        wrap.classList.add("open");
        btn.setAttribute("aria-expanded", "true");
      } else {
        tutupSemuaDate();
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
  window.addEventListener("resize", function () {
    const terbuka = document.querySelector(".c-date.open");
    if (terbuka && terbuka._pop) {
      posisikanKalender(terbuka.querySelector(".c-date-btn"), terbuka._pop);
    }
  });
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

/* =========================================================
   ADMIN NOTIFICATION POPOVER (TOPBAR BELL)
   ========================================================= */
(function () {
  "use strict";

  const STORAGE_KEY = "keyto_admin_read_notifs";

  const ICONS = {
    book:
      '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/>' +
      '<path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>',
    clock:
      '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
      '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
    user:
      '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>' +
      '<circle cx="9" cy="7" r="4"/>' +
      '<line x1="19" y1="8" x2="19" y2="14"/>' +
      '<line x1="22" y1="11" x2="16" y2="11"/></svg>',
    footprints:
      '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z"/>' +
      '<path d="M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z"/>' +
      '<path d="M16 17h4"/><path d="M4 13h4"/></svg>',
    alert:
      '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
      '<circle cx="12" cy="12" r="10"/>' +
      '<line x1="12" y1="8" x2="12" y2="12"/>' +
      '<line x1="12" y1="16" x2="12.01" y2="16"/></svg>'
  };

  let items = [];

  function esc(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getReadSet() {
    try {
      const arr = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      return new Set(Array.isArray(arr) ? arr : []);
    } catch (e) {
      return new Set();
    }
  }

  function saveReadSet(set) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(set).slice(-120)));
    } catch (e) {}
  }

  async function sinkronBacaKeServer() {
    try {
      await fetch("/api/admin/notifications/read", {
        method: "POST",
        credentials: "same-origin"
      });
    } catch (e) {}
  }

  function hitungBelumDibaca() {
    return items.filter(function (it) { return Boolean(it.unread); }).length;
  }

  function tandaiSatuDibaca(key) {
    if (!key) return;
    const readSet = getReadSet();
    readSet.add(key);
    saveReadSet(readSet);

    let berubah = false;
    items.forEach(function (it) {
      if (it.key === key && it.unread) {
        it.unread = false;
        berubah = true;
      }
    });

    renderPanel();
    if (berubah && hitungBelumDibaca() === 0) {
      sinkronBacaKeServer();
    }
  }

  function tandaiSemuaDibaca() {
    const readSet = getReadSet();
    items.forEach(function (it) {
      it.unread = false;
      if (it.key) readSet.add(it.key);
    });
    saveReadSet(readSet);
    renderPanel();
    sinkronBacaKeServer();
  }

  function ambilTombolLonceng() {
    return document.querySelector(".topbar .bell, #notifBtn, #bellBtn");
  }

  function pastikanBadge(bell) {
    if (!bell) return null;
    const oldDot = bell.querySelector("#bellDot");
    if (oldDot) oldDot.style.display = "none";

    let badge = bell.querySelector(".bell-badge");
    if (!badge) {
      badge = document.createElement("span");
      badge.className = "bell-badge";
      bell.appendChild(badge);
    }
    return badge;
  }

  function pastikanPanel() {
    let pop = document.getElementById("adminNotifPop");
    if (!pop) {
      document.querySelectorAll(".notif-dropdown, .notif-panel").forEach(function (el) {
        el.remove();
      });
      pop = document.createElement("div");
      pop.id = "adminNotifPop";
      pop.className = "admin-notif-pop";
      pop.setAttribute("role", "dialog");
      pop.setAttribute("aria-label", "Notifikasi");
      document.body.appendChild(pop);
    }
    return pop;
  }

  function posisikanPanel(bell, pop) {
    if (!bell || !pop) return;
    const vw = window.innerWidth;
    const anchor = vw <= 640 ? (bell.closest(".user") || bell) : bell;
    const rect = anchor.getBoundingClientRect();
    const right = Math.max(12, vw - rect.right);
    const maxW = Math.min(390, vw - right - 12);

    pop.style.left = "auto";
    pop.style.top = rect.bottom + 10 + "px";
    pop.style.right = right + "px";
    pop.style.width = Math.max(260, maxW) + "px";
  }

  function bukaModalSemuaNotif() {
    let modal = document.getElementById("adminAllNotifModal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "adminAllNotifModal";
      modal.className = "modal-overlay";
      document.body.appendChild(modal);

      modal.addEventListener("click", function (e) {
        if (e.target === modal) {
          modal.classList.remove("show");
          modal.style.display = "none";
        }
      });
    }

    const listHtml = items.length
      ? items.map(function (it) {
          const tone = it.tone === "red" ? "tone-red" : (it.tone === "gray" ? "tone-gray" : "tone-blue");
          const svg = ICONS[it.icon] || ICONS.book;
          const desc = it.detail || it.desc || "";
          return (
            '<div class="admin-notif-item' + (it.unread ? " is-unread" : "") + '" ' +
            'data-modal-key="' + esc(it.key || "") + '" ' +
            'data-modal-page="' + esc(it.page || "") + '">' +
              '<div class="admin-notif-ico ' + tone + '">' + svg + '</div>' +
              '<div class="admin-notif-body">' +
                '<div class="admin-notif-title">' + esc(it.title) + '</div>' +
                '<div class="admin-notif-desc">' + esc(desc) + '</div>' +
              '</div>' +
              '<div class="admin-notif-meta">' +
                '<span class="admin-notif-time">' + esc(it.time) + '</span>' +
                (it.unread ? '<span class="admin-notif-dot" aria-hidden="true"></span>' : '') +
              '</div>' +
            '</div>'
          );
        }).join("")
      : '<div class="admin-notif-empty">Belum ada riwayat notifikasi.</div>';

    modal.innerHTML =
      '<div class="modal" style="max-width:480px;background:#ffffff;border:1px solid #e2e8f0;box-shadow:0 20px 45px rgba(15,23,42,.18);">' +
        '<div class="modal-head" style="display:flex;align-items:center;justify-content:space-between;padding:18px 20px;border-bottom:1px solid #eef2f6;">' +
          '<div>' +
            '<div style="font-size:17px;font-weight:700;color:#0f172a;">Semua Notifikasi</div>' +
            '<div style="font-size:12.5px;color:#64748b;margin-top:2px;">Riwayat aktivitas &amp; pengumuman perpustakaan</div>' +
          '</div>' +
          '<button type="button" id="closeAllNotifModal" aria-label="Tutup" style="width:32px;height:32px;border:0;border-radius:8px;background:#f1f5f9;color:#475569;cursor:pointer;font-size:16px;font-weight:700;">&times;</button>' +
        '</div>' +
        '<div class="modal-body" style="padding:0;">' +
          listHtml +
          '<div class="admin-notif-announce">' +
            '<div class="admin-notif-announce-label">Pengumuman perpustakaan</div>' +
            '<div class="admin-notif-announce-title">Keyto-Library</div>' +
            '<div class="admin-notif-announce-sub">Buka : Senin - Sabtu</div>' +
            '<div class="admin-notif-announce-sub">Pukul : 08.00 - 17.00</div>' +
          '</div>' +
        '</div>' +
        '<div class="modal-foot" style="padding:14px 20px;border-top:1px solid #eef2f6;display:flex;justify-content:flex-end;">' +
          '<button type="button" id="btnTutupAllNotif" style="padding:9px 18px;border-radius:10px;border:1px solid #cbd5e1;background:#ffffff;font-size:13px;font-weight:600;color:#0f172a;cursor:pointer;">Tutup</button>' +
        '</div>' +
      '</div>';

    const tutup = function () {
      modal.classList.remove("show");
      modal.style.display = "none";
    };

    modal.querySelector("#closeAllNotifModal").addEventListener("click", tutup);
    modal.querySelector("#btnTutupAllNotif").addEventListener("click", tutup);

    modal.querySelectorAll("[data-modal-page]").forEach(function (row) {
      row.addEventListener("click", function () {
        tandaiSatuDibaca(row.dataset.modalKey);
        const targetPage = row.dataset.modalPage;
        tutup();
        if (targetPage) {
          const menuLink = document.querySelector('.menu a[data-page="' + targetPage + '"]');
          if (menuLink) menuLink.click();
          else window.location.href = "?page=" + encodeURIComponent(targetPage);
        }
      });
    });

    modal.classList.add("show");
    modal.style.display = "flex";
  }

  function renderPanel() {
    const unreadCount = hitungBelumDibaca();
    const bell = ambilTombolLonceng();
    const badge = pastikanBadge(bell);
    if (badge) badge.classList.toggle("show", unreadCount > 0);

    const pop = pastikanPanel();
    const subText = unreadCount > 0 ? unreadCount + " belum dibaca" : "Semua sudah dibaca";

    const listHtml = items.length
      ? items.map(function (it) {
          const tone = it.tone === "red" ? "tone-red" : (it.tone === "gray" ? "tone-gray" : "tone-blue");
          const svg = ICONS[it.icon] || ICONS.book;
          const desc = it.detail || it.desc || "";
          return (
            '<div class="admin-notif-item' + (it.unread ? " is-unread" : "") + '" ' +
            'data-notif-key="' + esc(it.key || "") + '" ' +
            'data-page-target="' + esc(it.page || "") + '">' +
              '<div class="admin-notif-ico ' + tone + '">' + svg + '</div>' +
              '<div class="admin-notif-body">' +
                '<div class="admin-notif-title">' + esc(it.title) + '</div>' +
                '<div class="admin-notif-desc">' + esc(desc) + '</div>' +
              '</div>' +
              '<div class="admin-notif-meta">' +
                '<span class="admin-notif-time">' + esc(it.time) + '</span>' +
                (it.unread ? '<span class="admin-notif-dot" aria-hidden="true"></span>' : '') +
              '</div>' +
            '</div>'
          );
        }).join("")
      : '<div class="admin-notif-empty">Belum ada notifikasi terbaru.</div>';

    pop.innerHTML =
      '<div class="admin-notif-head">' +
        '<div>' +
          '<div class="admin-notif-head-title">Notifikasi</div>' +
          '<div class="admin-notif-head-sub">' + subText + '</div>' +
        '</div>' +
        '<button type="button" class="admin-notif-readall" id="adminNotifReadAll"' +
          (unreadCount === 0 ? ' disabled' : '') + '>Tandai Semua Dibaca</button>' +
      '</div>' +
      '<div class="admin-notif-list">' + listHtml + '</div>' +
      '<div class="admin-notif-announce">' +
        '<div class="admin-notif-announce-label">Pengumuman perpustakaan</div>' +
        '<div class="admin-notif-announce-title">Keyto-Library</div>' +
        '<div class="admin-notif-announce-sub">Buka : Senin - Sabtu</div>' +
        '<div class="admin-notif-announce-sub">Pukul : 08.00 - 17.00</div>' +
      '</div>' +
      '<button type="button" class="admin-notif-foot" id="adminNotifSeePrev">Lihat Semua Notifikasi ➔</button>';

    const readAllBtn = pop.querySelector("#adminNotifReadAll");
    if (readAllBtn) {
      readAllBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        if (hitungBelumDibaca() > 0) tandaiSemuaDibaca();
      });
    }

    const seePrevBtn = pop.querySelector("#adminNotifSeePrev");
    if (seePrevBtn) {
      seePrevBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        pop.classList.remove("open");
        bukaModalSemuaNotif();
      });
    }

    pop.querySelectorAll(".admin-notif-item").forEach(function (row) {
      row.addEventListener("click", function (e) {
        e.stopPropagation();
        tandaiSatuDibaca(row.dataset.notifKey);
        const targetPage = row.dataset.pageTarget;
        pop.classList.remove("open");
        if (targetPage) {
          const menuLink = document.querySelector('.menu a[data-page="' + targetPage + '"]');
          if (menuLink) menuLink.click();
          else window.location.href = "?page=" + encodeURIComponent(targetPage);
        }
      });
    });
  }

  async function muatNotifikasi() {
    try {
      const res = await fetch("/api/admin/notifications", { credentials: "same-origin" });
      if (!res.ok) return;
      const data = await res.json().catch(function () { return {}; });
      const readSet = getReadSet();
      const rawList = Array.isArray(data.notifications) ? data.notifications : [];
      items = rawList.map(function (it, idx) {
        const key = it.key || (it.title + "_" + it.time + "_" + idx);
        return Object.assign({}, it, {
          key: key,
          unread: Boolean(it.unread) && !readSet.has(key)
        });
      });
      renderPanel();
    } catch (e) {}
  }

  function tutupNotif() {
    const pop = document.getElementById("adminNotifPop");
    if (pop) pop.classList.remove("open");
  }

  document.addEventListener("click", function (e) {
    const bell = e.target.closest(".topbar .bell, #notifBtn, #bellBtn");
    if (bell) {
      e.preventDefault();
      e.stopImmediatePropagation();

      const profilePop = document.getElementById("adminProfilePop");
      if (profilePop) profilePop.classList.remove("open");

      const pop = pastikanPanel();
      const akanBuka = !pop.classList.contains("open");
      if (akanBuka) {
        renderPanel();
        posisikanPanel(bell, pop);
        pop.classList.add("open");
        muatNotifikasi();
      } else {
        pop.classList.remove("open");
      }
      return;
    }

    if (!e.target.closest("#adminNotifPop")) {
      tutupNotif();
    }
  }, true);

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      tutupNotif();
      const modal = document.getElementById("adminAllNotifModal");
      if (modal) {
        modal.classList.remove("show");
        modal.style.display = "none";
      }
    }
  });

  window.addEventListener("resize", function () {
    const pop = document.getElementById("adminNotifPop");
    const bell = ambilTombolLonceng();
    if (pop && pop.classList.contains("open")) {
      posisikanPanel(bell, pop);
    }
  });

  function init() {
    renderPanel();
    muatNotifikasi();
    setInterval(muatNotifikasi, 30000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();