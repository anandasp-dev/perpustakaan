/* =========================================================
   UNIVERSAL RESPONSIVE TABLE ACCORDION
   Otomatis mengubah setiap baris tabel menjadi accordion
   pada layar HP/tablet tanpa mengubah script halaman.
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
    // 1. Prioritaskan kolom yang berisi judul buku atau nama admin
    for (let i = 0; i < cells.length; i++) {
      if (cells[i].querySelector(".book-title, .admin-name")) return i;
    }
    // 2. Jika kolom pertama adalah Kode / ID / No, gunakan kolom kedua sebagai judul ringkasan
    if (
      cells.length >= 3 &&
      /^(kode|id|no|#)$/i.test(headers[0] || "") &&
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
      tr.dataset.accInit = "1";

      const cells = Array.from(tr.children).filter(function (el) {
        return el.tagName === "TD";
      });
      if (!cells.length) return;

      // Lewati baris pesan kosong (colspan)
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

  // Event klik pada tombol panah biru atau area header baris saat mode mobile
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

  // Pantau perubahan tabel dinamis (AJAX / filter / pagination)
  const observer = new MutationObserver(function (mutations) {
    let perluCek = false;
    for (let i = 0; i < mutations.length; i++) {
      if (mutations[i].addedNodes.length > 0) {
        perluCek = true;
        break;
      }
    }
    if (perluCek) prosesSemuaTabel();
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      prosesSemuaTabel();
      observer.observe(document.body, { childList: true, subtree: true });
    });
  } else {
    prosesSemuaTabel();
    observer.observe(document.body, { childList: true, subtree: true });
  }
})();