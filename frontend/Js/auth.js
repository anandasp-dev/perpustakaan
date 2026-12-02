/* =========================================================
   Keyto LIBRARY — SKRIP HALAMAN LOGIN & REGISTER
   ========================================================= */
(function () {
  "use strict";

  const MEMBER_PAGE = "/Pages/dashboard";
  const ADMIN_PAGE = "/Pages/admin";

  // ---------- Toast ----------
  window.showToast = function (message) {
    let container = document.getElementById("toast-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "toast-container";
      container.className = "toast-container";
      document.body.appendChild(container);
    }
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transition = "opacity 0.25s ease";
      setTimeout(() => toast.remove(), 260);
    }, 3000);
  };

  // ---------- Tab Login / Register ----------
  window.switchAuthTab = function (tab) {
    const loginForm = document.getElementById("login-form");
    const registerForm = document.getElementById("register-form");
    const headerLogin = document.getElementById("auth-header-login");
    const headerRegister = document.getElementById("auth-header-register");
    const tabLogin = document.getElementById("tab-login");
    const tabRegister = document.getElementById("tab-register");

    if (!loginForm || !registerForm) return;

    if (tab === "register") {
      loginForm.classList.add("hidden");
      registerForm.classList.remove("hidden");
      if (headerLogin) headerLogin.classList.add("hidden");
      if (headerRegister) headerRegister.classList.remove("hidden");
      if (tabLogin) tabLogin.classList.remove("active");
      if (tabRegister) tabRegister.classList.add("active", "register-mode");
    } else {
      registerForm.classList.add("hidden");
      loginForm.classList.remove("hidden");
      if (headerRegister) headerRegister.classList.add("hidden");
      if (headerLogin) headerLogin.classList.remove("hidden");
      if (tabRegister) tabRegister.classList.remove("active", "register-mode");
      if (tabLogin) tabLogin.classList.add("active");
    }
  };

  // ---------- Tampilkan / sembunyikan password ----------
  window.togglePassword = function (inputId, btn) {
    const input = document.getElementById(inputId);
    if (!input) return;
    const isPassword = input.type === "password";
    input.type = isPassword ? "text" : "password";
    btn.style.color = isPassword ? "#16325c" : "";
  };

  // ---------- Bantuan kirim data ke API ----------
  async function postJSON(url, data) {
    const response = await fetch(url, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-Requested-With": "XMLHttpRequest"
      },
      body: JSON.stringify(data)
    });
    const body = await response.json().catch(() => ({}));
    return { ok: response.ok, body: body };
  }

  // ---------- Aturan input ----------
  const NPM_RE = /^[0-9]{12}$/;
  const PHONE_RE = /^08[0-9]{8,11}$/;
  const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  function onlyDigits(inputId, maxLength) {
    const input = document.getElementById(inputId);
    if (!input) return;
    input.addEventListener("input", function () {
      input.value = input.value.replace(/[^0-9]/g, "").slice(0, maxLength);
    });
  }
  onlyDigits("reg-npm", 12);
  onlyDigits("reg-phone", 13);

  // ---------- Login (Member dan Admin lewat satu formulir) ----------
  window.handleLogin = async function (e) {
    e.preventDefault();
    const button = e.target.querySelector("button[type='submit']");
    const identifier = document.getElementById("login-identifier").value.trim();
    const password = document.getElementById("login-password").value;
    if (!identifier || !password) return;

    button.disabled = true;
    try {
      const { ok, body } = await postJSON("/api/auth/login", { identifier, password });
      if (!ok) {
        showToast(body.message || "Terjadi kesalahan. Coba lagi.");
        return;
      }
      window.location.href = body.user.role === "admin" ? ADMIN_PAGE : MEMBER_PAGE;
    } catch (error) {
      showToast("Tidak bisa terhubung ke server.");
    } finally {
      button.disabled = false;
    }
  };

  // ---------- Register (khusus Member) ----------
  window.handleRegister = async function (e) {
    e.preventDefault();
    const button = e.target.querySelector("button[type='submit']");
    const fullName = document.getElementById("reg-name").value.trim();
    const npm = document.getElementById("reg-npm").value.trim();
    const programStudyEl = document.getElementById("reg-prodi");
    const programStudy = programStudyEl ? programStudyEl.value.trim() : "";
    const email = document.getElementById("reg-email").value.trim();
    const phone = document.getElementById("reg-phone").value.trim();
    const pass = document.getElementById("reg-password").value;
    const confirm = document.getElementById("reg-confirm").value;

    if (fullName.length < 3) {
      showToast("Nama lengkap minimal 3 karakter.");
      return;
    }
    if (!NPM_RE.test(npm)) {
      showToast("NPM harus 12 digit angka.");
      return;
    }
    if (!programStudy) {
      showToast("Pilih program studi terlebih dahulu.");
      return;
    }
    if (!EMAIL_RE.test(email)) {
      showToast("Format alamat email tidak valid.");
      return;
    }
    if (!PHONE_RE.test(phone)) {
      showToast("Nomor HP harus diawali 08, hanya angka, 10-13 digit.");
      return;
    }
    if (pass.length < 8) {
      showToast("Password minimal 8 karakter.");
      return;
    }
    if (pass !== confirm) {
      showToast("Konfirmasi password tidak cocok.");
      return;
    }

    button.disabled = true;
    try {
      const { ok, body } = await postJSON("/api/auth/register", {
        npm: npm,
        full_name: fullName,
        program_study: programStudy,
        email: email,
        phone: phone,
        password: pass
      });
      if (!ok) {
        showToast(body.message || "Terjadi kesalahan. Coba lagi.");
        return;
      }
      showToast("Registrasi berhasil. Silakan login.");
      document.getElementById("login-identifier").value = npm;
      document.getElementById("login-password").value = "";
      switchAuthTab("login");
    } catch (error) {
      showToast("Tidak bisa terhubung ke server.");
    } finally {
      button.disabled = false;
    }
  };

  // ---------- Custom Dropdown (.c-select) ----------
  const CHEVRON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<polyline points="6 9 12 15 18 9"></polyline></svg>';

  function tutupSemuaSelect(kecuali) {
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
        tutupSemuaSelect();
      });
      menu.appendChild(item);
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

    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      if (btn.disabled) return;
      const akanBuka = !wrap.classList.contains("open");
      tutupSemuaSelect(wrap);
      if (akanBuka) {
        sinkronDropdown(select, wrap);
        document.body.appendChild(menu);
        posisikanMenu(btn, menu);
        wrap.classList.add("open");
        btn.setAttribute("aria-expanded", "true");
        const aktif = menu.querySelector(".is-selected");
        if (aktif) aktif.scrollIntoView({ block: "nearest" });
      } else {
        tutupSemuaSelect();
      }
    });

    select.addEventListener("change", function () {
      sinkronDropdown(select, wrap);
    });

    sinkronDropdown(select, wrap);
  }

  document.addEventListener("click", function () { tutupSemuaSelect(); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") tutupSemuaSelect();
  });
  window.addEventListener("resize", function () {
    const terbuka = document.querySelector(".c-select.open");
    if (terbuka && terbuka._menu) {
      posisikanMenu(terbuka.querySelector(".c-select-btn"), terbuka._menu);
    }
  });
  window.addEventListener("scroll", function (e) {
    if (e.target && e.target.closest && e.target.closest(".c-select-menu")) return;
    tutupSemuaSelect();
  }, true);

  document.querySelectorAll("select").forEach(tingkatkanSelect);
  // ---------- Statistik halaman login ----------
  async function loadLoginStats() {
      const bookElement = document.getElementById("login-total-books");
      const memberElement = document.getElementById("login-total-members");

      if (!bookElement || !memberElement) return;

      try {
          const response = await fetch("/api/public/stats", {
              method: "GET",
              credentials: "same-origin"
          });

          if (!response.ok) {
              throw new Error("Gagal mengambil statistik");
          }

          const data = await response.json();

          bookElement.textContent = Number(data.total_books || 0).toLocaleString("id-ID");
          memberElement.textContent = Number(data.total_members || 0).toLocaleString("id-ID");

      } catch (error) {
          console.error("Gagal memuat statistik:", error);

          bookElement.textContent = "—";
          memberElement.textContent = "—";
      }
  }

  loadLoginStats();

})();