# MeCart themes

دليل بناء ثيم. الثيم **بيانات وستايل فقط** (بدون JavaScript)، ولذلك نفس الصيغة تصلح لفريق المنصة وللمطورين الخارجيين.

## البدء

```powershell
npm run theme:new -- --id my-theme
```

```powershell
npm run theme:build
```

```powershell
npm run theme:check
```

`theme:new` ينسخ ثيم `souq` (أو `--from <id>`). `npm start` و`npm run build` يشغلان `theme:build` تلقائيًا، لكن بعد أي تعديل أثناء تشغيل `npm start` أعد تشغيل `theme:build`.

## الملفات

| الملف | المحتوى |
|---|---|
| `theme.json` | الهوية: `id`، `version`، `engine`، الاسم والوصف ar/en، المطور، التصنيفات، أيقونة، و`preset` الألوان والأشكال |
| `templates/home.json` | أقسام الصفحة الرئيسية بالترتيب |
| `styles.css` | شكل الثيم |
| `theme.generated.ts` | **مولَّد، لا تعدله** |

العقد الكامل في [`_sdk/theme.types.ts`](_sdk/theme.types.ts).

## القوالب

كل عنصر في `sections` له `kind` من الأنواع المدعومة: `classic_hero, hero, hero_slider, products, product_carousel, banner, features, brands, categories, categories_grid, testimonials, countdown, newsletter, stats, cta_full, video, video_carousel, markdown`.

- الحد: 16 قسمًا، منها 8 أقسام منتجات.
- `source` المسموح: `featured, latest, offers, bestsellers`.
- ممنوع `productIds` و`categoryId` و`markdownContent` لأنها تخص متجرًا بعينه.
- الروابط: `/menu` أو `/account` مع query فقط. الصور: `https://` أو `/assets/`.
- قسم `hero` بدون عنوان يأخذ اسم المتجر ووصفه وبانره. ولا يظهر إذا كان المتجر أوقف "بانر الرئيسية".

## الستايل

- كل selector يبدأ بـ `[data-theme="<id>"] .storefront-wrapper`، فلا يتأثر الأدمن ولا POS.
- استخدم متغيرات المتجر (`--primary-color`، `--card-bg`، `--border-color`، `--radius-box`) بدل ألوان ثابتة، حتى تظل هوية التاجر هي الحاكمة.
- ممنوع: `@import`، روابط خارجية أو `data:` في `url()`، الـescapes (`\`)، وأي تعديل على checkout أو الدفع.
- `@keyframes` يبدأ اسمه بـ `<id>-`.
- راجع 390px و768px و1440px، بالعربي والإنجليزي.

## ما يفعله `theme:build`

يولّد `registry.generated.ts` و`<id>/theme.generated.ts`، وإذا وُجد ريبو الباك بجانب الفرونت يولّد `AppDAL/Entities/ThemeCatalog.generated.cs`. ارفع ملفات الريبوين معًا، وانشر الباك أولًا.

## تقديم ثيم

- **فريق المنصة:** Pull Request بمجلد الثيم والملفات المولَّدة، بعد نجاح `theme:check`.
- **مطور خارجي:** حاليًا يرسل مجلد الثيم للمنصة للمراجعة. الرفع المباشر من لوحة المنصة **لم يُبنَ بعد**، وسيعيد تنفيذ نفس الفحوص على السيرفر. فحوص `theme:check` وحدها ليست حماية لكود لم يراجَع.

## التجربة محليًا

شغّل الباك على قاعدة محلية منفصلة (LocalDB) وأوقف واتساب (`WhatsAppGateway__IsEnabled=false`)، ثم `npm start`، وأنشئ متجر تجربة واختر الثيم من: إعدادات المتجر ← الرئيسية والأقسام. وزر "استخدم ألوان وأشكال الثيم" يطبق الـ`preset`.
