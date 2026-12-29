UZBDUO — BOT + MINI APP (INTEGRATION BUILD)

FAYLLAR
- server.js   Node.js backend, Telegram bot webhook va API
- index.html  mavjud UzbDuo Mini App interfeysi
- .env.example server muhit o'zgaruvchilari namunasi

TALABLAR
- Node.js 18 yoki yangiroq
- HTTPS domen (Telegram Mini App va webhook uchun)
- Hosting serverda doimiy disk yoki keyinroq ulanishi mumkin bo'lgan DB

SOZLASH
1. Uch faylni bir papkaga joylang.
2. .env.example qiymatlarini hostingning Environment Variables bo'limiga ko'chiring.
3. BOT_TOKEN ga BotFather bergan haqiqiy tokenni kiriting. Tokenni HTMLga yoki ommaviy kodga yozmang.
4. ADMIN_TELEGRAM_IDS=8675023286 qoldiring.
5. MINI_APP_URL ga index.html ochiladigan to'liq HTTPS URL kiriting.
6. PUBLIC_BASE_URL ga serverning asosiy HTTPS domenini kiriting.
7. TELEGRAM_WEBHOOK_SECRET ni uzun, tasodifiy va faqat A-Z, a-z, 0-9, _ yoki - belgilaridan tuzilgan qiymatga almashtiring.
8. Serverni `node server.js` bilan ishga tushiring. PUBLIC_BASE_URL va TELEGRAM_WEBHOOK_SECRET bo'lsa, server Telegram webhook'ini o'zi o'rnatishga urinadi.
9. Admin va mijoz botga kirib /start bosishi kerak. Shundan keyin bot ularga xabar yubora oladi.

BOT MENYUSI
- /start — salomlashuv va menyu
- Mahsulot topish / Mini App — Mini App tugmasi
- Buyurtmalarim — oxirgi buyurtmalar
- FAQ — savol-javoblar
- Biz haqimizda — xizmat haqida
- Support — keyingi oddiy xabarlar umumiy support chatiga yoziladi
- Pinduoduo mahsulot havolasi — Mini App'ni shu havola bilan ochadigan tugma
- Asosiy admin uchun: /reply TELEGRAM_ID xabar matni — bot orqali mijozga support javobi

MUHIM CHEKLOVLAR
- Telegram bot mijoz qurilmasida Mini App'ni majburan avtomatik ocholmaydi. Telegram xavfsizlik sababli foydalanuvchi bot yuborgan Web App tugmasini o'zi bosishi kerak. Tugma bosilganda mahsulot havolasi Mini App ichida oldindan to'ldiriladi.
- Pinduoduo API ulanmagan. Havoladan mahsulot rasmi, nomi va narxi avtomatik olinmaydi; so'rov admin ko'rib chiqishi uchun ochiladi.
- Click/Payme, cargo API va Pinduoduo API bu versiyada ulanmagan.
- data.json fayli ishlatiladi. Bepul hosting qayta ishga tushganda faylni o'chirishi mumkin. Haqiqiy mijozlar uchun doimiy disk yoki boshqariladigan ma'lumotlar bazasi shart.
- Bot xabarlari faqat mijoz yoki admin botda /start bosganidan keyin yetib boradi.
- Deploydan oldin real token bilan Telegram webhook va Mini App imzosini alohida sinash zarur. Hozirgi tekshiruv lokal sintaksis va webhook endpointining bazaviy testidir, Telegram bilan real xabar almashish testi emas.
