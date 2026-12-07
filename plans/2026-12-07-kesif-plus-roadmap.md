# KESIF+ — Tür/puan bazlı keşif ve rastgele öneri (2026-12-07)

Aktif plan. Sahip: root (review, TV kabulü). Kod: Sonnet subagent.

## Mevcut durum değerlendirmesi

- Search başlığındaki pusula (`.search-discover-btn`, `openDiscover`) mevcut
  Discover ekranını açar (`js/ui/screens/search/discover*`). Bu ekran kurulu
  addon kataloglarını gezer; tür listesi addon manifestindeki `genre` extra
  seçeneklerinden gelir. Addon az tür veriyorsa ekran da az tür gösterir —
  "derinlik yok" hissinin kök nedeni bu, UI değil veri kaynağı.
- "Nuvio DB" diye ayrı bir veritabanı yok. Kaynaklar: addon katalogları +
  TMDB. Derin kategori için doğru kaynak TMDB `/discover`.
- TMDB discover altyapısı zaten var:
  `js/ui/screens/collection/folderDetailScreenHelpers-03-set-tmdb-discover-param.js`
  `fetchTmdbSourceItems()` + `applyTmdbDiscoverFilters()` → `with_genres`,
  `vote_average.gte/lte`, `vote_count.gte`, `with_keywords`, yıl, dil, sağlayıcı.
  `mapTmdbListItem()` `imdbRating`'i (TMDB puanı) dolduruyor. Yeniden yazılmaz,
  ortak bir modüle taşınıp kullanılır.
- Gerçekçi sınırlar:
  - TMDB film türleri ~19, dizi ~16. "Tüm kategoriler" = bu türler +
    anahtar kelimeler (keyword). Alt türler (slasher, zombi, noel, erotik…)
    TMDB'de tür değil keyword.
  - Erotik: TMDB'de tür yok; `erotic`/`erotic movie` keyword'leri var.
    `include_adult=false` kalır (TMDB yetişkin içeriği zaten ayrı tutuyor).
    Keyword ID'leri kod içine gömülmez, `/search/keyword` ile çalışma anında
    bulunur.
  - Çocuk: `with_genres=10751` (Aile) / `16` (Animasyon) +
    `certification_country=US&certification.lte=PG`.
  - Puan aralığında `vote_count.gte` tabanı şart (varsayılan 100); yoksa 3 oy
    almış 10/10 çöp filmler gelir.
  - Rastgele: TMDB tek istekte en fazla sayfa 500 verir. Önce sayfa 1 ile
    `total_pages` alınır, sonra `1..min(total,500)` arasından rastgele sayfa
    çekilip karıştırılır.

## Poster yüklenmeme hatası (mevcut Discover)

Belirti: odak sağ üstteyken sağ alt posterler gri kalıyor; odak sağ alta
gidince yükleniyor. Kod okumasıyla iki şüpheli var, TV'de ayırt edilmedi:

1. Discover kendi `data-src` hydrator'ını yalnız render/scroll/focus anında,
   o anki `getBoundingClientRect` ile çalıştırıyor. Hydrate, yerleşim
   (ekran giriş animasyonu / grid genişlemesi) oturmadan koşarsa sonradan
   tekrar tetiklenmiyor → kart `data-src` ile kalıyor.
2. Çift sahiplik: `restoreLoadedDiscoverPosters` yüklü `<img>`'yi
   `replaceChild` ile taşıyınca global `tvArtworkLazyLoader` MutationObserver'ı
   onu yeni sanıp `src`'yi şeffaf piksele çeviriyor ve IntersectionObserver'a
   bırakıyor (`data-src` yok, host TMDB). Görünür olmayan kart gri kalıyor.

Teşhis (TV, CDP): gri kartlarda `data-src` var mı, `src` şeffaf GIF mi,
`data-artwork-lazy`/`data-artwork-pending` var mı. (1) ise `data-src`, (2) ise
şeffaf GIF + `artworkLazy=1` görülür. Düzeltme tek sahiplik: Discover posterleri
ya tamamen kendi hydrator'ında (lazy loader `.discover-card` altını atlar) ya da
tamamen lazy loader'da. Tahminle kod değiştirilmez, önce TV'de ölçülür.

## Fazlar

### F0 — Poster hatası teşhis + düzeltme (root, TV gerekli)

<<<<<<< Updated upstream
=======

> > > > > > > Stashed changes

- CDP ile yukarıdaki dump. Kök neden bulununca tek sahiplik düzeltmesi.
- Kabul: TV'de odak ilk satırdayken görünür tüm kartlar ≤2 sn içinde dolu.

### F1 — Discover posterlerine puan rozeti (Sonnet)

<<<<<<< Updated upstream
=======

> > > > > > > Stashed changes

- `discoverScreenMethods-01` kart markup'ına Home'daki `.home-poster-rating`
  (★ x.x, sol üst) eklenir. `homeImdbRatingsVisibility === "HIDE_ALL"` ise yok.
- Veri: `item.imdbRating` (addon) — yoksa rozet basılmaz, ek istek atılmaz.
- CSS: mevcut `.home-poster-rating` kuralı yeniden kullanılır; gerekirse
  `.seeall-card-poster-wrap` için `position: relative`.

### F2 — KESIF+ ekranı MVP (Sonnet)

<<<<<<< Updated upstream
=======

> > > > > > > Stashed changes

- Giriş: Search başlığında pusulanın yanına ikinci ikon
  (`.search-explore-btn`, `data-action="openExplore"`), route `explore`
  (router'da lazy route, `discover` örneği gibi).
- Veri katmanı: `js/core/tmdb/tmdbDiscover.js` (yeni, saf modül):
  - `fetchTmdbGenres(mediaType)` → `/genre/{movie|tv}/list`, dil ayarına göre,
    oturum içi bellek cache.
  - `discoverTitles({ mediaType, genreIds, ratingMin, ratingMax, minVotes,
<<<<<<< Updated upstream
mode: "browse"|"random", page })` → mevcut `applyTmdbDiscoverFilters` +
    \=======
    mode: "browse"|"random", page })`→ mevcut`applyTmdbDiscoverFilters` +

> > > > > > > Stashed changes
> > > > > > > `mapTmdbListItem` kullanır. Random modda `total_pages` + rastgele sayfa +
> > > > > > > Fisher–Yates karıştırma.

- `applyTmdbDiscoverFilters`/`mapTmdbListItem` collection helper'ından
  buraya taşınır ve collection tarafı buradan import eder (kopya yok).
- UI (vanilla JS, yeni dependency yok):
  - Üst şerit: Film/Dizi, tür çipleri (çoklu seçim; tüm TMDB türleri),
    puan alt sınırı (5,6,7,8), puan üst sınırı (opsiyonel), Mod: Göz at / Rastgele.
  - "Karıştır" butonu: rastgele modda yeni sayfa çeker.
  - Grid: Discover'ın `seeall-card` markup'ı + F1 rozeti. Render penceresi
    sınırlı (ilk 40, odak sona yaklaşınca +20). Poster tek sahip: F0 kararı.
  - Kart OK → detay (`tmdb:<id>`, mevcut detay akışı).
  - D-pad: şerit ↔ grid, Back → Search. Odak kaybı yok.
- Testler: `tmdbDiscover.test.mjs` (URL parametreleri, vote_count tabanı,
  random sayfa sınırı ≤500, boş sonuç).

### F3 — Alt tür / keyword (Sonnet, F2 sonrası)

<<<<<<< Updated upstream
=======

> > > > > > > Stashed changes

- "Alt tür ara" girdisi: `/search/keyword?query=` → seçilen keyword'ler
  `with_keywords` olarak (virgül=VE, |=VEYA).
- Hazır kısayollar: Korku (27), Çocuk (10751+16, sertifika ≤PG),
  Erotik (keyword araması "erotic" → ID'ler çalışma anında).

### F4 — Kalıcılık (sonra)

<<<<<<< Updated upstream
=======

> > > > > > > Stashed changes

- Son filtreyi profil bazlı local store'a yaz; ekran açılınca geri yükle.
- Kaydedilmiş filtre ön ayarları. İhtiyaç görülmeden yapılmaz.

### F5 — TV kabulü (root)

<<<<<<< Updated upstream
=======

> > > > > > > Stashed changes

- lint/test/package:webos → LG kurulum → CDP ile: ikon odak, tür/puan seçimi,
  rastgele karıştır, posterlerin hepsi yükleniyor, detay aç/Back, `birkan`
  etiketi yok. Fiziksel kumanda varsa ölçüm sayılmaz.

## Riskler

<<<<<<< Updated upstream
=======

> > > > > > > Stashed changes

- TMDB anahtarı yoksa ekran açık hata mesajı verir, çökmez.
- TMDB puanı ≠ IMDb puanı; rozet "★" olarak gösteriliyor, kaynak karışık
  (addon=IMDb, TMDB ekranı=TMDB). Kullanıcı ayrım isterse etiketlenir.
- Erotik keyword sonuçlarının kalitesi TMDB etiketlemesine bağlı.

## Günlük

<<<<<<< Updated upstream
=======

> > > > > > > Stashed changes

- 2026-12-07: Plan yazıldı. F1+F2 Sonnet'e verildi. F0 TV teşhisi bekliyor.
- 2026-12-08: Sonnet F1+F2 teslim etti; root review + düzeltmeler:
  - Explore TMDB anahtarını enrichment toggle'ından değil doğrudan `TMDB_API_KEY`'den alıyor (TV'de toggle kapalı olduğu için ekran "TMDB is not configured" diyordu).
  - Router kök neden: `navigate` lazy route'u `.load` varlığıyla ayırıyordu; ExploreScreen'in kendi `load()`'u yüzünden ikinci girişte `mount of undefined`. Guard: `!Screen.mount && Screen.load` (routerMethods-02).
  - `#explore` div'i renderAppShell'e eklendi; tmdbDiscover testi `test:perf`'e eklendi.
  - catalog.nuvio.tv manifesti kontrol edildi: TMDB tabanlı, film 19 / dizi 16 tür, puan/rastgele/keyword yok → TMDB discover kararı doğrulandı.
  - Kontroller: npm test 6 grup 0 fail (tmdbDiscover 6/6 dahil), lint, prettier (yeni dosyalar), package:webos OK. LG'ye kuruldu.
  - TV CDP: Search'te pusulanın yanında ikon; Explore 19 tür, Horror+7+ +Random sonuç ve Karıştır çalışıyor; görünür 12/12 poster yüklü, 20/20 rozet; detay açma + Back aynı listeye ve karta dönüyor; D-pad grid↔şerit OK. Discover'da 20/20 rozet. `birkan` yok.
  - Açık: sentetik Back ile yalnız ilk Back çalışıyor, sonrakiler yutuluyor; aynı davranış Library'de de var → test aracı/route-return guard etkisi, gerçek kumandayla doğrulanmalı.
  - F0: Discover varsayılan açılışta gri poster yeniden üretilemedi (12/12 yüklü). Tekrar üretme adımı (hangi katalog/tür, kaydırma sonrası mı) kullanıcıdan gerekli.
  - Türkçe string'ler eklenmedi (İngilizce fallback). Commit yok.
- 2026-12-08 QA (Sonnet subagent, CDP screenshot, shots scratchpad'de): 10/10 senaryo PASS (ikon, filtreler, Horror 7+ Random, Shuffle, Dizi türleri, 140 öğeye kaydırma posterler dolu, min/max aralığı, detay↔Back, Discover rozet, boş durum). Konsol hatası yok. Root 3 ekranı gözle kontrol etti.
  - UX açıkları: seçili tür çipi ile odak halkası neredeyse aynı (Documentary/Western seçili vs Music odaklı ayırt edilmiyor); Min/Max seçiliyken görsel fark yok; Explore metinleri İngilizce; başlık altında çıplak "20" sayısı anlamsız.
  - F0: katalog değişiminde 1-5 poster <1,8 sn geçici gri, kalıcı gri yok; kullanıcının senaryosu üretilemedi.
- 2026-12-08 UX düzeltmeleri (root): seçili çip beyaz dolgu+koyu yazı, odak 4px halka+1.06 ölçek (ayırt ediliyor); Min/Max ayarlıyken seçili görünüyor; başlık altı "{{count}} yapım"; explore_* string'leri values + values-tr'ye eklendi (Keşfet+, En az/En çok ★, Hepsi, Popüler, Rastgele, Karıştır…); Explore TMDB isteklerinde uygulama dilini kullanıyor (tür adları ve başlıklar Türkçe). Test/lint/package OK, LG'de screenshot ile doğrulandı (shots/11_fixed_chips.png). Arama ikonunun ince odak halkası pusulayla ortak stil, dokunulmadı. Commit yok.
- 2026-12-08 F3 (kısmi): Keşfet+'a Erotik çipi (TMDB keyword 256466|190370|155477|302868|298666, OR; seçiliyken oy alt sınırı 20; include_adult=false). tmdbDiscover keywordIds parametresi + test (7/7). Yetişkin anahtarı kullanıcı isteğiyle eklenmedi; profil kısıtı yok. LG'de doğrulandı: çip seçili, 20 sonuç, 12/12 poster yüklü (shots/15_erotic.png). Türkçe başlığı olmayanlar orijinal dilde (Çince/Korece) görünüyor. Commit yok.
- 2026-12-08: Keşfet+ tür çipleri (Erotik dahil) uygulama diline göre alfabetik (localeCompare). Lint/test/package OK, LG'ye kuruldu. TV'de sıralama okunamadı: test sırasında TV'de fiziksel kumanda kullanımı oldu (detay sayfası açıldı), ölçüm bırakıldı; sıralama Node'da tr locale ile doğrulandı. Commit yok.
- 2026-12-08: Nymphomaniac sorusu: TMDB türü Dram(+Gizem), erotic anahtar kelimesi yok; Vol I softcore ile listedeydi ama Popüler sırada 319. Erotik anahtar kelimelerine eroticism(1664), nymphomaniac(9838), bdsm(158713), unsimulated sex(282903) eklendi (genel 'sex' gürültü yüzünden alınmadı); ~670 film. Mod çipi Popüler → En çok oylanan (vote_count.desc) → Rastgele; En çok oylananda Nymphomaniac Vol I 11., Vol II 13. (TMDB API ile doğrulandı). Test 8/8, lint, package OK, LG'ye kuruldu; TV'de ekran kontrolü yapılmadı (TV başkası tarafından kullanılıyor olabilir). Commit yok.
