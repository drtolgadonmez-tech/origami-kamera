# OriCam

OriCam (origami + kamera): telefon kamerasıyla katlanan kâğıdı tanıyan, üstüne artırılmış gerçeklik (AR) kat çizgileri çizen ve adımın doğru yapılıp yapılmadığını kontrol eden origami rehberi. Hedef kitle: herkes.

**Canlı adres:** https://drtolgadonmez-tech.github.io/origami-kamera/

## Kâğıt hazırlığı

Kare bir kâğıdın köşelerine kalın, koyu keçeli kalemle çizin (2–3 cm boyunda, köşeden ~1 cm içeride):

| Yüz | Sağ üst | Sol alt |
|---|---|---|
| Ön | Yıldız | İçi boş kare |
| Arka (kitap sayfası gibi çevrilince) | Dolu üçgen | İçi boş daire |

Böylece dört fiziksel köşenin her birinde tek bir işaret olur; görünen işaret hem köşeyi hem de üstteki yüzü söyler.

## Yol haritası

1. ✅ Kamera testi — kâğıt + işaret tanıma, yüz ve dönüş tespiti, örnek AR çizgisi
2. AR katman — adım adım kat çizgisi ve oklar
3. İlk model: bardak (işaret konumlarıyla adım doğrulama)
4. Model kütüphanesi — kolay / orta / zor geleneksel modeller (FOLD uyumlu JSON)
5. Yazdırılabilir şablon
6. PWA (ana ekrana ekleme), gerekirse Capacitor ile mağaza uygulaması

## Dosyalar

- `index.html` — arayüz
- `js/core.js` — algılama çekirdeği (OpenCV.js): kâğıt, işaretler, yönlendirme, homografi
- `js/app.js` — kamera döngüsü, fotoğraf modu, AR çizimi
- `tests/test-core.js` — sentetik sahnelerle algılama testleri (`npm install && npm test`)

## Lisans notu

Yalnızca geleneksel (telifsiz) modeller kullanılır; tüm diyagram ve adım verileri bu projede sıfırdan hazırlanır.
