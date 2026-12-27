'use strict';
/* ---------- versions, nouveautés et installation ---------- */
(() => {
  const SEEN = 'myrechargeve-version', LATER = 'myrechargeve-installer-apres';
  const read = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const store = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* stockage indisponible */ } };
  const newer = (a, b) => {
    const x = a.split('.').map(Number), y = b.split('.').map(Number);
    for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    return false;
  };
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const moved = location.hostname.endsWith('.github.io'); // ancienne adresse, remplacée par myrechargeve.pages.dev
  let prompt = null, noticeAction = null, noticeLater = null, updateReady = false, lastCheck = 0;

  /* bandeau */
  function notice(text, label, action, later) {
    $('noticeText').textContent = text; $('noticeGo').textContent = label;
    noticeAction = action; noticeLater = later; $('notice').hidden = false;
  }
  $('noticeGo').addEventListener('click', () => { $('notice').hidden = true; noticeAction?.(); });
  $('noticeLater').addEventListener('click', () => { $('notice').hidden = true; noticeLater?.(); });

  /* nouveautés */
  function showNews(list) {
    $('newsList').innerHTML = list.map(c => `<h3>Version ${esc(c.version)}<small> du ${fmt(parse(c.date), { day: 'numeric', month: 'long', year: 'numeric' })}</small></h3>
      <ul>${c.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>`).join('');
    $('news').showModal();
  }
  // Déjà utilisée avant ce suivi des versions : on présente les nouveautés. Première visite : rien à annoncer.
  const seen = read(SEEN) || (state.charges.length || state.settings.url || state.settings.tariff ? '0' : VERSION);
  store(SEEN, VERSION);
  const news = CHANGES.filter(c => newer(c.version, seen));
  if (news.length) showNews(news);

  /* mises à jour */
  async function check(manual) {
    if (!manual && Date.now() - lastCheck < 30 * 60000) return;
    lastCheck = Date.now();
    let latest;
    try {
      const res = await fetch(`version.js?t=${lastCheck}`, { cache: 'no-store' });
      latest = res.ok && (await res.text()).match(/VERSION = '(\d+\.\d+\.\d+)'/)?.[1];
    } catch (e) { /* hors ligne */ }
    if (latest && newer(latest, VERSION)) {
      updateReady = true;
      $('versionInfo').textContent = `La version ${latest} est disponible.`;
      return notice(`La version ${latest} est disponible.`, 'Mettre à jour', () => location.reload());
    }
    if (manual) $('versionInfo').textContent = latest && navigator.onLine ? 'Votre application est à jour.' : 'Vérification impossible : connectez-vous à Internet.';
  }
  $('version').textContent = VERSION;
  $('newsBtn').addEventListener('click', () => showNews(CHANGES));
  $('updateBtn').addEventListener('click', () => check(true));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  setInterval(() => { if (!document.hidden) check(); }, 30 * 60000);
  check();

  /* installation */
  async function install() {
    if (!prompt) return $('installHelp').showModal();
    const p = prompt; prompt = null; // l'invite du navigateur ne sert qu'une fois
    p.prompt();
    if ((await p.userChoice).outcome !== 'accepted') postpone();
  }
  const postpone = () => store(LATER, String(Date.now() + 30 * 86400000));
  function propose() {
    if (moved || standalone || updateReady || !$('notice').hidden || Date.now() < Number(read(LATER))) return;
    notice('Installez MyRechargeVE sur votre écran d’accueil.', ios ? 'Comment faire' : 'Installer', () => { if (ios) postpone(); install(); }, postpone);
  }
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; propose(); });
  addEventListener('appinstalled', () => { prompt = null; $('installBtn').hidden = true; $('notice').hidden = !updateReady; toast('Application installée'); });
  $('installBtn').hidden = standalone || moved;
  $('moved').hidden = !moved;
  $('movedExport').addEventListener('click', () => $('export').click());
  $('installBtn').addEventListener('click', install);
  if (ios) propose();
})();
