# dogukanpalaman
Security policy

## İki kişilik rulet

Bir iPad'i aranıza koyup oynadığınız Avrupa ruleti. İki oyuncunun kendi rengi, kendi fişleri ve kendi bakiyesi vardır. Fişler sanaldır, gerçek para yoktur.

### Nasıl oynanır

1. Adlarınızı yazın, fiş renginizi ve kişi başı fişi seçip masaya oturun.
2. Fişinizi masaya sürükleyin. İsterseniz önce fişe, sonra masaya da dokunabilirsiniz. İkiniz aynı anda bahis koyabilirsiniz.
3. **Çevir**'e basın ya da tekeri parmağınızla savurun.

Çizginin üstüne konan fiş iki sayıyı, köşeye konan dört sayıyı kapsar. Ödeme tablosu, krupiye sesi, adlar ve yeni oyun sağ üstteki ayarlardadır.

Fişi biten oyuncu yeniden fiş alabilir. Alınan her fiş hesaba geçer, kimin önde olduğu buna göre yazılır.

### iPad'e kurmak

Sayfayı bir adreste yayınlayın, Safari'de açın ve **Paylaş → Ana Ekrana Ekle** deyin. Oyun kendi simgesiyle tam ekran açılır ve ilk açılıştan sonra internet istemez.

Yayınlamak için GitHub Pages yeter: **Settings → Pages → Deploy from a branch**. Derleme adımı yoktur, dosyalar olduğu gibi çalışır.

Bilgisayarda denemek için:

```
python3 -m http.server
```

Sonra `http://localhost:8000` adresini açın.

### Sonuç nasıl belirleniyor

Sayı, top atılmadan önce tarayıcının kriptografik rastgele sayı üretecinden gelir. 37 sayının hepsi eşit olasılıklıdır. Bakiyenin ya da bahislerin sonuca etkisi yoktur.

Topun yolu gerçek bir fizik hesabıdır. Top bilezikte döner, saptırıcılara ve bölmelere çarpar, bir yuvada durur. Tekerin başlangıç açısı, topun durduğu yuvaya çekilen sayı denk gelecek şekilde seçilir. Bu yüzden top son anda kaydırılmaz.

### Dosyalar

| Dosya | İçeriği |
| --- | --- |
| `js/rules.js` | Sayılar, bahis noktaları, ödemeler, çekiliş |
| `js/game.js` | Bakiyeler, bahisler, turlar |
| `js/physics.js` | Topun ve tekerin fiziği |
| `js/wheel.js`, `js/table.js`, `js/chips.js` | 3B teker, masa ve fişler |
| `js/textures.js`, `js/stage.js` | Dokular, ışık ve kamera |
| `js/view.js` | Sahnenin tamamı ve canlandırmalar |
| `js/sound.js` | Sesler (kayıt dosyası yok, hepsi üretilir) |
| `js/save.js` | Oyunun kaydı |
| `js/app.js` | Dokunuşlar, arayüz, turun akışı |
| `sw.js`, `manifest.webmanifest` | Çevrimdışı çalışma ve ana ekran |

Yeni bir dosya eklerseniz `sw.js` içindeki listeye de ekleyin.

### Testler

Node 20 veya üstü yeter, kurulacak paket yoktur:

```
node --test test/*.test.js
```

Testler ödemeleri, çekilişin eşitliğini, hesapların tutmasını, topun her atışta bir yuvada durmasını ve kaydı denetler.

### Kullanılanlar

- [three.js](https://threejs.org) r159, MIT lisansı (`vendor/three.LICENSE.txt`)
- [Limelight](https://fonts.google.com/specimen/Limelight) ve [Jost](https://fonts.google.com/specimen/Jost) yazı tipleri, SIL Open Font License 1.1 (`fonts/*.LICENSE.txt`)
