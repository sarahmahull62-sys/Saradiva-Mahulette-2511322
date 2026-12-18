/* =====================================================
   SISTEM MONITORING SUHU RUANGAN
   Langkah 1: ISI DUA BARIS DI BAWAH INI
   (Supabase > Project Settings > API Keys / Data API)
   ===================================================== */
const SUPABASE_URL = "https://aqdnzgqkwrugrjlqfohy.supabase.co";
const SUPABASE_KEY = "sb_publishable_eJdQZLA9aqgJqqdikPEi3Q_2IB4hzfa";
// PENTING: jangan pernah memakai service_role / secret key di sini.

/* ---------- Pengaturan ---------- */
const NAMA_TABEL = "sensor_suhu_ruangan";
const BATAS_SUHU = 28;          // > 28 °C = Bahaya
const JUMLAH_DATA = 50;         // jumlah data terbaru yang diambil
const JUMLAH_GRAFIK = 30;       // jumlah titik pada grafik
const INTERVAL_REFRESH = 10000; // 10 detik

/* ---------- Elemen halaman ---------- */
const $ = (id) => document.getElementById(id);
const el = {
  koneksi: $("koneksi"), koneksiTeks: $("koneksiTeks"),
  suhu: $("nilaiSuhu"), lembab: $("nilaiLembab"),
  kartuStatus: $("kartuStatus"), status: $("nilaiStatus"),
  waktuUpdate: $("waktuUpdate"), pesan: $("pesan"),
  tabel: $("isiTabel"), tombol: $("btnRefresh")
};

/* ---------- Koneksi Supabase ---------- */
let db = null;
try {
  db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
} catch (e) {
  console.error(e);
}

/* ---------- Fungsi bantu ---------- */
function escapeHtml(teks) {
  return String(teks).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function formatWaktu(iso) {
  if (!iso) return "-";
  return new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "medium" });
}

function setKoneksi(keadaan, teks) {
  el.koneksi.className = "koneksi " + keadaan; // menghubungkan | terhubung | gagal
  el.koneksiTeks.textContent = teks;
}

function tampilkanPesan(teks, jenis) {
  el.pesan.hidden = !teks;
  el.pesan.textContent = teks || "";
  el.pesan.className = "pesan" + (jenis === "error" ? " error" : "");
}

function adalahBahaya(suhu) {
  return Number(suhu) > BATAS_SUHU;
}

/* ---------- Grafik (Chart.js) ---------- */
function buatGrafik(idCanvas, label, warna) {
  return new Chart($(idCanvas), {
    type: "line",
    data: {
      labels: [],
      datasets: [{
        label: label,
        data: [],
        borderColor: warna,
        backgroundColor: warna + "22",
        fill: true,
        tension: 0.3,
        pointRadius: 3
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: { legend: { display: true } },
      scales: {
        x: { ticks: { maxTicksLimit: 6, maxRotation: 0 } },
        y: { beginAtZero: false }
      }
    }
  });
}
const grafikSuhu = buatGrafik("grafikSuhu", "Suhu (°C)", "#0B2A5B");
const grafikLembab = buatGrafik("grafikLembab", "Kelembapan (%)", "#3B8BE6");

function isiGrafik(grafik, label, data) {
  grafik.data.labels = label;
  grafik.data.datasets[0].data = data;
  grafik.update();
}

/* ---------- Tampilan ---------- */
function tampilkanKartu(baris) {
  el.suhu.textContent = Number(baris.suhu).toFixed(1);
  el.lembab.textContent = Number(baris.kelembaban).toFixed(1);

  // Aturan dari manual book: <= 28 Aman, > 28 Bahaya
  if (adalahBahaya(baris.suhu)) {
    el.kartuStatus.className = "kartu kartu-status bahaya";
    el.status.textContent = "Bahaya: Suhu Panas!";
  } else {
    el.kartuStatus.className = "kartu kartu-status aman";
    el.status.textContent = "Aman (Normal)";
  }
  el.waktuUpdate.textContent = "Terakhir diperbarui: " + new Date().toLocaleTimeString("id-ID");
}

function kosongkanKartu() {
  el.suhu.textContent = "--";
  el.lembab.textContent = "--";
  el.kartuStatus.className = "kartu kartu-status netral";
  el.status.textContent = "Menunggu data";
}

function tampilkanTabel(daftar, adaWaktu) {
  el.tabel.innerHTML = daftar.map((b, i) => {
    const bahaya = adalahBahaya(b.suhu);
    const alarm = b.status_alarm ? escapeHtml(b.status_alarm) : (bahaya ? "Bahaya" : "Normal");
    return `<tr>
      <td>${i + 1}</td>
      <td>${Number(b.suhu).toFixed(1)}</td>
      <td>${Number(b.kelembaban).toFixed(1)}</td>
      <td><span class="lencana ${bahaya ? "bahaya" : ""}">${alarm}</span></td>
      <td>${adaWaktu ? formatWaktu(b.created_at) : "-"}</td>
    </tr>`;
  }).join("");
}

/* ---------- Ambil data dari Supabase ---------- */
async function ambilData() {
  // Coba urutkan berdasarkan created_at. Jika kolom belum ada, ambil tanpa urutan.
  let adaWaktu = true;
  let hasil = await db.from(NAMA_TABEL).select("*")
    .order("created_at", { ascending: false }).limit(JUMLAH_DATA);

  if (hasil.error && hasil.error.code === "42703") { // kolom created_at tidak ada
    adaWaktu = false;
    hasil = await db.from(NAMA_TABEL).select("*").limit(JUMLAH_DATA);
  }
  return { ...hasil, adaWaktu };
}

async function muatData() {
  el.tombol.disabled = true;

  if (!db || SUPABASE_URL.includes("ISI-PROJECT-ID") || SUPABASE_KEY.startsWith("ISI_")) {
    setKoneksi("gagal", "Belum dikonfigurasi");
    tampilkanPesan("Isi SUPABASE_URL dan SUPABASE_KEY di bagian atas script.js terlebih dahulu.", "error");
    el.tombol.disabled = false;
    return;
  }

  const { data, error, adaWaktu } = await ambilData();

  if (error) {
    setKoneksi("gagal", "Koneksi gagal");
    tampilkanPesan("Gagal mengambil data: " + error.message +
      ". Periksa URL, key, nama tabel, dan kebijakan RLS (SELECT).", "error");
    el.tombol.disabled = false;
    return;
  }

  setKoneksi("terhubung", "Database terhubung");

  if (!data || data.length === 0) {
    tampilkanPesan("Database terhubung, tetapi belum ada data. Nyalakan alat ESP32 atau tambahkan data uji.");
    kosongkanKartu();
    el.tabel.innerHTML = '<tr><td colspan="5" class="tabel-info">Belum ada data sensor.</td></tr>';
    isiGrafik(grafikSuhu, [], []);
    isiGrafik(grafikLembab, [], []);
    el.tombol.disabled = false;
    return;
  }

  tampilkanPesan("");

  // data[0] = paling baru. Tanpa created_at, urutan dari database dianggap apa adanya.
  tampilkanKartu(data[0]);
  tampilkanTabel(data, adaWaktu);

  // Grafik: ambil titik terbaru, urutkan dari lama ke baru
  const titik = data.slice(0, JUMLAH_GRAFIK).reverse();
  const label = titik.map((b, i) =>
    adaWaktu ? new Date(b.created_at).toLocaleTimeString("id-ID") : "#" + (i + 1));
  isiGrafik(grafikSuhu, label, titik.map((b) => Number(b.suhu)));
  isiGrafik(grafikLembab, label, titik.map((b) => Number(b.kelembaban)));

  el.tombol.disabled = false;
}

/* ---------- Jalankan ---------- */
el.tombol.addEventListener("click", muatData);
muatData();
setInterval(muatData, INTERVAL_REFRESH);
