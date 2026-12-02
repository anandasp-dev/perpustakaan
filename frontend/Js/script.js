/* script.js — Bersihkan inisialisasi peminjamanChart agar tidak bentrok dengan database */
(function () {
  "use strict";

  if (window.lucide) lucide.createIcons();
  if (!window.Chart) return;

  const hari = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
  const datapengunjung = [130, 128, 143, 135, 160, 188, 156];

  const sumbuX = {
    grid: { display: false },
    border: { display: false },
    ticks: { font: { size: 9 }, color: "#94a3b8" }
  };

  function sumbuY(max, step) {
    return {
      min: 0,
      max: max,
      grid: { color: "#e5e7eb" },
      border: { display: false, dash: [4, 4] },
      ticks: { stepSize: step, font: { size: 9 }, color: "#94a3b8" }
    };
  }

  function gambar(id, konfigurasi) {
    const kanvas = document.getElementById(id);
    if (!kanvas) return;
    const lama = Chart.getChart(kanvas);
    if (lama) lama.destroy();
    new Chart(kanvas, konfigurasi);
  }

  // 1) Grafik Pengunjung (Statis)
  gambar("pengunjungChart", {
    type: "line",
    data: {
      labels: hari,
      datasets: [{
        data: datapengunjung,
        borderColor: "#2563eb",
        borderWidth: 1.5,
        pointRadius: 3,
        pointBackgroundColor: "#2563eb"
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { x: sumbuX, y: sumbuY(200, 50) }
    }
  });

  // (Catatan: peminjamanChart & donutChart sengaja dihapus dari sini 
  // karena sudah di-handle secara dinamis oleh admin-dashboard.js dari database!)
})();