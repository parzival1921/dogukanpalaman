# dogukanpalaman
Security policy

## İki kişilik rulet

İki kişinin oynadığı Avrupa ruleti. Masa iPad'de durur, herkes fişini kendi telefonundan koyar. İsterseniz ikiniz de aynı iPad'de oynayabilirsiniz. Her oyuncunun kendi rengi ve kendi bakiyesi vardır. Fişler sanaldır, gerçek para yoktur.

### Nasıl oynanır

**Telefonlarla**

1. Oyunu iPad'de açın. Ekranda bir kare kod çıkar.
2. İki telefonun kamerasını da bu koda tutun. Adınızı ve fiş renginizi seçip oturun.
3. iPad'de **Oyunu başlatın**'a basın.
4. Telefonunuzda fişinizi seçip masaya dokunun, bitince **Hazırım** deyin. İkiniz de hazır olunca top iPad'de döner.

**Tek ekranda**

1. **Bu ekranda oynayın**'ı seçin, adlarınızı yazıp masaya oturun.
2. Fişinizi masaya sürükleyin. İsterseniz önce fişe, sonra masaya da dokunabilirsiniz. İkiniz aynı anda bahis koyabilirsiniz.
3. **Çevir**'e basın ya da tekeri parmağınızla savurun.

Oyunun ortasında da birinden öbürüne geçebilirsiniz. Seçenek sağ üstteki ayarlardadır.

Çizginin üstüne konan fiş iki sayıyı, köşeye konan dört sayıyı kapsar. Ödeme tablosu, krupiye sesi, adlar ve yeni oyun sağ üstteki ayarlardadır.

Fişi biten oyuncu yeniden fiş alabilir. Alınan her fiş hesaba geçer, kimin önde olduğu buna göre yazılır.

### iPad'e kurmak

Sayfayı bir adreste yayınlayın, Safari'de açın ve **Paylaş → Ana Ekrana Ekle** deyin. Oyun kendi simgesiyle tam ekran açılır. İlk açılıştan sonra tek ekranda oynamak için internet gerekmez.

Yayınlamak için GitHub Pages yeter: **Settings → Pages → Deploy from a branch**. Derleme adımı yoktur, dosyalar olduğu gibi çalışır.

Bilgisayarda denemek için:

```
python3 -m http.server
```

Sonra `http://localhost:8000` adresini açın.

### Telefonlar masaya nasıl bağlanıyor

Uygulama kurmak ya da hesap açmak gerekmez, ücreti yoktur. iPad ve telefonlar herkese açık dört ücretsiz aktarma sunucusuna (MQTT) aynı anda bağlanır. Biri çökerse oyun öbürlerinden sürer. Bu sunucular başkalarınındır ve kesintisiz çalışma sözü vermezler.

Mesajlar masa kodundan türetilen bir anahtarla şifrelenir, sunucular içeriği göremez. Çekilen sayı top durana kadar telefonlara gönderilmez.

Cihazların aynı ağda olması gerekmez ama hepsinde internet olmalıdır. Sunucuların listesi `js/link.js` dosyasının başındadır.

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
| `js/board.js` | Masanın baskısı (iPad ve telefon aynı çizimi kullanır) |
| `js/textures.js`, `js/stage.js` | Dokular, ışık ve kamera |
| `js/view.js` | Sahnenin tamamı ve canlandırmalar |
| `js/sound.js` | Sesler (kayıt dosyası yok, hepsi üretilir) |
| `js/save.js` | Oyunun kaydı |
| `js/app.js` | Dokunuşlar, arayüz, turun akışı |
| `js/link.js` | Telefonlarla iPad arasındaki şifreli hat |
| `js/host.js`, `js/phones.js` | iPad tarafı: yerler, gelen hamleler, oturma ekranı |
| `js/guest.js`, `t/` | Telefon tarafı: bağlantı ve telefon ekranı |
| `js/qr.js` | Kare kod |
| `sw.js`, `manifest.webmanifest` | Çevrimdışı çalışma ve ana ekran |

Ana sayfaya yeni bir dosya eklerseniz `sw.js` içindeki listeye de ekleyin. Yayına her gönderişte aynı dosyadaki `CACHE` numarasını artırın, ana ekrandaki uygulama yeni sürümü böyle fark eder.

### Testler

Node 20 veya üstü yeter, kurulacak paket yoktur:

```
node --test test/*.test.js
```

Testler ödemeleri, çekilişin eşitliğini, hesapların tutmasını, topun her atışta bir yuvada durmasını ve kaydı denetler. Telefonlar için de mesajların kaybolduğu bir hatta bütün ekranların aynı hesabı tuttuğuna, çekilen sayının erken gönderilmediğine bakılır.

### Kullanılanlar

- [three.js](https://threejs.org) r159, MIT lisansı (`vendor/three.LICENSE.txt`)
- [Limelight](https://fonts.google.com/specimen/Limelight) ve [Jost](https://fonts.google.com/specimen/Jost) yazı tipleri, SIL Open Font License 1.1 (`fonts/*.LICENSE.txt`)
