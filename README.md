# STARPOP — K-pop Photocard Gacha
Demo gacha photocard rekaan untuk ujian. HTML, CSS dan JavaScript sahaja; tiada login, backend atau pembayaran.

## Ciri
- Pull 1 / Pull 10 dengan animasi.
- Kadar N 55%, R 30%, SR 12%, SSR 3%.
- SSR dijamin pada pull ke-50 jika 49 pull berturut-turut sebelumnya tiada SSR.
- Koleksi, tapisan rarity, kad berganda, Reset dan localStorage.
- Mod cerah/gelap dan simulasi 1,000 pull.
- Data rekaan berasingan di data/cards.json.

## Deploy automatik
GitHub Actions menjalankan deployment Cloudflare Pages apabila ada push ke `main`. Workflow: `.github/workflows/deploy.yml`. Ia menggunakan repository secrets `CLOUDFLARE_API_TOKEN` dan `CLOUDFLARE_ACCOUNT_ID`.

## Run di komputer
Jalankan dalam folder projek: `python -m http.server 8000`, kemudian buka http://localhost:8000. Perlu local server kerana browser fetch JSON tidak berfungsi dengan pasti melalui file://.

## Deploy manual ke Cloudflare Pages
1. Sambungkan repository GitHub ke Cloudflare Pages.
2. Framework preset: None.
3. Build command: kosong.
4. Build output directory: `/` (root).
5. Deploy. Ini laman statik, tiada build step diperlukan.

GitHub Pages juga boleh digunakan melalui Settings → Pages → Deploy from a branch → main → /(root).

## Tukar data
Edit data/cards.json. Setiap kad perlukan id unik, name, group, rarity (N/R/SR/SSR), initial dan title. Pastikan setiap rarity mempunyai sekurang-kurangnya satu kad.

## Nota
localStorage hanya tersimpan pada domain dan browser/peranti semasa. Simulasi tidak mengubah koleksi. Semua nama ialah rekaan; gunakan imej yang mempunyai kebenaran jika menambah gambar kelak.
