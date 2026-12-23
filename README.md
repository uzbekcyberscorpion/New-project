# O‘zbekona — import, ombor, savdo va qarzlar boshqaruvi

Xorijdan (Xitoy, Turkiya, BAA va boshqalar) tovar olib kelib, O'zbekistonda sotadigan
tadbirkorlar uchun boshqaruv tizimi. Zavodga buyurtma berilgan kundan to tovar sotilib,
puli kassaga tushguncha hamma narsa bitta joyda.

## Imkoniyatlar

| Bo'lim | Nima qiladi |
|---|---|
| **Partiyalar (import)** | Xorijiy ta'minotchiga buyurtma, holatini kuzatish (buyurtma → yo'lda → bojxonada → qabul), transport, bojxona, broker va boshqa xarajatlar |
| **Tannarx** | Qabul qilishda har bir tovarning **to'liq tannarxi** avtomatik hisoblanadi: xarid narxi × kurs + qo'shimcha xarajatlar ulushi (qiymat yoki miqdor bo'yicha). Tiyin ham yo'qolmaydi |
| **Ombor** | FIFO bo'yicha partiyalar, bir nechta ombor yoki do'kon, ko'chirish, inventarizatsiya, kam qolgan tovarlar |
| **Sotuv** | Chakana va ulgurji narx, chegirma, qisman to'lov, nasiya, qarz limiti, boshqa valyutada sotish, chek chop etish, bekor qilish |
| **Mijozlar va qarzlar** | Har bir mijozning qarzi valyutalar bo'yicha, to'lovlar tarixi, boshqa valyutada to'lab qarz yopish |
| **Ta'minotchilar** | Biz qancha qarzmiz, avanslar, to'lovlar (masalan, USD hisobdan yuan qarzini yopish) |
| **Kassa** | Naqd, karta va bank hisoblari, xarajatlar, valyuta ayirboshlash. Kassa hech qachon manfiyga tushmaydi |
| **Rahbar paneli** | Bugungi va oylik savdo, yalpi va sof foyda, qarzlar, yo'ldagi partiyalar, ombordagi tovar qiymati |
| **Har bir partiya bo'yicha foyda** | Qancha sotildi, qancha foyda qilindi, omborda qancha qoldi |
| **Xodimlar** | Egasi, administrator, hisobchi, omborchi, sotuvchi. Sotuvchi tannarx va foydani ko'rmaydi |

## Ishonchlilik va xavfsizlik

- **Pul hisobida xato yo'q:** barcha summalar aniq o'nlik sonlarda (`numeric` + `decimal.js`), JavaScript kasr xatolari yo'q.
- **Hech narsa yo'qolmaydi:** ombor harakatlari, qarzlar va kassa harakatlari faqat yoziladigan jurnallarda saqlanadi. Xato teskari yozuv bilan tuzatiladi, tarix saqlanib qoladi.
- **Yarim-yorti amal yo'q:** har bir hujjat (sotuv, qabul, to'lov) bitta tranzaksiyada bajariladi. Biror qadam bajarilmasa, hech narsa o'zgarmaydi.
- **Bir vaqtda ishlash xavfsiz:** bir nechta sotuvchi bir vaqtda bitta tovarni sotsa ham qoldiq manfiyga tushmaydi, qarz limiti va kassa qoldig'i buzilmaydi (qatorlarni bloklash, testlar bilan tekshirilgan).
- **Tashkilotlar ajratilgan:** har bir kompaniya faqat o'z ma'lumotini ko'radi.
- **Kirish xavfsizligi:** parollar `scrypt` bilan xeshlanadi, 5 ta noto'g'ri urinishdan keyin hisob bloklanadi, sessiya tokeni bazada xesh ko'rinishida saqlanadi, cookie `httpOnly`.
- **Audit jurnali:** kim, qachon, nima qilgani yoziladi.

## Texnologiyalar

Next.js 16 (React 19), TypeScript, PostgreSQL, Drizzle ORM, Zod, Tailwind CSS, Vitest.

## Ishga tushirish (dasturchi uchun)

```bash
# 1. PostgreSQL bazasi kerak (mahalliy yoki Neon)
cp .env.example .env            # DATABASE_URL ni to'g'rilang
npm install
npm run db:migrate              # jadvallarni yaratish
npm run dev                     # http://localhost:3000
```

Keyin `/register` sahifasida kompaniyani ro'yxatdan o'tkazing.

### Testlar

```bash
createdb importer_test          # alohida test bazasi
npm test                        # barcha biznes qoidalar, xavfsizlik va parallel holatlar
```

`TEST_DATABASE_URL` orqali boshqa test bazasini ko'rsatish mumkin. Test har safar bazani noldan yaratadi.

### Sxemani o'zgartirish

`src/db/schema.ts` ni o'zgartiring, keyin `npm run db:generate` (yangi migratsiya fayli) va `npm run db:migrate`.

## Internetga joylash

`render.yaml` Render.com uchun tayyor. Ma'lumotlar bazasi sifatida Neon yoki Render PostgreSQL
ishlatiladi; `DATABASE_URL` ni Render sozlamalarida kiriting. Har ishga tushishda migratsiyalar avtomatik bajariladi.

## Loyiha tuzilishi

```
src/db/schema.ts         — ma'lumotlar bazasi sxemasi
src/server/              — biznes mantiq (UI'dan mustaqil, to'liq test qilingan)
  shipments.ts           — partiyalar va tannarx hisoblash
  inventory.ts           — FIFO ombor, inventarizatsiya, ko'chirish
  sales.ts               — sotuv va bekor qilish
  payments.ts            — to'lovlar, kassa, qarzlar
  reports.ts             — rahbar paneli
  auth.ts, permissions.ts — kirish va ruxsatlar
src/app/                 — sahifalar (Next.js)
tests/                   — avtomatik testlar
```

## Keyingi bosqichlar

- Telegram bot: qarz eslatmalari, kunlik hisobot egasiga
- Rus va ingliz tillari (chet elga sotish uchun)
- Excel'ga eksport va Excel'dan tovarlarni import qilish
- Tashkilot uchun vaqt mintaqasi sozlamasi (hozir Toshkent vaqti)
- Mijozlarga qaytarilgan tovar (qisman qaytarish)
- Click / Payme integratsiyasi

## Android ilovasi (APK)

`android/` papkasida O‘zbekona uchun Android ilovasi bor. U serverdagi tizimni to'liq ekranda ochadi; ma'lumotlar telefonda emas, serverda saqlanadi.

- Birinchi ochilishda server manzili so'raladi (masalan `kompaniya.onrender.com`). Keyinchalik uni menyudagi "Server manzili" bandidan o'zgartirish mumkin.
- Internetdagi server uchun faqat `https` ishlaydi. Oddiy `http` faqat ofisdagi ichki tarmoq manzillariga (192.168.x.x, 10.x.x.x) ruxsat etiladi.
- Chop etish tugmasi telefonning chop etish va PDF oynasini ochadi.

Yig'ish (Android SDK va JDK 17+ kerak):

```bash
cd android
echo "sdk.dir=/path/to/android-sdk" > local.properties
# imzolash kaliti: keystore.properties + .keystore fayli (repoga qo'shilmaydi!)
./gradlew assembleRelease                                     # manzil so'raladi
./gradlew assembleRelease -PserverUrl=https://kompaniya.onrender.com/  # manzil oldindan yozilgan
```

Natija: `android/app/build/outputs/apk/release/app-release.apk`.

Sayt orqali tarqatish: yangi APK'ni `public/download/Ozbekona.apk` ga nusxalang. Kirish sahifasidagi "Android ilovasini yuklab olish" tugmasi shu faylni beradi. Har yangi versiyada `versionCode` ni oshiring, aks holda ilova eski versiya ustiga o'rnatilmaydi.

**Muhim:** imzolash kalitini (`ozbekona-release.keystore` va `keystore.properties`) yo'qotmang. Ilovaning keyingi yangilanishlari faqat shu kalit bilan imzolansa, eski ilova ustiga o'rnatiladi.
