// Draws the cover image of each built-in theme (public/assets/themes/<slug>.png).
// All artwork is original vector drawing; colors, radii, font and card style follow the theme.
// Usage: node scripts/theme-covers.mjs   (needs Microsoft Edge or Chrome; set BROWSER_PATH to override)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public/assets/themes');

// ---------- product drawings (viewBox 100×100) ----------
const svg = body => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
const shadow = '<ellipse cx="50" cy="91" rx="30" ry="4" fill="#000" opacity=".12"/>';
const art = {
  milk: svg(`${shadow}<path d="M32 30l8-14h22l6 14v58H32z" fill="#fff" stroke="#d7dee8"/><path d="M40 16h22l6 14H32z" fill="#e8eef6"/><rect x="32" y="48" width="36" height="24" fill="#3b82c4"/><circle cx="50" cy="60" r="8" fill="#fff"/>`),
  juice: svg(`${shadow}<rect x="43" y="9" width="14" height="10" rx="2" fill="#2f855a"/><path d="M36 30c0-6 8-8 8-11h12c0 3 8 5 8 11v54a5 5 0 0 1-5 5H41a5 5 0 0 1-5-5z" fill="#f59e0b"/><rect x="36" y="44" width="28" height="26" fill="#fff7e6"/><circle cx="50" cy="57" r="9" fill="#f97316"/><path d="M50 48c2-6 8-6 8-6-1 5-4 6-8 6z" fill="#2f855a"/>`),
  apple: svg(`${shadow}<path d="M50 34c10-10 33-6 31 18-2 26-19 40-31 33-12 7-29-7-31-33-2-24 21-28 31-18z" fill="#dc3f34"/><path d="M50 34c0-10 3-16 9-19" stroke="#6b4226" stroke-width="4" fill="none"/><path d="M54 22c6-12 18-9 18-9-3 11-12 12-18 9z" fill="#3c9a5f"/><ellipse cx="34" cy="50" rx="5" ry="10" fill="#fff" opacity=".3"/>`),
  rice: svg(`${shadow}<path d="M28 22h44l6 66H22z" fill="#e9d8a6"/><path d="M28 22l6-9h32l6 9z" fill="#cdb46f"/><rect x="31" y="42" width="38" height="28" rx="14" fill="#14532d"/><path d="M42 58c3-8 13-8 16 0z" fill="#fff"/>`),
  burger: svg(`${shadow}<path d="M14 44c0-36 72-36 72 0z" fill="#d98a35"/><g fill="#fbe3b0"><ellipse cx="36" cy="30" rx="3" ry="2"/><ellipse cx="52" cy="24" rx="3" ry="2"/><ellipse cx="66" cy="33" rx="3" ry="2"/></g><path d="M12 46h76l-8 9-9-6-9 8-10-7-10 7-9-7-11 5z" fill="#4c9a44"/><rect x="14" y="56" width="72" height="13" rx="6" fill="#6b351c"/><path d="M16 56h68l-12 10-9-9z" fill="#f4b932"/><path d="M15 72h70c0 20-70 20-70 0z" fill="#d98a35"/>`),
  pizza: svg(`${shadow}<circle cx="50" cy="52" r="38" fill="#d98a35"/><circle cx="50" cy="52" r="31" fill="#f6c453"/><g fill="#c0392b"><circle cx="38" cy="40" r="7"/><circle cx="64" cy="46" r="7"/><circle cx="46" cy="66" r="7"/></g><g fill="#3c7a3c"><circle cx="54" cy="34" r="3"/><circle cx="33" cy="58" r="3"/><circle cx="63" cy="66" r="3"/></g><path d="M50 21v62M19 52h62" stroke="#d98a35" stroke-width="1.5" opacity=".6"/>`),
  salad: svg(`${shadow}<g fill="#4c9a44"><circle cx="34" cy="44" r="14"/><circle cx="52" cy="38" r="16"/><circle cx="69" cy="46" r="13"/></g><circle cx="42" cy="46" r="7" fill="#dc3f34"/><circle cx="63" cy="40" r="6" fill="#f59e0b"/><ellipse cx="53" cy="52" rx="9" ry="5" fill="#fff6d5"/><path d="M14 52h72c-2 24-18 36-36 36S16 76 14 52z" fill="#fff" stroke="#e5d8c8" stroke-width="2"/>`),
  coffee: svg(`${shadow}<path d="M38 10c-8 8 6 12-1 21M54 8c-8 9 7 13 0 23" stroke="#b9a290" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M22 40h50v22c0 34-50 34-50 0z" fill="#fff" stroke="#e5d8c8" stroke-width="2"/><ellipse cx="47" cy="42" rx="22" ry="5" fill="#6b351c"/><path d="M72 46c18-2 18 24-3 22" stroke="#e5d8c8" stroke-width="6" fill="none"/>`),
  pills: svg(`${shadow}<rect x="30" y="14" width="40" height="13" rx="4" fill="#0b6e83"/><rect x="26" y="26" width="48" height="62" rx="10" fill="#fff" stroke="#cfe3e7" stroke-width="2"/><rect x="26" y="44" width="48" height="30" fill="#e3f4f1"/><path d="M45 50h10v5h5v10h-5v5H45v-5h-5V55h5z" fill="#2fae8f"/>`),
  tube: svg(`${shadow}<path d="M34 18h32l-6 56H40z" fill="#fff" stroke="#cfe3e7" stroke-width="2"/><rect x="33" y="10" width="34" height="9" rx="2" fill="#9fd4cb"/><rect x="41" y="74" width="18" height="15" rx="3" fill="#0b6e83"/><rect x="39" y="34" width="22" height="22" rx="11" fill="#2fae8f"/>`),
  box: svg(`${shadow}<path d="M20 34l12-12h50v52L70 86H20z" fill="#dbeef1"/><rect x="20" y="34" width="50" height="52" fill="#fff" stroke="#cfe3e7" stroke-width="2"/><rect x="20" y="66" width="50" height="10" fill="#0b6e83"/><g transform="rotate(-35 45 50)"><rect x="31" y="44" width="28" height="13" rx="6.5" fill="#2fae8f"/><path d="M45 44h7.500a6.500 6.500 0 0 1 0 13H45z" fill="#e85d75"/></g>`),
  thermo: svg(`${shadow}<rect x="42" y="10" width="16" height="64" rx="8" fill="#fff" stroke="#9ec9d1" stroke-width="3"/><circle cx="50" cy="76" r="14" fill="#e85d75" stroke="#9ec9d1" stroke-width="3"/><rect x="47" y="34" width="6" height="36" fill="#e85d75"/><g stroke="#9ec9d1" stroke-width="2"><path d="M60 24h8M60 34h8M60 44h8M60 54h8"/></g>`),
  tshirt: svg(`${shadow}<path d="M35 16l-24 14 9 18 10-5v42h40V43l10 5 9-18-24-14c-5 10-25 10-30 0z" fill="#3a362f"/><path d="M35 16c5 10 25 10 30 0" stroke="#6b655b" stroke-width="3" fill="none"/>`),
  dress: svg(`${shadow}<path d="M38 12l6 8h12l6-8 4 24-7 8 21 43H20l21-43-7-8z" fill="#9c6b4f"/><path d="M41 44h18" stroke="#1c1b19" stroke-width="4"/>`),
  bag: svg(`${shadow}<path d="M35 40c0-30 30-30 30 0" stroke="#5a3b2b" stroke-width="5" fill="none"/><path d="M22 38h56l6 48H16z" fill="#b08463"/><rect x="43" y="52" width="14" height="10" rx="2" fill="#e8d7c3"/>`),
  shoe: svg(`${shadow}<path d="M12 50l24-6 18 18c22 2 36 9 36 18H12z" fill="#1c1b19"/><path d="M12 80h78v7H12z" fill="#d9d4cc"/><path d="M40 50l-6 8M48 56l-6 8" stroke="#fff" stroke-width="3"/>`),
  chair: svg(`${shadow}<path d="M28 16c0-6 44-6 44 0l-3 40H31z" fill="#4f5d43"/><rect x="22" y="54" width="56" height="14" rx="6" fill="#65765a"/><path d="M28 68l-4 22M72 68l4 22M40 68v14M60 68v14" stroke="#b08455" stroke-width="5" stroke-linecap="round"/>`),
  sofa: svg(`${shadow}<rect x="17" y="30" width="66" height="34" rx="10" fill="#b08455"/><rect x="7" y="46" width="18" height="34" rx="8" fill="#96704a"/><rect x="75" y="46" width="18" height="34" rx="8" fill="#96704a"/><rect x="22" y="58" width="56" height="20" rx="5" fill="#c69a6b"/><path d="M50 58v20" stroke="#96704a" stroke-width="2"/><path d="M18 80v9M82 80v9" stroke="#2f3829" stroke-width="5"/>`),
  lamp: svg(`${shadow}<path d="M32 14h36l12 30H20z" fill="#e6c89c"/><path d="M50 44v40" stroke="#2f3829" stroke-width="4"/><rect x="34" y="82" width="32" height="7" rx="3" fill="#2f3829"/>`),
  plant: svg(`${shadow}<g fill="#4f7a4a"><ellipse cx="50" cy="28" rx="9" ry="20"/><ellipse cx="35" cy="40" rx="8" ry="18" transform="rotate(-40 35 40)"/><ellipse cx="65" cy="40" rx="8" ry="18" transform="rotate(40 65 40)"/></g><path d="M30 56h40l-6 33H36z" fill="#c4734a"/>`),
  phone: svg(`${shadow}<rect x="30" y="8" width="40" height="80" rx="9" fill="#0f172a"/><rect x="33" y="12" width="34" height="72" rx="6" fill="#1d4ed8"/><circle cx="50" cy="52" r="16" fill="#06b6d4"/><circle cx="58" cy="38" r="9" fill="#93c5fd"/><rect x="42" y="14" width="16" height="4" rx="2" fill="#0f172a"/>`),
  headphones: svg(`${shadow}<path d="M18 62V48c0-44 64-44 64 0v14" stroke="#0f172a" stroke-width="8" fill="none"/><rect x="12" y="52" width="20" height="34" rx="9" fill="#1d4ed8"/><rect x="68" y="52" width="20" height="34" rx="9" fill="#1d4ed8"/>`),
  watch: svg(`${shadow}<rect x="38" y="6" width="24" height="84" rx="8" fill="#334155"/><rect x="28" y="26" width="44" height="46" rx="13" fill="#0f172a"/><rect x="33" y="31" width="34" height="36" rx="9" fill="#06b6d4"/><path d="M50 39v11l8 5" stroke="#fff" stroke-width="3" fill="none"/>`),
  laptop: svg(`${shadow}<rect x="20" y="22" width="60" height="46" rx="4" fill="#0f172a"/><rect x="24" y="26" width="52" height="38" fill="#2563eb"/><path d="M24 64l20-22 14 14 8-8 10 16z" fill="#67e8f9"/><path d="M8 70h84l-5 10H13z" fill="#94a3b8"/>`),
  lipstick: svg(`${shadow}<path d="M41 44V22l18-12v34z" fill="#c2185b"/><rect x="38" y="42" width="24" height="14" fill="#e8c39e"/><rect x="35" y="54" width="30" height="36" rx="4" fill="#4a1f30"/>`),
  perfume: svg(`${shadow}<rect x="42" y="10" width="16" height="14" rx="3" fill="#d9a07c"/><rect x="45" y="23" width="10" height="9" fill="#b7835f"/><rect x="24" y="32" width="52" height="56" rx="18" fill="#f3c5d3"/><rect x="24" y="56" width="52" height="18" fill="#fff" opacity=".8"/><ellipse cx="36" cy="46" rx="4" ry="9" fill="#fff" opacity=".6"/>`),
  cream: svg(`${shadow}<rect x="24" y="32" width="52" height="17" rx="5" fill="#d9a07c"/><path d="M22 49h56v26a13 13 0 0 1-13 13H35a13 13 0 0 1-13-13z" fill="#fff" stroke="#f1d6de" stroke-width="2"/><circle cx="50" cy="68" r="9" fill="#a83e63"/>`),
  dropper: svg(`${shadow}<rect x="43" y="8" width="14" height="20" rx="7" fill="#4a1f30"/><rect x="39" y="26" width="22" height="10" rx="2" fill="#d9a07c"/><rect x="31" y="36" width="38" height="52" rx="12" fill="#e9a6bb"/><rect x="36" y="52" width="28" height="22" rx="4" fill="#fff"/>`)
};

// ---------- themes ----------
const themes = [
  { slug: 'souq', name: 'سوق', font: 'Cairo', primary: '#0f7a4a', accent: '#f59e0b', surface: '#f4f6f3', nav: '#ffffff', navText: '#17291f', card: '#ffffff', radius: 12, button: 10, layout: 'grid', cats: 'circles', columns: 4,
    kicker: 'عروض الأسبوع', title: 'طلبات البيت<br>لحد باب البيت', cta: 'تسوق العروض', hero: ['rice', 'juice', 'apple', 'milk'],
    categories: [['خضار وفاكهة', 'apple'], ['ألبان', 'milk'], ['مشروبات', 'juice'], ['بقالة', 'rice'], ['قهوة وشاي', 'coffee']],
    products: [['تفاح أحمر', '45', 'apple'], ['لبن كامل الدسم', '38', 'milk'], ['عصير برتقال', '27', 'juice'], ['أرز مصري', '32', 'rice']] },
  { slug: 'sufra', name: 'سفرة', font: 'Tajawal', primary: '#a63d1a', accent: '#d99a2b', surface: '#faf5ee', nav: '#fffdfa', navText: '#3b2416', card: '#fffdfa', radius: 18, button: 999, layout: 'list', cats: 'chips',
    kicker: 'من المطبخ على طول', title: 'أكلة حلوة<br>تفتح النفس', cta: 'اطلب دلوقتي', hero: ['burger', 'pizza', 'salad'],
    categories: [['برجر', 'burger'], ['بيتزا', 'pizza'], ['سلطات', 'salad'], ['مشروبات', 'coffee']],
    products: [['برجر لحم مشوي', '145', 'burger'], ['بيتزا مارجريتا', '130', 'pizza'], ['سلطة الشيف', '75', 'salad'], ['قهوة مختصة', '55', 'coffee']] },
  { slug: 'shifa', name: 'شفا', font: 'IBM Plex Sans Arabic', primary: '#0b6e83', accent: '#2fae8f', surface: '#f3f8f9', nav: '#ffffff', navText: '#0a3d4a', card: '#ffffff', radius: 10, button: 8, layout: 'grid', cats: 'tiles', columns: 4, outlined: true,
    kicker: 'صيدليتك أونلاين', title: 'صحتك<br>أهم حاجة', cta: 'اطلب من الصيدلية', hero: ['box', 'pills', 'thermo', 'tube'],
    categories: [['أدوية', 'box'], ['فيتامينات', 'pills'], ['العناية', 'tube'], ['أجهزة', 'thermo']],
    products: [['فيتامين د', '120', 'pills'], ['كريم مرطب', '95', 'tube'], ['ترمومتر رقمي', '85', 'thermo'], ['مكمل غذائي', '160', 'box']] },
  { slug: 'khayt', name: 'خيط', font: 'El Messiri', primary: '#1c1b19', accent: '#9c6b4f', surface: '#faf9f7', nav: '#faf9f7', navText: '#1c1b19', card: '#eeebe6', radius: 0, button: 0, layout: 'portrait', cats: 'none', columns: 4, center: true,
    kicker: 'تشكيلة الموسم', title: 'أناقة هادية<br>لكل يوم', cta: 'اكتشف التشكيلة', hero: ['dress', 'tshirt', 'bag'],
    categories: [],
    products: [['تيشيرت قطن', '320', 'tshirt'], ['فستان كتان', '890', 'dress'], ['شنطة جلد', '650', 'bag'], ['حذاء يومي', '720', 'shoe']] },
  { slug: 'rokn', name: 'ركن', font: 'Alexandria', primary: '#4f5d43', accent: '#b08455', surface: '#f5f2ec', nav: '#f5f2ec', navText: '#2f3829', card: '#ffffff', radius: 6, button: 4, layout: 'wide', cats: 'none', columns: 3,
    kicker: 'أثاث وديكور', title: 'بيتك<br>على ذوقك', cta: 'شوف المجموعة', hero: ['lamp', 'sofa', 'plant'],
    categories: [],
    products: [['كنبة مريحة', '8,900', 'sofa'], ['كرسي خشب', '1,450', 'chair'], ['أباجورة أرضية', '780', 'lamp']] },
  { slug: 'nabd', name: 'نبض', font: 'Readex Pro', primary: '#1d4ed8', accent: '#06b6d4', surface: '#eef1f6', nav: '#0f172a', navText: '#f1f5f9', card: '#ffffff', radius: 12, button: 8, layout: 'grid', cats: 'tiles', columns: 5, outlined: true,
    kicker: 'وصل حديثًا', title: 'أحدث الأجهزة<br>بضمان حقيقي', cta: 'تسوق الجديد', hero: ['laptop', 'phone', 'headphones', 'watch'],
    categories: [['موبايلات', 'phone'], ['لابتوب', 'laptop'], ['سماعات', 'headphones'], ['ساعات', 'watch']],
    products: [['موبايل ذكي', '9,499', 'phone'], ['سماعة لاسلكية', '1,299', 'headphones'], ['ساعة ذكية', '2,150', 'watch'], ['لابتوب خفيف', '24,900', 'laptop'], ['موبايل اقتصادي', '4,250', 'phone']] },
  { slug: 'warda', name: 'وردة', font: 'Almarai', primary: '#a83e63', accent: '#d9a07c', surface: '#fcf5f6', nav: '#ffffff', navText: '#4a1f30', card: '#ffffff', radius: 22, button: 999, layout: 'centered', cats: 'circles', columns: 4, center: true,
    kicker: 'عناية وجمال', title: 'دلّعي<br>بشرتك', cta: 'تسوقي دلوقتي', hero: ['dropper', 'perfume', 'cream', 'lipstick'],
    categories: [['مكياج', 'lipstick'], ['عطور', 'perfume'], ['بشرة', 'cream'], ['سيروم', 'dropper']],
    products: [['أحمر شفاه', '210', 'lipstick'], ['عطر زهور', '540', 'perfume'], ['كريم ترطيب', '260', 'cream'], ['سيروم نضارة', '330', 'dropper']] }
];

// ---------- page ----------
const price = value => `<b class="price">${value} <small>ج.م</small></b>`;
const product = (t, [name, value, drawing]) => {
  const pic = `<div class="pic">${art[drawing]}</div>`;
  if (t.layout === 'list') return `<article class="row">${pic}<div class="info"><span>${name}</span>${price(value)}</div><i class="add">+</i></article>`;
  if (t.layout === 'centered') return `<article class="centered">${pic}<span>${name}</span>${price(value)}<i class="wide-add">أضف للسلة</i></article>`;
  return `<article>${pic}<span>${name}</span><div class="foot">${price(value)}<i class="add">+</i></div></article>`;
};

const page = t => `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=${t.font.replaceAll(' ', '+')}:wght@400;700&display=block" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{width:1200px;height:900px;overflow:hidden;background:${t.surface};color:#1f2430;font-family:'${t.font}',sans-serif}
svg{display:block;width:100%;height:100%}
header{height:84px;display:flex;align-items:center;gap:28px;padding:0 40px;background:${t.nav};color:${t.navText};box-shadow:0 1px 0 rgba(0,0,0,.07)}
.brand{font-size:36px;font-weight:700}
.links{display:flex;gap:22px;font-size:17px;opacity:.75}
.search{flex:1;height:44px;border-radius:${t.button}px;background:rgba(127,127,127,.14);padding:9px 18px;font-size:16px;opacity:.85}
.cart{width:52px;height:44px;border-radius:${t.button}px;background:${t.primary};color:#fff;display:grid;place-items:center;font-weight:700;font-size:19px}
.hero{margin:22px 40px 0;height:318px;border-radius:${Math.min(t.radius * 1.6, 30)}px;background:${t.primary};color:#fff;display:flex;align-items:center;justify-content:space-between;padding:0 54px;position:relative;overflow:hidden}
.hero::before,.hero::after{content:'';position:absolute;border-radius:50%;background:#fff;opacity:.08}
.hero::before{width:460px;height:460px;left:-70px;top:-90px}
.hero::after{width:240px;height:240px;left:420px;bottom:-130px}
.copy{position:relative;z-index:1}
.kicker{display:inline-block;background:${t.accent};border-radius:${t.button}px;padding:4px 16px;font-size:17px;font-weight:700}
h1{font-size:54px;line-height:1.35;margin:12px 0 18px}
.cta{display:inline-block;background:#fff;color:${t.primary};border-radius:${t.button}px;padding:11px 30px;font-size:19px;font-weight:700}
.stage{position:relative;z-index:1;display:flex;align-items:flex-end;direction:ltr}
.stage div{width:176px;height:200px;margin-left:-22px;background:${t.surface};border-radius:${t.radius ? t.radius + 70 : 0}px ${t.radius ? t.radius + 70 : 0}px ${t.radius}px ${t.radius}px;padding:22px 16px 10px;box-shadow:0 14px 30px rgba(0,0,0,.25)}
.stage div:nth-child(even){height:236px}
.cats{display:flex;justify-content:center;gap:${t.cats === 'chips' ? 16 : 34}px;margin:22px 40px 0}
.cat{display:flex;flex-direction:column;align-items:center;gap:6px;font-size:16px;font-weight:700}
.cat .ico{width:78px;height:78px;padding:11px;background:${t.card};border-radius:${t.cats === 'circles' ? '50%' : t.radius + 'px'};border:1px solid rgba(0,0,0,.08)}
.cats.tiles .cat .ico{width:150px;height:84px;padding:9px 40px}
.cats.chips .cat{flex-direction:row;gap:10px;background:${t.card};border:1px solid rgba(0,0,0,.08);border-radius:999px;padding:8px 10px;padding-inline-end:26px;font-size:19px}
.cats.chips .ico{width:54px;height:54px;padding:4px;background:${t.surface};border:0;border-radius:50%}
h2{margin:${t.categories.length ? 20 : 30}px 40px 14px;font-size:28px;text-align:${t.center ? 'center' : 'right'}}
.grid{display:grid;grid-template-columns:repeat(${t.columns || 2},1fr);gap:20px;padding:0 40px}
article{background:${t.layout === 'portrait' ? 'transparent' : t.card};border-radius:${t.radius}px;padding:${t.layout === 'portrait' ? 0 : 12}px;${t.outlined ? 'border:2px solid rgba(0,0,0,.09);' : t.layout === 'portrait' ? '' : 'box-shadow:0 8px 22px rgba(0,0,0,.08);'}font-size:18px;min-width:0}
article span{display:block;margin:8px 0 2px;white-space:nowrap;overflow:hidden}
.pic{height:${t.layout === 'portrait' ? 330 : t.layout === 'wide' ? 230 : 170}px;background:${t.layout === 'portrait' ? t.card : t.surface};border-radius:${t.radius}px;padding:${t.layout === 'portrait' ? '40px 24px' : '10px'}}
.foot{display:flex;justify-content:space-between;align-items:center}
.price{color:${t.primary};font-size:23px}.price small{font-size:14px}
.add{width:44px;height:38px;border-radius:${t.button}px;background:${t.primary};color:#fff;display:grid;place-items:center;font-style:normal;font-size:26px}
.row{display:flex;align-items:center;gap:18px}
.row .pic{width:132px;height:118px;flex-shrink:0}
.row .info{flex:1;min-width:0}.row span{font-size:22px;font-weight:700}
.centered{text-align:center}
.centered .pic{height:140px}
.wide-add{display:block;margin-top:8px;background:${t.primary};color:#fff;border-radius:${t.button}px;font-style:normal;font-size:16px;padding:7px}
.center .portrait span,.portrait{text-align:${t.center ? 'center' : 'right'}}
</style></head><body>
<header><div class="brand">${t.name}</div><div class="links"><span>الرئيسية</span><span>المنتجات</span><span>العروض</span></div><div class="search">ابحث عن منتج...</div><div class="cart">2</div></header>
<section class="hero"><div class="copy"><div class="kicker">${t.kicker}</div><h1>${t.title}</h1><div class="cta">${t.cta}</div></div><div class="stage">${t.hero.map(d => `<div>${art[d]}</div>`).join('')}</div></section>
${t.categories.length ? `<nav class="cats ${t.cats}">${t.categories.map(([name, d]) => `<div class="cat"><div class="ico">${art[d]}</div>${name}</div>`).join('')}</nav>` : ''}
<h2>${t.layout === 'list' ? 'المنيو' : 'الأكثر طلبًا'}</h2>
<main class="grid">${t.products.map(p => product(t, p)).join('')}</main>
</body></html>`;

const browser = [process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/chromium', '/usr/bin/google-chrome'].find(p => p && existsSync(p));
if (!browser) throw new Error('No Edge/Chrome found; set BROWSER_PATH.');

mkdirSync(out, { recursive: true });
const temp = mkdtempSync(join(tmpdir(), 'mecart-covers-'));
try {
  for (const theme of themes) {
    const html = join(temp, theme.slug + '.html');
    writeFileSync(html, page(theme));
    execFileSync(browser, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
      '--window-size=1200,900', '--virtual-time-budget=8000', `--user-data-dir=${join(temp, 'profile')}`,
      `--screenshot=${join(out, theme.slug + '.png')}`, pathToFileURL(html).href], { stdio: 'ignore', timeout: 60000 });
    console.log('cover', theme.slug);
  }
} finally {
  try { rmSync(temp, { recursive: true, force: true }); } catch { /* the browser may still hold its profile */ }
}
