# DPX Development — Script Shop

## المتطلبات
- Node.js 18.17 أو أحدث
- Discord Webhook URL للقناة التي تستقبل الطلبات

## التشغيل على Windows
1. فك ضغط المشروع.
2. انسخ `.env.example` وسمّ النسخة `.env`.
3. افتح `.env` وعدّل `ADMIN_PASSWORD` و`SESSION_SECRET` وضع رابط Discord Webhook في `DISCORD_WEBHOOK_URL`.
4. افتح Terminal داخل مجلد المشروع وشغّل:
   ```bash
   npm install
   npm start
   ```
5. افتح الموقع: http://localhost:3000
6. لوحة الإدارة: http://localhost:3000/admin

## لوحة التحكم
- إضافة سكريبت مع صورة واسم ووصف وسعر وتصنيف.
- إضافة ونشر البوتات مع صورة واسم ووصف وسعر، مع التعديل والحذف.
- تعديل وحذف السكريبتات.
- المنتجات تحفظ في `data/products.json` والبوتات في `data/bots.json` والصور في `public/uploads`.

## الطلبات
يتم إرسال Embed إلى Discord من الخادم فقط، مع توضيح ما إذا كان الطلب Script أو Bot، ودعم Script Custom وBot Custom. رابط Webhook لا يُرسل إلى المتصفح.
لا ترفع ملف `.env` إلى GitHub ولا تشارك رابط Webhook مع أي شخص.

## النشر
عند النشر على استضافة HTTPS، اضبط `NODE_ENV=production`، واستعمل قيمة `SESSION_SECRET` قوية، وتأكد أن مجلد `data` و`public/uploads` قابلان للكتابة ومحفوظان بشكل دائم.
