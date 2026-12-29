UZBDUO — O'RNATISH

0. Eski serverda data.json (haqiqiy buyurtmalar) bo'lsa, AVVAL uning nusxasini oling va uni server.js yoniga qo'ying.
   Supabase jadvali bo'sh bo'lsa, birinchi ishga tushishda avtomatik ko'chiriladi. (Render'da eski disk yangi deployda saqlanmasligi mumkin.)
1. Supabase > SQL Editor: supabase.sql ni ishga tushiring.
2. Loyihani GitHub'ga yuklang, Render'da Web Service yarating. Build: npm install, Start: npm start.
3. .env.example dagi o'zgaruvchilarni Render > Environment ga kiriting.
4. Deploydan keyin /health manzili "storage":"supabase" ko'rsatishi kerak. Logda setWebhook: OK chiqishi kerak.
5. Botga qayta /start bosing (eski klaviatura yangilanadi).
6. Admin paneli: Boshqaruv > Cargolar va Karta qo'shing. Mijoz manzilining indeksi yoki manzili cargo bilan
   aynan mos kelmasa, buyurtma rasmiylashtirilmaydi (loyihaning avvalgi qoidasi).

SUPABASE JADVALI: bitta — uzbduo_state (barcha ma'lumot bitta JSON hujjatda).
CHEKLOVLAR: faqat bitta server nusxasi (instance) ishlating; rasmlar ham shu hujjatda saqlanadi, buyurtma ko'payganda
alohida jadvallar va Storage'ga o'tish kerak. Render bepul tarifi uyqudan 1 daqiqagacha uyg'onadi.
Botdagi support faqat matn qabul qiladi (rasm/fayl — Mini App orqali). Admin botda xabarga "Reply" qiladi yoki /reply ID matn.
Pinduoduo, Click/Payme va cargo API ulanmagan.

TEST (npm test, Telegram va Supabase TAQLID qilingan):
BOT: /start, barcha menyu tugmalari, support Reply, Pinduoduo havolasi, /orders, /faq, /about — o'tdi.
MINI APP API: initData tekshiruvi, admin/mijoz huquqlari, support, buyurtma va holatlar, matn tahriri, saqlanish — o'tdi.
MINI APP UI (Chromium, taqlid SDK): mijoz va admin sahifalari ochildi, "Matnlar" saqlandi.
TEST QILINMAGAN: haqiqiy Telegram, haqiqiy Supabase, Render deploy, telefon/planshetdagi ko'rinish.

TELEFON: + ixtiyoriy, 7–15 raqam; 998 va 86 kodlari uzunligi alohida tekshiriladi. Oldin saqlangan manzil va buyurtmalar o'zgartirilmaydi.
