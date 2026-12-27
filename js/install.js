/* "Get the app" bar: adds Esar to the phone's home screen */
import { lang } from "./i18n.js";

const TEXT = {
  en: ["Get the Esar app", "Install", "Tap Share, then “Add to Home Screen”"],
  fr: ["Installez l'application Esar", "Installer", "Touchez Partager, puis « Sur l'écran d'accueil »"],
  es: ["Descarga la app Esar", "Instalar", "Toca Compartir y luego «Añadir a pantalla de inicio»"],
  pt: ["Baixe o app Esar", "Instalar", "Toque em Compartilhar e depois em “Adicionar à Tela de Início”"],
  de: ["Hol dir die Esar-App", "Installieren", "Tippe auf Teilen, dann „Zum Home-Bildschirm“"],
  it: ["Scarica l'app Esar", "Installa", "Tocca Condividi, poi «Aggiungi alla schermata Home»"],
  nl: ["Download de Esar-app", "Installeren", "Tik op Deel en dan op ‘Zet op beginscherm’"],
  pl: ["Pobierz aplikację Esar", "Zainstaluj", "Stuknij Udostępnij, potem „Do ekranu początkowego”"],
  ru: ["Установите приложение Esar", "Установить", "Нажмите «Поделиться», затем «На экран Домой»"],
  uk: ["Встановіть застосунок Esar", "Встановити", "Натисніть «Поділитися», потім «На початковий екран»"],
  tr: ["Esar uygulamasını edinin", "Yükle", "Paylaş'a, sonra “Ana Ekrana Ekle”ye dokunun"],
  ar: ["احصل على تطبيق Esar", "تثبيت", "اضغط مشاركة ثم «إضافة إلى الشاشة الرئيسية»"],
  ur: ["Esar ایپ حاصل کریں", "انسٹال کریں", "شیئر دبائیں، پھر ہوم اسکرین میں شامل کریں"],
  hi: ["Esar ऐप पाएँ", "इंस्टॉल करें", "शेयर दबाएँ, फिर “होम स्क्रीन में जोड़ें”"],
  bn: ["Esar অ্যাপ নিন", "ইনস্টল করুন", "শেয়ার চাপুন, তারপর “হোম স্ক্রিনে যোগ করুন”"],
  zh: ["获取 Esar 应用", "安装", "点按“分享”，然后选择“添加到主屏幕”"],
  ja: ["Esarアプリを入手", "インストール", "共有をタップして「ホーム画面に追加」を選択"],
  ko: ["Esar 앱 받기", "설치", "공유를 누른 다음 ‘홈 화면에 추가’를 선택하세요"],
  id: ["Pasang aplikasi Esar", "Pasang", "Ketuk Bagikan, lalu “Tambah ke Layar Utama”"],
  vi: ["Tải ứng dụng Esar", "Cài đặt", "Nhấn Chia sẻ, rồi “Thêm vào MH chính”"],
  th: ["รับแอป Esar", "ติดตั้ง", "แตะแชร์ แล้วเลือก “เพิ่มไปยังหน้าจอโฮม”"],
  sw: ["Pata programu ya Esar", "Sakinisha", "Gusa Shiriki, kisha “Ongeza kwenye Skrini ya Mwanzo”"],
};

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
let prompt = null, bar = null;

const snoozed = () => { try { return Date.now() < +localStorage.getItem("esar-install-later"); } catch { return false; } };
const inChat = () => /^#\/(chat|messages)/.test(location.hash);

function draw() {
  bar?.remove(); bar = null;
  if (installed || snoozed() || inChat() || !(prompt || ios)) return;
  const [title, button, how] = TEXT[lang()] || TEXT.en;
  const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text });
  bar = el("div", "getapp", "");
  const icon = Object.assign(el("img", "", ""), { src: "assets/icon-192.png", alt: "" });
  const words = el("div", "", "");
  words.append(el("b", "", title));
  if (!prompt) words.append(el("small", "", how));
  bar.append(icon, words);
  if (prompt) {
    const go = el("button", "go", button);
    go.onclick = async () => { const p = prompt; prompt = null; p.prompt(); await p.userChoice; draw(); };
    bar.append(go);
  }
  const close = el("button", "x", "✕");
  close.setAttribute("aria-label", "Close");
  close.onclick = () => { try { localStorage.setItem("esar-install-later", Date.now() + 3 * 864e5); } catch {} bar.remove(); bar = null; };
  bar.append(close);
  document.body.append(bar);
}

addEventListener("beforeinstallprompt", e => { e.preventDefault(); prompt = e; draw(); });
addEventListener("appinstalled", () => { prompt = null; bar?.remove(); });
addEventListener("hashchange", draw);
new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
setTimeout(draw, 2500);
