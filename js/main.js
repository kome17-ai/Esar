(function () {
  var keys = "home about top trending sections developers contact settings language theme latest seePosts signinText email password signin google forgot signout loading empty original likes comments views shares resetSent loginFail".split(" ");
  var words = {
    en: "Home|About|Top|Trending|Sections|Developers|Contact|Settings|Language|Theme|Latest posts|See posts|Sign in with your ESAR app account to see posts.|Email|Password|Sign in|Continue with Google|Forgot password?|Sign out|Loading…|No posts yet.|Show original|likes|comments|views|shares|Check your email for a reset link.|Sign-in failed. Check your details and try again.",
    fr: "Accueil|À propos|Top|Tendances|Rubriques|Développeurs|Contact|Réglages|Langue|Thème|Publications récentes|Voir les publications|Connectez-vous avec votre compte ESAR pour voir les publications.|E-mail|Mot de passe|Se connecter|Continuer avec Google|Mot de passe oublié ?|Se déconnecter|Chargement…|Aucune publication.|Voir l’original|j’aime|commentaires|vues|partages|Consultez votre e-mail pour le lien.|Échec de connexion. Vérifiez vos informations.",
    es: "Inicio|Acerca de|Top|Tendencias|Secciones|Desarrolladores|Contacto|Ajustes|Idioma|Tema|Últimas publicaciones|Ver publicaciones|Inicia sesión con tu cuenta ESAR para ver las publicaciones.|Correo|Contraseña|Entrar|Continuar con Google|¿Olvidaste tu contraseña?|Salir|Cargando…|Aún no hay publicaciones.|Ver original|me gusta|comentarios|vistas|compartidos|Revisa tu correo para el enlace.|No se pudo iniciar sesión. Revisa tus datos.",
    pt: "Início|Sobre|Top|Em alta|Seções|Desenvolvedores|Contato|Definições|Idioma|Tema|Publicações recentes|Ver publicações|Entre com sua conta ESAR para ver as publicações.|E-mail|Senha|Entrar|Continuar com Google|Esqueceu a senha?|Sair|Carregando…|Ainda não há publicações.|Ver original|curtidas|comentários|visualizações|partilhas|Veja o link no seu e-mail.|Falha ao entrar. Verifique os dados.",
    de: "Start|Über uns|Top|Im Trend|Bereiche|Entwickler|Kontakt|Einstellungen|Sprache|Design|Neueste Beiträge|Beiträge ansehen|Melde dich mit deinem ESAR-Konto an, um Beiträge zu sehen.|E-Mail|Passwort|Anmelden|Mit Google fortfahren|Passwort vergessen?|Abmelden|Lädt…|Noch keine Beiträge.|Original zeigen|Likes|Kommentare|Aufrufe|Geteilt|Prüfe deine E-Mail.|Anmeldung fehlgeschlagen. Prüfe deine Angaben.",
    ar: "الرئيسية|حول|الأفضل|الرائج|الأقسام|المطورون|اتصل بنا|الإعدادات|اللغة|المظهر|أحدث المنشورات|عرض المنشورات|سجّل الدخول بحساب ESAR لرؤية المنشورات.|البريد الإلكتروني|كلمة المرور|تسجيل الدخول|المتابعة مع Google|نسيت كلمة المرور؟|تسجيل الخروج|جارٍ التحميل…|لا توجد منشورات بعد.|عرض الأصل|إعجاب|تعليقات|مشاهدات|مشاركات|تحقق من بريدك الإلكتروني.|تعذر تسجيل الدخول. تحقق من بياناتك."
  };
  function get(k, d) { try { return localStorage.getItem(k) || d; } catch (e) { return d; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  var lang = get("esar-lang", "en"); if (!words[lang]) lang = "en";
  var theme = get("esar-theme", "sky");
  window.esar = {
    get lang() { return lang; },
    t: function (k) { return words[lang].split("|")[keys.indexOf(k)] || k; }
  };
  function paint() {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    document.documentElement.dataset.theme = theme;
    document.querySelectorAll("[data-i18n]").forEach(function (el) { el.textContent = esar.t(el.dataset.i18n); });
    document.querySelectorAll("[data-i18n-ph]").forEach(function (el) { el.placeholder = esar.t(el.dataset.i18nPh); });
    document.querySelectorAll("[data-lang]").forEach(function (el) { el.value = lang; });
    document.querySelectorAll("[data-set-theme]").forEach(function (el) { el.setAttribute("aria-pressed", el.dataset.setTheme === theme); });
  }
  document.querySelectorAll("[data-lang]").forEach(function (el) {
    el.addEventListener("change", function () {
      lang = el.value; set("esar-lang", lang); paint();
      document.dispatchEvent(new Event("esar-lang"));
    });
  });
  document.querySelectorAll("[data-set-theme]").forEach(function (el) {
    el.addEventListener("click", function () { theme = el.dataset.setTheme; set("esar-theme", theme); paint(); });
  });
  document.querySelectorAll("[data-filter]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      document.querySelectorAll("[data-filter]").forEach(function (b) { b.classList.remove("on"); });
      btn.classList.add("on");
      var key = btn.getAttribute("data-filter");
      document.querySelectorAll("[data-world]").forEach(function (card) {
        card.style.display = (key === "all" || card.getAttribute("data-world") === key) ? "" : "none";
      });
    });
  });
  var form = document.querySelector("[data-contact]");
  if (form) form.addEventListener("submit", function (e) {
    e.preventDefault();
    var body = Array.prototype.filter.call(form.elements, function (f) { return f.value; })
      .map(function (f) { return f.value; }).join("\n");
    location.href = "mailto:komesammuelkwelle@gmail.com?subject=ESAR%20website&body=" + encodeURIComponent(body);
  });
  var year = document.querySelector("[data-year]");
  if (year) year.textContent = new Date().getFullYear();
  var active = document.querySelector(".tabs .active");
  if (active) active.parentNode.scrollLeft = active.offsetLeft - 20;
  paint();
})();
