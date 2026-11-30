//BUKU — halaman admin, tersambung ke database lewat /api/admin/books
if (window.lucide) lucide.createIcons();

(function () {
  "use strict";

  // nama kategori di layar (Indonesia) <-> nama baku di database (sama dengan filter halaman member)
  const KATEGORI = {
    "Fiksi": "Fiction", "Seni": "Arts", "Pengembangan diri": "Self-growth",
    "Sejarah": "History", "Alam": "Nature", "Desain": "Design"
  };
  const KATEGORI_LAYAR = {};
  Object.keys(KATEGORI).forEach(function (label) { KATEGORI_LAYAR[KATEGORI[label]] = label; });
  const WARNA = ["#1d4ed8", "#2563eb", "#3b82f6", "#60a5fa", "#93c5fd"];   // warna garis di samping judul
  const ISBN_BERSIH_RE = /^(?:\d{9}[\dX]|\d{13})$/;

  // ---------------- alat bantu kecil ----------------
  function angka(n) { return Number(n || 0).toLocaleString("id-ID"); }
  function isi(el, teks) { if (el) el.textContent = teks; }

  function esc(teks) {
    return String(teks ?? "").replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function validasiIsbn(raw) {
    const teks = String(raw || "").trim().toUpperCase();
    if (!teks) return { nilai: "", galat: "" };
    if (teks.length > 20 || !/^[0-9X\- ]+$/.test(teks)) {
      return { nilai: "", galat: "ISBN harus 10 atau 13 digit (boleh menggunakan tanda hubung)." };
    }
    const ringkas = teks.replace(/[-\s]/g, "");
    if (!ISBN_BERSIH_RE.test(ringkas)) {
      return { nilai: "", galat: "ISBN harus 10 atau 13 digit angka." };
    }
    return { nilai: teks.replace(/\s+/g, ""), galat: "" };
  }

  function toast(teks, galat) {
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

  async function panggil(url, opsi) {
    const respons = await fetch(url, Object.assign({ credentials: "same-origin" }, opsi || {}));
    const data = await respons.json().catch(function () { return {}; });
    if (respons.status === 401) {
      window.location.href = "/index";
      throw new Error("Sesi berakhir, silakan login lagi");
    }
    if (!respons.ok) {
      const galat = new Error(data.message || "Permintaan gagal");
      galat.status = respons.status;
      throw galat;
    }
    return data;
  }

  function kirimJson(data) {
    return { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) };
  }

  // ---------------- sampul & isbn ----------------
  function urlSampul(cover) {
    const raw = String(cover || "").trim();
    if (!raw || raw.indexOf("..") !== -1) return "";
    if (/^https?:\/\//i.test(raw)) return encodeURI(raw);
    if (/^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=]+$/i.test(raw)) return raw;
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return "";
    if (raw.indexOf("/") !== -1) {
      const cleanPath = "/" + raw.replace(/^\/+/, "");
      return encodeURI(cleanPath);
    }
    return "/assets/" + encodeURIComponent(raw);
  }

  // susun kolom ISBN & Sampul secara otomatis agar sejajar 2 kolom di desktop dan rapi di HP
  function siapkanKolomTambahan(form, kunci) {
    const badanModal = form.querySelector(".modal-body") || form;
    let inputIsbn = document.getElementById(kunci + "Isbn");
    let wadahSampul = badanModal;

    if (inputIsbn) {
      const fieldIsbn = inputIsbn.closest(".field");
      const barisLama = fieldIsbn && fieldIsbn.parentElement &&
        fieldIsbn.parentElement.classList.contains("field-row")
        ? fieldIsbn.parentElement
        : null;

      if (barisLama && barisLama.children.length === 1) {
        wadahSampul = barisLama;
      } else if (!barisLama && fieldIsbn) {
        const barisBaru = document.createElement("div");
        barisBaru.className = "field-row";
        badanModal.appendChild(barisBaru);
        barisBaru.appendChild(fieldIsbn);
        wadahSampul = barisBaru;
      }
    } else {
      const barisBaru = document.createElement("div");
      barisBaru.className = "field-row";
      badanModal.appendChild(barisBaru);

      const kolomIsbn = document.createElement("div");
      kolomIsbn.className = "field";
      kolomIsbn.innerHTML =
        '<label for="' + kunci + 'Isbn">ISBN (opsional)</label>' +
        '<input type="text" id="' + kunci + 'Isbn" name="isbn" maxlength="20" placeholder="Contoh: 978-602-03-3295-6">';
      barisBaru.appendChild(kolomIsbn);
      inputIsbn = kolomIsbn.querySelector("input");
      wadahSampul = barisBaru;
    }

    const kolomSampul = document.createElement("div");
    kolomSampul.className = "field";
    kolomSampul.innerHTML =
      '<label for="' + kunci + 'Sampul">Sampul (opsional)</label>' +
      '<input type="file" id="' + kunci + 'Sampul" accept="image/png,image/jpeg,image/webp">' +
      '<img alt="Pratinjau sampul" style="display:none;margin-top:10px;max-height:110px;border-radius:8px;border:1px solid #e2e8f0;">';
    wadahSampul.appendChild(kolomSampul);

    const inputSampul = kolomSampul.querySelector("input");
    const gambar = kolomSampul.querySelector("img");
    let blobAktif = "";

    function tampil(url) {
      if (blobAktif) {
        URL.revokeObjectURL(blobAktif);
        blobAktif = "";
      }
      gambar.style.display = url ? "block" : "none";
      if (url) gambar.src = url;
    }

    inputSampul.addEventListener("change", function () {
      if (!inputSampul.files.length) {
        tampil("");
        return;
      }
      const file = inputSampul.files[0];
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
        toast("Sampul harus berformat JPG, PNG, atau WEBP.", true);
        inputSampul.value = "";
        tampil("");
        return;
      }
      const objUrl = URL.createObjectURL(file);
      tampil(objUrl);
      blobAktif = objUrl;
    });

    return {
      isbn: inputIsbn,
      sampul: {
        input: inputSampul,
        tampil: tampil,
        reset: function () { inputSampul.value = ""; tampil(""); }
      }
    };
  }

  // memperkecil gambar di browser (maks 480x640) lalu mengubahnya jadi teks (data URL, JPEG)
  function kecilkanGambar(file) {
    return new Promise(function (selesai, gagal) {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
        gagal(new Error("Sampul harus berformat JPG, PNG, atau WEBP"));
        return;
      }
      const pembaca = new FileReader();
      pembaca.onerror = function () { gagal(new Error("Gagal membaca berkas gambar")); };
      pembaca.onload = function () {
        const gambar = new Image();
        gambar.onerror = function () { gagal(new Error("Berkas bukan gambar yang valid")); };
        gambar.onload = function () {
          const skala = Math.min(1, 480 / gambar.width, 640 / gambar.height);
          const kanvas = document.createElement("canvas");
          kanvas.width = Math.round(gambar.width * skala);
          kanvas.height = Math.round(gambar.height * skala);
          const ctx = kanvas.getContext("2d");
          ctx.fillStyle = "#ffffff";          // latar putih untuk PNG transparan
          ctx.fillRect(0, 0, kanvas.width, kanvas.height);
          ctx.drawImage(gambar, 0, 0, kanvas.width, kanvas.height);
          selesai(kanvas.toDataURL("image/jpeg", 0.85));
        };
        gambar.src = pembaca.result;
      };
      pembaca.readAsDataURL(file);
    });
  }

  async function unggahSampul(idBuku, kolom) {
    if (!kolom.input.files || kolom.input.files.length === 0) return;
    const gambar = await kecilkanGambar(kolom.input.files[0]);
    await panggil("/api/admin/books/" + idBuku + "/cover", kirimJson({ image: gambar }));
  }

  // ---------------- elemen halaman ----------------
  const badan = document.getElementById("bookBody");
  const formCari = document.querySelector(".toolbar");
  const inputCari = document.getElementById("searchBook");
  const pilihKategori = document.getElementById("categoryFilter");
  const pilihStatus = document.getElementById("bookStatusFilter");
  const pager = document.querySelector(".table-foot .pager");
  const tombolSebelum = pager.querySelectorAll("button")[0];
  const tombolBerikut = pager.querySelectorAll("button")[1];
  const pilPager = pager.querySelector(".pill");

  // "Perawatan" belum punya data di database: sembunyikan dari filter
  const opsiPerawatan = pilihStatus.querySelector('option[value="maintenance"]');
  if (opsiPerawatan) opsiPerawatan.remove();
  // onchange bawaan memuat ulang halaman; kita ganti dengan pemuatan data saja
  pilihKategori.removeAttribute("onchange");
  pilihStatus.removeAttribute("onchange");

  const state = { q: "", category: "all", status: "all", page: 1 };
  let daftar = [];   // buku yang sedang tampil
  let timerCari = null;

  // ---------------- alamat (?q=...&category=...&status=...&hal=...) ----------------
  function setKontrol() {
    inputCari.value = state.q;
    pilihKategori.value = state.category;
    pilihStatus.value = state.status;
    if (!pilihKategori.value) { pilihKategori.value = "all"; state.category = "all"; }
    if (!pilihStatus.value) { pilihStatus.value = "all"; state.status = "all"; }
  }

  function bacaUrl() {
    const p = new URLSearchParams(window.location.search);
    state.q = p.get("q") || "";
    state.category = p.get("category") || "all";
    state.status = p.get("status") || "all";
    const hal = Number(p.get("hal"));
    state.page = hal > 0 ? hal : 1;
    setKontrol();
  }

  function simpanUrl() {
    // mulai dari alamat sekarang supaya ?page=bukustorage milik admin-shell tidak hilang
    const p = new URLSearchParams(window.location.search);
    ["q", "category", "status", "hal"].forEach(function (k) { p.delete(k); });
    if (state.q) p.set("q", state.q);
    if (state.category !== "all") p.set("category", state.category);
    if (state.status !== "all") p.set("status", state.status);
    if (state.page > 1) p.set("hal", String(state.page));
    const qs = p.toString();
    window.history.replaceState(null, "", window.location.pathname + (qs ? "?" + qs : ""));
  }

  function kosongkanFilter() {
    state.q = ""; state.category = "all"; state.status = "all"; state.page = 1;
    setKontrol();
    simpanUrl();
  }

  // ---------------- menggambar tabel ----------------
  function barisHtml(b) {
    const id = Number(b.id) || 0;
    const tersedia = b.status === "available";
    return '<tr data-id="' + id + '">' +
      '<td class="muted">' + esc(b.code) + "</td>" +
      '<td><div class="book-title"><span class="bar" style="background:' + WARNA[id % WARNA.length] +
        '"></span><b>' + esc(b.title) + "</b></div></td>" +
      '<td class="muted">' + esc(b.author) + "</td>" +
      "<td>" + esc(KATEGORI_LAYAR[b.category] || b.category || "\u2014") + "</td>" +
      "<td>" + Number(b.total || 0) + "</td>" +
      '<td class="num-blue">' + Number(b.available || 0) + "</td>" +
      '<td><span class="status ' + (tersedia ? "status-active" : "status-loan") + '">' +
        (tersedia ? "Tersedia" : "Dipinjam") + "</span></td>" +
      '<td><div class="actions">' +
        '<button type="button" class="icon-act icon-edit" data-aksi="edit" aria-label="Ubah"><i data-lucide="pencil"></i></button>' +
        '<button type="button" class="icon-act icon-delete" data-aksi="delete" aria-label="Hapus"><i data-lucide="trash-2"></i></button>' +
      "</div></td></tr>";
  }

  function nonaktifkanTombol(tombol, mati) {
    tombol.disabled = mati;
    tombol.style.opacity = mati ? "0.5" : "";
    tombol.style.cursor = mati ? "not-allowed" : "";
  }

  function cariKartu(judul) {
    return Array.from(document.querySelectorAll(".stat")).find(function (k) {
      const s = k.querySelector(".stat-top span");
      return s && s.textContent.trim() === judul;
    });
  }

  function isiKartu(r) {
    const total = r.available + r.borrowed + r.pending;
    const judul = cariKartu("Semua Judul Buku");
    if (judul) {
      isi(judul.querySelector(".stat-number"), angka(r.titles));
      isi(judul.querySelector(".stat-note"), "Dari " + r.categories + " kategori");
    }
    const tersedia = cariKartu("Buku tersedia");
    if (tersedia) {
      isi(tersedia.querySelector(".stat-number"), angka(r.available));
      isi(tersedia.querySelector(".stat-note"), "Dari " + angka(total) + " total buku");
    }
    const dipinjam = cariKartu("Buku dipinjam");
    if (dipinjam) {
      isi(dipinjam.querySelector(".stat-number"), angka(r.borrowed + r.pending));
      isi(dipinjam.querySelector(".stat-note"),
        r.pending > 0 ? r.pending + " menunggu konfirmasi" : "Tidak ada yang menunggu konfirmasi");
    }
  }

  function gambarTabel(data) {
    const rows = data.books;
    badan.innerHTML = rows.length === 0
      ? '<tr><td colspan="8" class="muted" style="text-align:center;padding:24px;">Tidak ada buku yang cocok.</td></tr>'
      : rows.map(barisHtml).join("");
    if (window.lucide) lucide.createIcons();

    const awal = rows.length ? (data.page - 1) * data.per_page + 1 : 0;
    const akhir = rows.length ? awal + rows.length - 1 : 0;
    isi(document.querySelector(".section-row > .muted"), rows.length + " dari " + angka(data.total) + " judul");
    isi(document.querySelector(".table-foot > .muted"),
      "Menampilkan " + awal + "-" + akhir + " dari " + angka(data.total) + " judul \u2022 " +
      data.per_page + " judul per halaman");
    isi(pilPager, data.page + " / " + data.pages);
    nonaktifkanTombol(tombolSebelum, data.page <= 1);
    nonaktifkanTombol(tombolBerikut, data.page >= data.pages);
  }

  // ---------------- mengambil data ----------------
  async function muat() {
    const params = new URLSearchParams({ category: state.category, status: state.status, page: String(state.page) });
    if (state.q) params.set("q", state.q);
    try {
      const data = await panggil("/api/admin/books?" + params.toString());
      if (data.page > data.pages) {            // mis. halaman terakhir kosong setelah buku dihapus
        state.page = data.pages;
        simpanUrl();
        return muat();
      }
      daftar = data.books;
      gambarTabel(data);
      isiKartu(data.summary);
    } catch (galat) {
      if (galat.status === 403) { window.location.href = "/Pages/dashboard"; return; }
      console.warn("Gagal memuat buku:", galat);
      toast("Gagal memuat data buku dari server.", true);
    }
  }

  // ---------------- cari, filter, halaman ----------------
  function terapkanFilter() {
    state.q = inputCari.value.trim();
    state.category = pilihKategori.value;
    state.status = pilihStatus.value;
    state.page = 1;
    simpanUrl();
    muat();
  }
  formCari.addEventListener("submit", function (e) { e.preventDefault(); terapkanFilter(); });
  inputCari.addEventListener("input", function () {
    clearTimeout(timerCari);
    timerCari = setTimeout(terapkanFilter, 300);
  });
  pilihKategori.addEventListener("change", terapkanFilter);
  pilihStatus.addEventListener("change", terapkanFilter);

  tombolSebelum.addEventListener("click", function () {
    if (state.page > 1) { state.page--; simpanUrl(); muat(); }
  });
  tombolBerikut.addEventListener("click", function () {
    if (!tombolBerikut.disabled) { state.page++; simpanUrl(); muat(); }
  });

  // ---------------- jendela (modal) ----------------
  const modalTambah = document.getElementById("bookModal");
  const modalUbah = document.getElementById("editBookModal");
  const modalHapus = document.getElementById("deleteModal");
  const formTambah = document.getElementById("bookForm");
  const formUbah = document.getElementById("editBookForm");
  const formHapus = modalHapus.querySelector("form");

  const tambahanTambah = siapkanKolomTambahan(formTambah, "b");
  const tambahanUbah = siapkanKolomTambahan(formUbah, "e");
  const inputIsbnTambah = tambahanTambah.isbn;
  const inputIsbnUbah = tambahanUbah.isbn;
  const sampulTambah = tambahanTambah.sampul;
  const sampulUbah = tambahanUbah.sampul;

  function buka(modal) { modal.classList.add("show"); }
  function tutup(modal) { modal.classList.remove("show"); }

  [modalTambah, modalUbah, modalHapus].forEach(function (modal) {
    modal.querySelectorAll("[data-close]").forEach(function (t) {
      t.addEventListener("click", function () { tutup(modal); });
    });
    modal.addEventListener("click", function (e) { if (e.target === modal) tutup(modal); });
  });

  // buang pendengar Esc lama supaya tidak menumpuk saat menu Buku dibuka berulang kali
  if (window._bukuEscKey) {
    document.removeEventListener("keydown", window._bukuEscKey);
  }
  window._bukuEscKey = function (e) {
    if (e.key !== "Escape") return;
    if (document.body.contains(modalTambah)) tutup(modalTambah);
    if (document.body.contains(modalUbah)) tutup(modalUbah);
    if (document.body.contains(modalHapus)) tutup(modalHapus);
  };
  document.addEventListener("keydown", window._bukuEscKey);

  // ---------------- tambah buku ----------------
  const bStok = document.getElementById("bStok");

  document.getElementById("openAddBook").addEventListener("click", function () {
    formTambah.reset();
    inputIsbnTambah.value = "";
    document.getElementById("bStatus").value = "Tersedia";
    document.getElementById("bStatus").disabled = true;   // buku baru selalu tersedia
    sampulTambah.reset();
    buka(modalTambah);
  });

  formTambah.addEventListener("submit", async function (e) {
    e.preventDefault();
    const title = document.getElementById("bJudul").value.trim();
    const synopsis = document.getElementById("bSynopsis").value.trim();
    const author = document.getElementById("bPenulis").value.trim();
    const category = KATEGORI[document.getElementById("bKategori").value];
    const total = Number(bStok.value);
    const cekIsbn = validasiIsbn(inputIsbnTambah.value);

    if (!title) { toast("Judul buku wajib diisi.", true); return; }
    if (!author) { toast("Nama penulis wajib diisi.", true); return; }
    if (!category) { toast("Pilih kategori buku.", true); return; }
    if (cekIsbn.galat) { toast(cekIsbn.galat, true); return; }
    if (!Number.isInteger(total) || total < 1) { toast("Jumlah stok minimal 1 eksemplar.", true); return; }

    const tombol = formTambah.querySelector('button[type="submit"]');
    tombol.disabled = true;
    try {
      const data = await panggil("/api/admin/books", kirimJson({
        title: title,
        author: author,
        category: category,
        isbn: cekIsbn.nilai,
        total: total,
        synopsis: synopsis
      }));

      let galatSampul = "";
      try {
        await unggahSampul(data.book.id, sampulTambah);
      } catch (g) {
        galatSampul = " Tetapi sampul gagal diunggah: " + g.message;
      }

      tutup(modalTambah);
      toast('"' + data.book.title + '" ditambahkan sebagai ' + data.book.code + "." + galatSampul,
        galatSampul !== "");
      kosongkanFilter();
      await muat();
    } catch (galat) {
      toast(galat.message, true);
    } finally {
      tombol.disabled = false;
    }
  });

  // ---------------- ubah dan hapus (tombol di baris) ----------------
  let bukuDiubah = null;

  badan.addEventListener("click", function (e) {
    const tombol = e.target.closest("button[data-aksi]");
    if (!tombol) return;
    const b = daftar.find(function (x) { return x.id === Number(tombol.closest("tr").dataset.id); });
    if (!b) return;

    if (tombol.dataset.aksi === "edit") {
      bukuDiubah = { id: b.id };
      document.getElementById("eId").value = b.code;
      document.getElementById("editBookSub").textContent = b.code + " \u2022 " + b.title;
      document.getElementById("eJudul").value = b.title;
      document.getElementById("eSynopsis").value = b.synopsis || "";
      document.getElementById("ePenulis").value = b.author;
      document.getElementById("eKategori").value = KATEGORI_LAYAR[b.category] || "";
      document.getElementById("eStok").value = b.total;
      inputIsbnUbah.value = b.isbn || "";
      document.getElementById("eStatus").value = b.status === "available" ? "Tersedia" : "Dipinjam";
      document.getElementById("eStatus").disabled = true;
      sampulUbah.reset();
      sampulUbah.tampil(urlSampul(b.cover));   // tampilkan sampul yang sekarang
      buka(modalUbah);
    } else {
      document.getElementById("deleteId").value = b.id;
      document.getElementById("deleteSub").textContent = b.code + " \u2022 " + b.title;
      buka(modalHapus);
    }
  });

  formUbah.addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!bukuDiubah) return;
    const title = document.getElementById("eJudul").value.trim();
    const synopsis = document.getElementById("eSynopsis").value.trim();
    const author = document.getElementById("ePenulis").value.trim();
    const category = KATEGORI[document.getElementById("eKategori").value];
    const total = Number(document.getElementById("eStok").value);
    const cekIsbn = validasiIsbn(inputIsbnUbah.value);

    if (!title) { toast("Judul buku wajib diisi.", true); return; }
    if (!author) { toast("Nama penulis wajib diisi.", true); return; }
    if (!category) { toast("Pilih kategori buku.", true); return; }
    if (cekIsbn.galat) { toast(cekIsbn.galat, true); return; }
    if (!Number.isInteger(total) || total < 0) { toast("Jumlah stok tidak valid.", true); return; }

    const tombol = formUbah.querySelector('button[type="submit"]');
    tombol.disabled = true;
    try {
      await panggil("/api/admin/books/" + bukuDiubah.id, kirimJson({
          title: title,
          author: author,
          category: category,
          isbn: cekIsbn.nilai,
          total: total,
          synopsis: synopsis
      }));

      let galatSampul = "";
      try {
        await unggahSampul(bukuDiubah.id, sampulUbah);
      } catch (g) {
        galatSampul = " Tetapi sampul gagal diunggah: " + g.message;
      }

      tutup(modalUbah);
      toast("Perubahan buku disimpan." + galatSampul, galatSampul !== "");
      await muat();
    } catch (galat) {
      toast(galat.message, true);
    } finally {
      tombol.disabled = false;
    }
  });

  formHapus.addEventListener("submit", async function (e) {
    e.preventDefault();
    const id = document.getElementById("deleteId").value;
    const tombol = formHapus.querySelector('button[type="submit"]');
    tombol.disabled = true;
    try {
      await panggil("/api/admin/books/" + id + "/delete", { method: "POST" });
      tutup(modalHapus);
      toast("Buku dihapus dari katalog.");
      await muat();
    } catch (galat) {
      tutup(modalHapus);
      toast(galat.message, true);
    } finally {
      tombol.disabled = false;
    }
  });

  // ---------------- mulai ----------------
  bacaUrl();
  muat();
})();


function setupSynopsisCounter(textareaId) {
    const textarea = document.getElementById(textareaId);

    if (!textarea) return;

    const counter = document.createElement("small");
    counter.className = "muted synopsis-counter";

    textarea.insertAdjacentElement("afterend", counter);

    function updateCounter() {
        const total = textarea.value.length;

        counter.textContent = `${total.toLocaleString("id-ID")} / 10.000 karakter`;

        counter.style.color = total >= 10000
            ? "#dc2626"
            : "#94a3b8";
    }

    textarea.addEventListener("input", updateCounter);
    updateCounter();
}

setupSynopsisCounter("bSynopsis");
setupSynopsisCounter("eSynopsis");
