# Asisten Tugas TP

Aplikasi web untuk menyusun draf tugas kuliah (makalah, jurnal, artikel, PPT, dan lainnya) dengan halaman sampul berisi logo, nama, NIM, mata kuliah, dan prodi. Agen AI memakai Claude lewat kunci API Anda sendiri.

## Menjalankan

1. Pasang Node.js 18 atau lebih baru (https://nodejs.org).
2. Buat kunci API di https://console.anthropic.com lalu salin `.env.example` menjadi `.env` dan isi `ANTHROPIC_API_KEY`.
3. Di folder ini jalankan:

       npm start

4. Buka http://localhost:3000

Jika `index.html` dibuka langsung dengan klik dua kali, aplikasi tetap dapat dicoba dalam mode demo offline. Mode ini menghasilkan contoh kerangka dan draf tanpa API. Untuk penyusunan draf AI sungguhan, jalankan server dengan `npm start` dan isi `ANTHROPIC_API_KEY`.

## Deployment gratis dengan domain publik

Proyek ini sudah disiapkan untuk Render melalui [render.yaml](./render.yaml).

1. Buat akun di https://render.com.
2. Upload proyek ini ke repository GitHub baru.
3. Di Render pilih **New > Blueprint** lalu pilih repository tersebut.
4. Isi `ANTHROPIC_API_KEY` dan `ACCESS_CODE` saat diminta. Jangan masukkan kunci API ke dalam kode atau repository.
5. Klik **Apply** dan tunggu proses selesai.

Render akan memberikan domain gratis seperti `https://asisten-tugas-tp.onrender.com`. Domain tersebut dapat dibuka langsung di browser. Pada paket gratis, layanan dapat tidur setelah tidak digunakan dan perlu beberapa detik untuk aktif kembali.

## Deployment gratis dengan Vercel

Vercel Hobby juga dapat menjalankan aplikasi ini melalui endpoint serverless di folder `api/`.

1. Buka https://vercel.com/new dan masuk dengan GitHub.
2. Import repository `yurolabs-lgtm/asisten-tugas-tp`.
3. Klik **Deploy** tanpa mengubah build command.
4. Di **Settings > Environment Variables**, isi `ANTHROPIC_API_KEY` dan `ACCESS_CODE`.

Vercel akan memberikan domain gratis seperti `https://asisten-tugas-tp.vercel.app`.

Tidak ada paket yang perlu dipasang. Halaman memuat pustaka JSZip dari internet untuk membuat file .docx, jadi komputer perlu terhubung ke internet.

## Memakai dari HP atau dipasang untuk teman

- Ubah `HOST=0.0.0.0` di `.env`, dan isi `ACCESS_CODE` agar tidak sembarang orang memakai kuota API Anda.
- Untuk dipasang di internet, jalankan di layanan yang mendukung Node (VPS, Railway, Render, dan sejenisnya) dan isi variabel yang sama di pengaturan layanan itu. Pakai HTTPS.
- Biaya API ditanggung pemilik kunci. Atur `REQUESTS_PER_MINUTE` dan pasang batas pengeluaran di Console.

## Logo UNJ

Unggah sendiri file logo resmi lewat tombol Unggah logo. Logo tersimpan di peramban dan ikut masuk ke sampul .docx.

## Catatan

- Agen diminta tidak mengarang data, angka, atau kutipan. Tetap periksa semua sumber dan tulis ulang draf dengan gaya Anda sebelum dikumpulkan.
- Ikuti aturan integritas akademik dosen dan kampus.
