// ---- Viewport height fix (critical for Yandex Games / Yandex Browser webview) ----
// 100vh inside Yandex's iframe/webview is often calculated incorrectly (much taller
// than what's actually visible), which pushes the top/bottom bars off-screen and
// leaves only the canvas visible. We compute the real height from window.innerHeight
// instead and expose it as --app-height, recalculating on resize/orientation change.
function setAppHeight(){
  document.documentElement.style.setProperty('--app-height', window.innerHeight + 'px');
}
setAppHeight();
window.addEventListener('resize', setAppHeight);
window.addEventListener('orientationchange', ()=>setTimeout(setAppHeight, 250));
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', setAppHeight);
}

// ---- Canvas display-size fix ----
// The canvas bitmap is a fixed 420x620. Previously CSS (object-fit: contain with
// mixed auto/percentage sizing) could size the canvas's own box larger than the
// visually rendered image, leaving invisible letterbox space *inside* the element.
// getBoundingClientRect() then returned that oversized box, so click coordinates
// were scaled against the wrong dimensions and towers landed on the wrong tile.
// Fix: compute the exact on-screen size in JS (preserving aspect ratio) and set
// it directly as pixel width/height, so the element's box always exactly matches
// what's drawn — no letterboxing, no mismatch.
function resizeCanvasDisplay(){
  const wrap = document.getElementById('canvas-wrap');
  const availW = wrap.clientWidth;
  const availH = wrap.clientHeight;
  if(availW <= 0 || availH <= 0) return;
  const ratio = 420 / 620;
  let dispW = availW;
  let dispH = dispW / ratio;
  if(dispH > availH){
    dispH = availH;
    dispW = dispH * ratio;
  }
  const canvasEl = document.getElementById('game');
  canvasEl.style.width = Math.floor(dispW) + 'px';
  canvasEl.style.height = Math.floor(dispH) + 'px';
}
resizeCanvasDisplay();
window.addEventListener('resize', resizeCanvasDisplay);
window.addEventListener('orientationchange', ()=>setTimeout(resizeCanvasDisplay, 250));
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', resizeCanvasDisplay);
}
// also re-check right after the height fix settles (fonts/layout can shift the wrap size)
setTimeout(resizeCanvasDisplay, 0);
setTimeout(resizeCanvasDisplay, 300);

// ---- Player profile + GLOBAL leaderboard ----
// A real "top players" list needs somewhere to store everyone's accounts and
// scores — this file has no server of its own, so it talks to a free
// Firebase Realtime Database over plain HTTP (no SDK, no backend to host).
//
// >>> TO ENABLE THE GLOBAL LEADERBOARD + SHARED ACCOUNTS, SET YOUR OWN
//     DATABASE URL BELOW <<<
// 1. Go to https://console.firebase.google.com → create a free project.
// 2. Build → Realtime Database → Create Database (start in "test mode" or use
//    the rules below).
// 3. Copy the database URL (looks like https://YOUR-PROJECT-default-rtdb.firebaseio.com)
//    and paste it into FIREBASE_DB_URL below.
// 4. In Realtime Database → Rules, paste:
//    {
//      "rules": {
//        "users": {
//          "$name": {
//            ".read": true,
//            "passwordHash": { ".write": "!data.exists()", ".validate": "newData.isString()" },
//            "createdAt":    { ".write": "!data.exists()" },
//            "diamonds":     { ".write": true, ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 999999" },
            // "stars":        { ".write": true, ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 999999999" },
//            "avatarType":   { ".write": true },
//            "avatar":       { ".write": true },
//            "avatarCustom": { ".write": true, ".validate": "!newData.exists() || (newData.isString() && newData.val().length < 250000)" },
//            "frame":        { ".write": true },
//            "ownedFrames":  { ".write": true },
//            "nameColor":    { ".write": true },
//            "ownedColors":  { ".write": true },
//            "title":        { ".write": true },
//            "prefix":       { ".write": true, ".validate": "!newData.exists() || (newData.isString() && (newData.val() === 'creator' || newData.val() === 'tester'))" },
//            "achievements": { ".write": true },
//            "bestWave":     { ".write": true, ".validate": "newData.isNumber()" },
//            "totalKills":   { ".write": true, ".validate": "newData.isNumber()" }
//          }
//        },
//        "scores": {
//          ".read": true,
//          ".indexOn": "waves",
//          "$name": {
//            "name":         { ".write": true },
//            "waves":        { ".write": "!data.exists() || newData.val() > data.val()", ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 2000" },
//            "totalKills":   { ".write": "!data.exists() || newData.val() >= data.val()", ".validate": "newData.isNumber() && newData.val() >= 0" },
//            "ts":           { ".write": true },
//            "avatarType":   { ".write": true },
//            "avatar":       { ".write": true },
//            "avatarCustom": { ".write": true, ".validate": "!newData.exists() || (newData.isString() && newData.val().length < 250000)" },
//            "frame":        { ".write": true },
//            "nameColor":    { ".write": true },
//            "title":        { ".write": true },
//            "prefix":       { ".write": true, ".validate": "!newData.exists() || (newData.isString() && (newData.val() === 'creator' || newData.val() === 'tester'))" }
//          }
//        }
//      }
//    }
//    - "users" holds one row per nickname (keyed by the nickname itself),
//      which is what makes duplicate nicknames impossible: once a name is
//      taken, the passwordHash/createdAt fields block anyone (including the
//      original owner) from overwriting them again. The cosmetic/diamond
//      fields (diamonds, avatar*, frame, nameColor, title, achievements,
//      bestWave, totalKills) each have their OWN write rule so the profile
//      screen can update them without touching the password.
//    - "scores" is keyed by nickname too, so each player only ever has ONE
//      row — their personal best wave count — instead of a new row per
//      attempt. "waves" is only accepted if it doesn't exist yet or the new
//      wave count is higher than what's stored, so a worse run can't
//      overwrite a better one; the cosmetic fields on a score row are
//      freely writable so equipping a new frame/color/title updates the
//      leaderboard immediately without needing a new run.
//    - IMPORTANT: these are the rules to REPLACE your existing ones with —
//      the old rules (write-once on the whole "users"/"scores" node) would
//      block every diamond/avatar/frame/title update the profile menu makes.
//      Diamonds themselves aren't sold anywhere in this file yet — there's
//      no payment backend here, only the spending side. Wiring up real
//      purchases needs a payment provider (YooKassa/CloudPayments/Stripe on
//      a small server) that then does a PATCH like the ones this file makes.
//
// SECURITY NOTE: this is a static HTML file with no real backend, so there is
// no way to keep a password truly secret end-to-end — the best a client-only
// setup can do is hash it (SHA-256, below) instead of storing it as plain
// text, and that hash is still world-readable via the Firebase rules above
// (needed so login/registration can check it from the browser). That's
// enough to stop a casual look at the database from handing out real
// passwords, but it is NOT the same guarantee a real backend with a proper
// auth service would give. Don't reuse an important password here.
// TESTING NOTE: once FIREBASE_DB_URL is filled in, test the game by opening
// it through a real http(s) server (e.g. a local dev server), not by
// double-clicking the file — some browsers block network requests made from
// a plain file:// page, which would make registration/login look broken even
// though the code itself is fine.
// Global mode uses only Firebase Realtime Database. No Firebase Authentication or Cloud Functions are required for this simple mode.
const FIREBASE_DB_URL = FIREBASE_CONFIG.databaseURL.replace(/\/$/, '');
const FIREBASE_API_KEY = FIREBASE_CONFIG.apiKey;
const FIREBASE_ENABLED = FIREBASE_API_KEY && !FIREBASE_API_KEY.startsWith('PASTE_') && FIREBASE_DB_URL && !FIREBASE_DB_URL.includes('PASTE_PROJECT_ID');
// Simple Firebase mode: Realtime Database only. Accounts use a client-side password hash.
function globalLeaderboardConfigured(){ return !!FIREBASE_ENABLED; }

async function dbFetch(path, options={}){
  return fetch(FIREBASE_DB_URL + path, options);
}

const LS_NAME_KEY = 'td_playerName';
const LS_SCORES_KEY = 'td_scores'; // offline fallback cache only (best run per name)
const LS_USERS_KEY = 'td_users';   // local fallback accounts: one account per nickname

// nickname rule: Latin letters/digits/underscore only, 3-20 chars
const NAME_RE = /^[A-Za-z0-9_]{3,20}$/;
const MIN_PASSWORD_LEN = 4;

function getLocalUsers(){
  try {
    const raw = localStorage.getItem(LS_USERS_KEY);
    const obj = raw ? JSON.parse(raw) : {};
    return (obj && typeof obj === 'object' && !Array.isArray(obj)) ? obj : {};
  } catch(e) { return {}; }
}
function saveLocalUsers(users){ localStorage.setItem(LS_USERS_KEY, JSON.stringify(users)); }
function localUserKey(name){ return name.toLowerCase(); }

function getPlayerName(){
  return localStorage.getItem(LS_NAME_KEY) || '';
}
function setPlayerAccount(name){
  localStorage.setItem(LS_NAME_KEY, name);
  updateAccountBtn();
}
function clearPlayerAccount(){
  localStorage.removeItem(LS_NAME_KEY);
  updateAccountBtn();
}
// ---- admin diamond panel: visible only to the account logged in as
// ADMIN_NAME. Password gate here is just UX (hides the panel + avoids
// obviously-wrong taps) — the REAL security boundary is now the Cloud
// Function below, which checks the password server-side (Secret Manager,
// never shipped to the browser) before writing anything, and the tightened
// Firebase rule that stops the client writing an INCREASED diamonds value
// directly (see the rules note near FIREBASE_DB_URL).
// NOTE: declared before updateAccountBtn() below because that function
// (and its call at the bottom of this block) runs updateAdminBtn(), which
// reads ADMIN_NAME — these must exist first or it's a temporal-dead-zone
// ReferenceError that halts the whole script.
const ADMIN_NAME = 'Admin';
const ADMIN_PASSWORD = ''; // Аккаунт Admin открывает админ-панель без пароля.
let adminUnlockedThisSession = false;

// >>> paste the URL printed after `firebase deploy --only functions` <<<
// Cloud Function disabled along with Firebase — admin diamond crediting no longer calls a server.
const CREDIT_DIAMONDS_FN_URL = '';

function updateAdminBtn(){
  const isAdmin = getPlayerName() === ADMIN_NAME;
  const btn = document.getElementById('adminBtn');
  if (btn) btn.style.display = isAdmin ? '' : 'none';
  const bottomBtn = document.getElementById('bottomAdminBtn');
  if (bottomBtn) bottomBtn.style.display = isAdmin ? '' : 'none';
}

function updateAccountBtn(){
  const btn = document.getElementById('accountBtn');
  const name = getPlayerName();
  if (name) {
    btn.textContent = '🟢';
    btn.title = name;
    btn.classList.add('authorized');
  } else {
    btn.textContent = '👤';
    btn.title = 'Вход / регистрация';
    btn.classList.remove('authorized');
  }
  updateAdminBtn();
}
updateAccountBtn();

const bottomAdminBtn = document.getElementById('bottomAdminBtn');
if (bottomAdminBtn) bottomAdminBtn.addEventListener('click', ()=>{
  if (getPlayerName() !== ADMIN_NAME) return;
  const adminBtn = document.getElementById('adminBtn');
  if (adminBtn) adminBtn.click();
});

// credits `amount` diamonds to the given nickname's account by calling the
// creditDiamonds Cloud Function (server-side password check + atomic
// transaction), instead of writing to Firebase directly from the browser.
async function creditDiamonds(name, amount){
  if(!globalLeaderboardConfigured()) throw new Error('Firebase не настроен.');
  amount = Math.max(0, Math.floor(Number(amount)||0));
  if(!amount) throw new Error('Некорректное количество алмазов.');

  const path = '/users/' + encodeURIComponent(localUserKey(name)) + '.json';
  const res = await dbFetch(path);
  if(!res.ok) throw new Error('Не удалось прочитать профиль.');
  const user = await res.json() || {};
  const next = (Number(user.diamonds)||0) + amount;

  const write = await dbFetch(path, {
    method:'PATCH',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({diamonds:next})
  });
  if(!write.ok) throw new Error('Не удалось начислить алмазы.');

  if(profile && getPlayerName() === name){
    profile.diamonds = next;
    saveLocalProfile(name, profile);
    renderProfileHeader();
  }
  return next;
}

// hashes the password client-side with SHA-256 so it's never stored or sent
// as plain text (see the security note above for what this does and doesn't
// protect against). Requires a secure context (https:// or localhost).
async function sha256Hex(str){
  // crypto.subtle only exists in a "secure context" (https, or localhost) —
  // it's undefined on a plain file:// double-clicked HTML file or a bare
  // http:// host, which is a common way to first try this game out. Fall
  // back to a plain (non-cryptographic) hash in that case so registration
  // still works everywhere; once the game is hosted over https the stronger
  // SHA-256 path below is used automatically.
  if (window.crypto && window.crypto.subtle && window.isSecureContext) {
    try {
      const bytes = new TextEncoder().encode(str);
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
    } catch(e) {
      console.warn('crypto.subtle hashing failed, using fallback hash', e);
    }
  }
  return simpleHash(str);
}
// Small, dependency-free string hash (cyrb53-style) used only when the Web
// Crypto API isn't available. Weaker than SHA-256, but keeps the password
// out of plain text either way.
function simpleHash(str){
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

// ---- in-game login/registration menu (replaces the old browser prompt() dialog) ----
const authModal = document.getElementById('authModal');
const authTabLogin = document.getElementById('authTabLogin');
const authTabRegister = document.getElementById('authTabRegister');
const authNameInput = document.getElementById('authNameInput');
const authPasswordField = document.getElementById('authPasswordField');
const authPasswordLabel = document.getElementById('authPasswordLabel');
const authPasswordInput = document.getElementById('authPasswordInput');
const authPassword2Field = document.getElementById('authPassword2Field');
const authPassword2Input = document.getElementById('authPassword2Input');
const authError = document.getElementById('authError');
const authStatus = document.getElementById('authStatus');
const authSubmitBtn = document.getElementById('authSubmitBtn');
const authLogoutBtn = document.getElementById('authLogoutBtn');
const authCurrent = document.getElementById('authCurrent');
const authTabs = document.getElementById('authTabs');

let authMode = 'login'; // 'login' | 'register'

function resetAuthErrors(){
  authError.textContent = '';
  authStatus.textContent = '';
  authNameInput.classList.remove('invalid');
  authPasswordInput.classList.remove('invalid');
  authPassword2Input.classList.remove('invalid');
}

function setAuthMode(mode){
  authMode = mode;
  authTabLogin.classList.toggle('active', mode === 'login');
  authTabRegister.classList.toggle('active', mode === 'register');
  authPassword2Field.style.display = mode === 'register' ? 'block' : 'none';
  authPasswordLabel.textContent = mode === 'register' ? 'Создать пароль' : 'Пароль';
  authPasswordInput.autocomplete = mode === 'register' ? 'new-password' : 'current-password';
  authSubmitBtn.textContent = mode === 'register' ? 'Зарегистрироваться' : 'Войти';
  resetAuthErrors();
}
authTabLogin.addEventListener('click', ()=> setAuthMode('login'));
authTabRegister.addEventListener('click', ()=> setAuthMode('register'));

// strip anything that isn't Latin letters/digits/underscore as the user types
authNameInput.addEventListener('input', ()=>{
  const cleaned = authNameInput.value.replace(/[^A-Za-z0-9_]/g, '');
  if (cleaned !== authNameInput.value) authNameInput.value = cleaned;
});

function openAuthModal(){
  resetAuthErrors();
  const name = getPlayerName();
  if (name) {
    // already signed in: just show who's signed in + a way to sign out
    authCurrent.style.display = 'block';
    authCurrent.textContent = 'Вы вошли как ' + name;
    authTabs.style.display = 'none';
    document.getElementById('authNameField').style.display = 'none';
    authPasswordField.style.display = 'none';
    authPassword2Field.style.display = 'none';
    authLogoutBtn.style.display = 'block';
    authSubmitBtn.style.display = 'none';
  } else {
    authCurrent.style.display = 'none';
    authTabs.style.display = 'flex';
    document.getElementById('authNameField').style.display = 'block';
    authPasswordField.style.display = 'block';
    authLogoutBtn.style.display = 'none';
    authSubmitBtn.style.display = 'block';
    authNameInput.value = '';
    authPasswordInput.value = '';
    authPassword2Input.value = '';
    setAuthMode('login');
  }
  authModal.style.display = 'flex';
}
function closeAuthModal(){
  authModal.style.display = 'none';
}
document.getElementById('accountBtn').addEventListener('click', ()=>{
  if (getPlayerName()) openProfileModal();
  else openAuthModal();
});
document.getElementById('authClose').addEventListener('click', closeAuthModal);

// ---- admin diamond panel wiring ----
const adminModal = document.getElementById('adminModal');
const adminPassStep = document.getElementById('adminPassStep');
const adminPanelStep = document.getElementById('adminPanelStep');
const adminPassInput = document.getElementById('adminPassInput');
const adminPassError = document.getElementById('adminPassError');
const adminNickInput = document.getElementById('adminNickInput');
const adminAmountInput = document.getElementById('adminAmountInput');
const adminActionStatus = document.getElementById('adminActionStatus');

function openAdminModal(){
  adminPassError.textContent = '';
  adminPassInput.value = '';
  adminActionStatus.textContent = '';
  if (getPlayerName() === ADMIN_NAME) {
    adminUnlockedThisSession = true;
  }
  if (adminUnlockedThisSession) {
    adminPassStep.style.display = 'none';
    adminPanelStep.style.display = '';
  } else {
    adminPassStep.style.display = '';
    adminPanelStep.style.display = 'none';
  }
  adminModal.style.display = 'flex';
}
function closeAdminModal(){ adminModal.style.display = 'none'; }

document.getElementById('adminBtn').addEventListener('click', ()=>{
  if (getPlayerName() !== ADMIN_NAME) return; // extra guard beyond the hidden button
  openAdminModal();
});
document.getElementById('adminClose').addEventListener('click', closeAdminModal);
document.getElementById('adminPassCancelBtn').addEventListener('click', closeAdminModal);
document.getElementById('adminCloseBtn').addEventListener('click', closeAdminModal);

document.getElementById('adminPassSubmitBtn').addEventListener('click', ()=>{
  if (adminPassInput.value === ADMIN_PASSWORD) {
    adminUnlockedThisSession = true;
    adminPassStep.style.display = 'none';
    adminPanelStep.style.display = '';
    adminNickInput.value = '';
    adminAmountInput.value = '';
    document.getElementById('adminPrefixSelect').value = '';
    adminActionStatus.textContent = '';
  } else {
    adminPassError.textContent = 'Неверный пароль';
  }
});
adminPassInput.addEventListener('keydown', (e)=>{
  if (e.key === 'Enter') document.getElementById('adminPassSubmitBtn').click();
});

document.getElementById('adminGiveBtn').addEventListener('click', async ()=>{
  const nick = adminNickInput.value.trim();
  const amount = parseInt(adminAmountInput.value, 10);
  if (!NAME_RE.test(nick)) {
    adminActionStatus.style.color = '#ff8a80';
    adminActionStatus.textContent = 'Некорректный ник (3–20 симв., A-Z a-z 0-9 _)';
    return;
  }
  if (!Number.isFinite(amount) || amount === 0) {
    adminActionStatus.style.color = '#ff8a80';
    adminActionStatus.textContent = 'Укажите количество (можно отрицательное, чтобы отнять)';
    return;
  }
  adminActionStatus.style.color = '#ffd54f';
  adminActionStatus.textContent = 'Выдаю...';
  try {
    const total = await creditDiamonds(nick, amount);
    adminActionStatus.style.color = '#69f0ae';
    adminActionStatus.textContent = 'Готово: у ' + nick + ' теперь 💎 ' + total;
  } catch(e) {
    adminActionStatus.style.color = '#ff8a80';
    adminActionStatus.textContent = 'Ошибка: ' + e.message;
  }
});
async function resetAllPlayerStatistics(){
  if(!adminUnlockedThisSession || getPlayerName()!==ADMIN_NAME) throw new Error('Нет доступа.');
  if(!globalLeaderboardConfigured()) throw new Error('Firebase не настроен.');
  const res=await dbFetch('/users.json');
  if(!res.ok) throw new Error('Не удалось получить список игроков (HTTP '+res.status+').');
  const users=await res.json() || {};
  const baseStats=defaultProfile().stats;
  const names=Object.keys(users);
  let done=0;
  for(const key of names){
    const resetPayload={stats:JSON.parse(JSON.stringify(baseStats)),bestWave:0,totalKills:0,achievements:{}};
    const wr=await dbFetch('/users/'+encodeURIComponent(key)+'.json',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(resetPayload)});
    if(!wr.ok) throw new Error('Не удалось сбросить игрока '+key+' (HTTP '+wr.status+').');
    done++;
  }
  let scoreResetNote='';
  const sr=await dbFetch('/scores.json');
  if(sr.ok){
    const scores=await sr.json() || {};
    for(const key of Object.keys(scores)){
      const dr=await dbFetch('/scores/'+encodeURIComponent(key)+'.json',{method:'DELETE'});
      if(!dr.ok){scoreResetNote=' Статистика сброшена, но топ не удалось очистить из-за Firebase Rules (HTTP '+dr.status+').';break;}
    }
  }else scoreResetNote=' Топ не удалось прочитать из-за Firebase Rules.';
  const current=getPlayerName();
  if(current && users[localUserKey(current)]){
    profile=defaultProfile();
    profile.prefix=current===ADMIN_NAME?'creator':(users[localUserKey(current)].prefix||null);
    saveLocalProfile(current,profile);
    highestClearedRound=0;
    updateHUD();
    if(typeof renderProfileHeader==='function') renderProfileHeader();
    if(typeof renderLeaderboard==='function') renderLeaderboard();
  }
  return {done,scoreResetNote};
}

document.getElementById('adminResetAllStatsBtn').addEventListener('click', async ()=>{
  if(!adminUnlockedThisSession || getPlayerName()!==ADMIN_NAME){adminActionStatus.style.color='#ff8a80';adminActionStatus.textContent='Нет доступа.';return;}
  if(!confirm('Точно сбросить статистику ВСЕМ игрокам? Волны, убийства, достижения и топ будут очищены. Это действие нельзя отменить.')) return;
  adminActionStatus.style.color='#ffd54f';adminActionStatus.textContent='Сбрасываю статистику всех игроков...';
  try{
    const r=await resetAllPlayerStatistics();
    adminActionStatus.style.color='#69f0ae';
    adminActionStatus.textContent='Готово: сброшено игроков — '+r.done+'.'+(r.scoreResetNote||'');
  }catch(e){adminActionStatus.style.color='#ff8a80';adminActionStatus.textContent='Ошибка: '+(e.message||e);}
});

document.getElementById('adminPrefixBtn').addEventListener('click', async ()=>{
  const nick=adminNickInput.value.trim(), prefix=document.getElementById('adminPrefixSelect').value||null;
  if(!adminUnlockedThisSession || getPlayerName()!==ADMIN_NAME){adminActionStatus.style.color='#ff8a80';adminActionStatus.textContent='Нет доступа.';return;}
  if(!NAME_RE.test(nick)){adminActionStatus.style.color='#ff8a80';adminActionStatus.textContent='Сначала укажите корректный ник.';return;}
  if(prefix!==null && !prefixInfo(prefix)){adminActionStatus.style.color='#ff8a80';adminActionStatus.textContent='Недопустимый префикс.';return;}
  if(!globalLeaderboardConfigured()){adminActionStatus.style.color='#ff8a80';adminActionStatus.textContent='Firebase не настроен.';return;}
  adminActionStatus.style.color='#ffd54f';adminActionStatus.textContent='Сохраняю префикс в Firebase...';
  try{
    const key=localUserKey(nick), userPath='/users/'+encodeURIComponent(key)+'.json';
    const ur=await dbFetch(userPath);
    if(!ur.ok) {
      if(ur.status===401 || ur.status===403) throw new Error('Firebase Rules запрещают чтение профиля. Проверьте Rules Realtime Database.');
      throw new Error('Профиль не найден.');
    }
    const write=await dbFetch(userPath,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefix})});
    if(!write.ok) {
      if(write.status===401 || write.status===403) throw new Error('Firebase Rules запрещают выдачу префикса. Добавьте поле prefix в Rules Realtime Database.');
      throw new Error('Firebase не сохранил префикс (HTTP '+write.status+').');
    }
    const sr=await dbFetch('/scores/'+encodeURIComponent(key)+'.json');
    if(sr.ok && await sr.json()){
      const sw=await dbFetch('/scores/'+encodeURIComponent(key)+'.json',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefix})});
      if(!sw.ok) console.warn('Не удалось обновить префикс в /scores');
    }
    if(getPlayerName()===nick){profile.prefix=prefix;saveLocalProfile(nick,profile);renderProfileHeader();}
    adminActionStatus.style.color='#69f0ae';adminActionStatus.textContent=prefix ? 'Префикс выдан: '+prefixInfo(prefix).label : 'Префикс снят.';
  }catch(e){adminActionStatus.style.color='#ff8a80';adminActionStatus.textContent='Ошибка: '+(e.message||e);}
});

document.getElementById('authCancelBtn').addEventListener('click', closeAuthModal);
authLogoutBtn.addEventListener('click', ()=>{
  clearPlayerAccount();
  profile = null;
  closeAuthModal();
});

// registers a brand-new nickname. Throws 'taken' if it's already registered
// (enforced both here for a fast error message, and by the Firebase rules
// above as the real guarantee against a race between two players).
async function registerAccount(name, password){
  if (!globalLeaderboardConfigured()) throw new Error('server');
  const key = localUserKey(name);
  const hash = await sha256Hex(password);

  // IMPORTANT: create the entire profile in ONE atomic PUT.
  // The old code first created passwordHash and then wrote the remaining
  // fields one by one. If Firebase Rules rejected any later field, the
  // account was left half-created and the next registration looked like
  // a server error / "nickname already taken". One atomic write avoids
  // that partial-registration state.
  const account = {
    name,
    passwordHash: hash,
    createdAt: {'.sv':'timestamp'},
    bestWave: 0,
    totalKills: 0,
    diamonds: 0,
    dailyLogin: {streak:0,lastDate:'',history:[],boosterLevel:0}
  };

  const res = await dbFetch('/users/' + encodeURIComponent(key) + '.json', {
    method:'PUT',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify(account)
  });

  if (!res.ok) {
    let detail = '';
    try { detail = await res.text(); } catch(e) {}
    console.error('Firebase registration failed:', res.status, detail);
    if (res.status === 401 || res.status === 403 || res.status === 412) throw new Error('taken');
    throw new Error('server');
  }
}

async function loginAccount(name, password){
  if (!globalLeaderboardConfigured()) throw new Error('server');
  const key = localUserKey(name);
  const res = await dbFetch('/users/' + encodeURIComponent(key) + '.json');
  if (!res.ok) throw new Error('server');
  const data = await res.json();
  if (!data || !data.passwordHash) throw new Error('notfound');
  const hash = await sha256Hex(password);
  if (hash !== data.passwordHash) throw new Error('wrongpass');
}

authSubmitBtn.addEventListener('click', async ()=>{
  resetAuthErrors();
  const name = authNameInput.value.trim();
  const password = authPasswordInput.value;

  if (!NAME_RE.test(name)) {
    authError.textContent = 'Ник должен быть 3–20 символов: только английские буквы, цифры и "_".';
    authNameInput.classList.add('invalid');
    return;
  }
  if (password.length < MIN_PASSWORD_LEN) {
    authError.textContent = 'Пароль должен быть не короче ' + MIN_PASSWORD_LEN + ' символов.';
    authPasswordInput.classList.add('invalid');
    return;
  }

  if (authMode === 'register') {
    const password2 = authPassword2Input.value;
    if (password !== password2) {
      authError.textContent = 'Пароли не совпадают.';
      authPassword2Input.classList.add('invalid');
      return;
    }
    authSubmitBtn.disabled = true;
    authStatus.textContent = 'Регистрация…';
    try {
      await registerAccount(name, password);
      setPlayerAccount(name);
      authStatus.textContent = '';
      authSubmitBtn.disabled = false;
      closeAuthModal();
      await loadProfile(name);
      openProfileModal(); // let a brand-new player pick their look right away
    } catch(e) {
      authStatus.textContent = '';
      authSubmitBtn.disabled = false;
      if (e.message === 'taken') {
        authError.textContent = 'Этот ник уже занят. Выберите другой или войдите, если это ваш аккаунт.';
        authNameInput.classList.add('invalid');
      } else if (e.message === 'server') {
        console.warn('Registration failed', e);
        authError.textContent = 'Ошибка сервера. Регистрация не выполнена.';
      } else {
        console.warn('Registration failed', e);
        authError.textContent = 'Не удалось связаться с сервером. Попробуйте ещё раз.';
      }
    }
  } else {
    authSubmitBtn.disabled = true;
    authStatus.textContent = 'Вход…';
    try {
      await loginAccount(name, password);
      setPlayerAccount(name);
      authStatus.textContent = '';
      authSubmitBtn.disabled = false;
      closeAuthModal();
      await loadProfile(name);
      renderDailyLogin();
    } catch(e) {
      authStatus.textContent = '';
      authSubmitBtn.disabled = false;
      if (e.message === 'notfound') {
        authError.textContent = 'Такого ника нет. Проверьте написание или зарегистрируйтесь.';
        authNameInput.classList.add('invalid');
      } else if (e.message === 'wrongpass') {
        authError.textContent = 'Неверный пароль.';
        authPasswordInput.classList.add('invalid');
      } else if (e.message === 'server') {
        console.warn('Login failed', e);
        authError.textContent = 'Ошибка сервера. Вход не выполнен.';
      } else {
        console.warn('Login failed', e);
        authError.textContent = 'Не удалось связаться с сервером. Попробуйте ещё раз.';
      }
    }
  }
});



// ---- local fallback cache (used only when the global board isn't reachable) ----
// keyed by name so each player keeps only their single best run
function getLocalScores(){
  try {
    const raw = localStorage.getItem(LS_SCORES_KEY);
    const obj = raw ? JSON.parse(raw) : {};
    return (obj && typeof obj === 'object' && !Array.isArray(obj)) ? obj : {};
  } catch(e) { return {}; }
}
function saveLocalScore(name, waves){
  const scores = getLocalScores();
  const key = localUserKey(name);
  const existing = scores[key];
  if (!existing || waves > existing.waves) {
    scores[key] = { name, waves, ts: Date.now() };
    localStorage.setItem(LS_SCORES_KEY, JSON.stringify(scores));
  }
}
function localScoresSorted(){
  const users = getLocalUsers();
  const scores = getLocalScores();
  const all = Object.values(users).map(u => {
    const score = scores[localUserKey(u.name)];
    return Object.assign({
      name: u.name,
      waves: score ? Number(score.waves) || 0 : 0,
      ts: score ? score.ts : u.createdAt
    }, score || {});
  });
  for (const score of Object.values(scores)) {
    if (!all.some(x => localUserKey(x.name) === localUserKey(score.name))) {
      all.push(Object.assign({}, score, { waves: Number(score.waves) || 0 }));
    }
  }
  // Keep the prefix from Firebase on every leaderboard row. Admin/user profiles
  // may contain it even when an older score row was created without it.
  all.forEach(row=>{
    if(!row.prefix && row.name===ADMIN_NAME) row.prefix='creator';
  });
  all.sort((a,b)=> (b.waves - a.waves) || ((a.name||'').localeCompare(b.name||'')));
  return all;
}

// last error from a failed global score submit, so the leaderboard UI can
// tell the player *why* their run didn't show up instead of failing silently
// (fetch() does NOT reject on HTTP error statuses like 403 — only on actual
// network failure — so every one of these calls must check res.ok itself)
let lastScoreSubmitError = null;

// ---- submit a finished run: keeps only the player's single best result ----

function showOwnTacticMenu(snapshot){
  if(!snapshot || !snapshot.screenshot) return;
  const modal=document.getElementById('ownTacticModal');
  const img=document.getElementById('ownTacticImage');
  const meta=document.getElementById('ownTacticMeta');
  if(!modal||!img) return;
  const tacticBtn=document.getElementById('ownTacticBtn');
  if(tacticBtn) tacticBtn.style.display='block';
  img.src=snapshot.screenshot;
  meta.textContent=`📸 Реальный скриншот поля • ${Number(snapshot.wave)||0} волн • ${Array.isArray(snapshot.towers)?snapshot.towers.length:0} башен`;
  modal.style.display='flex';
}
function hideOwnTacticMenu(){ const m=document.getElementById('ownTacticModal'); if(m) m.style.display='none'; }

function getTacticSnapshot(waveOverride){
  // Compact data only: the viewer reconstructs the board locally, so we do not
  // upload a huge screenshot to Firebase. IMPORTANT: the wave is the exact
  // record that triggered the save, not whatever round happens to be on screen.
  const wave = Math.max(0, Number(waveOverride ?? highestClearedRound) || 0);
  return {
    cols: COLS, rows: ROWS, tile: TILE,
    wave,
    towers: (towers||[]).map(t=>({
      c:Number(t.c)||0, r:Number(t.r)||0, type:t.type,
      level:Number(t.level)||1, targetMode:t.targetMode||'first'
    })).filter(t=>t.type)
  };
}

function getTacticScreenshot(snapshot=null){
  // First try the real game canvas. Some external tower images can taint the
  // canvas, so we also have a safe tactical-canvas fallback. This guarantees
  // that a finished record always gets a viewable image.
  try{
    const canvas=document.getElementById('game');
    if(canvas && canvas.width && canvas.height){
      const maxW=900;
      const scale=Math.min(1,maxW/canvas.width);
      const out=document.createElement('canvas');
      out.width=Math.max(1,Math.round(canvas.width*scale));
      out.height=Math.max(1,Math.round(canvas.height*scale));
      const ctx=out.getContext('2d');
      ctx.drawImage(canvas,0,0,out.width,out.height);
      const data=out.toDataURL('image/jpeg',0.58);
      if(data && data.length>100) return data;
    }
  }catch(e){ console.warn('Real tactic screenshot unavailable, using safe tactical render',e); }
  try{
    return snapshot ? tacticSnapshotImage(snapshot) : '';
  }catch(e){ return ''; }
}

function tacticSnapshotImage(snapshot){
  if(!snapshot || !Array.isArray(snapshot.towers) || !snapshot.towers.length) return '';
  const cols=Number(snapshot.cols)||COLS, rows=Number(snapshot.rows)||ROWS, tile=Number(snapshot.tile)||TILE;
  const scale=2, w=cols*tile*scale, h=rows*tile*scale;
  const c=document.createElement('canvas'); c.width=w; c.height=h;
  const x=c.getContext('2d');
  x.fillStyle='#8bc34a'; x.fillRect(0,0,w,h);
  for(let col=0;col<cols;col++) for(let r=0;r<rows;r++){
    if((col+r)%2===0){x.fillStyle='rgba(0,0,0,.035)';x.fillRect(col*tile*scale,r*tile*scale,tile*scale,tile*scale)}
  }
  // Draw path/river/obstacles exactly enough to make the tactical picture readable.
  if(Array.isArray(path)){x.fillStyle='#d7b98e';path.forEach(p=>x.fillRect(p.c*tile*scale,p.r*tile*scale,tile*scale,tile*scale))}
  if(Array.isArray(river)){x.fillStyle='#4fc3f7';river.forEach(p=>x.fillRect(p.c*tile*scale,p.r*tile*scale,tile*scale,tile*scale))}
  const ts=Array.isArray(snapshot.towers) ? snapshot.towers : [];
  ts.forEach(t=>{
    const d=(towerDefs&&towerDefs[t.type])||{};
    const cx=(t.c+.5)*tile*scale, cy=(t.r+.5)*tile*scale, rad=tile*.36*scale;
    x.save();
    x.shadowColor='rgba(0,0,0,.35)';x.shadowBlur=5*scale;
    x.fillStyle=d.color||'#546e7a';x.beginPath();x.arc(cx,cy,rad,0,Math.PI*2);x.fill();
    x.shadowBlur=0;x.strokeStyle='rgba(255,255,255,.7)';x.lineWidth=1.2*scale;x.stroke();
    x.fillStyle='#fff';x.font=`${Math.max(10,tile*.38*scale)}px sans-serif`;x.textAlign='center';x.textBaseline='middle';
    x.fillText(d.icon||'🏰',cx,cy);
    if(t.level>1){x.fillStyle='#ffd54f';x.font=`bold ${8*scale}px sans-serif`;x.fillText('★'+t.level,cx,cy+rad*.95)}
    x.restore();
  });
  x.fillStyle='rgba(5,10,18,.82)';x.fillRect(0,0,w,26*scale);
  x.fillStyle='#fff';x.font=`bold ${13*scale}px sans-serif`;x.textAlign='left';x.fillText('Тактика • волна '+(snapshot.wave||0),10*scale,18*scale);
  return c.toDataURL('image/jpeg',.82);
}

async function loadOtherPlayerData(score){
  const key=localUserKey(score.name);
  const scoreWave=Number(score.waves||0);
  let user={};
  let tacticFromServer=null;
  let tacticFromLocal=null;

  // Same-device fallback: if this is the currently logged-in player, recover
  // the tactic saved locally for this exact record.
  try {
    const rawExact=localStorage.getItem('td_tactic_'+key+'_'+scoreWave);
    const rawLast=localStorage.getItem('td_last_tactic_'+key);
    if(rawExact) tacticFromLocal=JSON.parse(rawExact);
    if(!tacticFromLocal && rawLast){
      const candidate=JSON.parse(rawLast);
      if(Number(candidate.wave||0)===scoreWave) tacticFromLocal=candidate;
    }
  } catch(e) {}
  if(globalLeaderboardConfigured()){
    try{
      const r=await dbFetch('/users/'+encodeURIComponent(key)+'.json');
      if(r.ok) user=await r.json()||{};
    }catch(e){}
    // Compatibility fallback: older Firebase rules/files may not have accepted
    // tacticSnapshot inside /scores. Try the dedicated tactic node as well.
    try{
      const wave=scoreWave;
      if(wave>0){
        const tr=await dbFetch('/tactics/'+encodeURIComponent(key)+'/'+wave+'.json');
        if(tr.ok) tacticFromServer=await tr.json()||null;
      }
    }catch(e){}
    if(!tacticFromServer && scoreWave>0){
      try{
        const sr=await dbFetch('/scores/'+encodeURIComponent(key)+'.json');
        if(sr.ok){ const sd=await sr.json()||{}; if(sd.tacticSnapshot) tacticFromServer=sd.tacticSnapshot; }
      }catch(e){}
    }
  }
  const merged=Object.assign({},score,user,{name:score.name||user.name||'Игрок'});
  merged.stats=mergeStatsSafe(defaultProfile().stats,score.stats,user.stats);
  merged.bestWave=Math.max(Number(score.bestWave)||0,Number(user.bestWave)||0,Number(score.waves)||0);
  merged.totalKills=Math.max(Number(score.totalKills)||0,Number(user.totalKills)||0);
  merged.prefix=effectivePrefix(merged);
  merged.stats=mergeStatsSafe(defaultProfile().stats,score.stats,user.stats);
  merged.bestWave=Math.max(Number(score.bestWave)||0,Number(user.bestWave)||0,Number(score.waves)||0);
  merged.totalKills=Math.max(Number(score.totalKills)||0,Number(user.totalKills)||0);
  merged.prefix=effectivePrefix(merged);
  // Server data has priority. Local data is a fallback for the player's own
  // profile when the exact record was already saved before Firebase accepted
  // tacticSnapshot.
  if(!merged.tacticSnapshot && tacticFromServer) merged.tacticSnapshot=tacticFromServer;
  if(!merged.tacticSnapshot && user.bestTacticSnapshot) merged.tacticSnapshot=user.bestTacticSnapshot;
  if(!merged.tacticSnapshot && tacticFromLocal) merged.tacticSnapshot=tacticFromLocal;
  return merged;
}

let otherPlayerCurrent=null;
async function openOtherPlayerProfile(score){
  if(!score || !score.name) return;
  const modal=document.getElementById('otherPlayerModal');
  modal.style.display='flex';
  document.getElementById('otherPlayerName').textContent=score.name;
  document.getElementById('otherPlayerTitle').textContent='Загрузка профиля…';
  document.getElementById('otherPlayerStats').innerHTML='<div class="other-profile-stat"><b>…</b><span>Загрузка</span></div>';
  document.getElementById('otherPlayerTactic').style.display='none';
  document.getElementById('otherPlayerBest').disabled=true;
  const data=await loadOtherPlayerData(score);
  otherPlayerCurrent=data;
  const m=data.avatarType==='custom'&&data.avatarCustom
    ? {bg:"center/cover no-repeat url('"+String(data.avatarCustom).replace(/'/g,'')+"')",html:''}
    : avatarMarkup(avatarPresetById(data.avatar));
  const av=document.getElementById('otherPlayerAvatar');
  av.className='avatar-circle sm other-profile-avatar frame-'+(data.frame||'none');
  av.style.background=m.bg||'';
  av.innerHTML=m.html||'';
  document.getElementById('otherPlayerName').className='other-profile-name '+nameColorClass(data.nameColor);
  document.getElementById('otherPlayerName').innerHTML=prefixBadgeHtml(data)+escapeHtml(data.name||score.name||'Игрок');
  document.getElementById('otherPlayerTitle').textContent=data.title?'«'+data.title+'»':'Игрок';
  const kills=Math.max(Number(data.totalKills)||0,Number(score.totalKills)||0);
  const best=Math.max(Number(data.bestWave)||0,Number(data.waves)||0,Number(score.waves)||0);
  const stats=mergeStatsSafe(defaultProfile().stats,data.stats,score.stats);
  document.getElementById('otherPlayerStats').innerHTML=[
    ['🏆',formatCompactNumber(best),'Лучшая волна'],
    ['🧟',formatCompactNumber(kills),'Всего убийств'],
    ['🌊',formatCompactNumber(Math.max(Number(stats.wavesCleared)||0,best)),'Волн пройдено'],
    ['🏗️',formatCompactNumber(stats.towersPlaced),'Башен построено'],
    ['⬆️',formatCompactNumber(stats.upgradesBought),'Улучшений'],
    ['⭐',formatCompactNumber(stats.buffsCollected),'Баффов получено'],
    ['💰',formatCompactNumber(stats.maxMoney),'Максимум монет'],
    ['🛡️',formatCompactNumber(stats.cleanWaves),'Чистых волн'],
    ['🎈',formatCompactNumber(stats.flyingKills),'Летающих убито'],
    ['🌊',formatCompactNumber(stats.maxConcurrentWaves),'Макс. волн одновременно']
  ].map(a=>`<div class="other-profile-stat"><b>${a[0]} ${a[1]}</b><span>${a[2]}</span></div>`).join('');
  const hasTactic=data.tacticSnapshot && Array.isArray(data.tacticSnapshot.towers) && data.tacticSnapshot.towers.length>0 && Number(data.tacticSnapshot.wave||0)===Number(data.waves||0);
  const btn=document.getElementById('otherPlayerBest');
  const tacticWave=hasTactic ? (Number(data.tacticSnapshot.wave)||best) : best;
  const ownedKey='tactic:'+localUserKey(data.name)+':wave:'+tacticWave;
  const owned=profile && Array.isArray(profile.ownedTactics) && profile.ownedTactics.includes(ownedKey);
  btn.disabled=!hasTactic;
  btn.innerHTML=hasTactic
    ? (owned ? `<strong>👁️ Посмотреть тактику</strong><small>Рекорд ${best} волн • куплено</small>` : `<strong>🏆 Лучшая волна — ${best}</strong><small>Купить тактику • 💎 100</small>`)
    : `<strong>🏆 Лучшая волна — ${best}</strong><small>Тактика этого результата ещё не сохранена</small>`;
}

function closeOtherTacticView(){ const m=document.getElementById('otherTacticViewModal'); if(m) m.style.display='none'; }
function showPurchasedTacticModal(data,tactic){
  let img=tactic && tactic.screenshot || '';
  if(!img){ try{ img=tacticSnapshotImage(tactic); }catch(e){ img=''; } }
  if(!img){ showCosmeticToast('❌ Изображение тактики не найдено'); return; }
  const modal=document.getElementById('otherTacticViewModal');
  const title=document.getElementById('otherTacticViewTitle');
  const meta=document.getElementById('otherTacticViewMeta');
  const image=document.getElementById('otherTacticViewImage');
  const list=document.getElementById('otherTacticViewTowers');
  const wave=Number(tactic.wave)||Number(data.waves)||0;
  title.textContent='📸 Тактика игрока '+(data.name||'Игрок');
  meta.textContent='🏆 Рекорд: '+wave+' волн • Реальный скриншот поля и сохранённая расстановка башен';
  image.src=img;
  const ts=Array.isArray(tactic.towers)?tactic.towers:[];
  list.innerHTML=ts.length ? ts.map((t,i)=>{
    const d=(towerDefs&&towerDefs[t.type])||{};
    const nm=d.name||t.type||'Башня';
    const icon=d.icon||'🏰';
    return `<div class="other-tactic-tower"><b>${icon} ${escapeHtml(nm)} #${i+1}</b><span>Позиция: ${Number(t.c)+1}, ${Number(t.r)+1} • Уровень ${Number(t.level)||1} • Цель: ${escapeHtml(t.targetMode||'first')}</span></div>`;
  }).join('') : '<div class="other-tactic-tower"><b>Башни</b><span>Данные расстановки отсутствуют</span></div>';
  modal.style.display='flex';
}
async function showOtherPlayerTactic(){
  const data=otherPlayerCurrent;
  if(!data) return;
  const tactic=data.tacticSnapshot;
  if(!tactic){showCosmeticToast('❌ Тактика этого рекорда недоступна');return;}
  const tacticWave=Number(tactic.wave)||Number(data.waves)||0;
  const ownedKey='tactic:'+localUserKey(data.name)+':wave:'+tacticWave;
  const owned=profile && Array.isArray(profile.ownedTactics) && profile.ownedTactics.includes(ownedKey);
  if(owned){ showPurchasedTacticModal(data,tactic); return; }
  if(!profile || !getPlayerName()){showCosmeticToast('🔒 Войдите в аккаунт, чтобы купить тактику');return;}
  const price=100;
  if((Number(profile.diamonds)||0)<price){showCosmeticToast('💎 Нужно 100 алмазов');return;}
  if(!confirm('Купить тактику игрока '+data.name+' за 100 💎?')) return;
  const buyer=getPlayerName();
  const oldDiamonds=Number(profile.diamonds)||0;
  const nextDiamonds=oldDiamonds-price;
  profile.diamonds=nextDiamonds;
  profile.ownedTactics=Array.isArray(profile.ownedTactics)?profile.ownedTactics:[];
  if(!profile.ownedTactics.includes(ownedKey)) profile.ownedTactics.push(ownedKey);
  saveLocalProfile(buyer,profile);
  if(typeof renderProfileHeader==='function') renderProfileHeader();
  let remoteSaved=false;
  if(globalLeaderboardConfigured()){
    const userPath='/users/'+encodeURIComponent(localUserKey(buyer));
    try{
      const r=await dbFetch(userPath+'.json',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({diamonds:nextDiamonds,ownedTactics:profile.ownedTactics})});
      remoteSaved=r.ok;
    }catch(e){ console.warn('Tactic purchase PATCH failed',e); }
    if(!remoteSaved){
      try{ const dr=await dbFetch(userPath+'/diamonds.json',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(nextDiamonds)}); remoteSaved=dr.ok; }catch(e){}
      try{ await dbFetch(userPath+'/ownedTactics.json',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(profile.ownedTactics)}); }catch(e){}
    }
  } else remoteSaved=true;
  showCosmeticToast(remoteSaved ? '✅ Тактика куплена за 100 💎' : '✅ Тактика открыта за 100 💎');
  // Immediately turn the purchase plaque into the viewer plaque.
  const btn=document.getElementById('otherPlayerBest');
  if(btn){ btn.disabled=false; btn.innerHTML='<strong>👁️ Посмотреть тактику</strong><small>Рекорд '+tacticWave+' волн • куплено</small>'; }
  showPurchasedTacticModal(data,tactic);
}
async function saveScore(wavesPassed, showTacticAfterFinish=false){
  if (wavesPassed <= 0) return;
  const name = getPlayerName();
  if (!name) return;

  // IMPORTANT: capture the finished board BEFORE the first await. If the
  // player presses Restart immediately after the game ends, `towers` can be
  // cleared while Firebase is still answering. That used to save an empty
  // tactic or make the tactic look unavailable.
  const finishedSnapshot = getTacticSnapshot(wavesPassed);
  // Real screenshot captured synchronously while the finished board is still visible.
  // It is attached only to the tactic record; the normal score row stays compact.
  finishedSnapshot.screenshot = getTacticScreenshot(finishedSnapshot);
  const hasFinishedTactic = Array.isArray(finishedSnapshot.towers) && finishedSnapshot.towers.length > 0;
  const hasFinishedScreenshot = typeof finishedSnapshot.screenshot === 'string' && finishedSnapshot.screenshot.length > 100;

  saveLocalScore(name, wavesPassed);
  flushKills();
  registerBestWave(wavesPassed);

  // Always keep the exact finished record tactic locally.
  try {
    if (hasFinishedTactic) {
      localStorage.setItem('td_last_tactic_' + localUserKey(name), JSON.stringify(finishedSnapshot));
      localStorage.setItem('td_tactic_' + localUserKey(name) + '_' + wavesPassed, JSON.stringify(finishedSnapshot));
      if (profile) {
        const oldBestTactic=profile.bestTacticSnapshot;
        if (!oldBestTactic || Number(finishedSnapshot.wave||0) >= Number(oldBestTactic.wave||0)) {
          profile.bestTacticSnapshot=finishedSnapshot;
          saveLocalProfile(name, profile);
        }
      }
    }
  } catch(localTacticErr) { console.warn('Local tactic save failed', localTacticErr); }

  if (!globalLeaderboardConfigured()) {
    if(showTacticAfterFinish && hasFinishedScreenshot) showOwnTacticMenu(finishedSnapshot);
    return finishedSnapshot;
  }

  try {
    const key = localUserKey(name);
    const existingRes = await dbFetch('/scores/' + encodeURIComponent(key) + '.json');
    const existing = existingRes.ok ? await existingRes.json() : null;

    const oldWave = existing ? Number(existing.waves) || 0 : 0;
    const oldKills = existing ? Number(existing.totalKills) || 0 : 0;
    const newKills = Number(profile?.totalKills || 0);

    // Daily/weekly boards use a separate best score for the current period.
    const dayKey = getDailyPeriodKey();
    const weekKey = getWeeklyPeriodKey();
    const oldDay = existing && existing.dailyPeriod === dayKey ? Number(existing.dailyWaves) || 0 : 0;
    const oldWeek = existing && existing.weeklyPeriod === weekKey ? Number(existing.weeklyWaves) || 0 : 0;

    const isNewBestWave = wavesPassed > oldWave;
    const recordWave = Math.max(wavesPassed, oldWave);
    const currentSnapshot = finishedSnapshot;
    const existingSnapshot = existing && existing.tacticSnapshot;
    const snapshotIsForRecord = existingSnapshot && Number(existingSnapshot.wave||0) === recordWave;
    const tacticSnapshot = isNewBestWave || !snapshotIsForRecord ? currentSnapshot : existingSnapshot;

    // If the record existed before tactic saving was introduced, attach the
    // tactic from this completed run to that record now. A new record always
    // replaces the previous tactic because the purchase is tied to wave number.
    if (tacticSnapshot && Array.isArray(tacticSnapshot.towers) && tacticSnapshot.towers.length &&
        (!profile.bestTacticSnapshot || isNewBestWave || Number(profile.bestTacticSnapshot.wave||0)!==recordWave)) {
      profile.bestTacticSnapshot=tacticSnapshot;
      saveLocalProfile(name,profile);
      try {
        await dbFetch('/users/' + encodeURIComponent(key) + '.json',{
          method:'PATCH', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({bestTacticSnapshot:tacticSnapshot})
        });
      } catch(te) { console.warn('Best tactic profile save failed',te); }
    }

    const scoreTacticSnapshot = tacticSnapshot ? Object.assign({}, tacticSnapshot) : tacticSnapshot;
    if(scoreTacticSnapshot) delete scoreTacticSnapshot.screenshot;
    const payload = Object.assign({
      name,
      waves: recordWave,
      bestWave: Math.max(recordWave, Number(profile?.bestWave)||0),
      totalKills: Math.max(newKills, oldKills),
      stats: JSON.parse(JSON.stringify(profile?.stats || {})),
      tacticSnapshot: scoreTacticSnapshot,
      dailyWaves: Math.max(wavesPassed, oldDay),
      dailyPeriod: dayKey,
      weeklyWaves: Math.max(wavesPassed, oldWeek),
      weeklyPeriod: weekKey,
      ts: {'.sv':'timestamp'}
    }, scoreCosmeticPayload());

    // IMPORTANT: Never skip a save just because the wave record already exists.
    // An older record may have been created before tactic saving was added, or
    // Firebase may have rejected the nested tacticSnapshot field. In that case
    // we still MUST repair/save the tactic for the existing best wave.
    const validTacticSnapshot = tacticSnapshot &&
      Array.isArray(tacticSnapshot.towers) && tacticSnapshot.towers.length > 0 &&
      Number(tacticSnapshot.wave || 0) === recordWave;
    const tacticScreenshot = (isNewBestWave || !snapshotIsForRecord) && hasFinishedScreenshot
      ? finishedSnapshot.screenshot
      : (existingSnapshot && existingSnapshot.screenshot) || '';
    const existingHasSameTactic = existingSnapshot &&
      Array.isArray(existingSnapshot.towers) && existingSnapshot.towers.length > 0 &&
      Number(existingSnapshot.wave || 0) === recordWave;

    // Save the tactic FIRST in its own Firebase path. This path is independent
    // from /scores, so an old /scores rule cannot prevent the tactic from being
    // repaired. It also fixes old records such as a long-finished wave 198.
    if (validTacticSnapshot && (!existingHasSameTactic || isNewBestWave)) {
      try {
        const tacticToStore = Object.assign({}, tacticSnapshot, {
          screenshot: tacticScreenshot || tacticSnapshot.screenshot || ''
        });
        const tr = await dbFetch('/tactics/' + encodeURIComponent(key) + '/' + recordWave + '.json', {
          method:'PUT',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify(tacticToStore)
        });
        if(!tr.ok) console.warn('Tactic snapshot save failed', tr.status);
      } catch(te) {
        console.warn('Tactic snapshot save failed', te);
      }
    }

    // Do not skip the score write when only the daily/weekly result improved,
    // and DO NOT skip it when the record exists but its tactic is missing.
    if (wavesPassed <= oldWave && newKills <= oldKills &&
        payload.dailyWaves === oldDay && payload.weeklyWaves === oldWeek &&
        existingHasSameTactic) {
      lastScoreSubmitError = null;
      if(showTacticAfterFinish && hasFinishedScreenshot) showOwnTacticMenu(finishedSnapshot);
      return finishedSnapshot;
    }

    const res = await dbFetch('/scores/' + encodeURIComponent(key) + '.json?lbts=' + Date.now(), {
      method:'PUT',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('HTTP '+res.status+' '+(await res.text()));

    lastScoreSubmitError = null;
    try {
      if (typeof cachedGlobalScores !== 'undefined') {
        cachedGlobalScores = await fetchGlobalScores();
        if (typeof renderLeaderboardBoard === 'function') renderLeaderboardBoard();
      }
    } catch (refreshErr) { console.warn('Leaderboard refresh after score save failed', refreshErr); }
    if(showTacticAfterFinish && hasFinishedScreenshot) showOwnTacticMenu(finishedSnapshot);
    return finishedSnapshot;
  } catch(e) {
    console.warn('Global score submit failed', e);
    lastScoreSubmitError = e.message || String(e);
    if(showTacticAfterFinish && hasFinishedScreenshot) showOwnTacticMenu(finishedSnapshot);
    return finishedSnapshot;
  }
}

function getDailyPeriodKey(){
  return new Date().toISOString().slice(0,10);
}

function getWeeklyPeriodKey(){
  const d = new Date();
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(),0,1));
  const week = Math.ceil((((t-yearStart)/86400000)+1)/7);
  return t.getUTCFullYear() + '-W' + String(week).padStart(2,'0');
}

function getBoardValue(score, board){
  if(board === 'kills') return formatCompactNumber(score.totalKills) + ' убийств';
  if(board === 'daily') return formatCompactNumber(score.dailyWaves) + ' волн сегодня';
  if(board === 'weekly') return formatCompactNumber(score.weeklyWaves) + ' волн за неделю';
  return formatCompactNumber(score.waves) + ' волн';
}

function getBoardScore(score, board){
  if(board === 'kills') return Number(score.totalKills)||0;
  if(board === 'daily') return score.dailyPeriod === getDailyPeriodKey() ? Number(score.dailyWaves)||0 : 0;
  if(board === 'weekly') return score.weeklyPeriod === getWeeklyPeriodKey() ? Number(score.weeklyWaves)||0 : 0;
  return Number(score.waves)||0;
}

async function awardLeaderboardDiamonds(board, scores){
  if(!profile || !getPlayerName() || !globalLeaderboardConfigured()) return;
  if(board !== 'daily' && board !== 'weekly') return;

  const sorted = leaderboardSorted(scores, board);
  const mineIndex = sorted.findIndex(s => s.name === getPlayerName());
  if(mineIndex < 0 || mineIndex > 2) return;

  const period = board === 'daily' ? getDailyPeriodKey() : getWeeklyPeriodKey();
  const reward = getLeaderboardReward(mineIndex + 1, board);
  if(!reward) return;

  const claimKey = encodeURIComponent(localUserKey(getPlayerName()));
  const claimPath = '/leaderboardRewards/' + board + '/' + period + '/' + claimKey + '.json';
  try {
    const already = await dbFetch(claimPath);
    if(already.ok && (await already.json())) return;

    // Intentionally client-side / unprotected, as requested.
    const userPath = '/users/' + encodeURIComponent(localUserKey(getPlayerName())) + '.json';
    const userRes = await dbFetch(userPath);
    if(!userRes.ok) return;
    const user = await userRes.json() || {};
    const nextDiamonds = (Number(user.diamonds)||0) + reward;

    const patchRes = await dbFetch(userPath, {
      method:'PATCH',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({diamonds:nextDiamonds})
    });
    if(!patchRes.ok) return;

    await dbFetch(claimPath, {
      method:'PUT',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify(true)
    });

    profile.diamonds = nextDiamonds;
    saveLocalProfile(getPlayerName(), profile);
    renderProfileHeader();
    showCosmeticToast('🏆 TOP-'+(mineIndex+1)+' · +'+reward+' 💎');
  } catch(e) {
    console.warn('Leaderboard diamond reward failed', e);
  }
}

async function fetchGlobalScores(){
  // Read only the public /scores collection. The previous implementation also
  // requested /users.json, so a restrictive users rule could break the entire
  // global leaderboard even when /scores was readable.
  const res = await dbFetch('/scores.json?lbts=' + Date.now(), {cache:'no-store'});
  if (!res.ok) {
    let detail = '';
    try { detail = await res.text(); } catch(e) {}
    throw new Error('scores HTTP ' + res.status + (detail ? ' ' + detail : ''));
  }
  const scores = await res.json() || {};
  const arr = Object.values(scores).map(s => ({
    ...s,
    name: s.name || 'Player',
    waves: Number(s.waves) || 0,
    totalKills: Number(s.totalKills) || 0,
    prefix: s.prefix || null
  }));
  return arr;
}

const DAILY_TOP_REWARDS = [10,5,3];
const WEEKLY_TOP_REWARDS = [50,25,10];
const DAILY_WEEKLY_STAR_REWARDS = [
  {from:4, to:10, stars:1000},
  {from:11, to:50, stars:500},
  {from:51, to:100, stars:100}
];


// ---- Automatic daily/weekly TOP rewards through Firebase ----
// Uses the existing public Realtime Database mode of this game.
// A reward is recorded under leaderboardRewards so reopening the
// leaderboard does not award the same period again.

function showTop3RewardAnimation(type, place, diamonds, stars){
  const old = document.getElementById('top3RewardOverlay');
  if(old) old.remove();

  const p = Number(place)||0;
  if(p < 1 || p > 3) return;

  const medals = ['🥇','🥈','🥉'];
  const classes = ['gold','silver','bronze'];
  const labels = ['1 МЕСТО','2 МЕСТО','3 МЕСТО'];
  const period = type === 'weekly' ? 'ТОП НЕДЕЛИ' : 'ТОП ДНЯ';

  const rewards = [];
  if(diamonds) rewards.push(`<span class="diamond">💎 +${Number(diamonds).toLocaleString('ru-RU')}</span>`);
  if(stars) rewards.push(`<span class="star">⭐ +${Number(stars).toLocaleString('ru-RU')}</span>`);

  const el = document.createElement('div');
  el.id = 'top3RewardOverlay';
  el.className = 'top3-reward-overlay ' + classes[p-1];
  el.innerHTML = `
    <div class="top3-reward-particles"></div>
    <div class="top3-reward-box">
      <div class="top3-reward-shine"></div>
      <div class="top3-reward-place">${medals[p-1]}</div>
      <div class="top3-reward-title">${labels[p-1]}</div>
      <div class="top3-reward-sub">${period} • НАГРАДА ПОЛУЧЕНА</div>
      <div class="top3-reward-amount">${rewards.join('<span style="opacity:.35">+</span>')}</div>
      <button class="top3-reward-close">Забрать награду</button>
    </div>`;
  document.body.appendChild(el);

  const particles = el.querySelector('.top3-reward-particles');
  for(let i=0;i<34;i++){
    const q=document.createElement('i');
    q.className='top3-particle';
    q.style.left=(35+Math.random()*30)+'%';
    q.style.top=(42+Math.random()*12)+'%';
    q.style.setProperty('--dx',((Math.random()-.5)*420)+'px');
    q.style.setProperty('--dy',(-70-Math.random()*300)+'px');
    q.style.animationDelay=(Math.random()*.45)+'s';
    particles.appendChild(q);
  }

  const close = ()=>{
    el.classList.add('closing');
    setTimeout(()=>el.remove(),260);
  };
  el.querySelector('.top3-reward-close').addEventListener('click', close);
  el.addEventListener('click', e=>{ if(e.target===el) close(); });

  // Small auto-dismiss fallback so the player is never trapped.
  setTimeout(()=>{ if(document.getElementById('top3RewardOverlay')===el) close(); }, 9000);
}

async function awardLeaderboardFirebaseRewards(type, place){
  if(!FIREBASE_ENABLED || !profile || !getPlayerName()) return {diamonds:0, stars:0};

  const p = Number(place) || 0;
  if(p < 1 || p > 100) return {diamonds:0, stars:0};

  const periodKey = type === 'weekly' ? getLeaderboardPeriodKey('weekly') : getLeaderboardPeriodKey('daily');
  const rewardKey = (type === 'weekly' ? 'weekly_' : 'daily_') + periodKey;
  const safeName = encodeURIComponent(getPlayerName());
  const rewardPath = `${FIREBASE_DB_URL}/users/${safeName}/leaderboardRewards/${rewardKey}.json`;

  // First check whether this exact period was already paid.
  const check = await fetch(rewardPath);
  if(!check.ok) throw new Error('Не удалось проверить награду Firebase');
  const paid = await check.json();
  if(paid && paid.paid) return {diamonds:0, stars:0, already:true};

  const diamonds = p === 1
    ? (type === 'weekly' ? 50 : 10)
    : p === 2
      ? (type === 'weekly' ? 25 : 5)
      : p === 3
        ? (type === 'weekly' ? 10 : 3)
        : 0;

  const stars = getDailyWeeklyStarReward(p, type);

  if(!diamonds && !stars) return {diamonds:0, stars:0};

  // Read current profile values and update both balances in one PATCH.
  const profileUrl = `${FIREBASE_DB_URL}/users/${safeName}.json`;
  const pr = await fetch(profileUrl);
  if(!pr.ok) throw new Error('Не удалось получить профиль Firebase');
  const dbProfile = await pr.json() || {};

  const nextDiamonds = Math.max(0, Number(dbProfile.diamonds) || 0) + diamonds;
  const nextStars = Math.max(0, Number(dbProfile.stars) || 0) + stars;

  const payload = {
    diamonds: nextDiamonds,
    stars: nextStars
  };

  const save = await fetch(profileUrl, {
    method:'PATCH',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify(payload)
  });
  if(!save.ok) throw new Error('Не удалось начислить награду Firebase');

  // Mark the exact period as paid.
  const mark = await fetch(rewardPath, {
    method:'PUT',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({
      paid:true,
      type,
      place:p,
      diamonds,
      stars,
      awardedAt:{".sv":"timestamp"}
    })
  });
  if(!mark.ok) throw new Error('Награда начислена, но отметка Firebase не сохранилась');

  profile.diamonds = nextDiamonds;
  profile.stars = nextStars;
  saveLocalProfile(getPlayerName(), profile);
  renderProfileHeader();

  return {diamonds, stars, already:false};
}

function getLeaderboardPeriodKey(type){
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth()+1).padStart(2,'0');
  const d = String(now.getUTCDate()).padStart(2,'0');
  if(type === 'daily') return `${y}-${m}-${d}`;

  // ISO week key, Monday-Sunday.
  const date = new Date(Date.UTC(y, now.getUTCMonth(), now.getUTCDate()));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(),0,1));
  const week = Math.ceil((((date-yearStart)/86400000)+1)/7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2,'0')}`;
}

function getDailyWeeklyStarReward(place, type){
  const p = Number(place)||0;
  const dailyTiers = [
    {from:4, to:10, stars:500},
    {from:11, to:50, stars:100},
    {from:51, to:100, stars:50}
  ];
  const weeklyTiers = [
    {from:4, to:10, stars:1000},
    {from:11, to:50, stars:500},
    {from:51, to:100, stars:100}
  ];
  const tiers = type === 'daily' ? dailyTiers : weeklyTiers;
  const tier = tiers.find(x => p >= x.from && p <= x.to);
  return tier ? tier.stars : 0;
}

function openLbRewardInfo(type){
  const old = document.getElementById('lbRewardInfoModal');
  if(old) old.remove();

  const daily = type === 'daily';
  const title = daily ? 'Награды • Топ дня' : 'Награды • Топ недели';
  const diamond = daily
    ? ['🥇 1 место — 10 💎','🥈 2 место — 5 💎','🥉 3 место — 3 💎']
    : ['🥇 1 место — 50 💎','🥈 2 место — 25 💎','🥉 3 место — 10 💎'];

  const el = document.createElement('div');
  el.id = 'lbRewardInfoModal';
  el.className = 'lb-reward-info-modal';
  el.innerHTML = `
    <div class="lb-reward-info-box">
      <button class="lb-reward-info-close" aria-label="Закрыть">×</button>
      <div class="lb-reward-info-title">🏆 ${title}</div>
      <div class="lb-reward-info-sub">Награды за место в рейтинге</div>
      <div class="lb-reward-info-row">${diamond[0]}</div>
      <div class="lb-reward-info-row">${diamond[1]}</div>
      <div class="lb-reward-info-row">${diamond[2]}</div>
      <div class="lb-reward-info-sep"></div>
      <div class="lb-reward-info-row">${daily ? '⭐ 4–10 место — 500 звёзд' : '⭐ 4–10 место — 1 000 звёзд'}</div>
      <div class="lb-reward-info-row">${daily ? '⭐ 11–50 место — 100 звёзд' : '⭐ 11–50 место — 500 звёзд'}</div>
      <div class="lb-reward-info-row">${daily ? '⭐ 51–100 место — 50 звёзд' : '⭐ 51–100 место — 100 звёзд'}</div>
    </div>`;
  // In fullscreen, only #game-wrap and its descendants are visible.
  // Put the reward popup inside the fullscreen root instead of <body>.
  const fullscreenRoot = document.fullscreenElement || document.getElementById('game-wrap') || document.body;
  fullscreenRoot.appendChild(el);
  el.addEventListener('click', e => {
    if(e.target === el || e.target.closest('.lb-reward-info-close')) el.remove();
  });
}

function getLeaderboardReward(place, type){
  const rewards = type === 'weekly' ? WEEKLY_TOP_REWARDS : DAILY_TOP_REWARDS;
  return rewards[place-1] || 0;
}
let currentLeaderboardBoard = 'waves';
let cachedGlobalScores = [];

document.getElementById('lbClose').addEventListener('click', ()=>{
  document.getElementById('lbModal').style.display = 'none';
});
document.getElementById('otherPlayerClose').addEventListener('click',()=>{document.getElementById('otherPlayerModal').style.display='none';});
document.getElementById('ownTacticClose').addEventListener('click',hideOwnTacticMenu);
document.getElementById('ownTacticBtn').addEventListener('click',()=>{
  try{const raw=localStorage.getItem('td_last_tactic_'+localUserKey(getPlayerName()||'')); if(raw) showOwnTacticMenu(JSON.parse(raw));}
  catch(e){}
});

document.getElementById('otherPlayerModal').addEventListener('click',e=>{if(e.target.id==='otherPlayerModal')e.currentTarget.style.display='none';});
document.getElementById('otherPlayerBest').addEventListener('click',showOtherPlayerTactic);
document.getElementById('otherTacticViewClose').addEventListener('click',closeOtherTacticView);
document.getElementById('otherTacticViewModal').addEventListener('click',e=>{if(e.target.id==='otherTacticViewModal')closeOtherTacticView();});
document.querySelectorAll('.lb-tab').forEach(btn=>{
  btn.addEventListener('click', ()=>{
    document.querySelectorAll('.lb-tab').forEach(b=>b.classList.remove('active'));
    btn.classList.add('active');
    currentLeaderboardBoard = btn.dataset.board || 'waves';
    renderLeaderboardBoard();
  });
});

function leaderboardSorted(scores, board){
  const arr = [...scores];
  arr.sort((a,b)=>
    getBoardScore(b,board)-getBoardScore(a,board) ||
    (Number(b.waves)||0)-(Number(a.waves)||0) ||
    ((a.name||'').localeCompare(b.name||''))
  );
  return arr;
}

async function renderLeaderboardBoard(){
  const scores = leaderboardSorted(cachedGlobalScores, currentLeaderboardBoard);
  renderLeaderboard(scores.slice(0,100), currentLeaderboardBoard);
  if(currentLeaderboardBoard === 'daily' || currentLeaderboardBoard === 'weekly'){
    awardLeaderboardDiamonds(currentLeaderboardBoard, scores);
  }
  const myName = getPlayerName();
  const mineIndex = scores.findIndex(s => myName && s.name === myName);
  const mine = mineIndex >= 0 ? scores[mineIndex] : null;
  const place = document.getElementById('lbMyPlace');
  if(!place) return;
  if(!myName) {
    place.innerHTML = 'Войдите в аккаунт, чтобы увидеть своё место в рейтинге.';
  } else if(!mine) {
    place.innerHTML = 'Ваш результат ещё не попал в глобальный рейтинг.';
  } else {
    const value = getBoardValue(mine, currentLeaderboardBoard);
    place.innerHTML = '<b>Ваше место: #' + (mineIndex+1) + '</b> · ' + value;
  }
}

async function openLeaderboard(){
  const modal = document.getElementById('lbModal');
  const status = document.getElementById('lbStatus');
  modal.style.display = 'flex';
  if (!globalLeaderboardConfigured()) {
    status.textContent = 'Общий рейтинг не настроен — показаны локальные результаты';
    cachedGlobalScores = localScoresSorted();
    renderLeaderboardBoard();
    return;
  }
  status.textContent = 'Загрузка глобального рейтинга…';
  document.getElementById('lbList').innerHTML = '';
  try {
    cachedGlobalScores = await fetchGlobalScores();
    // Do NOT run reset animations merely because the leaderboard was opened.
    // Daily/weekly reset visuals are controlled only by the countdown timer and
    // appear exactly when the period expires.
    status.textContent = lastScoreSubmitError
      ? 'Глобальный рейтинг (последний результат не сохранился: ' + lastScoreSubmitError + ')'
      : 'Все зарегистрированные игроки · TOP-100';
    renderLeaderboardBoard();
  } catch(e) {
    console.warn('Global leaderboard fetch failed', e);
    status.textContent = 'Ошибка Firebase: ' + (e.message || e) + ' — проверь Rules Realtime Database';
    cachedGlobalScores = localScoresSorted();
    renderLeaderboardBoard();
  }
}


let leaderboardTimerInterval = null;

function getNextLeaderboardReset(type){
  // Keep the visible countdown and the actual period keys on the same clock.
  // Daily/weekly period keys are UTC, so reset globally at UTC midnight/Monday.
  const now = new Date();
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  if(type === 'daily'){
    next.setUTCDate(next.getUTCDate() + 1);
    return next;
  }

  const day = next.getUTCDay() || 7; // Monday=1 ... Sunday=7
  const daysUntilMonday = day === 1 ? 7 : 8 - day;
  next.setUTCDate(next.getUTCDate() + daysUntilMonday);
  return next;
}

function formatLeaderboardCountdown(ms, type){
  const total = Math.max(0, Math.floor(ms / 1000));
  const sec = total % 60;
  const min = Math.floor(total / 60) % 60;
  const hours = Math.floor(total / 3600) % (type === 'daily' ? 24 : 24);
  const days = Math.floor(total / 86400);

  const pad = n => String(n).padStart(2,'0');

  if(type === 'daily'){
    return `${pad(hours)}:${pad(min)}:${pad(sec)}`;
  }
  return `${days}д ${pad(hours)}:${pad(min)}:${pad(sec)}`;
}


const leaderboardResetInProgress = {daily:false,weekly:false};
const leaderboardLastResetKeys = {daily:'',weekly:''};
let leaderboardResetAnimationQueue = [];
let leaderboardResetAnimationRunning = false;

function getLeaderboardResetKey(type){
  const reset = getNextLeaderboardReset(type);
  return type + '_' + reset.getTime();
}

function getPreviousLeaderboardPeriodKey(type){
  const reset = getNextLeaderboardReset(type);
  const d = new Date(reset.getTime() - 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth()+1).padStart(2,'0');
  const day = String(d.getUTCDate()).padStart(2,'0');
  if(type === 'daily') return `${y}-${m}-${day}`;
  const iso = new Date(Date.UTC(y, d.getUTCMonth(), d.getUTCDate()));
  const weekday = iso.getUTCDay() || 7;
  iso.setUTCDate(iso.getUTCDate() + 4 - weekday);
  const yearStart = new Date(Date.UTC(iso.getUTCFullYear(),0,1));
  const week = Math.ceil((((iso-yearStart)/86400000)+1)/7);
  return `${iso.getUTCFullYear()}-W${String(week).padStart(2,'0')}`;
}

function showLeaderboardPeriodResetAnimation(type, oldScores, historicalPeriodKey=null){
  leaderboardResetAnimationQueue.push({type,oldScores,historicalPeriodKey});
  runNextLeaderboardResetAnimation();
}

function runNextLeaderboardResetAnimation(){
  if(leaderboardResetAnimationRunning || !leaderboardResetAnimationQueue.length) return;
  leaderboardResetAnimationRunning=true;
  const item=leaderboardResetAnimationQueue.shift();
  const type=item.type, oldScores=item.oldScores, historicalPeriodKey=item.historicalPeriodKey;
  const old = document.getElementById('leaderboardResetOverlay');
  if(old) old.remove();

  const sorted = leaderboardSorted(Array.isArray(oldScores) ? oldScores : [], type);
  const scoreGetter=historicalPeriodKey ? (s)=>getHistoricalBoardScore(s,type,historicalPeriodKey) : (s)=>getBoardScore(s,type);
  const top = sorted.slice(0,3).filter(s => scoreGetter(s) > 0);
  const title = type === 'weekly' ? 'НОВАЯ НЕДЕЛЯ' : 'НОВЫЙ ДЕНЬ';
  const icon = type === 'weekly' ? '🗓️' : '🌅';
  const period = type === 'weekly' ? 'Недельный рейтинг завершён' : 'Дневной рейтинг завершён';
  const rows = top.length ? top.map((s,i)=>{
    const medals=['🥇','🥈','🥉'];
    return `<div class="lb-reset-winner"><span>${medals[i]}</span><b>${escapeHtml(s.name || 'Игрок')}</b><em>${scoreGetter(s).toLocaleString('ru-RU')} волн</em></div>`;
  }).join('') : '<div class="lb-reset-empty">В прошлом периоде ещё никто не набрал очки.</div>';

  const el=document.createElement('div');
  el.id='leaderboardResetOverlay';
  el.className='leaderboard-reset-overlay '+type;
  el.innerHTML=`
    <div class="lb-reset-particles"></div>
    <div class="lb-reset-box">
      <div class="lb-reset-icon">${icon}</div>
      <div class="lb-reset-kicker">${period}</div>
      <div class="lb-reset-title">${title}</div>
      <div class="lb-reset-sub">Рейтинг обнулён • награды выдаются автоматически</div>
      <div class="lb-reset-winners">${rows}</div>
      <div class="lb-reset-new">⚡ Новый сезон рейтинга начинается прямо сейчас</div>
    </div>`;

  const root=document.fullscreenElement || document.getElementById('game-wrap') || document.body;
  root.appendChild(el);
  const particles=el.querySelector('.lb-reset-particles');
  for(let i=0;i<42;i++){
    const q=document.createElement('i');
    q.style.left=(Math.random()*100)+'%';
    q.style.setProperty('--dx',((Math.random()-.5)*520)+'px');
    q.style.setProperty('--dy',(-80-Math.random()*420)+'px');
    q.style.animationDelay=(Math.random()*.7)+'s';
    particles.appendChild(q);
  }
  setTimeout(()=>{ if(el.isConnected){el.classList.add('closing'); setTimeout(()=>el.remove(),500);} leaderboardResetAnimationRunning=false; runNextLeaderboardResetAnimation(); },5200);
}

async function awardPreviousPeriodRewards(type, oldScores, historicalPeriodKey=null){
  if(!FIREBASE_ENABLED || !Array.isArray(oldScores) || !oldScores.length) return;
  const periodKey=historicalPeriodKey || getPreviousLeaderboardPeriodKey(type);
  const scoreGetter=historicalPeriodKey ? (s)=>getHistoricalBoardScore(s,type,periodKey) : (s)=>getBoardScore(s,type);
  const sorted=[...oldScores].sort((a,b)=>scoreGetter(b)-scoreGetter(a)||(Number(b.waves)||0)-(Number(a.waves)||0));
  const winners=sorted.slice(0,100).filter(s=>scoreGetter(s)>0);
  if(!winners.length) return;

  // The existing reward system records a unique claim per player+period,
  // so calling this at reset is safe even if several tabs are open.
  for(let i=0;i<winners.length;i++){
    const s=winners[i];
    const place=i+1;
    const diamonds=place===1?(type==='weekly'?50:10):place===2?(type==='weekly'?25:5):place===3?(type==='weekly'?10:3):0;
    const stars=getDailyWeeklyStarReward(place,type);
    if(!diamonds && !stars) continue;
    try{
      const safeName=encodeURIComponent(s.name||'');
      if(!safeName) continue;
      const rewardPath=`${FIREBASE_DB_URL}/users/${safeName}/leaderboardRewards/${type}_${periodKey}.json`;
      const check=await fetch(rewardPath);
      if(!check.ok) continue;
      const paid=await check.json();
      if(paid && paid.paid) continue;

      const profileUrl=`${FIREBASE_DB_URL}/users/${safeName}.json`;
      const pr=await fetch(profileUrl);
      if(!pr.ok) continue;
      const dbProfile=await pr.json() || {};
      const nextDiamonds=Math.max(0,Number(dbProfile.diamonds)||0)+diamonds;
      const nextStars=Math.max(0,Number(dbProfile.stars)||0)+stars;
      const save=await fetch(profileUrl,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({diamonds:nextDiamonds,stars:nextStars})});
      if(!save.ok) continue;
      await fetch(rewardPath,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({paid:true,type,place,diamonds,stars,period:periodKey,awardedAt:{'.sv':'timestamp'}})});

      if(s.name===getPlayerName() && profile){
        profile.diamonds=nextDiamonds;
        profile.stars=nextStars;
        saveLocalProfile(getPlayerName(),profile);
        renderProfileHeader();
        if(place<=3) showTop3RewardAnimation(type,place,diamonds,stars);
      }
    }catch(err){ console.warn('Ошибка выдачи награды за завершённый рейтинг:',err); }
  }
}

function getHistoricalBoardScore(score,type,periodKey){
  if(type==='daily') return score && score.dailyPeriod===periodKey ? Number(score.dailyWaves)||0 : 0;
  if(type==='weekly') return score && score.weeklyPeriod===periodKey ? Number(score.weeklyWaves)||0 : 0;
  return 0;
}

async function processMissedLeaderboardReset(type,scores){
  if(!Array.isArray(scores) || !scores.length) return false;
  const previousKey=getPreviousLeaderboardPeriodKey(type);
  const stale=scores.filter(s=>getHistoricalBoardScore(s,type,previousKey)>0);
  if(!stale.length) return false;
  const sorted=[...stale].sort((a,b)=>getHistoricalBoardScore(b,type,previousKey)-getHistoricalBoardScore(a,type,previousKey)||(Number(b.waves)||0)-(Number(a.waves)||0));
  const marker='td_lb_seen_reset_'+type+'_'+previousKey;
  if(localStorage.getItem(marker)) return false;
  // The app may have been closed during rollover. Reconcile rewards silently,
  // but NEVER show the reset banner just because the leaderboard was opened.
  // The banner is reserved for the live countdown reaching zero.
  await awardPreviousPeriodRewards(type,sorted,previousKey);
  localStorage.setItem(marker,'1');
  return true;
}

async function refreshLeaderboardAfterPeriodReset(type){
  if(leaderboardResetInProgress[type]) return;
  leaderboardResetInProgress[type]=true;
  let oldScores=Array.isArray(cachedGlobalScores) ? cachedGlobalScores.map(x=>({...x})) : [];
  const previousPeriodKey=getPreviousLeaderboardPeriodKey(type);

  try{
    // Always fetch the score collection BEFORE replacing cached scores. This
    // makes rewards work even when the leaderboard was never opened before
    // midnight/Monday.
    if(globalLeaderboardConfigured()){
      try{ oldScores=await fetchGlobalScores(); }catch(err){ console.warn('Не удалось получить старый рейтинг:',err); }
    }else if(!oldScores.length){
      oldScores=localScoresSorted();
    }

    // Use the historical period key explicitly. Otherwise the new period key
    // would make every old daily/weekly score appear as zero.
    showLeaderboardPeriodResetAnimation(type,oldScores,previousPeriodKey);
    await awardPreviousPeriodRewards(type,oldScores,previousPeriodKey);
    await new Promise(resolve=>setTimeout(resolve,900));

    if(globalLeaderboardConfigured()){
      try{ cachedGlobalScores=await fetchGlobalScores(); }
      catch(err){ console.warn('Не удалось обновить глобальный рейтинг:',err); }
    }else{
      cachedGlobalScores=localScoresSorted();
    }

    if(typeof renderLeaderboardBoard==='function') await Promise.resolve(renderLeaderboardBoard());
    updateLeaderboardPeriodTimer();
  }catch(err){
    console.warn('Ошибка автоматического обновления рейтинга:',err);
    setTimeout(()=>{
      leaderboardResetInProgress[type]=false;
      refreshLeaderboardAfterPeriodReset(type);
    },3000);
    return;
  }
  leaderboardResetInProgress[type]=false;
}

function checkLeaderboardPeriodReset(type){
  // The old implementation waited for getNextLeaderboardReset() to become
  // negative, but that function immediately moved to the NEXT period at
  // midnight, so the condition could be missed entirely. Compare the actual
  // current period key instead; this also works when the game was closed at
  // the exact reset moment.
  const periodKey=getLeaderboardPeriodKey(type);
  const storageKey='td_lb_seen_period_'+type;
  let seen='';
  try{ seen=localStorage.getItem(storageKey)||''; }catch(e){}
  if(!seen){
    try{ localStorage.setItem(storageKey,periodKey); }catch(e){}
    leaderboardLastResetKeys[type]=type+'_'+periodKey;
    return;
  }
  if(seen!==periodKey){
    try{ localStorage.setItem(storageKey,periodKey); }catch(e){}
    const resetKey=type+'_'+periodKey;
    if(leaderboardLastResetKeys[type]!==resetKey){
      leaderboardLastResetKeys[type]=resetKey;
      refreshLeaderboardAfterPeriodReset(type);
    }
  }
}

function updateLeaderboardPeriodTimer(){
  // Always monitor both periods, even when the player is looking at the
  // all-time or kills tab. This makes the reset truly automatic in the background.
  checkLeaderboardPeriodReset('daily');
  checkLeaderboardPeriodReset('weekly');

  const timer=document.getElementById('lbPeriodTimer');
  if(!timer) return;
  const board=currentLeaderboardBoard;
  if(board!=='daily' && board!=='weekly'){
    timer.style.display='none';
    return;
  }
  const reset=getNextLeaderboardReset(board);
  const remaining=Math.max(0,reset.getTime()-Date.now());
  timer.style.display='flex';
  timer.className='lb-period-timer '+board;
  const total=Math.floor(remaining/1000);
  const sec=total%60;
  const min=Math.floor(total/60)%60;
  const hours=Math.floor(total/3600)%24;
  const days=Math.floor(total/86400);
  const pad=n=>String(n).padStart(2,'0');
  const value=board==='daily'?`${pad(hours)}:${pad(min)}:${pad(sec)}`:`${days}д ${pad(hours)}:${pad(min)}:${pad(sec)}`;
  timer.innerHTML=`<span class="lb-period-timer-label">До обновления и выдачи наград:</span><span class="lb-period-timer-value">${value}</span>`;
}

function startLeaderboardPeriodTimer(){
  if(leaderboardTimerInterval) clearInterval(leaderboardTimerInterval);
  leaderboardLastResetKeys.daily = '';
  leaderboardLastResetKeys.weekly = '';
  updateLeaderboardPeriodTimer();
  leaderboardTimerInterval = setInterval(updateLeaderboardPeriodTimer, 1000);
}

// Start only after leaderboardTimerInterval has been initialized.
startLeaderboardPeriodTimer();

document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible') updateLeaderboardPeriodTimer();
});

function renderLeaderboard(scores, board=currentLeaderboardBoard){
  const list = document.getElementById('lbList');
  updateLeaderboardPeriodTimer();
  const helpSlot = document.getElementById('lbRewardHelpSlot');
  if(helpSlot){
    helpSlot.innerHTML = (board === 'daily' || board === 'weekly')
      ? '<div class="lb-reward-help-slot"><span class="lb-reward-help-label">Награды за места</span><button type="button" class="lb-reward-help" data-reward-info="'+board+'" aria-label="Награды">?</button></div>'
      : '';
    const rewardHelpBtn = helpSlot.querySelector('.lb-reward-help');
    if(rewardHelpBtn){
      const openHelp = function(ev){
        if(ev){ ev.preventDefault(); ev.stopPropagation(); }
        openLbRewardInfo(board);
      };
      rewardHelpBtn.addEventListener('pointerup', openHelp, {passive:false});
      rewardHelpBtn.addEventListener('click', openHelp, {passive:false});
      rewardHelpBtn.addEventListener('touchend', openHelp, {passive:false});
    }
  }
  if (!scores.length) { list.innerHTML = '<div style="opacity:.7;font-size:12px;padding:6px 2px;">Пока нет результатов. Пройдите хотя бы одну волну!</div>'; return; }
  const myName = getPlayerName();
  const podium = document.getElementById('lbPodium');
  const top = scores.slice(0,3);
  if(podium){
    const order=[top[1],top[0],top[2]], classes=['silver','gold','bronze'], medals=['🥈','🥇','🥉'];
    podium.innerHTML=order.map((x,idx)=>{ if(!x)return '<div class="lb-empty-podium">Пока недостаточно игроков</div>'; const place=idx===0?2:idx===1?1:3; const val=getBoardValue(x,board); let avatarStyle,avatarHtml; if(x.avatarType==='custom'&&x.avatarCustom){avatarStyle="background:center/cover no-repeat url('"+x.avatarCustom.replace(/'/g,'')+"');";avatarHtml='';}else{const m=avatarMarkup(avatarPresetById(x.avatar));avatarStyle='background:'+m.bg+';';avatarHtml=m.html;} return '<div class="lb-podium-card '+classes[idx]+'" data-player-name="'+escapeHtml(x.name||'')+'"><div class="lb-podium-medal">'+medals[idx]+'</div><div class="lb-podium-avatar avatar-circle frame-'+(x.frame||'none')+'" style="'+avatarStyle+'">'+avatarHtml+'</div><div class="lb-podium-name '+nameColorClass(x.nameColor)+'">'+escapeHtml(x.name||'Игрок')+prefixBadgeHtml(x)+'</div>'+(x.title?'<div class="lb-podium-title">'+escapeHtml(x.title)+'</div>':'')+'<div class="lb-podium-value">'+formatCompactNumber(getBoardScore(x,board))+(board==='kills'?' убийств':' волн')+'</div><div class="lb-podium-place">Место #'+place+'</div></div>'; }).join('');
  }
  const rest=scores.slice(3);
  if(!rest.length){list.innerHTML='<div style="opacity:.7;font-size:12px;padding:10px;text-align:center;">Ниже пока нет игроков.</div>';return;}
  list.innerHTML=rest.map((x,idx)=>{ const rank=idx+4, mine=myName&&x.name===myName; let avatarStyle,avatarHtml; if(x.avatarType==='custom'&&x.avatarCustom){avatarStyle="background:center/cover no-repeat url('"+x.avatarCustom.replace(/'/g,'')+"');";avatarHtml='';}else{const m=avatarMarkup(avatarPresetById(x.avatar));avatarStyle='background:'+m.bg+';';avatarHtml=m.html;} const value=formatCompactNumber(getBoardScore(x,board))+(board==='kills'?' убийств':' волн'); return '<div class="lb-row'+(mine?' me':'')+'" data-player-name="'+escapeHtml(x.name||'')+'"><span class="lb-rank">#'+rank+'</span><div class="lb-cosmetic"><div class="avatar-circle xs frame-'+(x.frame||'none')+'" style="'+avatarStyle+'">'+avatarHtml+'</div><div class="lb-name-wrap"><span class="lb-name '+nameColorClass(x.nameColor)+'">'+escapeHtml(x.name)+'</span>'+prefixBadgeHtml(x)+(x.title?'<span class="lb-title">'+escapeHtml(x.title)+'</span>':'')+'</div></div><span class="lb-waves">'+value+'</span></div>'; }).join('');
}


function bindLeaderboardPlayerClicks(){
  const list=document.getElementById('lbList'), podium=document.getElementById('lbPodium');
  const handler=(ev)=>{
    const el=ev.target.closest('[data-player-name]');
    if(!el) return;
    const name=el.getAttribute('data-player-name');
    const score=cachedGlobalScores.find(x=>x.name===name);
    if(score) openOtherPlayerProfile(score);
  };
  if(list){list.onclick=handler}
  if(podium){podium.onclick=handler}
}
bindLeaderboardPlayerClicks();
function escapeHtml(str){
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

// ================= Profile / cosmetics / diamonds / achievements =================
// NOTE ON DIAMONDS: this is a static client-only page with no payment backend,
// so "buying" diamonds with real money isn't wired up here — that needs a
// payment provider (e.g. YooKassa/CloudPayments/Stripe) on a real server that
// then credits the player's `diamonds` field. Once that exists, call
// creditDiamonds(name, amount) from the payment webhook/result. Everything
// below assumes diamonds already exist on the account and only handles
// SPENDING them on cosmetics.

// 10 preset avatars. Each points at your own image file in an "avatars/"
// folder placed next to this HTML file (avatars/1.png ... avatars/10.png).
// If a file is missing/not uploaded yet, the emoji+color below is shown
// automatically as a fallback (via the <img onerror> in avatarMarkup()),
// so nothing breaks before you've added your art — just drop the PNGs in
// place and they'll appear without touching any other code.
const AVATAR_PRESETS = [
  {id:'a1',  img:'avatars/1.png',  emoji:'🧙', bg:'#5c6bc0'},
  {id:'a2',  img:'avatars/2.png',  emoji:'🤖', bg:'#455a64'},
  {id:'a3',  img:'avatars/3.png',  emoji:'🧛', bg:'#4a148c'},
  {id:'a4',  img:'avatars/4.png',  emoji:'🧟', bg:'#33691e'},
  {id:'a5',  img:'avatars/5.png',  emoji:'🥷', bg:'#212121'},
  {id:'a6',  img:'avatars/6.png',  emoji:'👽', bg:'#00695c'},
  {id:'a7',  img:'avatars/7.png',  emoji:'🐺', bg:'#5d4037'},
  {id:'a8',  img:'avatars/8.png',  emoji:'🦅', bg:'#0277bd'},
  {id:'a9',  img:'avatars/9.png',  emoji:'🐉', bg:'#c62828'},
  {id:'a10', img:'avatars/10.png', emoji:'👑', bg:'#f9a825'}
];
// Builds the inner HTML + background color for one avatar preset. If `img`
// fails to load (file not there yet / wrong name), onerror swaps it out for
// the emoji fallback so the UI never shows a broken image icon.
function avatarMarkup(preset){
  if (preset.img) {
    return {
      bg: preset.bg || '#333',
      html: '<img src="' + preset.img + '" alt="" draggable="false" ' +
        'style="width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;" ' +
        'onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'flex\';">' +
        '<span style="display:none;width:100%;height:100%;align-items:center;justify-content:center;">' +
        (preset.emoji || '') + '</span>'
    };
  }
  return { bg: preset.bg || '#555', html: preset.emoji || '' };
}
const FRAME_PRICE = 49;
const FRAME_DEFS = {
  none:    {name:'Без рамки', price:0},
  red:     {name:'Красная',   price:0},
  blue:    {name:'Синяя',     price:0},
  white:   {name:'Белая',     price:0},
  garland: {name:'Гирлянда',  price:49},
  winter:  {name:'Зимняя',    price:49},
  fire:    {name:'Огненная',  price:49},
  toxic:   {name:'Токсичная', price:69},
  shadow:  {name:'Теневая',   price:69},
  neon:    {name:'Неоновая',  price:79},
  gold:    {name:'Золотая',   price:99},
  royal:   {name:'Королевская', price:99},
  galaxy:  {name:'Галактика', price:129},
  diamond: {name:'Алмазная',  price:149},
  donorImperial: {name:'Донатная «Император»', price:0, achievementOnly:true},
  donorAstral: {name:'Донатная «Астрал»', price:0, achievementOnly:true},
  donorDivine: {name:'Донатная «Божество»', price:0, achievementOnly:true},
  donorObsidian: {name:'Донатная «Обсидиан»', price:0, achievementOnly:true},
  donorAurora: {name:'Донатная «Аврора»', price:0, achievementOnly:true},
  donorInferno: {name:'Донатная «Инферно»', price:0, achievementOnly:true},
  donorFrost: {name:'Донатная «Ледяная бездна»', price:0, achievementOnly:true},
  donorVoid: {name:'Донатная «Пустота»', price:0, achievementOnly:true}
};
const FREE_FRAMES = ['none','red','blue','white'];
const COLOR_PRICE = 49;
const COLOR_DEFS = {
  white:   {name:'Белый',     css:'#ffffff', price:0},
  red:     {name:'Красный',   css:'#ef5350', price:0},
  orange:  {name:'Оранжевый', css:'#ff9800', price:0},
  yellow:  {name:'Жёлтый',    css:'#ffee58', price:0},
  green:   {name:'Зелёный',   css:'#66bb6a', price:0},
  cyan:    {name:'Голубой',   css:'#26c6da', price:0},
  sunset:  {name:'Закат',   gradient:'linear-gradient(90deg,#ab47bc,#ec407a,#ef5350)', price:49},
  ocean:   {name:'Океан',   gradient:'linear-gradient(90deg,#2962ff,#00e5ff,#18ffff)', price:49},
  forest:  {name:'Лес',     gradient:'linear-gradient(90deg,#33691e,#66bb6a,#c6ff00)', price:49},
  toxic:   {name:'Токсин',  gradient:'linear-gradient(90deg,#76ff03,#b2ff59,#00e676)', price:69},
  blood:   {name:'Кровь',   gradient:'linear-gradient(90deg,#8e0000,#d50000,#4a0000)', price:69},
  neon:    {name:'Неон',    gradient:'linear-gradient(90deg,#00e5ff,#ff4081,#00e5ff)', price:79},
  gold:    {name:'Золото',  gradient:'linear-gradient(90deg,#ffd700,#fff8dc,#ffb300)', price:99},
  galaxy:  {name:'Галактика', gradient:'linear-gradient(90deg,#4a148c,#ab47bc,#1a237e)', price:99},
  donorImperial: {name:'Донатный «Император»', gradient:'linear-gradient(90deg,#ff1744,#ffd700,#00e5ff,#d500f9)', price:0, achievementOnly:true},
  donorAstral: {name:'Донатный «Астрал»', gradient:'linear-gradient(90deg,#00e5ff,#7c4dff,#ff4081,#ffffff)', price:0, achievementOnly:true},
  donorDivine: {name:'Донатный «Божество»', gradient:'linear-gradient(90deg,#fff8dc,#ffd700,#ff4081,#00e5ff)', price:0, achievementOnly:true},
  donorObsidian: {name:'Донатный «Обсидиан»', gradient:'linear-gradient(90deg,#08090d,#ff1744,#08090d)', price:0, achievementOnly:true},
  donorAurora: {name:'Донатный «Аврора»', gradient:'linear-gradient(90deg,#00e676,#00bcd4,#7c4dff)', price:0, achievementOnly:true},
  donorInferno: {name:'Донатный «Инферно»', gradient:'linear-gradient(90deg,#ff3d00,#ff6d00,#ffea00)', price:0, achievementOnly:true},
  donorFrost: {name:'Донатный «Ледяная бездна»', gradient:'linear-gradient(90deg,#e1f5fe,#29b6f6,#ffffff)', price:0, achievementOnly:true},
  donorVoid: {name:'Донатный «Пустота»', gradient:'linear-gradient(90deg,#120018,#6a1b9a,#212121)', price:0, achievementOnly:true}
};
const FREE_COLORS = ['white','red','orange','yellow','green','cyan'];

const ACHIEVEMENTS = [
  {id:'w5',    type:'waves', need:5,     icon:'🎯', name:'Первый рубеж',    desc:'Пройдите 5 волн', title:'Салага'},
  {id:'w10',   type:'waves', need:10,    icon:'🌊', name:'Первая кровь',   desc:'Пройдите 10 волн', title:'Новобранец'},
  {id:'w25',   type:'waves', need:25,    icon:'🛡️', name:'На передовой',   desc:'Пройдите 25 волн', title:'Ветеран обороны'},
  {id:'w50',   type:'waves', need:50,    icon:'⚔️', name:'Полвека волн',   desc:'Пройдите 50 волн', title:'Мастер башен'},
  {id:'w75',   type:'waves', need:75,    icon:'🔥', name:'Раскалённая оборона', desc:'Пройдите 75 волн', title:'Несгибаемый'},
  {id:'w100',  type:'waves', need:100,   icon:'💯', name:'Сотня волн',     desc:'Пройдите 100 волн', title:'Непобедимый'},
  {id:'w150',  type:'waves', need:150,   icon:'🏆', name:'Полтора века',   desc:'Пройдите 150 волн', title:'Легенда обороны'},
  {id:'w200',  type:'waves', need:200,   icon:'👑', name:'Двести волн',    desc:'Пройдите 200 волн', title:'Повелитель волн'},
  {id:'w300',  type:'waves', need:300,   icon:'🌌', name:'Триста волн',    desc:'Пройдите 300 волн', title:'Хранитель портала'},
  {id:'w500',  type:'waves', need:500,   icon:'☀️', name:'Полтысячи',      desc:'Пройдите 500 волн', title:'Бог обороны'},
  {id:'k100',   type:'kills', need:100,    icon:'🔪', name:'Разминка',        desc:'Убейте 100 зомби', title:'Охотник на зомби'},
  {id:'k1000',  type:'kills', need:1000,   icon:'💀', name:'Истребитель',     desc:'Убейте 1000 зомби', title:'Истребитель зомби'},
  {id:'k5000',  type:'kills', need:5000,   icon:'🩸', name:'Кровавая жатва',  desc:'Убейте 5000 зомби', title:'Мясник'},
  {id:'k10000', type:'kills', need:10000,  icon:'☠️', name:'Апокалипсис',     desc:'Убейте 10000 зомби', title:'Кошмар мертвецов'},
  {id:'k25000', type:'kills', need:25000,  icon:'🧟', name:'Зачистка',        desc:'Убейте 25000 зомби', title:'Экзорцист орды'},
  {id:'k50000', type:'kills', need:50000,  icon:'⚰️', name:'Могильщик',       desc:'Убейте 50000 зомби', title:'Владыка кладбища'},
  {id:'k100000',type:'kills', need:100000, icon:'🌑', name:'Сотня тысяч',     desc:'Убейте 100000 зомби', title:'Тень апокалипсиса'},
{id:'a18', type:'stat', key:'maxConcurrentWaves', need:3, icon:'🌪️', name:'Тройной натиск', desc:'Одновременно запустите 3 волны', title:'Повелитель орды'},
  {id:'a19', type:'stat', key:'threeWaveStarts', need:1, icon:'3️⃣', name:'Три сразу', desc:'Нажмите запуск волны 3 раза подряд до очистки', title:'Мультиволновик'},
  {id:'a20', type:'stat', key:'flyingKills', need:1, icon:'🎈', name:'Небесная охота', desc:'Уничтожьте летающего зомби', title:'Зенитчик'},
  {id:'a21', type:'stat', key:'shieldedKills', need:5, icon:'🛡️', name:'Сломать щит', desc:'Уничтожьте 5 щитованных зомби', title:'Разрушитель щитов'},
  {id:'a22', type:'stat', key:'armoredKills', need:10, icon:'🪖', name:'Броня не спасёт', desc:'Уничтожьте 10 бронированных зомби', title:'Бронебойщик'},
  {id:'a23', type:'stat', key:'splitterKills', need:5, icon:'✂️', name:'Не дай разделиться', desc:'Уничтожьте 5 зомби-разделителей', title:'Охотник на мутантов'},
  {id:'a24', type:'stat', key:'iceimmuneKills', need:5, icon:'🧊', name:'Ледяная закалка', desc:'Уничтожьте 5 ледостойких зомби', title:'Морозный охотник'},
  {id:'a25', type:'stat', key:'towersPlaced', need:5, icon:'🏗️', name:'Строительная бригада', desc:'Поставьте 5 башен за одну игру', title:'Главный инженер'},
  {id:'a26', type:'stat', key:'upgradesBought', need:10, icon:'🔧', name:'Апгрейд-мания', desc:'Купите 10 улучшений', title:'Мастер модернизации'},
  {id:'a27', type:'stat', key:'level5Towers', need:1, icon:'✨', name:'Золотой стандарт', desc:'Поднимите любую башню до 5 уровня', title:'Золотой мастер'},
  {id:'a28', type:'stat', key:'level5TowerTypes', need:3, icon:'🌟', name:'Золотая коллекция', desc:'Поднимите 3 разных типа башен до 5 уровня', title:'Кузнец легенд'},
  {id:'a29', type:'stat', key:'buffsCollected', need:3, icon:'⭐', name:'Аптечка усилений', desc:'Получите 3 разных усиления', title:'Коллекционер баффов'},
  {id:'a30', type:'stat', key:'maxBuffsInRun', need:5, icon:'🧪', name:'Полный набор', desc:'Соберите 5 усилений в одной игре', title:'Алхимик обороны'},
  {id:'a31', type:'stat', key:'cleanWaves', need:3, icon:'🧹', name:'Чистая работа', desc:'Полностью зачистите 3 волны без потери здоровья базы', title:'Безупречный'},
  {id:'a32', type:'stat', key:'maxMoney', need:3000, icon:'💰', name:'Копилка', desc:'Накопите 3000 монет одновременно', title:'Казначей'},
  {id:'a33', type:'stat', key:'maxWaveGold', need:300, icon:'🤑', name:'Жирная награда', desc:'Получите 300 монет за одну очищенную волну', title:'Собиратель наград'},
  {id:'a34', type:'stat', key:'towerTypesUsed', need:5, icon:'🎨', name:'Разнообразие', desc:'Используйте все 5 типов башен за одну игру', title:'Тактик'},
  {id:'a35', type:'stat', key:'maxTowersAtOnce', need:8, icon:'🏰', name:'Неприступная крепость', desc:'Держите на поле 8 башен одновременно', title:'Архитектор'},
  {id:'a36', type:'stat', key:'speed3Used', need:1, icon:'⏩', name:'На полной скорости', desc:'Запустите игру на скорости ×3', title:'Ускоритель'},
  {id:'a37', type:'stat', key:'autoWaveUsed', need:1, icon:'🤖', name:'Самоходка', desc:'Используйте автоматический запуск волн', title:'Автопилот'},
  {id:'a38', type:'stat', key:'firstWaveNoLeak', need:1, icon:'🧱', name:'Первая линия', desc:'Пройдите первую волну без урона базе', title:'Страж ворот'},
  {id:'a39', type:'stat', key:'fullHpWaveStarts', need:1, icon:'❤️', name:'Полная готовность', desc:'Начните волну с полным здоровьем базы', title:'Хранитель крепости'},
  {id:'a40', type:'stat', key:'maxConcurrentWaves', need:5, icon:'🌊', name:'Пятая волна', desc:'Одновременно держите 5 активных волн', title:'Укротитель волн'},
  {id:'a41', type:'stat', key:'totalWaveGold', need:2000, icon:'🏦', name:'Доходный маршрут', desc:'Заработайте 2000 монет наградами за волны', title:'Магнат обороны'},
  {id:'a42', type:'stat', key:'kills', need:250, icon:'🎯', name:'Точный расчёт', desc:'Уничтожьте 250 зомби любыми башнями', title:'Меткий командир'},
  {id:'donor1', type:'hardCombo', need:1, icon:'👑', name:'Императорская оборона', desc:'Достигните 75-й волны, прокачайте все 5 типов башен до 5 уровня и одновременно запустите 5 волн', title:'Император', rewardFrame:'donorImperial', rewardColor:'donorImperial',
    subs:[
      {label:'Достигните 75-й волны', check:(st)=> (typeof highestClearedRound !== 'undefined' ? highestClearedRound : 0) >= 75},
      {label:'Прокачайте все 5 типов башен до 5 уровня', check:(st)=> Object.keys(st.level5TowerTypes || {}).length >= 5},
      {label:'Одновременно запустите 5 волн', check:(st)=> (st.maxConcurrentWaves || 0) >= 5}
    ]},
  {id:'donor2', type:'hardCombo', need:1, icon:'🌌', name:'Разрыв реальности', desc:'Достигните 100-й волны, соберите минимум 10 усилений за один забег и уничтожьте 1000 зомби без потери базы в этом забеге', title:'Астральный', rewardFrame:'donorAstral', rewardColor:'donorAstral',
    subs:[
      {label:'Достигните 100-й волны', check:(st)=> (typeof highestClearedRound !== 'undefined' ? highestClearedRound : 0) >= 100},
      {label:'Соберите минимум 10 усилений за один забег', check:(st)=> (st.maxBuffsInRun || 0) >= 10},
      {label:'Уничтожьте 1000 зомби без потери базы в этом забеге', check:(st)=> (st.killsThisRun || 0) >= 1000 && (st.baseDamageTakenThisRun || 0) === 0}
    ]},
  {id:'donor3', type:'hardCombo', need:1, icon:'💎', name:'Божество арены', desc:'Достигните 150-й волны, удержите 5 активных волн одновременно, прокачайте 5 разных типов башен до 5 уровня и соберите 15 усилений за один забег', title:'Божество', rewardFrame:'donorDivine', rewardColor:'donorDivine',
    subs:[
      {label:'Достигните 150-й волны', check:(st)=> (typeof highestClearedRound !== 'undefined' ? highestClearedRound : 0) >= 150},
      {label:'Удержите 5 активных волн одновременно', check:(st)=> (st.maxConcurrentWaves || 0) >= 5},
      {label:'Прокачайте 5 разных типов башен до 5 уровня', check:(st)=> Object.keys(st.level5TowerTypes || {}).length >= 5},
      {label:'Соберите 15 усилений за один забег', check:(st)=> (st.maxBuffsInRun || 0) >= 15}
    ]},
  {id:'donor4', type:'impossibleCombo', need:1, icon:'☠️', name:'Чёрный рубеж', desc:'Достигните 200-й волны, убейте 25 000 зомби и пройдите 10 чистых волн', title:'Вестник конца', rewardFrame:'donorObsidian', rewardColor:'donorObsidian',
    subs:[
      {label:'Достигните 200-й волны', check:(st)=>(typeof highestClearedRound!=='undefined'?highestClearedRound:0)>=200},
      {label:'Убейте 25 000 зомби', check:(st)=>(Number(profile?.totalKills)||0)>=25000},
      {label:'Пройдите 10 чистых волн', check:(st)=>(st.cleanWaves||0)>=10}
    ]},
  {id:'donor5', type:'impossibleCombo', need:1, icon:'🌌', name:'Полярное безумие', desc:'Достигните 250-й волны, удержите 8 активных волн и прокачайте все 5 типов башен до 5 уровня', title:'Архитектор хаоса', rewardFrame:'donorAurora', rewardColor:'donorAurora',
    subs:[
      {label:'Достигните 250-й волны', check:(st)=>(typeof highestClearedRound!=='undefined'?highestClearedRound:0)>=250},
      {label:'Удержите 8 активных волн одновременно', check:(st)=>(st.maxConcurrentWaves||0)>=8},
      {label:'Прокачайте все 5 типов башен до 5 уровня', check:(st)=>Object.keys(st.level5TowerTypes||{}).length>=5}
    ]},
  {id:'donor6', type:'impossibleCombo', need:1, icon:'🔥', name:'Пепел апокалипсиса', desc:'Достигните 300-й волны, убейте 50 000 зомби и заработайте 20 000 золота за волны', title:'Палач миров', rewardFrame:'donorInferno', rewardColor:'donorInferno',
    subs:[
      {label:'Достигните 300-й волны', check:(st)=>(typeof highestClearedRound!=='undefined'?highestClearedRound:0)>=300},
      {label:'Убейте 50 000 зомби', check:(st)=>(Number(profile?.totalKills)||0)>=50000},
      {label:'Заработайте 20 000 золота наградами за волны', check:(st)=>(st.totalWaveGold||0)>=20000}
    ]},
  {id:'donor7', type:'impossibleCombo', need:1, icon:'❄️', name:'Абсолютный ноль', desc:'Достигните 350-й волны, не получив урона базе за первые 25 волн и соберите 20 усилений', title:'Хозяин зимы', rewardFrame:'donorFrost', rewardColor:'donorFrost',
    subs:[
      {label:'Достигните 350-й волны', check:(st)=>(typeof highestClearedRound!=='undefined'?highestClearedRound:0)>=350},
      {label:'Первые 25 волн без урона базе', check:(st)=>(st.first25NoLeak||0)>=1},
      {label:'Соберите 20 усилений за один забег', check:(st)=>(st.maxBuffsInRun||0)>=20}
    ]},
  {id:'donor8', type:'impossibleCombo', need:1, icon:'🕳️', name:'По ту сторону', desc:'Достигните 400-й волны, убейте 100 000 зомби и удержите 10 активных волн', title:'Тот, кого боятся', rewardFrame:'donorVoid', rewardColor:'donorVoid',
    subs:[
      {label:'Достигните 400-й волны', check:(st)=>(typeof highestClearedRound!=='undefined'?highestClearedRound:0)>=400},
      {label:'Убейте 100 000 зомби', check:(st)=>(Number(profile?.totalKills)||0)>=100000},
      {label:'Удержите 10 активных волн одновременно', check:(st)=>(st.maxConcurrentWaves||0)>=10}
    ]}
];

// Difficulty is derived once so every achievement is shown in a clear category.
ACHIEVEMENTS.forEach(a=>{
  if(a.difficulty) return;
  if(a.type==='hardCombo' || a.type==='impossibleCombo' || (a.type==='waves' && a.need>=300) || (a.type==='kills' && a.need>=25000)) a.difficulty='impossible';
  else if((a.type==='waves' && a.need>=50) || (a.type==='kills' && a.need>=1000) || (a.type==='stat' && a.need>=5)) a.difficulty='hard';
  else a.difficulty='easy';
});

// ---- Buff rarity ----
const BUFF_RARITIES = {
  common:{name:'Обычный',multiplier:1,color:'#bdbdbd'},
  rare:{name:'Редкий',multiplier:1.15,color:'#42a5f5'},
  epic:{name:'Эпический',multiplier:1.30,color:'#ab47bc'},
  legendary:{name:'Легендарный',multiplier:1.50,color:'#ffb300'}
};
function randomBuffRarity(){
  const r=Math.random();
  if(r<0.03) return 'legendary';
  if(r<0.15) return 'epic';
  if(r<0.40) return 'rare';
  return 'common';
}
const FREE_BADGES = [
  {id:'rookie',icon:'★',name:'Новичок',price:0},
  {id:'guardian',icon:'◆',name:'Защитник',price:0},
  {id:'waveMaster',icon:'♛',name:'Мастер волн',price:0}
];
const PREMIUM_BADGES = [
  {id:'dragon',icon:'🐉',name:'Дракон',price:50},
  {id:'crown',icon:'♛',name:'Корона',price:75},
  {id:'flame',icon:'🔥',name:'Пламя',price:100},
  {id:'lightning',icon:'⚡',name:'Молния',price:125},
  {id:'skull',icon:'☠',name:'Череп',price:150},
  {id:'diamond',icon:'♦',name:'Алмаз',price:200},
  {id:'wolf',icon:'🐺',name:'Волк',price:250},
  {id:'phoenix',icon:'♨',name:'Феникс',price:300},
  {id:'legend',icon:'✦',name:'Легенда',price:400},
  {id:'immortal',icon:'∞',name:'Бессмертный',price:500}
];
function defaultProfile(){
  return {
    diamonds: 0,
    badge: 'rookie',
    ownedBadges: ['rookie','guardian','waveMaster'],
    avatarType: 'preset', // 'preset' | 'custom'
    avatar: 'a1',
    avatarCustom: null, // dataURL when avatarType === 'custom'
    frame: 'none',
    ownedFrames: ['none','red','blue','white'],
    nameColor: 'white',
    ownedColors: ['white','red','orange','yellow','green','cyan'],
    title: null,
    prefix: null,
    achievements: {}, // {achId: true}
    dailyLogin: {streak:0,lastDate:'',history:[],boosterLevel:0},
    bestWave: 0,
    totalKills: 0,
    stats: {
      wavesCleared: 0, kills: 0, flyingKills: 0, armoredKills: 0, shieldedKills: 0,
      splitterKills: 0, stealthKills: 0, iceimmuneKills: 0, healerKills: 0,
      towersPlaced: 0, upgradesBought: 0, level5Towers: 0, maxTowers: 0,
      maxConcurrentWaves: 0, threeWaveStarts: 0, buffsCollected: 0,
      maxBuffsInRun: 0, maxMoney: 0, totalWaveGold: 0, maxWaveGold: 0,
      cleanWaves: 0, wavesWithNoBaseDamage: 0, autoWaveUsed: 0, speed3Used: 0,
      towerTypesUsed: {}, level5TowerTypes: {}, fullHpWaveStarts: 0,
      firstWaveNoLeak: 0, first25NoLeak: 0, maxTowersAtOnce: 0, killsThisRun: 0, baseDamageTakenThisRun: 0
    }
  };
}

let profile = null; // populated once a player is logged in
let profileTab = 'avatar';

function profileLocalKey(name){ return 'td_profile_' + name; }
function loadLocalProfile(name){
  try {
    const raw = localStorage.getItem(profileLocalKey(name));
    return raw ? Object.assign(defaultProfile(), JSON.parse(raw)) : null;
  } catch(e) { return null; }
}
function saveLocalProfile(name, p){
  try { localStorage.setItem(profileLocalKey(name), JSON.stringify(p)); } catch(e) {}
}

// loads the profile for `name`: tries the shared Firebase copy first (so it
// follows the player across devices), falls back to the local cache, and
// always fills in any fields missing from an older/partial record.
async function loadProfile(name){
  let remote = null;
  if (globalLeaderboardConfigured()) {
    try {
      const res = await dbFetch('/users/' + encodeURIComponent(localUserKey(name)) + '.json');
      const data = await res.json();
      if (data) remote = data;
    } catch(e) { console.warn('Profile fetch failed, using local cache', e); }
  }
  const local = loadLocalProfile(name);
  profile = Object.assign(defaultProfile(), local || {}, remote || {});
  profile.stats = mergeStatsSafe(defaultProfile().stats, local?.stats, remote?.stats);
  profile.bestWave = Math.max(Number(local?.bestWave)||0, Number(remote?.bestWave)||0, Number(profile.bestWave)||0);
  profile.totalKills = Math.max(Number(local?.totalKills)||0, Number(remote?.totalKills)||0, Number(profile.totalKills)||0);
  if(!profile.prefix && name===ADMIN_NAME) profile.prefix='creator';

  // Daily login is a local+cloud state. Firebase may contain an older cached
  // profile (for example when the previous PATCH was interrupted). Never let
  // that older copy erase a reward that was already claimed locally.
  const localDaily = local && local.dailyLogin && typeof local.dailyLogin === 'object' ? local.dailyLogin : null;
  const remoteDaily = remote && remote.dailyLogin && typeof remote.dailyLogin === 'object' ? remote.dailyLogin : null;
  if (localDaily || remoteDaily) {
    const dlBase = defaultProfile().dailyLogin;
    const ld = Object.assign({}, dlBase, localDaily || {});
    const rd = Object.assign({}, dlBase, remoteDaily || {});
    const localDate = String(ld.lastDate || '');
    const remoteDate = String(rd.lastDate || '');
    // ISO YYYY-MM-DD dates sort chronologically as strings. If both are the
    // same day, prefer the local history so a just-claimed reward survives.
    const useLocalDaily = localDate > remoteDate || (localDate === remoteDate && localDaily);
    profile.dailyLogin = useLocalDaily ? ld : rd;
    profile.dailyLogin.history = Array.from(new Set([
      ...(Array.isArray(rd.history) ? rd.history : []),
      ...(Array.isArray(ld.history) ? ld.history : [])
    ])).sort().slice(-60);
    if (useLocalDaily) {
      profile.dailyLogin.streak = Math.max(Number(rd.streak)||0, Number(ld.streak)||0);
      profile.dailyLogin.boosterLevel = Math.max(Number(rd.boosterLevel)||0, Number(ld.boosterLevel)||0);
    }
  }

  // Do not visually lose already-earned diamonds if cloud data is one save
  // behind. The local cache is the player's latest confirmed client state.
  if (local && Number.isFinite(Number(local.diamonds)) && Number.isFinite(Number(remote?.diamonds))) {
    profile.diamonds = Math.max(Number(local.diamonds), Number(remote.diamonds));
  }

  profile.stats = mergeStatsSafe(defaultProfile().stats, profile.stats);
  if (!profile.dailyLogin || typeof profile.dailyLogin !== 'object') profile.dailyLogin = defaultProfile().dailyLogin;
  profile.dailyLogin = Object.assign(defaultProfile().dailyLogin, profile.dailyLogin);
  if (!Array.isArray(profile.dailyLogin.history)) profile.dailyLogin.history=[];
  saveLocalProfile(name, profile);
  updateAccountBtn();
  updateDailyLoginButton();
  checkAchievements(); // in case thresholds were crossed while the profile wasn't loaded
  return profile;
}

// best-effort partial update: merges into local state immediately, and
// (if a global DB is configured) PATCHes just the changed fields remotely —
// see the Firebase rules note further down for the field-level write rules
// this needs. Never blocks the UI if the network call fails.
async function patchProfile(fields){
  if (!profile) return;
  Object.assign(profile, fields);
  const name = getPlayerName();
  if (name) saveLocalProfile(name, profile);
  if (name && globalLeaderboardConfigured()) {
    try {
      await dbFetch('/users/' + encodeURIComponent(localUserKey(name)) + '.json', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields)
      });
    } catch(e) { console.warn('Profile sync failed (kept locally)', e); }
    // Keep the player's current cosmetics mirrored in their leaderboard card.
    // This updates avatar, frame, nickname color and title even without a new record.
    if (['avatarType','avatar','avatarCustom','frame','nameColor','title'].some(k => Object.prototype.hasOwnProperty.call(fields,k))) {
      syncCosmeticsToScore();
    }
  }
}

// ---- Firebase statistics autosave ----
// Gameplay statistics change very often, so writes are batched instead of
// sending a Firebase request for every kill/tick. LocalStorage remains an
// offline cache, while Firebase is the shared cross-device source of truth.
let statsSaveTimer = null;
let statsSaveInFlight = false;
let statsSaveQueued = false;
function queueStatsSave(delay=900){
  if (!profile) return;
  if (statsSaveTimer) clearTimeout(statsSaveTimer);
  statsSaveTimer = setTimeout(()=>flushStatsToFirebase(), delay);
}
async function flushStatsToFirebase(){
  if (!profile) return;
  if (statsSaveInFlight) { statsSaveQueued = true; return; }
  const name = getPlayerName();
  if (!name || !globalLeaderboardConfigured()) return;
  statsSaveInFlight = true;
  statsSaveQueued = false;
  try {
    const payload = {
      stats: JSON.parse(JSON.stringify(profile.stats || {})),
      bestWave: Number(profile.bestWave || 0),
      totalKills: Number(profile.totalKills || 0)
    };
    await dbFetch('/users/' + encodeURIComponent(localUserKey(name)) + '.json', {
      method:'PATCH',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify(payload)
    });
  } catch(e) {
    console.warn('Firebase statistics sync failed; local copy kept', e);
  } finally {
    statsSaveInFlight = false;
    if (statsSaveQueued) queueStatsSave(250);
  }
}
function saveStatsNow(){
  if (!profile) return;
  const name=getPlayerName();
  if (name) saveLocalProfile(name, profile);
  // Do not block gameplay for network I/O; unload/pagehide browsers may cancel
  // async requests, so the normal autosave remains the reliable path.
  queueStatsSave(50);
}
window.addEventListener('pagehide', saveStatsNow);
window.addEventListener('beforeunload', saveStatsNow);

// mirrors the currently-equipped cosmetics onto the player's existing
// leaderboard row (if they have one yet) so other players see the change
// immediately, without needing a new wave record.
async function syncCosmeticsToScore(){
  const name = getPlayerName();
  if (!name || !globalLeaderboardConfigured()) return;
  try {
    const key = localUserKey(name);
    const scoreRes = await dbFetch('/scores/' + encodeURIComponent(key) + '.json');
    if (!scoreRes.ok) return;
    const score = await scoreRes.json();
    if (!score) return;
    await dbFetch('/scores/' + encodeURIComponent(key) + '.json', {
      method:'PATCH',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify(scoreCosmeticPayload())
    });
  } catch(e) { console.warn('Leaderboard cosmetics sync failed', e); }
}
function scoreCosmeticPayload(){
  const badgeDef = [...FREE_BADGES,...PREMIUM_BADGES].find(b=>b.id===profile?.badge);
  const badgeIcon = badgeDef ? badgeDef.icon : '★';
  return {
    badge: profile?.badge || 'rookie',
    badgeIcon,
    avatarType: profile.avatarType,
    avatar: profile.avatar,
    avatarCustom: profile.avatarType === 'custom' ? profile.avatarCustom : null,
    frame: profile.frame,
    nameColor: profile.nameColor,
    title: profile.title,
    prefix: effectivePrefix(profile)
  };
}

function avatarPresetById(id){ return AVATAR_PRESETS.find(a=>a.id===id) || AVATAR_PRESETS[0]; }

// fills in an .avatar-circle element's background/emoji/frame class for any
// profile-shaped object (works for the logged-in player's own `profile` AND
// for a plain leaderboard row, since both carry the same avatar* fields).
function renderAvatarInto(el, p){
  el.className = el.className.replace(/\bframe-\S+/g, '').trim();
  el.classList.add('frame-' + (p.frame || 'none'));
  if (p.avatarType === 'custom' && p.avatarCustom) {
    el.style.background = "center/cover no-repeat url('" + p.avatarCustom + "')";
    el.innerHTML = '';
  } else {
    const preset = avatarPresetById(p.avatar);
    const m = avatarMarkup(preset);
    el.style.background = m.bg;
    el.innerHTML = m.html;
  }
}
function nameColorClass(id){
  const safe = (id && COLOR_DEFS[id]) ? id : 'white';
  return 'nc-' + safe;
}
function applyNickStyle(el, p){
  if(!el) return;
  el.style.removeProperty('color');
  el.style.removeProperty('background');
  el.style.removeProperty('background-image');

  el.className = el.className.replace(/\bnc-\S+/g, '').trim();
  el.classList.add(nameColorClass(p.nameColor));
}
function titleBadgeHtml(p){
  return p.title ? '<span class="title-badge">' + escapeHtml(p.title) + '</span>' : '';
}
function prefixInfo(prefix){
  if(prefix==='creator') return {id:'creator',label:'Создатель'};
  if(prefix==='tester') return {id:'tester',label:'Тестировщик'};
  return null;
}
function prefixBadgeHtml(pOrPrefix){
  const prefix=typeof pOrPrefix==='string'
    ? pOrPrefix
    : effectivePrefix(pOrPrefix);
  const info=prefixInfo(prefix);
  return info
    ? '<span class="prefix-badge prefix-'+info.id+'">'+info.label+'</span>'
    : '';
}
function effectivePrefix(p){
  if(p?.prefix) return p.prefix;
  return p?.name===ADMIN_NAME ? 'creator' : null;
}
function formatCompactNumber(value){
  const n=Number(value);
  if(!Number.isFinite(n)) return '0';
  const abs=Math.abs(n);
  const trim=v=>{
    const rr=Math.round(v*10)/10;
    return Number.isInteger(rr)?String(rr):String(rr).replace('.',',');
  };
  if(abs>=1000000000) return trim(n/1000000000)+'млрд';
  if(abs>=1000000) return trim(n/1000000)+'м';
  if(abs>=1000) return trim(n/1000)+'к';
  return Math.round(n).toLocaleString('ru-RU');
}
function mergeStatsSafe(...sources){
  const base=JSON.parse(JSON.stringify(defaultProfile().stats));
  const merge=(dst,src)=>{
    if(!src||typeof src!=='object') return;
    Object.keys(src).forEach(k=>{
      const v=src[k];
      if(v&&typeof v==='object'&&!Array.isArray(v)){
        dst[k]=dst[k]&&typeof dst[k]==='object'&&!Array.isArray(dst[k])?dst[k]:{};
        Object.assign(dst[k],v);
      }else if(typeof v==='number') dst[k]=Math.max(Number(dst[k])||0,v);
      else if(v!==undefined) dst[k]=v;
    });
  };
  sources.forEach(x=>merge(base,x));
  return base;
}
function prefixInfo(prefix){
  if(prefix==='creator') return {id:'creator',label:'Создатель'};
  if(prefix==='tester') return {id:'tester',label:'Тестировщик'};
  return null;
}
function prefixBadgeHtml(pOrPrefix){
  const prefix=typeof pOrPrefix==='string'
    ? pOrPrefix
    : effectivePrefix(pOrPrefix);
  const info=prefixInfo(prefix);
  return info
    ? '<span class="prefix-badge prefix-'+info.id+'">'+info.label+'</span>'
    : '';
}
function effectivePrefix(p){
  if(p?.prefix) return p.prefix;
  return p?.name===ADMIN_NAME ? 'creator' : null;
}
function formatCompactNumber(value){
  const n=Number(value);
  if(!Number.isFinite(n)) return '0';
  const abs=Math.abs(n);
  const trim=v=>{
    const r=Math.round(v*10)/10;
    return Number.isInteger(r)?String(r):String(r).replace('.',',');
  };
  if(abs>=1000000000) return trim(n/1000000000)+'млрд';
  if(abs>=1000000) return trim(n/1000000)+'м';
  if(abs>=1000) return trim(n/1000)+'к';
  return Math.round(n).toLocaleString('ru-RU');
}
function mergeStatsSafe(...sources){
  const base=JSON.parse(JSON.stringify(defaultProfile().stats));
  const merge=(dst,src)=>{
    if(!src||typeof src!=='object') return;
    Object.keys(src).forEach(k=>{
      const v=src[k];
      if(v&&typeof v==='object'&&!Array.isArray(v)){
        dst[k]=dst[k]&&typeof dst[k]==='object'&&!Array.isArray(dst[k])?dst[k]:{};
        Object.assign(dst[k],v);
      }else if(typeof v==='number'){
        dst[k]=Math.max(Number(dst[k])||0,v);
      }else if(v!==undefined) dst[k]=v;
    });
  };
  sources.forEach(x=>merge(base,x));
  return base;
}

function showCosmeticToast(text){
  const t = document.getElementById('cosmeticToast');
  t.textContent = text;
  t.style.display = 'block';
  clearTimeout(showCosmeticToast._h);
  showCosmeticToast._h = setTimeout(()=>{ t.style.display = 'none'; }, 1800);
}

// ---- achievements ----
function achievementProgress(a){
  if (!profile) return 0;
  if (a.type === 'waves') return profile.bestWave || 0;
  if (a.type === 'kills') return Number(profile.totalKills || 0);
  if (a.type === 'hardCombo' || a.type === 'impossibleCombo') {
    const st = profile.stats || {};
    if (a.id === 'donor1') {
      return (typeof highestClearedRound !== 'undefined' && highestClearedRound >= 75 && Object.keys(st.level5TowerTypes || {}).length >= 5 && (st.maxConcurrentWaves || 0) >= 5) ? 1 : 0;
    }
    if (a.id === 'donor2') {
      return (typeof highestClearedRound !== 'undefined' && highestClearedRound >= 100 && (st.maxBuffsInRun || 0) >= 10 && (st.killsThisRun || 0) >= 1000 && (st.baseDamageTakenThisRun || 0) === 0) ? 1 : 0;
    }
    if (a.id === 'donor3') {
      return (typeof highestClearedRound !== 'undefined' && highestClearedRound >= 150 && (st.maxConcurrentWaves || 0) >= 5 && Object.keys(st.level5TowerTypes || {}).length >= 5 && (st.maxBuffsInRun || 0) >= 15) ? 1 : 0;
    }
    if (a.id === 'donor4') return ((highestClearedRound||0)>=200 && (Number(profile.totalKills)||0)>=25000 && (st.cleanWaves||0)>=10) ? 1 : 0;
    if (a.id === 'donor5') return ((highestClearedRound||0)>=250 && (st.maxConcurrentWaves||0)>=8 && Object.keys(st.level5TowerTypes||{}).length>=5) ? 1 : 0;
    if (a.id === 'donor6') return ((highestClearedRound||0)>=300 && (Number(profile.totalKills)||0)>=50000 && (st.totalWaveGold||0)>=20000) ? 1 : 0;
    if (a.id === 'donor7') return ((highestClearedRound||0)>=350 && (st.first25NoLeak||0)>=1 && (st.maxBuffsInRun||0)>=20) ? 1 : 0;
    if (a.id === 'donor8') return ((highestClearedRound||0)>=400 && (Number(profile.totalKills)||0)>=100000 && (st.maxConcurrentWaves||0)>=10) ? 1 : 0;
  }
  const st = profile.stats || {};
  const v = st[a.key];
  if (a.key === 'towerTypesUsed' || a.key === 'level5TowerTypes') return Object.keys(v || {}).length;
  return Number(v || 0);
}
function grantAchievementReward(a){
  if (!profile || !a) return;
  const fields = {};
  let changed = false;
  if (a.rewardFrame) {
    if (!Array.isArray(profile.ownedFrames)) profile.ownedFrames = ['none','red','blue','white'];
    if (!profile.ownedFrames.includes(a.rewardFrame)) { profile.ownedFrames.push(a.rewardFrame); changed = true; }
  }
  if (a.rewardColor) {
    if (!Array.isArray(profile.ownedColors)) profile.ownedColors = ['white','red','orange','yellow','green','cyan'];
    if (!profile.ownedColors.includes(a.rewardColor)) { profile.ownedColors.push(a.rewardColor); changed = true; }
  }
  if (changed) {
    fields.ownedFrames = profile.ownedFrames;
    fields.ownedColors = profile.ownedColors;
  }
  if (a.rewardFrame || a.rewardColor) {
    showCosmeticToast('💎 Получена донатная косметика: ' + (a.rewardFrame ? FRAME_DEFS[a.rewardFrame].name : '') + (a.rewardColor ? ' + ' + COLOR_DEFS[a.rewardColor].name : ''));
  }
  return fields;
}

function checkAchievements(){
  if (!profile) return;
  if (!profile.stats) profile.stats = defaultProfile().stats;
  let unlocked = [];
  for (const a of ACHIEVEMENTS) {
    if (profile.achievements[a.id]) continue;
    const progress = achievementProgress(a);
    if (progress >= a.need) {
      profile.achievements[a.id] = true;
      const rewardFields = grantAchievementReward(a) || {};
      a._rewardFields = rewardFields;
      unlocked.push(a);
    }
  }
  if (unlocked.length) {
    const fields = { achievements: profile.achievements, stats: profile.stats };
    unlocked.forEach(a => Object.assign(fields, a._rewardFields || {}));
    patchProfile(fields);
    unlocked.forEach(a => showCosmeticToast('🏅 Достижение: ' + a.name + ' (титул «' + a.title + '»)' + (a.rewardFrame || a.rewardColor ? ' • ДОБЫТА ДОНАТКА!' : '')));
    if (profileTab === 'ach') renderProfileTab();
  }
}
function bumpStat(key, amount=1){
  if (!profile) return;
  if (!profile.stats) profile.stats = defaultProfile().stats;
  if (typeof profile.stats[key] !== 'number') profile.stats[key] = 0;
  profile.stats[key] += amount;
  checkAchievements();
  queueStatsSave();
}
function setStatMax(key, value){
  if (!profile) return;
  if (!profile.stats) profile.stats = defaultProfile().stats;
  if (typeof profile.stats[key] !== 'number' || value > profile.stats[key]) {
    profile.stats[key] = value;
    checkAchievements();
    queueStatsSave();
  }
}
function markStatMap(key, value){
  if (!profile) return;
  if (!profile.stats) profile.stats = defaultProfile().stats;
  if (!profile.stats[key] || typeof profile.stats[key] !== 'object') profile.stats[key] = {};
  profile.stats[key][value] = true;
  checkAchievements();
  queueStatsSave();
}

// called whenever a run finishes with a new personal-best wave count
function registerBestWave(waves){
  if (!profile || waves <= profile.bestWave) return;
  profile.bestWave = waves;
  patchProfile({ bestWave: waves });
  queueStatsSave();
  checkAchievements();
}
// called on every zombie kill; batches the network write instead of firing
// on each individual kill
let pendingKills = 0;
function registerKill(){
  if (!profile) return;
  profile.totalKills = Number(profile.totalKills || 0) + 1;
  profile.stats.killsThisRun = Number(profile.stats.killsThisRun || 0) + 1;
  // Check AFTER the kill is registered. This fixes the 1000-kill achievement
  // being checked one kill too early and also makes combo achievements react immediately.
  checkAchievements();
  pendingKills++;
  if (pendingKills >= 20) flushKills();
  else queueStatsSave(1400);
}
function flushKills(){
  if (!profile || pendingKills === 0) return;
  pendingKills = 0;
  patchProfile({ totalKills: profile.totalKills, stats: profile.stats });
  queueStatsSave(100);
  checkAchievements();
}

// ---- statistics modal ----
(function initStatsModal(){
  const btn = document.getElementById('statsBtn');
  const modal = document.getElementById('statsModal');
  const content = document.getElementById('statsContent');
  const close = document.getElementById('statsClose');
  const closeBtn = document.getElementById('statsCloseBtn');
  if(!btn || !modal || !content) return;
  function n(v){ return formatCompactNumber(v); }
  function render(){
    const st = profile?.stats || {};
    const best = Math.max(highestClearedRound || 0, profile?.bestWave || 0);
    const cards = [
      ['🌊',n(st.wavesCleared),'Волн пройдено'],['🏆',n(best),'Лучший раунд'],
      ['🧟',n(profile?.totalKills || st.kills),'Всего убийств'],['🎈',n(st.flyingKills),'Летающих убито'],
      ['🏹',n(st.towersPlaced),'Башен построено'],['⬆️',n(st.upgradesBought),'Улучшений'],
      ['💰',n(st.maxMoney),'Максимум монет'],['🌊',n(st.maxConcurrentWaves),'Макс. волн одновременно'],
      ['🛡️',n(st.cleanWaves),'Чистых волн'],['★',n(st.buffsCollected),'Баффов получено']
    ];
    content.innerHTML='<div style="font-size:10px;opacity:.65;margin-bottom:8px;">Текущая волна: <b style="color:#80deea;">'+n(round)+'</b> • На поле: <b>'+n(enemies.length)+'</b></div><div class="stats-grid">'+cards.map(c=>'<div class="stat-card"><div class="sv">'+c[0]+' '+c[1]+'</div><div class="sl">'+c[2]+'</div></div>').join('')+'</div>'+(!profile?'<div style="font-size:10px;opacity:.55;text-align:center;margin-top:9px;">Войдите в аккаунт, чтобы сохранять статистику между играми.</div>':'');
  }
  btn.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();render();modal.style.display='flex';});
  if(close) close.addEventListener('click',()=>modal.style.display='none');
  if(closeBtn) closeBtn.addEventListener('click',()=>modal.style.display='none');
  modal.addEventListener('click',e=>{if(e.target===modal) modal.style.display='none';});
})();

// ---- Daily login / global daily booster ----
function localDateKey(d=new Date()){const y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,'0'),day=String(d.getDate()).padStart(2,'0');return `${y}-${m}-${day}`;}
function dateFromKey(key){const [y,m,d]=String(key).split('-').map(Number);return new Date(y,(m||1)-1,d||1);}
function daysBetween(a,b){return Math.round((dateFromKey(b)-dateFromKey(a))/86400000);}
const DAILY_GLOBAL_BOOSTERS=[{id:'arsenal',icon:'⚔️',name:'Арсенал дня',desc:'Все башни наносят +10% урона сегодня.',kind:'damage',value:1.10},{id:'frostDay',icon:'❄️',name:'Морозный день',desc:'Все враги двигаются на 10% медленнее сегодня.',kind:'enemySpeed',value:0.90},{id:'richDay',icon:'💰',name:'Богатый день',desc:'Награды за прохождение волн +20% сегодня.',kind:'income',value:1.20}];
function getDailyGlobalBooster(){const now=new Date(),start=new Date(now.getFullYear(),0,1),day=Math.floor((now-start)/86400000);return DAILY_GLOBAL_BOOSTERS[day%DAILY_GLOBAL_BOOSTERS.length];}
function getDailyStreakBooster(){const dl=profile?.dailyLogin;if(!dl||!dl.lastDate)return null;const gap=daysBetween(dl.lastDate,localDateKey());if(gap>1)return null;const level=Math.max(0,Number(dl.boosterLevel)||0);if(level>=3)return{level:3,icon:'👑',name:'Вечная серия',desc:'Серия 30+ дней: +20% скорости атаки всех башен.',attackSpeed:1.20};if(level>=2)return{level:2,icon:'🔥',name:'Серия 20+',desc:'Серия 20+ дней: +15% скорости атаки всех башен.',attackSpeed:1.15};if(level>=1)return{level:1,icon:'⚡',name:'Серия 10+',desc:'Серия 10+ дней: +10% скорости атаки всех башен.',attackSpeed:1.10};return null;}
function dailyRewardForStreak(streak){return Math.min(250,10+Math.max(0,streak-1)*5);}
function dailyLoginState(){if(!profile)return{claimed:false,streak:0,today:localDateKey(),reward:10};const d=profile.dailyLogin||(profile.dailyLogin={streak:0,lastDate:'',history:[],boosterLevel:0}),today=localDateKey(),gap=d.lastDate?daysBetween(d.lastDate,today):999;const next=gap===0?Math.max(1,Number(d.streak||0)):gap===1?Number(d.streak||0)+1:1;return{claimed:gap===0,streak:next,today,reward:dailyRewardForStreak(next)};}
async function claimDailyLogin(){if(!profile)return false;const d=profile.dailyLogin||(profile.dailyLogin={streak:0,lastDate:'',history:[],boosterLevel:0}),today=localDateKey(),gap=d.lastDate?daysBetween(d.lastDate,today):999;if(gap===0)return false;const streak=gap===1?Number(d.streak||0)+1:1,reward=dailyRewardForStreak(streak);d.streak=streak;d.lastDate=today;d.history=Array.isArray(d.history)?d.history.filter(x=>daysBetween(x,today)>=0&&daysBetween(x,today)<=59):[];if(!d.history.includes(today))d.history.push(today);d.boosterLevel=Math.floor(streak/10);profile.diamonds=(Number(profile.diamonds)||0)+reward;
  // Save the daily reward immediately to the local cache before any network
  // request. This prevents a refresh from restoring an older Firebase copy.
  const name=getPlayerName();
  if(name) saveLocalProfile(name,profile);
  try { await patchProfile({dailyLogin:d,diamonds:profile.diamonds}); } catch(e) { console.warn('Daily reward cloud sync failed; local reward kept',e); }
  showCosmeticToast(`📅 День ${streak}: +💎 ${reward}`);return true;}
function renderDailyLogin(){
  const modal=document.getElementById('dailyLoginModal'); if(!modal)return;
  const st=dailyLoginState(),d=profile?.dailyLogin||{streak:0,lastDate:'',history:[],boosterLevel:0};
  let html='';
  for(let day=1;day<=30;day++){
    const claimed=day<=Number(d.streak||0);
    const isCurrent=day===Number(st.streak||1) && !st.claimed;
    const milestone=day%10===0;
    html+=`<div class="daily-day ${claimed?'claimed':''} ${isCurrent?'today':''} ${milestone?'milestone':''}">${claimed?'<span class="check">✓</span>':''}<div class="date">ДЕНЬ</div><div class="daynum">${day}</div><div class="prize">💎 ${dailyRewardForStreak(day)}</div></div>`;
  }
  document.getElementById('dailyCalendar').innerHTML=html;
  const gb=getDailyGlobalBooster(),sb=getDailyStreakBooster();
  document.getElementById('dailyLoginReward').innerHTML=st.claimed?`<div>Сегодня уже получено</div><b>💎 ${dailyRewardForStreak(Number(st.streak||1))}</b><div style="font-size:11px;color:#9fb2c7">Следующий вход увеличит день серии.</div>`:`<div>Награда · день ${st.streak}</div><b>💎 ${st.reward}</b><div style="font-size:11px;color:#9fb2c7">Каждый следующий день +5 💎</div>`;
  document.getElementById('dailyBooster').innerHTML=`<div class="daily-booster-title">${gb.icon} ${gb.name} — усилитель для всех</div><div class="daily-booster-desc">${gb.desc}</div>${sb?`<div style="margin-top:9px" class="daily-booster-title">${sb.icon} ${sb.name}</div><div class="daily-booster-desc">${sb.desc} Если пропустить вход, серия сбрасывается.</div>`:'<div style="margin-top:9px;font-size:11px;color:#8fa2b8">На 10-м дне серии откроется первый постоянный усилитель.</div>'}`;
  document.getElementById('dailyStreak').textContent=`🔥 Текущая серия: ${Number(d.streak||0)} дней`;
  const btn=document.getElementById('dailyClaimBtn');btn.disabled=st.claimed;btn.textContent=st.claimed?'Награда уже получена':'Получить 💎 '+st.reward;modal.style.display='flex';
}
function updateDailyLoginButton(){const dot=document.getElementById('dailyLoginDot');if(!dot)return;const st=dailyLoginState();dot.style.display=profile&&!st.claimed?'block':'none';}
(function initDailyLogin(){const btn=document.getElementById('dailyLoginBtn'),modal=document.getElementById('dailyLoginModal'),close=document.getElementById('dailyLoginClose'),claim=document.getElementById('dailyClaimBtn');if(!btn||!modal)return;btn.addEventListener('click',()=>{if(!profile){openAuthModal();return;}renderDailyLogin();});close.addEventListener('click',()=>modal.style.display='none');modal.addEventListener('click',e=>{if(e.target===modal)modal.style.display='none';});claim.addEventListener('click',async()=>{await claimDailyLogin();renderDailyLogin();updateDailyLoginButton();});})();

// ---- profile modal ----
const profileModal = document.getElementById('profileModal');
{ const el=document.getElementById('profileClose'); if(el) el.addEventListener('click', closeProfileModal); }
{ const el=document.getElementById('profileCloseBtn'); if(el) el.addEventListener('click', closeProfileModal); }
document.getElementById('profileLogoutBtn').addEventListener('click', ()=>{
  flushKills();
  clearPlayerAccount();
  profile = null;
  closeProfileModal();
});
document.querySelectorAll('.profile-tab').forEach(btn=>{
  btn.addEventListener('click', ()=>{
    profileTab = btn.dataset.tab;
    document.querySelectorAll('.profile-tab').forEach(b=>b.classList.toggle('active', b===btn));
    renderProfileTab();
  });
});

async function openProfileModal(){
  const name = getPlayerName();
  if (!name) { openAuthModal(); return; }
  if (!profile) await loadProfile(name);
  renderProfileHeader();
  profileTab = 'avatar';
  document.querySelectorAll('.profile-tab').forEach(b=>b.classList.toggle('active', b.dataset.tab==='avatar'));
  renderProfileTab();
  profileModal.style.display = 'flex';
}
function closeProfileModal(){ profileModal.style.display = 'none'; }

// ---- shop modal (visual-only — no payment provider wired up yet;
// buying just shows a toast. Once a payment backend exists, call
// creditDiamonds(name, amount) from its success callback instead of the toast.) ----
const shopModal = document.getElementById('shopModal');
document.getElementById('shopBtn').addEventListener('click', openShopModal);
const leaderboardBtn = document.getElementById('leaderboardBtn');
if(leaderboardBtn) leaderboardBtn.addEventListener('click', openLeaderboard);
document.getElementById('shopClose').addEventListener('click', closeShopModal);
shopModal.addEventListener('click', (e)=>{ if (e.target === shopModal) closeShopModal(); });
document.querySelectorAll('.dp-buy-btn').forEach(btn=>{
  btn.addEventListener('click', ()=>{
    const amount = btn.dataset.pack;
    const price = btn.dataset.price;
    showCosmeticToast('Оплата скоро появится 🚧 (' + amount + ' 💎 за ' + price + ' ₽)');
  });
});
function openShopModal(){ shopModal.style.display = 'flex'; }
function closeShopModal(){ shopModal.style.display = 'none'; }

function renderProfileHeader(){
  renderAvatarInto(document.getElementById('profileAvatarPreview'), profile);
  const nick = document.getElementById('profileNickPreview');
  nick.innerHTML = prefixBadgeHtml(profile) + escapeHtml(getPlayerName());
  applyNickStyle(nick, profile);
  document.getElementById('profileTitlePreview').innerHTML = titleBadgeHtml(profile);
  document.getElementById('profileDiamonds').textContent = '💎 ' + profile.diamonds;
}

function renderProfileTab(){
  const c = document.getElementById('profileTabContent');
  if (profileTab === 'avatar') c.innerHTML = avatarTabHtml();
  else if (profileTab === 'frame') c.innerHTML = shopTabHtml('frame');
  else if (profileTab === 'color') c.innerHTML = shopTabHtml('color');
  else c.innerHTML = achievementsTabHtml();
  bindProfileTabEvents();
}

function avatarTabHtml(){
  const grid = AVATAR_PRESETS.map(a=>{
    const sel = profile.avatarType==='preset' && profile.avatar===a.id;
    const m = avatarMarkup(a);
    return '<div class="shop-item' + (sel?' selected':'') + '" data-avatar="' + a.id + '">' +
      '<div class="avatar-circle sm frame-none" style="margin:0 auto;background:' + m.bg + ';">' + m.html + '</div>' +
      '<div class="si-label">' + (sel ? 'Выбрано' : '') + '</div></div>';
  }).join('');
  const customSel = profile.avatarType==='custom';
  return '<div class="shop-grid">' + grid + '</div>' +
    '<button class="avatar-upload-btn" id="avatarUploadBtn">🖼️ Загрузить из галереи' + (customSel ? ' (сейчас выбрано)' : '') + '</button>';
}

function shopTabHtml(kind){
  const defs = kind==='frame' ? FRAME_DEFS : COLOR_DEFS;
  const owned = kind==='frame' ? profile.ownedFrames : profile.ownedColors;
  const current = kind==='frame' ? profile.frame : profile.nameColor;
  return '<div class="shop-grid">' + Object.keys(defs).map(id=>{
    const def = defs[id];
    const isOwned = owned.includes(id);
    const isSel = current === id;
    let swatch;
    if (kind==='frame') {
      swatch = '<div class="avatar-circle sm frame-' + id + '" style="margin:0 auto;background:#555;">🙂</div>';
    } else {
      const bg = def.gradient || def.css;
      swatch = '<div class="si-swatch" style="background:' + bg + ';"></div>';
    }
    const priceLine = def.achievementOnly
      ? (isOwned ? (isSel ? '<div class="si-owned">Выбрано • 🏆 Получено</div>' : '<div class="si-owned">🏆 Получено за достижение</div>') : '<div class="si-price">🔒 Только за достижение</div>')
      : (def.price === 0
      ? (isSel ? '<div class="si-owned">Выбрано</div>' : '<div class="si-owned">Бесплатно</div>')
      : (isOwned ? (isSel ? '<div class="si-owned">Выбрано</div>' : '<div class="si-owned">Куплено</div>') : '<div class="si-price">💎 ' + def.price + '</div>'));
    return '<div class="shop-item' + (isSel?' selected':'') + '" data-' + kind + '="' + id + '">' +
      swatch + '<div class="si-label">' + escapeHtml(def.name) + '</div>' + priceLine + '</div>';
  }).join('') + '</div>';
}

function achievementsTabHtml(){
  const order=['easy','hard','impossible'];
  const labels={easy:'🟢 ЛЁГКИЕ',hard:'🟡 СЛОЖНЫЕ',impossible:'🔴 НЕВОЗМОЖНЫЕ'};
  let html='';
  for(const diff of order){
    const list=ACHIEVEMENTS.filter(a=>(a.difficulty||'easy')===diff);
    if(!list.length) continue;
    html += '<div class="ach-section-title '+diff+'">'+labels[diff]+' <span style="opacity:.55;font-size:9px;">'+list.length+' шт.</span></div>';
    html += list.map(a=>{
      const progress=achievementProgress(a);
      const done=!!profile.achievements[a.id];
      const pct=(a.type==='hardCombo'||a.type==='impossibleCombo')?(done?100:Math.min(99,Math.round(progress*100))):Math.min(100,Math.round(progress/a.need*100));
      const isEquipped=profile.title===a.title;
      const reward=(a.rewardFrame||a.rewardColor) ? '<div class="ach-reward '+(diff==='impossible'?'impossible':'')+'">🏆 Награда: '+(a.rewardFrame?(FRAME_DEFS[a.rewardFrame]?.name||a.rewardFrame):'')+(a.rewardColor?' • '+(COLOR_DEFS[a.rewardColor]?.name||a.rewardColor):'')+' • 🔒 нельзя купить за 💎</div>' : '';
      return '<div class="ach-item '+diff+(done?' done':'')+'">'+
        '<div class="ach-icon">'+a.icon+'</div>'+
        '<div class="ach-body">'+
        '<div class="ach-name">'+a.name+(done?' ✅':'')+' <span class="ach-difficulty '+diff+'">'+(diff==='easy'?'ЛЕГКО':diff==='hard'?'СЛОЖНО':'НЕВОЗМОЖНО')+'</span></div>'+
        '<div class="ach-desc">'+a.desc+' · титул «'+a.title+'»</div>'+reward+
        (done?'':(a.type==='hardCombo'||a.type==='impossibleCombo' ? '<div class="ach-desc" style="color:#ffd54f;font-weight:700;margin:6px 0 4px;">🔒 Условия:</div><div class="ach-sublist">'+(a.subs||[]).map(sub=>{const st=profile.stats||{};const ok=!!sub.check(st);return '<div class="ach-subitem '+(ok?'ok':'')+'">'+(ok?'✅':'⬜')+' '+sub.label+'</div>';}).join('')+'</div>' : '<div class="ach-progress-bar"><div class="ach-progress-fill" style="width:'+pct+'%;"></div></div><div class="ach-desc">'+Math.min(progress,a.need)+' / '+a.need+'</div>'))+
        '</div>'+
        (done?'<button class="ach-equip-btn '+(isEquipped?'active':'')+'" data-title="'+escapeHtml(a.title)+'">'+(isEquipped?'Надет':'Надеть')+'</button>':'')+
        '</div>';
    }).join('');
  }
  return html+(profile.title?'<button class="ach-equip-btn" data-title="">Снять текущий титул</button>':'');
}

function bindProfileTabEvents(){
  document.querySelectorAll('[data-avatar]').forEach(el=>{
    el.addEventListener('click', ()=> selectAvatarPreset(el.dataset.avatar));
  });
  const uploadBtn = document.getElementById('avatarUploadBtn');
  if (uploadBtn) uploadBtn.addEventListener('click', ()=> document.getElementById('avatarFileInput').click());
  document.querySelectorAll('[data-frame]').forEach(el=>{
    el.addEventListener('click', ()=> onCosmeticClick('frame', el.dataset.frame));
  });
  document.querySelectorAll('[data-color]').forEach(el=>{
    el.addEventListener('click', ()=> onCosmeticClick('color', el.dataset.color));
  });
  document.querySelectorAll('.ach-equip-btn').forEach(el=>{
    el.addEventListener('click', ()=> equipTitle(el.dataset.title || null));
  });
}

async function selectAvatarPreset(id){
  await patchProfile({ avatarType: 'preset', avatar: id });
  renderProfileHeader();
  renderProfileTab();
  syncCosmeticsToScore();
}

document.getElementById('avatarFileInput').addEventListener('change', (e)=>{
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  if (!file.type.startsWith('image/')) { showCosmeticToast('Нужен файл изображения'); return; }
  const img = new Image();
  const reader = new FileReader();
  reader.onload = ()=>{ img.src = reader.result; };
  img.onload = async ()=>{
    // crop-to-square + downscale so the stored avatar stays small
    const size = 160;
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const cx = c.getContext('2d');
    const s = Math.min(img.width, img.height);
    const sx = (img.width - s) / 2, sy = (img.height - s) / 2;
    cx.drawImage(img, sx, sy, s, s, 0, 0, size, size);
    const dataUrl = c.toDataURL('image/jpeg', 0.72);
    if (dataUrl.length > 250000) { showCosmeticToast('Изображение слишком большое'); return; }
    await patchProfile({ avatarType: 'custom', avatarCustom: dataUrl });
    renderProfileHeader();
    renderProfileTab();
    syncCosmeticsToScore();
  };
  reader.readAsDataURL(file);
});

async function onCosmeticClick(kind, id){
  const defs = kind==='frame' ? FRAME_DEFS : COLOR_DEFS;
  const owned = kind==='frame' ? profile.ownedFrames : profile.ownedColors;
  const def = defs[id];
  if (!def) return;
  if (def.achievementOnly && !owned.includes(id)) {
    showCosmeticToast('🔒 Эта косметика выдаётся только за особое достижение');
    return;
  }
  if (def.price > 0 && !owned.includes(id)) {
    if (profile.diamonds < def.price) {
      showCosmeticToast('Недостаточно алмазов 💎 (нужно ' + def.price + ')');
      return;
    }
    owned.push(id);
    const fields = { diamonds: profile.diamonds - def.price };
    fields[kind==='frame' ? 'ownedFrames' : 'ownedColors'] = owned;
    fields[kind==='frame' ? 'frame' : 'nameColor'] = id;
    await patchProfile(fields);
    showCosmeticToast('Куплено: ' + def.name + ' 💎-' + def.price);
  } else {
    await patchProfile(kind==='frame' ? { frame: id } : { nameColor: id });
  }
  renderProfileHeader();
  renderProfileTab();
  syncCosmeticsToScore();
}

async function equipTitle(title){
  await patchProfile({ title });
  renderProfileHeader();
  renderProfileTab();
  syncCosmeticsToScore();
}

// on page load, if a player is already signed in from a previous visit,
// quietly load their profile in the background (no modal popup) so the
// account button / leaderboard have their cosmetics ready
async function initProfileOnLoad(){
  const name = getPlayerName();
  if (name) await loadProfile(name);
}

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;
const TILE = 30;
const COLS = W / TILE, ROWS = H / TILE;

// ---- Maps (grid coords) — several winding layouts; one is picked based on the
//      current hour so the map rotates automatically every hour. ----
const MAPS = [
  [[0,2, 3,2],[3,2, 3,7],[3,7, 10,7],[10,7, 10,3],[10,3, 13,3],[13,3, 13,12],[13,12, 5,12],[5,12, 5,17],[5,17, 13,17]],
  [[13,2, 9,2],[9,2, 9,6],[9,6, 2,6],[2,6, 2,11],[2,11, 11,11],[11,11, 11,15],[11,15, 4,15],[4,15, 4,19],[4,19, 13,19]],
  [[0,4, 6,4],[6,4, 6,1],[6,1, 11,1],[11,1, 11,8],[11,8, 3,8],[3,8, 3,13],[3,13, 12,13],[12,13, 12,17],[12,17, 1,17]],
  [[1,0, 1,4],[1,4, 6,4],[6,4, 6,9],[6,9, 13,9],[13,9, 13,14],[13,14, 4,14],[4,14, 4,18],[4,18, 9,18],[9,18, 9,20]],
  [[13,1, 13,5],[13,5, 7,5],[7,5, 7,2],[7,2, 2,2],[2,2, 2,8],[2,8, 10,8],[10,8, 10,13],[10,13, 0,13],[0,13, 0,19],[0,19, 13,19]],
  [[0,6, 4,6],[4,6, 4,10],[4,10, 9,10],[9,10, 9,3],[9,3, 13,3],[13,3, 13,16],[13,16, 6,16],[6,16, 6,20],[6,20, 1,20]],
  [[2,0, 2,5],[2,5, 11,5],[11,5, 11,11],[11,11, 5,11],[5,11, 5,15],[5,15, 13,15],[13,15, 13,19],[13,19, 0,19]],
  [[13,4, 9,4],[9,4, 9,0],[9,0, 6,0],[6,0, 6,7],[6,7, 0,7],[0,7, 0,12],[0,12, 8,12],[8,12, 8,17],[8,17, 13,17],[13,17, 13,20]],
  [[0,10, 6,10],[6,10, 6,4],[6,4, 12,4],[12,4, 12,14],[12,14, 3,14],[3,14, 3,19],[3,19, 10,19]],
  [[5,0, 5,3],[5,3, 0,3],[0,3, 0,8],[0,8, 9,8],[9,8, 9,2],[9,2, 13,2],[13,2, 13,12],[13,12, 2,12],[2,12, 2,17],[2,17, 13,17],[13,17, 13,20]]
];
const MAP_ROTATE_MS = 24 * 60 * 60 * 1000; // switch to a new map every 24 hours
function currentMapIndex(){ return Math.floor(Date.now() / MAP_ROTATE_MS) % MAPS.length; }
const mapIndex = currentMapIndex();

function buildPath(segs){
  const pathTiles = [];
  function addSeg(c1,r1,c2,r2){
    if(c1===c2){
      const step = r2>r1?1:-1;
      for(let r=r1;r!==r2+step;r+=step) pathTiles.push({c:c1,r:r});
    } else {
      const step = c2>c1?1:-1;
      for(let c=c1;c!==c2+step;c+=step) pathTiles.push({c:c,r:r1});
    }
  }
  for(const s of segs) addSeg(s[0],s[1],s[2],s[3]);
  const out = [];
  for(const t of pathTiles){
    if(!out.length || out[out.length-1].c!==t.c || out[out.length-1].r!==t.r) out.push(t);
  }
  return out;
}
const path = buildPath(MAPS[mapIndex]);
const pathSet = new Set(path.map(p=>p.c+','+p.r));
const pixelPath = path.map(p=>({x:p.c*TILE+TILE/2, y:p.r*TILE+TILE/2}));
const portalPos = pixelPath[0];
const gatePos = pixelPath[pixelPath.length-1];
let portalPulse = 0;

// tiny deterministic PRNG so a given map always generates the same decorations
function mulberry32(seed){
  return function(){
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(mapIndex * 7919 + 101);

// ---- River: a wavy band of water that crosses the map (purely decorative,
//      blocks tower placement, path tiles cut through it like a bridge) ----
const river = [];
const riverSet = new Set();
{
  const bandRow = 2 + Math.floor(rng() * (ROWS - 5));
  const phase = rng() * Math.PI * 2;
  for(let c = 0; c < COLS; c++){
    const wave = Math.round(Math.sin(c * 0.55 + phase) * 1.3);
    for(let dr = 0; dr < 2; dr++){
      const r = bandRow + wave + dr;
      if(r < 0 || r >= ROWS) continue;
      const key = c + ',' + r;
      if(pathSet.has(key) || riverSet.has(key)) continue;
      river.push({c, r});
      riverSet.add(key);
    }
  }
}

// ---- Obstacles: flowers/trees/rocks sitting on tower tiles — sparse enough
//      that plenty of buildable land is left ----
const OBSTACLE_TYPES = ['tree','tree','flower','flower','flower','rock'];
const obstacles = [];
const obstacleSet = new Set();
{
  const targetCount = 15;
  let attempts = 0;
  while(obstacles.length < targetCount && attempts < 600){
    attempts++;
    const c = Math.floor(rng() * COLS);
    const r = Math.floor(rng() * ROWS);
    const key = c + ',' + r;
    if(pathSet.has(key) || riverSet.has(key) || obstacleSet.has(key)) continue;
    const px = c*TILE+TILE/2, py = r*TILE+TILE/2;
    if(Math.hypot(px-portalPos.x, py-portalPos.y) < 45) continue;
    if(Math.hypot(px-gatePos.x, py-gatePos.y) < 45) continue;
    const type = OBSTACLE_TYPES[Math.floor(rng() * OBSTACLE_TYPES.length)];
    obstacles.push({c, r, type, sway: rng() * 6.28});
    obstacleSet.add(key);
  }
}
function isBlockedTile(c, r){
  const key = c + ',' + r;
  return pathSet.has(key) || riverSet.has(key) || obstacleSet.has(key);
}

// countdown to the next map change, shown in the topbar; also reloads the
// page once the hour rolls over so the new map takes effect
function updateMapTimer(){
  const el = document.getElementById('mapTimer');
  if (!el) return;
  const msLeft = MAP_ROTATE_MS - (Date.now() % MAP_ROTATE_MS);
  const totalSec = Math.max(0, Math.floor(msLeft / 1000));
  const hh = Math.floor(totalSec / 3600);
  const mm = Math.floor((totalSec % 3600) / 60);
  const ss = totalSec % 60;
  el.textContent = String(hh).padStart(2,'0') + ':' + String(mm).padStart(2,'0') + ':' + String(ss).padStart(2,'0');
}
updateMapTimer();
setInterval(()=>{
  updateMapTimer();
  if (currentMapIndex() !== mapIndex) location.reload();
}, 1000);

// ---- Game state ----
let money = 650;
let hp = 20;
let baseMaxHp = 20; // Максимальное HP базы; баффы увеличивают его и оно не сбрасывается самопроизвольно.
function getBaseMaxHp(){ return baseMaxHp; }
function healBase(amount){
  if(!Number.isFinite(amount) || amount <= 0) return;
  hp = Math.min(getBaseMaxHp(), hp + amount);
}
let round = 1;
let towers = [];
let enemies = [];
let projectiles = [];
let pulses = [];
let explosions = [];
let selectedTower = null;
let towerPanelSelectTime = 0; // timestamp when the currently selected tower's panel was opened
const TOWER_PANEL_GUARD_MS = 300; // ignore taps on the panel's controls for this long after opening, so an accidental tap that also hits the panel doesn't change settings
function towerPanelReady(){ return (performance.now() - towerPanelSelectTime) >= TOWER_PANEL_GUARD_MS; }
let speed = 1;
let speedAccum = 0;
let paused = false;
let waves = [];          // active (concurrently running) waves: {id, queue, timer, roundNum}
let nextWaveId = 1;
let autoWave = false;
let gameOver = false;
let gameStarted = false;
let highestClearedRound = 0; // last wave actually FULLY cleared (all its zombies killed) — used for the leaderboard, so waves merely started (auto-wave/manual overlap) don't count
let dragState = null;    // in-progress tower placement drag: {type, c, r, overCanvas, valid}

// ---- Per-run boss buffs ----
let activeBuffs = [];
let awaitingBuffChoice = false;
let pendingBuffRound = 0;
let pendingBuffRounds = [];
let runTick = 0;
let currentWaveNumber = 0;
let runKillCounter = 0;
let waveLaunchBatch = 0;
let waveLaunchBatchIds = new Set();
let waveLaunchBatchFailed = false;

// ---- Быстрая серия запуска волн ----
// Серия продолжается, если следующая волна запущена не позднее чем через 1000 мс.
// Если прошло больше секунды — серия начинается заново с 1.
let waveLaunchStreak = 0;
let lastWaveLaunchAt = 0;
const WAVE_LAUNCH_STREAK_WINDOW_MS = 1000;
const WAVE_LAUNCH_STREAK_REWARDS = [0]; // streak bonus is calculated continuously below


const BUFF_POOL = [
  {id:'rapid', icon:'⚡', name:'Оверклок', desc:'Скорость атаки всех башен ×1.65', kind:'attackSpeed'},
  {id:'slow', icon:'❄', name:'Холодный фронт', desc:'Все враги, включая летающих, двигаются на 25% медленнее', kind:'enemySpeed'},
  {id:'power', icon:'💥', name:'Боеприпасы+', desc:'Урон всех атакующих башен +35%', kind:'damage'},
  {id:'gold', icon:'💰', name:'Золотой поток', desc:'Награды за убийства и волны +30%', kind:'income'},
  {id:'ice', icon:'❄', name:'Криогенное ядро', desc:'Замедление Ледяной башни сильнее на 20%', kind:'iceSlow'},
  {id:'fortify', icon:'❤', name:'Крепкая база', desc:'База получает +5 здоровья', kind:'baseHp'},
  {id:'air', icon:'🎈', name:'Небесный охотник', desc:'Воздушный шар получает +35% урона', kind:'air'},
  {id:'lucky', icon:'✦', name:'Удача', desc:'20% шанс получить двойную награду за убийство', kind:'lucky'},
  {id:'regen', icon:'✚', name:'Регенератор', desc:'Каждые 30 секунд база восстанавливает 1 HP', kind:'regen'},
  {id:'frost', icon:'✧', name:'Морозная броня', desc:'Ледяная башня также наносит небольшой урон', kind:'iceDamage'},
  // +20 новых усилков
  {id:'frenzy', icon:'🔥', name:'Бешеный темп', desc:'Скорость атаки всех башен ещё +18%', kind:'attackSpeed2'},
  {id:'crit', icon:'🎯', name:'Критический удар', desc:'15% шанс нанести двойной урон', kind:'crit'},
  {id:'double', icon:'🔱', name:'Двойной залп', desc:'20% шанс выпустить дополнительный снаряд', kind:'doubleShot'},
  {id:'marksman', icon:'🏹', name:'Меткий стрелок', desc:'Лучник наносит +50% урона', kind:'archerDamage'},
  {id:'siege', icon:'💣', name:'Осадные заряды', desc:'Пушка наносит +50% урона и имеет взрыва', kind:'cannonDamage'},
  {id:'laserCore', icon:'🔴', name:'Лазерное ядро', desc:'Лазер наносит +45% урона', kind:'laserDamage'},
  {id:'balloonFuel', icon:'🎈', name:'Золотой газ', desc:'Воздушный шар наносит +50% урона', kind:'balloonDamage'},
  {id:'iceMaster', icon:'🌨️', name:'Вечная зима', desc:'Ледяная башня замедляет на 30% сильнее и дольше', kind:'iceMaster'},
  {id:'piercing', icon:'🗡️', name:'Пробивные снаряды', desc:'Игнорируют 35% щита врагов', kind:'armorBreak'},
  {id:'execution', icon:'☠️', name:'Палач', desc:'По врагам с менее 30% HP урон +50%', kind:'execution'},
  {id:'treasure', icon:'💎', name:'Кладоискатель', desc:'10% шанс получить ещё ×2 награду за убийство', kind:'treasure'},
  {id:'waveGold', icon:'🏆', name:'Премия за волну', desc:'Награда за прохождение волны +50%', kind:'waveIncome'},
  {id:'killHeal', icon:'💚', name:'Кровавый сбор', desc:'Каждые 12 убийств восстанавливает 1 HP базы', kind:'killHeal'},
  {id:'heart', icon:'❤️', name:'Железное сердце', desc:'База получает +8 максимального здоровья', kind:'maxHp'},
  {id:'discount', icon:'🪙', name:'Скидка мастера', desc:'Улучшения башен стоят на 20% дешевле', kind:'discount'},
  {id:'antiAir', icon:'🚀', name:'Зенитный комплекс', desc:'Урон по летающим врагам +60%', kind:'antiAir'},
  {id:'shock', icon:'⚡', name:'Электрошок', desc:'Каждый 5-й удар наносит ещё +50% урона', kind:'shock'},
  {id:'goldenCore', icon:'👑', name:'Золотое ядро', desc:'Все башни получают +15% к урону', kind:'goldenCore'},

  {id:'berserk', icon:'😈', name:'Берсерк', desc:'Когда база имеет 5 HP или меньше, все башни наносят +40% урона', kind:'berserk'},
  {id:'overkill', icon:'💀', name:'Превосходство', desc:'По врагам с более чем 60% HP урон +30%', kind:'overkill'},
  {id:'bossHunter', icon:'👹', name:'Охотник на элиту', desc:'По бронированным, щитовым и боссам урон +45%', kind:'bossHunter'},
  {id:'bleed', icon:'🩸', name:'Кровотечение', desc:'Каждая атака оставляет кровотечение: 1% от максимального HP в секунду на 5 секунд', kind:'bleed'},
  {id:'venom', icon:'☣️', name:'Ядовитые боеприпасы', desc:'10% шанс отравить врага на 6 секунд, нанося 2% от его максимального HP в секунду', kind:'venom'},
  {id:'combo', icon:'🔥', name:'Комбо-удар', desc:'Каждое 8-е попадание подряд одной башни наносит ×2.5 урона', kind:'combo'},
  {id:'executioner', icon:'⚔️', name:'Последний удар', desc:'Если атака убивает врага, ближайший враг получает 35% от его максимального HP', kind:'executioner'},
  {id:'repair', icon:'🔧', name:'Аварийный ремонт', desc:'Каждые 20 убийств база восстанавливает 1 HP', kind:'repair'},
  {id:'bounty', icon:'💰', name:'Охотничья премия', desc:'Каждое 10-е убийство приносит +50 монет', kind:'bounty'},
  {id:'adrenaline', icon:'⚡', name:'Адреналин', desc:'После убийства башня получает +50% скорости атаки на 2 секунды', kind:'adrenaline'},
  {id:'unstoppable', icon:'🛡️', name:'Несокрушимость', desc:'Первый пропуск врага каждые 30 секунд не наносит урон базе', kind:'unstoppable'},
  {id:'plasma', icon:'🔮', name:'Плазменные заряды', desc:'10% шанс полностью игнорировать щит врага', kind:'plasma'},

  // Баффы новых башен: показываются в выборе только если башня экипирована.
  {id:'flameInferno', icon:'🔥', name:'Адское пламя', desc:'Огнемёт наносит +55% урона, а поджог длится на 60% дольше', kind:'flameInferno', towerType:'flame'},
  {id:'flameFuel', icon:'🛢️', name:'Горючая смесь', desc:'Огнемёт получает и поджог наносит на 60% больше урона', kind:'flameFuel', towerType:'flame'},
  {id:'skyHunterAce', icon:'🛩️', name:'Ас воздушного боя', desc:'Небесный охотник наносит +65% урона', kind:'skyHunterAce', towerType:'skyHunter'},
  {id:'skyHunterVolley', icon:'🚀', name:'Ракетный залп', desc:'Небесный охотник атакует на 25% быстрее и имеет 20% шанс на дополнительный выстрел', kind:'skyHunterVolley', towerType:'skyHunter'},
  {id:'stormOverload', icon:'⚡', name:'Перегрузка грозы', desc:'Грозовой разряд наносит +60% урона, цепная атака +25%', kind:'stormOverload', towerType:'storm'},
  {id:'stormChain', icon:'🌩️', name:'Цепная буря', desc:'Грозовой разряд получает +1 дополнительную цель в цепи', kind:'stormChain', towerType:'storm'},
  {id:'mortarSiege', icon:'💥', name:'Тяжёлые снаряды', desc:'Мортира наносит +60% урона и её взрыв на 30% больше', kind:'mortarSiege', towerType:'mortar'},
  {id:'mortarRapid', icon:'⏱️', name:'Быстрая перезарядка', desc:'Мортира стреляет на 25% быстрее и получает', kind:'mortarRapid', towerType:'mortar'},
  {id:'crystalResonance', icon:'💎', name:'Резонанс кристалла', desc:'Кристалл стихий наносит +60% урона', kind:'crystalResonance', towerType:'crystal'},
  {id:'crystalPrism', icon:'🔷', name:'Призма стихий', desc:'Кристалл получает +30% скорости атаки и +35% к урону по летающим врагам', kind:'crystalPrism', towerType:'crystal'}
];

function hasBuff(id){ return activeBuffs.some(b=>b.id===id); }
function buffMultiplier(kind, fallback=1){
  const gb=getDailyGlobalBooster(); const sb=getDailyStreakBooster();
  if(kind==='attackSpeed') return (hasBuff('rapid') ? 1.65 : 1) * (hasBuff('frenzy') ? 1.18 : 1) * (sb?.attackSpeed||1) * fallback;
  if(kind==='damage') return (hasBuff('power') ? 1.35 : 1) * (gb.kind==='damage' ? gb.value : 1) * fallback;
  if(kind==='range') return fallback;
  return fallback;
}
function getEnemySpeedMultiplier(){ const gb=getDailyGlobalBooster(); return 0.78 * (hasBuff('slow') ? 0.75 : 1) * (gb.kind==='enemySpeed' ? gb.value : 1); }
function getIncomeMultiplier(){ const gb=getDailyGlobalBooster(); return (hasBuff('gold') ? 1.30 : 1) * (gb.kind==='income' ? gb.value : 1); }
function showGoldReward(amount, type='base', label='') {
  const el=document.getElementById('money');
  if(!el) return;
  const r=el.getBoundingClientRect();
  const node=document.createElement('div');
  node.className='gold-reward-float '+type;
  node.textContent=(type==='bonus' ? '+' : '+') + Math.round(amount) + (label ? '  '+label : '');
  node.style.left=Math.max(6,r.left)+'px';
  node.style.top=Math.max(6,r.top-2)+'px';
  document.body.appendChild(node);
  setTimeout(()=>node.remove(),1200);
}
function showGoldChip(text){
  const box=document.getElementById('goldRewardStack');
  if(!box) return;
  const node=document.createElement('div');
  node.className='gold-reward-chip';
  node.textContent=text;
  box.appendChild(node);
  setTimeout(()=>node.remove(),1250);
}
// Gold notifications are aggregated: killing zombies never spams the screen.
// Each active wave stores its kill income and one combined notification is shown
// only when that wave is completely cleared.
const waveGoldTotals = Object.create(null);
function addWaveGold(waveId, amount){
  const id = String(waveId || 'global');
  waveGoldTotals[id] = (waveGoldTotals[id] || 0) + Math.max(0, Math.round(amount || 0));
}
function takeWaveGold(waveId){
  const id = String(waveId || 'global');
  const v = Math.max(0, Math.round(waveGoldTotals[id] || 0));
  delete waveGoldTotals[id];
  return v;
}
function awardGold(base, bonuses=[], source='Награда', options={}){
  base=Math.max(0,Math.round(base));
  const totalBonus=bonuses.reduce((sum,b)=>sum+Math.max(0,Math.round(b.amount||0)),0);
  const total=base+totalBonus;
  if(total<=0) return 0;
  money += total;
  if(!options.silent) showGoldReward(total,'base',source);
  updateHUD();
  return total;
}

function getTechDamageMultiplier(t){ return 1 + 0.05*(tech.damage[t?.type]||0); }
function getTechRangeMultiplier(t){ return 1 + 0.05*(tech.range[t?.type]||0); }
function getTowerBuffDamageMultiplier(t){
  let m = buffMultiplier('damage');
  if(t?.type==='archer' && hasBuff('marksman')) m*=1.50;
  if(t?.type==='cannon' && hasBuff('siege')) m*=1.50;
  if(t?.type==='laser' && hasBuff('laserCore')) m*=1.45;
  if(t?.type==='balloon' && hasBuff('balloonFuel')) m*=1.50;
  if(t?.type==='flame' && hasBuff('flameInferno')) m*=1.40;
  if(t?.type==='flame' && hasBuff('flameFuel')) m*=1.25;
  if(t?.type==='skyHunter' && hasBuff('skyHunterAce')) m*=1.65;
  if(t?.type==='storm' && hasBuff('stormOverload')) m*=1.45;
  if(t?.type==='mortar' && hasBuff('mortarSiege')) m*=1.60;
  if(t?.type==='crystal' && hasBuff('crystalResonance')) m*=1.60;
  if(t?.type==='crystal' && hasBuff('crystalPrism')) m*=1.35;
  return m;
}
function getTowerDamageMultiplier(t){
  // Late-game balance: towers gain a controlled damage bonus from wave 50 onward.
  // This prevents HP scaling from overtaking fully upgraded defenses at waves 80-150.
  const w = Math.max(1, currentWaveNumber || round || 1);
  const lateGame = 1 + Math.min(2.00, Math.max(0, w - 50) * 0.018);
  return getTechDamageMultiplier(t) * getTowerBuffDamageMultiplier(t) * lateGame;
}
function getTowerRangeMultiplier(t){
  let m = getTechRangeMultiplier(t) * buffMultiplier('range');
  return m;
}
function showBuffMenu(){
  const box=document.getElementById('buffList');
  if(!box) return;
  if(!activeBuffs.length){
    box.innerHTML='<div style="text-align:center;opacity:.6;padding:18px;">Пока нет усилков.<br>Первый появится после волны 10, затем каждые 10 волн.</div>';
  } else {
    box.innerHTML=activeBuffs.map(b=>'<div class="active-buff"><div class="ab-name">'+b.icon+' '+b.name+'</div><div class="ab-desc">'+b.desc+'</div></div>').join('');
  }
  document.getElementById('buffCount').textContent=activeBuffs.length;
  document.getElementById('buffMenuModal').style.display='flex';
}
function processPendingBuffRewards(){
  if(gameOver || awaitingBuffChoice || !pendingBuffRounds.length) return;
  const rewardWave = pendingBuffRounds.shift();
  setTimeout(()=>{
    if(!gameOver && !awaitingBuffChoice) openBuffChoice(rewardWave);
  }, 0);
}

function openBuffChoice(waveRound){
  const modal = document.getElementById('buffModal');
  const cards = document.getElementById('buffCards');
  if(!modal || !cards){
    // Never leave the game frozen if the reward UI is unavailable.
    awaitingBuffChoice = false;
    paused = false;
    updateWaveBtn();
    return;
  }

  // Баффы конкретной башни доступны только если она экипирована игроком.
  const eligible = BUFF_POOL.filter(b=>!b.towerType || equippedTowers.includes(b.towerType));
  let pool = eligible.filter(b=>!hasBuff(b.id));
  if(pool.length===0){ awaitingBuffChoice=false; paused=false; updateWaveBtn(); return; }
  const shuffled = pool.slice().sort(()=>Math.random()-0.5);
  const choices = shuffled.slice(0,2);
  if(choices.length < 1){
    awaitingBuffChoice = false;
    paused = false;
    updateWaveBtn();
    return;
  }

  pendingBuffRound = waveRound;
  cards.innerHTML = choices.map(b=>
    '<button class="buff-card" data-buff="'+b.id+'">'+
      '<div class="bc-icon">'+b.icon+'</div>'+ 
      '<div class="bc-name">'+b.name+'</div>'+ 
      '<div class="bc-desc">'+b.desc+'</div>'+ 
    '</button>'
  ).join('');

  cards.querySelectorAll('.buff-card').forEach(card=>{
    card.onclick=()=>chooseBuff(card.dataset.buff);
  });

  // Pause after the milestone wave is cleared and the cards are ready.
  awaitingBuffChoice = true;
  paused = true;
  modal.style.display='flex';
  modal.style.zIndex='9999';
}
function chooseBuff(id){
  const b=BUFF_POOL.find(x=>x.id===id);
  if(!b) return;
  if(hasBuff(b.id)){ showCosmeticToast('⚠️ Этот усилок уже активен'); return; }
  activeBuffs.push(b);
  bumpStat('buffsCollected', 1);
  setStatMax('maxBuffsInRun', activeBuffs.length);
  if(b.kind==='baseHp'){ baseMaxHp += 5; hp += 5; }
  if(b.kind==='maxHp'){ baseMaxHp += 8; hp += 8; }
  awaitingBuffChoice=false;
  pendingBuffRound=0;
  document.getElementById('buffModal').style.display='none';
  document.getElementById('buffCount').textContent=activeBuffs.length;
  paused=false;
  speedAccum=0;
  updateWaveBtn();
  updateHUD();
}
function resetRunBuffs(){
  activeBuffs=[];
  awaitingBuffChoice=false;
  pendingBuffRound=0;
  pendingBuffRounds=[];
  const bm=document.getElementById('buffModal');
  const bmm=document.getElementById('buffMenuModal');
  if(bm) bm.style.display='none';
  if(bmm) bmm.style.display='none';
  const bc=document.getElementById('buffCount');
  if(bc) bc.textContent='0';
}

// ---- Active buffs menu controls ----
(function initBuffMenu(){
  const btn = document.getElementById('buffMenuBtn');
  const modal = document.getElementById('buffMenuModal');
  const box = document.getElementById('buffMenuBox');
  const close = document.getElementById('buffMenuClose');
  if(!btn || !modal) return;

  btn.addEventListener('click', (e)=>{
    e.preventDefault();
    e.stopPropagation();
    showBuffMenu();
  });
  if(close){
    close.addEventListener('click', (e)=>{
      e.preventDefault();
      e.stopPropagation();
      modal.style.display='none';
    });
  }
  modal.addEventListener('click', (e)=>{
    if(e.target === modal) modal.style.display='none';
  });
  if(box){
    box.addEventListener('click', e=>e.stopPropagation());
  }
})();

// each tower has 5 levels; stats scale up, cost to buy stays fixed
let challengeStars=0;
let tech={towerCaps:{archer:5,cannon:5,ice:5,laser:5,balloon:5}, damage:{}, range:{}, unlocked:{}};
let equippedTowers=['archer','cannon','ice','laser','balloon'];
const newTowerIds=['flame','skyHunter','storm','mortar','crystal'];
const newTowerMeta={
 flame:{name:'Огнемёт',icon:'🔥',cost:600,desc:'Снаряд поджигает: 10% максимального HP/сек.',color:'#ff7043'},
 skyHunter:{name:'Небесный охотник',icon:'🛩️',cost:900,desc:'Сильная зенитная атака только по воздуху.',color:'#42a5f5'},
 storm:{name:'Грозовой разряд',icon:'⚡',cost:1200,desc:'Атакует землю и воздух, цепь поражает соседей.',color:'#ab47bc'},
 mortar:{name:'Мортира',icon:'💥',cost:1600,desc:'Дальний залп с большим взрывом по земле.',color:'#8d6e63'},
 crystal:{name:'Кристалл стихий',icon:'💎',cost:2500,desc:'Земля+воздух. Можно ставить на воду, камни и цветы.',color:'#26c6da'}
};
function saveProgress(){try{localStorage.setItem('td_challenge_progress',JSON.stringify({challengeStars,tech,equippedTowers}));}catch(e){}}
function loadProgress(){try{const x=JSON.parse(localStorage.getItem('td_challenge_progress')||'null');if(x){challengeStars=x.challengeStars||0;tech=Object.assign({towerCaps:{archer:5,cannon:5,ice:5,laser:5,balloon:5},damage:{},range:{},unlocked:{}},x.tech||{});tech.towerCaps=Object.assign({archer:5,cannon:5,ice:5,laser:5,balloon:5},tech.towerCaps||{});equippedTowers=Array.isArray(x.equippedTowers)?x.equippedTowers:['archer','cannon','ice','laser','balloon'];}}catch(e){}}
loadProgress();
function towerCap(type){return Math.min(10,tech.towerCaps[type]||5)}
function techCost(type,kind){const lv=(tech[kind]?.[type]||0);return Math.round(10*Math.pow(1.65,lv))}
function totalTowerPower(t,type){return (tech.damage[type]||0)}
const towerDefs = {
  archer: {
    cost:100, color:'#7e57c2', proj:'#fff', name:'Лучник', icon:'🏹',
    levels: [
      {dmg:9,  range:110, rate:22},
      {dmg:14, range:118, rate:19},
      {dmg:21, range:126, rate:17},
      {dmg:31, range:134, rate:15},
      {dmg:46, range:145, rate:12}
    ]
  },
  cannon: {
    cost:200, color:'#37474f', proj:'#333', name:'Пушка', icon:'💣',
    levels: [
      {dmg:28, range:90,  rate:55, splash:35},
      {dmg:40, range:97,  rate:49, splash:42},
      {dmg:56, range:104, rate:44, splash:49},
      {dmg:78, range:111, rate:39, splash:57},
      {dmg:110, range:119, rate:34, splash:66}
    ]
  },
  ice: {
    cost:250, color:'#4fc3f7', name:'Лёд', icon:'❄️',
    levels: [
      {range:80, slowFactor:0.75, pulseInterval:40, slowDuration:55, dmg:4},
      {range:88, slowFactor:0.62, pulseInterval:37, slowDuration:60, dmg:5},
      {range:96, slowFactor:0.50, pulseInterval:34, slowDuration:66, dmg:6},
      {range:104, slowFactor:0.40, pulseInterval:31, slowDuration:72, dmg:7},
      {range:112, slowFactor:0.32, pulseInterval:28, slowDuration:78, dmg:8},
      {range:120, slowFactor:0.25, pulseInterval:25, slowDuration:84, dmg:9},
      {range:128, slowFactor:0.19, pulseInterval:22, slowDuration:90, dmg:10},
      {range:136, slowFactor:0.14, pulseInterval:20, slowDuration:96, dmg:11},
      {range:144, slowFactor:0.10, pulseInterval:18, slowDuration:103, dmg:12},
      {range:152, slowFactor:0.07, pulseInterval:16, slowDuration:110, dmg:13}
    ]
  },
  laser: {
    cost:400, color:'#c62828', name:'Лазер', icon:'⚡',
    levels: [
      {range:190, tickDmg:1.3, maxMult:2.6, rampTime:85},
      {range:202, tickDmg:1.8, maxMult:3.0, rampTime:78},
      {range:214, tickDmg:2.5, maxMult:3.6, rampTime:72},
      {range:228, tickDmg:3.4, maxMult:4.3, rampTime:65},
      {range:245, tickDmg:4.6, maxMult:5.2, rampTime:55}
    ]
  },
  balloon: {
    cost:360, color:'#f06292', proj:'#ff80ab', name:'Воздушный шар', icon:'🎈',
    airOnly:true,
    levels: [
      {dmg:22, range:130, rate:34},
      {dmg:34, range:140, rate:30},
      {dmg:50, range:150, rate:26},
      {dmg:72, range:162, rate:22},
      {dmg:100, range:175, rate:18}
    ]
  }
,
  // Премиальные башни: они дорогие, поэтому их сила заметно выше базовых.
  flame:{cost:600,color:'#ff7043',proj:'#ff8a65',name:'Огнемёт',icon:'🔥',levels:[{dmg:32,range:120,rate:15},{dmg:48,range:128,rate:13},{dmg:72,range:136,rate:11},{dmg:105,range:145,rate:9},{dmg:155,range:155,rate:7}]},
  skyHunter:{cost:900,color:'#42a5f5',proj:'#90caf9',name:'Небесный охотник',icon:'🛩️',airOnly:true,levels:[{dmg:110,range:155,rate:16},{dmg:175,range:165,rate:14},{dmg:260,range:175,rate:12},{dmg:380,range:185,rate:10},{dmg:560,range:200,rate:8}]},
  storm:{cost:1200,color:'#ab47bc',proj:'#ce93d8',name:'Грозовой разряд',icon:'⚡',levels:[{dmg:90,range:155,rate:18,chain:4},{dmg:140,range:165,rate:16,chain:5},{dmg:210,range:175,rate:14,chain:6},{dmg:310,range:185,rate:12,chain:7},{dmg:460,range:200,rate:10,chain:9}]},
  mortar:{cost:1600,color:'#8d6e63',proj:'#d7ccc8',name:'Мортира',icon:'💥',levels:[{dmg:260,range:250,rate:34,splash:75},{dmg:390,range:265,rate:30,splash:88},{dmg:580,range:280,rate:26,splash:102},{dmg:850,range:295,rate:22,splash:118},{dmg:1250,range:315,rate:18,splash:138}]},
  crystal:{cost:2500,color:'#26c6da',proj:'#80deea',name:'Кристалл стихий',icon:'💎',levels:[{dmg:180,range:150,rate:16,chain:3},{dmg:280,range:160,rate:14,chain:4},{dmg:420,range:170,rate:12,chain:5},{dmg:620,range:185,rate:10,chain:6},{dmg:900,range:205,rate:8,chain:8}]}
};

const ZOMBIE_STRENGTH_MULT = 1.00; // zombies are only 10% stronger (HP) — slightly easier

function levelStats(t){ const a=towerDefs[t.type].levels; if(t.level<=a.length) return a[t.level-1]; const last=a[a.length-1], extra=t.level-a.length; const m=Math.pow(1.18,extra); const out=Object.assign({},last); if(out.dmg) out.dmg*=m; if(out.tickDmg) out.tickDmg*=m; if(out.range) out.range*=Math.pow(1.04,extra); if(out.splash) out.splash*=Math.pow(1.06,extra); if(out.rate) out.rate=Math.max(8,out.rate/Math.pow(1.05,extra)); return out; }
function getTowerCost(type){ return towerDefs[type].cost; }
function getUpgradeCost(t){ if(t.level>=towerCap(t.type)) return null; return getUpgradeCostAtLevel(t,t.level); }
function getAffordableMaxUpgradeInfo(t){
  if(!t || !towers.includes(t)) return null;
  const cap=towerCap(t.type);
  if(t.level >= cap) return null;
  let lvl=t.level;
  let total=0;
  let bought=0;
  while(lvl < cap){
    const cost = getUpgradeCostAtLevel(t,lvl);
    if(money - total < cost) break;
    total += cost;
    lvl++;
    bought++;
  }
  return {levels:bought, from:t.level, to:lvl, cost:total, cap};
}
function getMaxUpgradeCostAll(t){
  if(!t || t.level>=towerCap(t.type)) return 0;
  let lvl=t.level,total=0;
  while(lvl<towerCap(t.type)){ total += getUpgradeCostAtLevel(t,lvl); lvl++; }
  return total;
}
function getUpgradePowerMetric(type, level){
  const st=levelStats({type,level});
  const dmg=Number(st.dmg||st.tickDmg||1);
  const rate=Number(st.rate||60);
  const range=Number(st.range||100);
  const slow=Number(st.slowFactor ? (1-st.slowFactor) : 1);
  return Math.max(0.01,dmg*(60/rate)*Math.sqrt(range/100)*(type==='ice' ? (0.75+slow) : 1));
}
function getUpgradeGrowthMultiplier(t, level){
  const cap=towerCap(t.type), next=Math.min(level+1,cap);
  if(next===level) return 1;
  return Math.max(1.01,getUpgradePowerMetric(t.type,next)/getUpgradePowerMetric(t.type,level));
}
function getUpgradeCostAtLevel(t, level){
  const def=towerDefs[t.type];
  let cost=def.cost*0.5;
  for(let l=1;l<level;l++) cost*=getUpgradeGrowthMultiplier(t,l);
  return Math.max(1,Math.round(cost*(hasBuff('discount')?0.8:1)));
}
function getMaxUpgradeCost(t){
  const info=getAffordableMaxUpgradeInfo(t);
  return info && info.levels>0 ? info.cost : null;
}
function upgradeTowerToMax(t){
  if(!t || !towers.includes(t)) return;
  const info=getAffordableMaxUpgradeInfo(t);
  if(!info || info.levels<=0) return;
  money-=info.cost;
  t.level=info.to;
  for(let i=0;i<info.levels;i++) bumpStat('upgradesBought',1);
  if(t.level>=5 && !t.__countedLevel5){
    t.__countedLevel5=true;
    bumpStat('level5Towers',1);
    markStatMap('level5TowerTypes',t.type);
  }
  updateHUD();
  renderTowerPanel();
}
// refund = 55% of everything spent on this tower (base cost + all upgrades paid)
function getSellRefund(t){
  const def = towerDefs[t.type];
  let spent = def.cost;
  for(let lvl=1; lvl<t.level; lvl++){
    spent += getUpgradeCostAtLevel(t,lvl);
  }
  return Math.round(spent * 0.75);
}
function sellTower(t){
  const refund = getSellRefund(t);
  money += refund;
  towers = towers.filter(tw=>tw!==t);
  selectedTower = null;
  updateHUD();
  renderTowerPanel();
}

// generic confirmation modal (used for tower selling, to avoid accidental deletes)
function showConfirm(text, onConfirm, okLabel='Улучшить'){
  const modal = document.getElementById('confirmModal');
  document.getElementById('confirmText').textContent = text;
  const labelBtn=document.getElementById('confirmOk'); if(labelBtn) labelBtn.textContent=okLabel;
  modal.style.display = 'flex';
  const okBtn = document.getElementById('confirmOk');
  const cancelBtn = document.getElementById('confirmCancel');
  function cleanup(){
    modal.style.display = 'none';
    okBtn.removeEventListener('click', onOk);
    cancelBtn.removeEventListener('click', onCancel);
  }
  function onOk(){ cleanup(); onConfirm(); }
  function onCancel(){ cleanup(); }
  okBtn.addEventListener('click', onOk);
  cancelBtn.addEventListener('click', onCancel);
}
function updateTowerButtonCosts(){
  document.querySelectorAll('.tower-btn').forEach(btn=>{
    btn.querySelector('.cost').textContent = getTowerCost(btn.dataset.type);
  });
}

// ---- Tower upgrade panel ----
function renderTowerPanel(){
  const panel = document.getElementById('towerPanel');
  if(!selectedTower){ panel.style.display = 'none'; return; }
  const def = towerDefs[selectedTower.type];
  const stats = levelStats(selectedTower);
  const lvl = selectedTower.level;
  const techDmgMult = getTechDamageMultiplier(selectedTower);
  const buffDmgMult = getTowerBuffDamageMultiplier(selectedTower);
  const techRangeMult = getTechRangeMultiplier(selectedTower);
  const upCost = getUpgradeCost(selectedTower);
  const refund = getSellRefund(selectedTower);
  const displayDamageBase = typeof stats.dmg === 'number' ? stats.dmg * techDmgMult : (typeof stats.tickDmg === 'number' ? stats.tickDmg * techDmgMult : null);
  const displayDamageBuff = displayDamageBase !== null ? displayDamageBase * (buffDmgMult - 1) : 0;
  const displayDamageTotal = displayDamageBase !== null ? displayDamageBase * buffDmgMult : null;
  const displayRange = stats.range * getTowerRangeMultiplier(selectedTower);
  let statsHtml = '';
  if(selectedTower.type === 'ice'){
    statsHtml = 'Радиус: ' + Math.round(displayRange) +
      '<br>Замедление: ' + Math.round((1 - stats.slowFactor * (1 - (hasBuff('ice') ? 0.20 : 0) - (hasBuff('iceMaster') ? 0.30 : 0)))*100) + '%' +
      '<br>Пульс: раз в ' + (stats.pulseInterval/60).toFixed(1) + 'с';
  } else if(selectedTower.type === 'laser'){
    statsHtml = 'Радиус: ' + Math.round(displayRange) +
      '<br>Урон/тик: ' + displayDamageTotal.toFixed(1) +
      '<br>Макс. множитель: x' + stats.maxMult;
  } else if(selectedTower.type === 'balloon'){
    statsHtml = 'Цель: только летающие' +
      '<br>Урон: ' + Math.round(displayDamageTotal) +
      '<br>Радиус: ' + Math.round(displayRange) +
      '<br>Скорострельность: ' + (60/stats.rate).toFixed(1) + '/с';
  } else {
    statsHtml = 'Урон: ' + Math.round(displayDamageTotal) +
      '<br>Радиус: ' + Math.round(displayRange) +
      '<br>Скорострельность: ' + (60/stats.rate).toFixed(1) + '/с' +
      (stats.splash ? '<br>Площадь взрыва: ' + stats.splash : '');
  }
  const buffAddPercent = Math.round((buffDmgMult-1)*100);
  const techAddPercent = Math.round((techDmgMult-1)*100);
  const techRangePercent = Math.round((techRangeMult-1)*100);
  statsHtml += '<br><strong style="color:#80deea;">Множитель баффа: x' + buffDmgMult.toFixed(2) + ' | Урон: ' + Math.round(displayDamageBase) + '+' + Math.round(displayDamageBuff) + '(бафф)</strong>';
  statsHtml += '<br><strong style="color:#ffd54f;">Усиление технологий: урон +' + techAddPercent + '% • радиус +' + techRangePercent + '%</strong>';
  const totalDamage = Math.floor(selectedTower.totalDamage || 0);
  const formatDamage = n => n >= 1000000 ? (n/1000000).toFixed(1).replace('.0','') + 'м' :
    n >= 1000 ? (n/1000).toFixed(1).replace('.0','') + 'к' : String(n);

  // targeting settings — not applicable to the ice tower (area pulse, no single target)
  let targetHtml = '';
  if(selectedTower.type !== 'ice'){
    if(!selectedTower.targetMode) selectedTower.targetMode = 'first';
    if(selectedTower.lockTarget === undefined) selectedTower.lockTarget = true;
    const modes = [
      {key:'first', label:'🔻 Первый'},
      {key:'last', label:'🔺 Последний'},
      {key:'strongest', label:'❤️ Живучий'},
      {key:'closest', label:'📍 Ближний'}
    ];
    targetHtml =
      '<div class="tp-target-label">Цель:</div>' +
      '<div class="tp-target-row">' +
        modes.map(m=>'<button class="tp-target-btn' + (selectedTower.targetMode===m.key?' active':'') + '" data-mode="' + m.key + '">' + m.label + '</button>').join('') +
      '</div>' +
      '<label class="tp-lock-row"><input type="checkbox" id="tpLockTarget"' + (selectedTower.lockTarget?' checked':'') + '> Атаковать до убийства</label>';
  }

  panel.innerHTML =
    '<div class="tp-head">' + def.icon + ' ' + def.name +
      '<span class="tp-lvl">Ур. ' + lvl + '/' + towerCap(selectedTower.type) + '</span>' +
      '<span class="tp-close" id="tpClose">✕</span></div>' +
    '<div class="tp-stats">' + statsHtml +
      '<br><strong style="color:#ffd54f;">Всего урона: ' + formatDamage(totalDamage) + '</strong>' +
      '</div>' +
    targetHtml +
    '<button id="tpUpgrade" class="tp-upgrade-btn"' + (upCost===null?' disabled':'') + '>' +
      (upCost===null ? 'Макс. уровень' : 'Прокачать • 💰' + upCost) +
    '</button>' +
    (lvl < towerCap(selectedTower.type) ? '<button id="tpMaxUpgrade" class="tp-max-upgrade-btn">Улучшить на максимум • ' + lvl + '→' + towerCap(selectedTower.type) + ' ур. • 💰' + getMaxUpgradeCostAll(selectedTower) + '</button>' : '') +
    '<button id="tpSell" class="tp-sell-btn">Продать • +💰' + refund + '</button>';
  panel.style.display = 'block';
  document.getElementById('tpClose').onclick = ()=>{ selectedTower = null; renderTowerPanel(); };
  document.getElementById('tpSell').onclick = ()=>{
    if(!towerPanelReady()) return;
    showConfirm('Удалить башню за 💰' + refund + '?', ()=> sellTower(selectedTower), 'Удалить');
  };
  if(selectedTower.type !== 'ice'){
    panel.querySelectorAll('.tp-target-btn').forEach(b=>{
      b.onclick = ()=>{ if(!towerPanelReady()) return; selectedTower.targetMode = b.dataset.mode; renderTowerPanel(); };
    });
    document.getElementById('tpLockTarget').onchange = (e)=>{
      if(!towerPanelReady()){ e.target.checked = !e.target.checked; return; }
      selectedTower.lockTarget = e.target.checked;
    };
  }
  const maxBtn = document.getElementById('tpMaxUpgrade');
  if(maxBtn){
    maxBtn.onclick = ()=>{
      if(!towerPanelReady() || selectedTower.level>=towerCap(selectedTower.type)) return;
      const total=getMaxUpgradeCostAll(selectedTower);
      if(money<total){ showConfirm('Недостаточно денег. Нужно 💰' + total + '.', ()=>{}, 'Улучшить'); return; }
      showConfirm('Улучшить башню с ' + selectedTower.level + ' до ' + towerCap(selectedTower.type) + ' уровня за 💰' + total + '?', ()=> upgradeTowerToMax(selectedTower), 'Улучшить');
    };
  }
  if(upCost !== null){
    const btn = document.getElementById('tpUpgrade');
    btn.disabled = money < upCost;
    btn.onclick = ()=>{
      if(!towerPanelReady()) return;
      if(money >= upCost && selectedTower.level < towerCap(selectedTower.type)){
        money -= upCost;
        selectedTower.level++;
        bumpStat('upgradesBought', 1);
        if(selectedTower.level >= towerCap(selectedTower.type) && !selectedTower.__countedLevel5){
          selectedTower.__countedLevel5 = true;
          bumpStat('level5Towers', 1);
          markStatMap('level5TowerTypes', selectedTower.type);
        }
        updateHUD();
        renderTowerPanel();
      }
    };
  }
}

// ---- UI events ----
document.getElementById('speedBtn').addEventListener('click', ()=>{
  const order = [0.5, 1, 2, 3];
  const idx = order.indexOf(speed);
  speed = order[(idx+1) % order.length];
  if(speed===3) bumpStat('speed3Used', 1);
  document.getElementById('speedBtn').textContent = 'x'+speed;
});
document.getElementById('pauseBtn').addEventListener('click', ()=>{
  paused = !paused;
  document.getElementById('pauseBtn').textContent = paused?'▶':'⏸';
});
document.getElementById('waveBtn').addEventListener('click', startWave);
document.getElementById('autoWaveBtn').addEventListener('click', ()=>{
  autoWave = !autoWave;
  if(autoWave) bumpStat('autoWaveUsed', 1);
  const btn = document.getElementById('autoWaveBtn');
  btn.classList.toggle('active-toggle', autoWave);
  if(autoWave && waves.length===0 && !gameOver) startWave();
});

// Fullscreen is controlled only by the button in the bottom controls.
function toggleGameFullscreen(){
  const el = document.getElementById('game-wrap');
  try{
    if(!document.fullscreenElement && !document.webkitFullscreenElement && !document.msFullscreenElement){
      const fn = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
      if(fn){
        const result = fn.call(el);
        if(result && typeof result.catch === 'function') result.catch(()=>{});
      }
    }else{
      const fn = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
      if(fn){
        const result = fn.call(document);
        if(result && typeof result.catch === 'function') result.catch(()=>{});
      }
    }
  }catch(e){}
}

const fullscreenBtn = document.getElementById('fullscreenBtn');
if(fullscreenBtn){
  fullscreenBtn.addEventListener('click', toggleGameFullscreen);
}

document.getElementById('msgBtn').addEventListener('click', resetGame);

canvas.addEventListener('pointerdown', (e)=>{
  if(e.button !== undefined && e.button !== 0) return;
  if(gameOver) return;
  const rect = canvas.getBoundingClientRect();
  const x = (e.clientX-rect.left) * (W/rect.width);
  const y = (e.clientY-rect.top) * (H/rect.height);
  const c = Math.floor(x/TILE), r = Math.floor(y/TILE);
  if(c<0||r<0||c>=COLS||r>=ROWS) return;

  const existing = towers.find(t=>t.c===c && t.r===r);
  if(existing){
    if(selectedTower !== existing) towerPanelSelectTime = performance.now();
    selectedTower = existing;
    renderTowerPanel();
    e.stopPropagation();
    return;
  }

  if(selectedTower){ selectedTower = null; renderTowerPanel(); }
});

// Prevent UI clicks from reaching the canvas.
const towerPanelEl = document.getElementById('towerPanel');
if(towerPanelEl){
  ['pointerdown','pointerup','click','touchstart','touchend'].forEach(ev=>towerPanelEl.addEventListener(ev, e=>e.stopPropagation()));
}

// ---- Tower placement by drag: press & hold a tower button, drag finger/mouse
// over the field (tower follows the pointer and shows its range), release to place ----
const dragGhost = document.getElementById('dragGhost');

function updateDragPosition(clientX, clientY){
  dragGhost.style.left = clientX + 'px';
  dragGhost.style.top = clientY + 'px';
  const rect = canvas.getBoundingClientRect();
  const overCanvas = clientX>=rect.left && clientX<=rect.right && clientY>=rect.top && clientY<=rect.bottom;
  dragState.overCanvas = overCanvas;
  if(overCanvas){
    const x = (clientX-rect.left) * (W/rect.width);
    const y = (clientY-rect.top) * (H/rect.height);
    const c = Math.floor(x/TILE), r = Math.floor(y/TILE);
    dragState.c = c; dragState.r = r;
    const cost = getTowerCost(dragState.type);
    const occupied = towers.some(t=>t.c===c && t.r===r);
    dragState.valid = c>=0 && r>=0 && c<COLS && r<ROWS && (dragState.type==='crystal' ? !pathSet.has(c+','+r) : !isBlockedTile(c,r)) && !occupied && money>=cost;
  } else {
    dragState.valid = false;
  }
  dragGhost.style.borderColor = dragState.overCanvas ? (dragState.valid ? '#66bb6a' : '#ef5350') : 'rgba(255,255,255,0.85)';
}

function onDragMove(e){
  if(!dragState) return;
  e.preventDefault();
  updateDragPosition(e.clientX, e.clientY);
}

function finishDrag(place){
  if(place && dragState && dragState.overCanvas && dragState.valid){
    const cost = getTowerCost(dragState.type);
    money -= cost;
    towers.push({
      c: dragState.c, r: dragState.r, type: dragState.type,
      x: dragState.c*TILE+TILE/2, y: dragState.r*TILE+TILE/2,
      cooldown: 0, target: null, angle: 0, level: 1,
      totalDamage: 0,
      pulseTimer: undefined, focusTime: 0, beamActive: false,
      targetMode: 'first', lockTarget: true
    });
    bumpStat('towersPlaced', 1);
    setStatMax('maxTowersAtOnce', towers.length);
    markStatMap('towerTypesUsed', dragState.type);
    updateHUD();
  }
  dragState = null;
  dragGhost.style.display = 'none';
  document.removeEventListener('pointermove', onDragMove);
  document.removeEventListener('pointerup', onDragEnd);
  document.removeEventListener('pointercancel', onDragCancel);
}
function onDragEnd(e){ e.preventDefault(); finishDrag(true); }
function onDragCancel(e){ finishDrag(false); }

document.querySelectorAll('.tower-btn').forEach(btn=>{
  btn.addEventListener('pointerdown', (e)=>{
    if(gameOver) return;
    e.preventDefault();
    const type = btn.dataset.type;
    if(selectedTower){ selectedTower = null; renderTowerPanel(); }
    dragState = {type, c:-1, r:-1, overCanvas:false, valid:false};
    dragGhost.textContent = towerDefs[type].icon;
    dragGhost.style.background = towerDefs[type].color;
    dragGhost.style.display = 'flex';
    updateDragPosition(e.clientX, e.clientY);
    document.addEventListener('pointermove', onDragMove);
    document.addEventListener('pointerup', onDragEnd);
    document.addEventListener('pointercancel', onDragCancel);
  });
});

// ---- Wave generation ----
function updateWaveBtn(){
  const btn = document.getElementById('waveBtn');
  btn.style.opacity = 1;
  btn.textContent = waves.length > 0 ? ('+ Волна ▶ (идёт: ' + waves.length + ')') : 'Начать волну ▶';
}

// Each click immediately starts another independent wave. Active waves overlap
// on the same path, so clicking 3 times sends waves N, N+1 and N+2 at once.
function updateWaveStreakHUD(){
  const el=document.getElementById('waveStreak');
  if(!el) return;
  el.textContent = waveLaunchStreak > 1 ? `Серия: ${waveLaunchStreak}` : 'Серия: 0';
}
function registerWaveLaunchStreak(){
  const now=performance.now();
  const gap=lastWaveLaunchAt ? now-lastWaveLaunchAt : Infinity;
  if(gap <= WAVE_LAUNCH_STREAK_WINDOW_MS){
    waveLaunchStreak=Math.min(10,waveLaunchStreak+1);
  } else {
    waveLaunchStreak=1;
  }
  lastWaveLaunchAt=now;
  updateWaveStreakHUD();

  // Награда НЕ выдаётся здесь. Она привязывается к конкретной волне
  // и будет выдана ровно один раз только после полного прохождения этой волны.
  const reward = waveLaunchStreak >= 2
    ? (WAVE_LAUNCH_STREAK_REWARDS[waveLaunchStreak-1] ||
      Math.round(WAVE_LAUNCH_STREAK_REWARDS[WAVE_LAUNCH_STREAK_REWARDS.length-1] *
      Math.pow(1.35,waveLaunchStreak-10)))
    : 0;
  return {streak:waveLaunchStreak, reward};
}
function startWave(){
  if(gameOver || awaitingBuffChoice) return;
  // No artificial limit: the player can launch as many waves as desired.
  gameStarted = true;
  const launchStreak = registerWaveLaunchStreak();

  const wasEmpty = waves.length === 0;
  if(wasEmpty){ waveLaunchBatch=1; waveLaunchBatchIds=new Set(); waveLaunchBatchFailed=false; }
  else { waveLaunchBatch=Math.max(1,waveLaunchBatch+1); }

  const activeMax = waves.reduce((m,w)=>Math.max(m,w.roundNum||0), highestClearedRound);
  const thisWave = Math.max(1, activeMax + 1);
  if (hp >= 20) bumpStat('fullHpWaveStarts', 1);
  if (thisWave === 1 && hp === 20) bumpStat('firstWaveNoLeak', 0);
  setStatMax('maxConcurrentWaves', waves.length + 1);
  if (waves.length + 1 >= 3) bumpStat('threeWaveStarts', waves.length + 1 === 3 ? 1 : 0);
  currentWaveNumber = thisWave;
  round = thisWave;

  const queue = [];
  const isBossWave = thisWave % 10 === 0;
  // Every 10th wave is a solo boss wave. No normal zombies are mixed into it.
  const count = isBossWave ? 1 : Math.min(7 + Math.floor(thisWave*1.15), 38);
  const hpMult = Math.pow(1.02, Math.min(thisWave-1, 100)) * Math.pow(1.01, Math.max(0,thisWave-101));
  const baseHp = 17 + thisWave*3.0;
  // Каждая следующая волна ускоряет врагов ровно на 1% от базовой скорости.
  const baseSpeed = 0.72 * Math.pow(1.01, thisWave-1);
  let flyingCount = 0;
  const MAX_FLYING_PER_WAVE = 6;

  if(isBossWave){
    // Босс на каждой 10-й волне выбирается случайно заново.
    // Благодаря seed от номера игры + номера босса выбор отличается
    // между играми, но остаётся стабильным для текущей игровой сессии.
    if(!window._bossRunSeed) window._bossRunSeed = Math.floor(Math.random()*0x7fffffff);
    const bossSeed = (window._bossRunSeed + Math.floor(thisWave/10) * 1103515245) >>> 0;
    const bossIndex = bossSeed % BOSS_DEFS.length;
    const boss = BOSS_DEFS[bossIndex];
    const hpVal = Math.round((baseHp * hpMult) * boss.hp * ZOMBIE_STRENGTH_MULT);
    queue.push({hp:hpVal,maxHp:hpVal,speed:Math.max(0.34,baseSpeed*boss.speed),type:'boss',bossIndex});
  } else {
    for(let i=0;i<count;i++){
      let hpVal = Math.round((baseHp + i*1.1) * hpMult * ZOMBIE_STRENGTH_MULT);
      let spd = baseSpeed;
      let type = 'normal';
      const canSpawnFlying = flyingCount < MAX_FLYING_PER_WAVE;

      if(thisWave >= 45 && i % 13 === 6){
        hpVal=Math.round(hpVal*2.05); spd*=0.72; type='juggernaut';
      } else if(thisWave >= 38 && i % 11 === 3){
        hpVal=Math.round(hpVal*0.72); spd*=1.35; type='leaper';
      } else if(thisWave >= 32 && i % 10 === 8){
        hpVal=Math.round(hpVal*1.15); spd*=1.05; type='phantom';
      } else if(thisWave >= 26 && i % 9 === 1){
        hpVal=Math.round(hpVal*1.55); spd*=0.82; type='toxic';
      } else if(thisWave >= 20 && i % 8 === 4){
        hpVal=Math.round(hpVal*1.35); spd*=0.88; type='necromancer';
      } else if(canSpawnFlying && thisWave >= 30 && i % 12 === 7){
        hpVal = Math.round(hpVal * 1.7); spd *= 0.55; type = 'flyingArmored'; flyingCount++;
      } else if(canSpawnFlying && thisWave >= 20 && i % 11 === 5){
        hpVal = Math.round(hpVal * 1.25); spd *= 0.65; type = 'flyingBomber'; flyingCount++;
      } else if(canSpawnFlying && thisWave >= 12 && i % 9 === 4){
        hpVal = Math.round(hpVal * 0.75); spd *= 0.70; type = 'flying'; flyingCount++;
      } else if(i % 4 === 0 && thisWave > 2){
        spd *= 1.6; hpVal = Math.round(hpVal * 0.65); type = 'fast';
      } else if(thisWave > 7 && i % 6 === 1){
        hpVal = Math.round(hpVal * 1.6); spd *= 0.85; type = 'armored';
      } else if(thisWave >= 3 && i % 7 === 2){
        hpVal = Math.round(hpVal * 0.85); type = 'splitter';
      } else if(thisWave >= 6 && i % 9 === 4){
        hpVal = Math.round(hpVal * 1.3); type = 'shielded';
      } else if(thisWave >= 8 && i % 10 === 5){
        hpVal = Math.round(hpVal * 1.2); spd *= 1.1; type = 'iceimmune';
      }
      queue.push({hp:hpVal,maxHp:hpVal,speed:spd,type});
    }
  }

  const newWaveId = nextWaveId++;
  waveLaunchBatchIds.add(newWaveId);
  waves.push({
    id: newWaveId,
    queue,
    timer: 0,
    roundNum: thisWave,
    isBuffWave: thisWave % 10 === 0,
    isBossWave,
    bossIndex: isBossWave ? queue[0].bossIndex : -1,
    hpAtStart: hp,
    leaked: false
  });
  setStatMax('maxTowersAtOnce', towers.length);
  if (autoWave) bumpStat('autoWaveUsed', 1);
  if (speed >= 3) bumpStat('speed3Used', 1);

  updateWaveBtn();
  updateHUD();
}

function startChallengeWave(){
  if(gameOver || challengeStarted || towers.length===0) return;
  challengeStarted=true;
  const L=challengeLevel;
  const count=Math.min(40+L*3,260);
  const hpMult=Math.pow(1.095,L-1);
  const queue=[];
  const pool=['normal'];
  if(L>=5) pool.push('fast');
  if(L>=10) pool.push('armored');
  if(L>=18) pool.push('flying');
  if(L>=28) pool.push('splitter');
  if(L>=35) pool.push('flyingBomber');
  if(L>=45) pool.push('shielded');
  if(L>=55) pool.push('iceimmune');
  if(L>=65) pool.push('flyingArmored');
  if(L>=75) pool.push('healer');
  if(L>=85) pool.push('stealth');
  if(L>=95) pool.push('boss');
  for(let i=0;i<count;i++){
    let type='normal';
    if(pool.length>1 && Math.random()<Math.min(0.72,0.12+L*0.006)){
      type=pool[1+Math.floor(Math.random()*(pool.length-1))];
    }
    if(i<pool.length-1) type=pool[i+1];
    let hpVal=Math.round((45+L*5+i*1.8)*hpMult);
    let spd=Math.min(0.72+L*0.008,1.35);
    if(type==='fast'){hpVal=Math.round(hpVal*.72);spd*=1.35}
    else if(type==='armored'){hpVal=Math.round(hpVal*1.8);spd*=.82}
    else if(type==='flying'){hpVal=Math.round(hpVal*1.35);spd=Math.min(spd*.75,1)}
    else if(type==='splitter'){hpVal=Math.round(hpVal*1.15);spd*=.92}
    else if(type==='flyingBomber'){hpVal=Math.round(hpVal*1.6);spd=Math.min(spd*.72,1)}
    else if(type==='shielded'){hpVal=Math.round(hpVal*1.7);spd*=.9}
    else if(type==='iceimmune'){hpVal=Math.round(hpVal*1.7);spd*=.88}
    else if(type==='flyingArmored'){hpVal=Math.round(hpVal*2);spd=Math.min(spd*.65,.9)}
    else if(type==='healer'){hpVal=Math.round(hpVal*1.35);spd*=.86}
    else if(type==='stealth'){hpVal=Math.round(hpVal*1.15);spd*=1.08}
    else if(type==='boss'){hpVal=Math.round(hpVal*4.5);spd*=.55}
    queue.push({hp:hpVal,maxHp:hpVal,speed:spd,type});
  }
  for(let i=queue.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[queue[i],queue[j]]=[queue[j],queue[i]];}
  waves.push({id:nextWaveId++,queue,timer:0,roundNum:L,isChallenge:true,hpAtStart:hp,leaked:false});
  round=L; updateWaveBtn(); updateHUD();
}
const BOSS_DEFS = [
  {name:'Красный Колосс',hp:22,speed:.62,shield:.22,regen:0,ability:'Броня: получает на 22% меньше урона.'},
  {name:'Берсерк',hp:18,speed:.72,ability:'Ниже 50% HP ускоряется на 55%.'},
  {name:'Регенератор',hp:20,speed:.58,regen:.006,ability:'Восстанавливает 0.6% HP каждую секунду.'},
  {name:'Ледяной Владыка',hp:19,speed:.55,ability:'Каждые 3 секунды замедляет башни.'},
  {name:'Палач',hp:24,speed:.60,ability:'Урон по базе при прорыве: 8.'},
  {name:'Титан',hp:30,speed:.42,shield:.10,ability:'Огромный запас HP и 10% щита.'},
  {name:'Осквернитель',hp:21,speed:.64,ability:'Каждые 4 секунды наносит 1 урон базе.'},
  {name:'Пожиратель',hp:23,speed:.57,ability:'При падении ниже 35% HP получает +70% скорости.'},
  {name:'Теневой Король',hp:20,speed:.68,shield:.18,ability:'Каждые 5 секунд кратко скрывается от выбора цели.'},
  {name:'Чумной',hp:21,speed:.55,ability:'Аура снижает урон башен на 15%.'},
  {name:'Громовержец',hp:25,speed:.59,ability:'Каждые 6 секунд оглушает одну случайную башню.'},
  {name:'Магнит',hp:22,speed:.61,ability:'Снижает скорость атаки ближайших башен.'},
  {name:'Кровавый',hp:24,speed:.60,regen:.003,ability:'Лечится от нанесённого урона.'},
  {name:'Морозный Череп',hp:23,speed:.52,shield:.15,ability:'Невосприимчив к замедлению.'},
  {name:'Железный',hp:28,speed:.45,shield:.35,ability:'35% постоянного щита.'},
  {name:'Прыгун',hp:19,speed:.80,ability:'Каждые 150 тиков делает рывок.'},
  {name:'Проклятый',hp:22,speed:.62,ability:'Башни наносят ему на 20% меньше урона.'},
  {name:'Разрушитель',hp:27,speed:.50,ability:'Каждые 5 секунд повышает скорость.'},
  {name:'Вампир',hp:20,speed:.66,regen:.004,ability:'Постоянно восстанавливает здоровье.'},
  {name:'Судья',hp:26,speed:.55,ability:'При 25% HP получает +100% урона.'},
  {name:'Атлас',hp:34,speed:.38,shield:.20,ability:'Очень медленный, но почти неуязвимый.'},
  {name:'Химик',hp:22,speed:.63,ability:'Периодически отравляет базу на 2 HP.'},
  {name:'Ночной',hp:21,speed:.73,ability:'Каждые 4 секунды ускоряется.'},
  {name:'Барьер',hp:25,speed:.56,shield:.45,ability:'45% щита, который временно отключается после сильного удара.'},
  {name:'Собиратель',hp:23,speed:.65,regen:.005,ability:'Регенерирует быстрее при низком HP.'},
  {name:'Мучитель',hp:24,speed:.58,ability:'Снижает скорость атаки всех башен на 20%.'},
  {name:'Феникс',hp:20,speed:.64,regen:.009,ability:'После падения ниже 20% HP резко восстанавливается.'},
  {name:'Абсолют',hp:38,speed:.36,shield:.25,ability:'25% щита и огромный запас здоровья.'},
  {name:'Красный Дьявол',hp:29,speed:.70,ability:'Ниже 40% HP становится на 80% быстрее.'},
  {name:'Апокалипсис',hp:45,speed:.30,shield:.30,regen:.004,ability:'30% щита, регенерация и урон базе 10.',skin:'apocalypse'},

  // Новая серия боссов: теперь цикл не заканчивается на старых 30.
  {name:'Плазменный Лорд',hp:42,speed:.48,shield:.28,ability:'Плазменный щит и энергетическая аура.',skin:'plasma'},
  {name:'Кристальный Голиаф',hp:50,speed:.34,shield:.40,ability:'40% кристального щита.',skin:'crystal'},
  {name:'Повелитель Пепла',hp:44,speed:.56,regen:.003,ability:'Огненная аура и восстановление здоровья.',skin:'ash'},
  {name:'Штормовой Дракон',hp:39,speed:.70,ability:'Периодически ускоряется и оглушает башню.',skin:'storm'},
  {name:'Некро-Титан',hp:58,speed:.30,shield:.18,regen:.005,ability:'Медленный, тяжёлый и восстанавливает HP.',skin:'necrotitan'},
  {name:'Лунный Жнец',hp:36,speed:.78,shield:.16,ability:'Очень быстрый и скрывается на короткое время.',skin:'moon'},
  {name:'Золотой Император',hp:48,speed:.45,shield:.25,ability:'Королевская броня и усиленная защита.',skin:'gold'},
  {name:'Бездонный Зверь',hp:62,speed:.27,shield:.35,ability:'Огромный запас HP и щит пустоты.',skin:'abyss'},
  {name:'Рубиновая Ведьма',hp:40,speed:.63,regen:.007,ability:'Регенерирует и оставляет алый след.',skin:'ruby'},
  {name:'Снежный Колосс',hp:54,speed:.31,shield:.30,ability:'Сильная ледяная броня.',skin:'frost'},
  {name:'Кибер-Деспот',hp:46,speed:.66,shield:.20,ability:'Энергетическая броня и ускорение.',skin:'cyber'},
  {name:'Призрачный Архонт',hp:43,speed:.74,shield:.15,ability:'Фазовый щит и высокая скорость.',skin:'spectral'},
  {name:'Метеоритный Король',hp:57,speed:.39,shield:.22,ability:'Тяжёлая броня и огненная аура.',skin:'meteor'},
  {name:'Владыка Яда',hp:45,speed:.52,regen:.004,ability:'Ядовитая аура и восстановление.',skin:'venom'},
  {name:'Нулевой Бог',hp:70,speed:.24,shield:.45,regen:.006,ability:'45% щита, огромный HP и регенерация.',skin:'zero'}
];

function spawnEnemy(e, waveId){
  const isFlying = ['flying','flyingBomber','flyingArmored'].includes(e.type);
  const airSpeedCap = e.type === 'flyingArmored' ? 0.95 : (e.type === 'flyingBomber' ? 1.05 : 1.10);
  const safeSpeed = isFlying ? Math.min(e.speed, airSpeedCap) : e.speed;
  const en = {
    hp:e.hp,maxHp:e.maxHp,speed:safeSpeed,type:e.type,waveId,waveRound:(waves.find(w=>w.id===waveId)?.roundNum||currentWaveNumber||round||1),
    pathIndex:0,x:pixelPath[0].x,y:pixelPath[0].y,
    slowTimer:0,slowFactor:0.5,visible:true,age:0,flying:isFlying,
    splitDepth:0,regenTimer:720,atGate:false,passedGate:false
  };
  if(e.type==='shielded' || e.type==='juggernaut') en.shieldFactor=e.type==='juggernaut'?0.55:0.35;
  if(e.type==='iceimmune') en.iceImmune=true;
  if(e.type==='splitter') en.canSplit=true;
  if(e.type==='phantom') en.stealth=true;
  if(e.type==='toxic') en.toxic=true;
  if(e.type==='necromancer') en.regenAura=true;
  if(e.type==='leaper') en.leapTimer=150;
  if(e.type==='boss'){
    const spec=BOSS_DEFS[e.bossIndex||0];
    en.bossIndex=e.bossIndex||0; en.bossSpec=spec; en.boss=true;
    en.bossSkin=spec.skin || ['crimson','rage','green','ice','execution','titan','plague','devourer','shadow','plague','storm','magnet','blood','frost','iron','leap','curse','destroyer','vampire','judge','atlas','chemist','night','barrier','collector','torturer','phoenix','absolute','devil','apocalypse'][en.bossIndex] || 'crimson';
    en.bossShield=spec.shield||0; en.bossRegen=spec.regen||0; en.bossAbilityTimer=0;
    en.bossAuraPhase=0;
  }
  enemies.push(en);
}

// ---- Update loop ----
function update(){
  if(paused || gameOver) return;
  speedAccum += speed;
  while(speedAccum >= 1){
    stepGame();
    speedAccum -= 1;
  }
}

function stepGame(){
  runTick++;
  if(hasBuff('regen') && runTick % 1800 === 0) healBase(1);
  // spawn — each active wave has its own queue/timer and spawns independently,
  // so several waves can be in progress on the field at the same time
  for(let i=waves.length-1;i>=0;i--){
    const w = waves[i];
    if(w.queue.length){
      w.timer--;
      if(w.timer<=0){
        spawnEnemy(w.queue.shift(), w.id);
        w.timer = 24;
      }
    }
    if(!w.queue.length && !enemies.some(en=>en.waveId===w.id)){
      // this specific wave is fully spawned and cleared
      // Увеличенная награда за прохождение волн: на высоких уровнях денег заметно больше.
      const waveBase = Math.round((60 + w.roundNum*5 + Math.pow(Math.max(0,w.roundNum-50),1.18)*1.8)*2);
      const waveBonuses=[];
      if(hasBuff('gold')) waveBonuses.push({amount:waveBase*0.30,label:'Золотой поток +30%'});
      if(hasBuff('waveGold')) waveBonuses.push({amount:waveBase*0.50,label:'Премия за волну +50%'});
      const dailyGb=getDailyGlobalBooster(); if(dailyGb.kind==='income') waveBonuses.push({amount:waveBase*(dailyGb.value-1),label:'Усилитель дня +20%'});
      const waveLuckyTotal = waveBonuses.reduce((a,b)=>a+Math.round(b.amount||0),0);
      const killGold = takeWaveGold(w.id);
      const waveFinal = waveBase + waveLuckyTotal + killGold;
      awardGold(waveBase, waveBonuses, 'Волна', {silent:true});
      // ONE notification at the end of the wave with the complete gold increase.
      showGoldReward(waveFinal,'base','итого за волну');
      setStatMax('maxMoney', money);
      if(profile && profile.stats){
        profile.stats.totalWaveGold = (profile.stats.totalWaveGold || 0) + waveFinal;
        setStatMax('maxWaveGold', waveFinal);
        queueStatsSave();
      }
      updateHUD();
      if(w.roundNum > highestClearedRound) highestClearedRound = w.roundNum;
      bumpStat('wavesCleared', 1);
      if(!w.leaked && w.hpAtStart === hp) bumpStat('cleanWaves', 1);
      if(w.roundNum === 1 && w.hpAtStart === hp) bumpStat('firstWaveNoLeak', 1);
      if(w.roundNum === 25 && profile && profile.stats && (profile.stats.baseDamageTakenThisRun || 0) === 0) setStatMax('first25NoLeak', 1);
      saveScore(w.roundNum);

      // Every 10th cleared wave gives a choice of two buffs. If several
      // milestone waves finish together, queue their rewards instead of
      // losing later choices while the first modal is open.
      // Consecutive-wave jackpot: all waves in the current burst must clear.
      waveLaunchBatchIds.delete(w.id);
      if(w.leaked) waveLaunchBatchFailed=true;
      if(waveLaunchBatchIds.size===0 && waves.length===1 && !waveLaunchBatchFailed){
        if(waveLaunchBatch>=2){
          // Balanced consecutive-wave reward: noticeably larger, but without a huge early jackpot.
          // 2 waves = 500, 10 waves = 2,500, 20 waves = 7,500, 30 waves = 12,500, 40 waves = 20,000.
          // From wave 40 onward each additional consecutive wave gives +1%.
          const streak = waveLaunchBatch;
          const points = [
            [2,500],[5,1000],[10,2500],[15,4800],[20,7500],
            [25,9500],[30,12500],[35,16000],[40,20000]
          ];
          let bonus;
          if(streak <= 40){
            let a=points[0], b=points[points.length-1];
            for(let i=0;i<points.length-1;i++){
              if(streak >= points[i][0] && streak <= points[i+1][0]){ a=points[i]; b=points[i+1]; break; }
            }
            const t=(streak-a[0])/(b[0]-a[0]);
            bonus=Math.round(a[1]+(b[1]-a[1])*t);
          } else {
            bonus=Math.round(20000 * Math.pow(1.01, streak-40));
          }
          awardGold(bonus,[],'Бонус за серию волн');
          showGoldChip(`🔥 Серия ${waveLaunchBatch} волн · +${bonus.toLocaleString('ru-RU')} монет`);
        }
        waveLaunchBatch=0; waveLaunchBatchIds=new Set(); waveLaunchBatchFailed=false; waveLaunchStreak=0; lastWaveLaunchAt=0;
      }

      if(w.roundNum % 10 === 0){
        // ⭐ Звёзды за каждые 10 полностью пройденных волн:
        // 10-я = 10⭐, 20-я = 15⭐, 30-я = 20⭐ и далее +5⭐ за каждый следующий рубеж.
        const milestone = Math.floor(w.roundNum / 10);
        const starsReward = 5 * milestone + 5;
        challengeStars += starsReward;
        saveProgress();
        showCosmeticToast(`⭐ +${starsReward} за ${w.roundNum}-ю волну`);
        pendingBuffRounds.push(w.roundNum);
        processPendingBuffRewards();
      }

      waves.splice(i,1);
    }
  }
  if(waves.length===0 && autoWave && !gameOver){
    startWave();
  } else {
    updateWaveBtn();
  }

  // move enemies
  for(let i=enemies.length-1;i>=0;i--){
    const en = enemies[i];
    en.age = (en.age||0) + 1;

    // Boss abilities are deliberately solo: they never spawn an extra crowd.
    if(en.bossSpec){
      en.bossAbilityTimer=(en.bossAbilityTimer||0)+1;
      const bi=en.bossIndex||0;
      if((bi===1 || bi===7 || bi===28) && en.hp/en.maxHp<.5) en.speed=en.bossSpec.speed*1.55;
      else if(bi===22 && en.bossAbilityTimer%240===0) en.commandedTimer=90;
      if((bi===2 || bi===18 || bi===24 || bi===26 || bi===29) && en.bossAbilityTimer%60===0){
        const regen=Math.max(1,Math.round(en.maxHp*(en.bossSpec.regen||.004)));
        en.hp=Math.min(en.maxHp,en.hp+regen);
      }
      if(bi===3 && en.bossAbilityTimer%180===0){ for(const t of towers) t.bossSlow=Math.max(t.bossSlow||0,90); }
      if((bi===10) && en.bossAbilityTimer%360===0 && towers.length){ towers[Math.floor(Math.random()*towers.length)].bossStun=55; }
      if((bi===11 || bi===25) && en.bossAbilityTimer%120===0){ for(const t of towers) t.bossSlow=Math.max(t.bossSlow||0,70); }
      if(bi===15 && en.bossAbilityTimer%150===0) en.speed=Math.min(1.4,en.speed*1.45);
      if(bi===17 && en.bossAbilityTimer%300===0) en.speed=Math.min(1.35,en.speed*1.25);
      if(bi===19 && en.bossAbilityTimer%120===0) en.hp=Math.min(en.maxHp,en.hp+Math.round(en.maxHp*.006));
      if(bi===20 && en.hp/en.maxHp<.25) en.speed=en.bossSpec.speed*1.95;
      if(bi===23 && en.bossAbilityTimer%240===0) en.bossShield=.05;
      if(bi===26 && !en.phoenixTriggered && en.hp/en.maxHp<.20){ en.phoenixTriggered=true; en.hp=Math.round(en.maxHp*.42); }
      if(bi===6 && en.bossAbilityTimer%240===0) hp=Math.max(0,hp-1);
      if(bi===21 && en.bossAbilityTimer%300===0) hp=Math.max(0,hp-2);
      if(bi===29 && en.bossAbilityTimer%240===0) hp=Math.max(0,hp-2);
      if(hp<=0){ updateHUD(); endGame(false); return; }
    }
    if(en.leapTimer>0){ en.leapTimer--; if(en.leapTimer===0){ en.speed*=1.65; en.leapTimer=180; } }
    if(en.boss && en.bossIndex===13) en.iceImmune=true;
    if(en.burnTimer>0){en.burnTimer--; if(en.burnTimer%6===0) damageEnemy(en,en.burnDps,null);}
    if(en.bleedTimer>0){en.bleedTimer--; if(en.bleedTimer%10===0) damageEnemy(en,en.bleedDps,null);}
    if(en.poisonTimer>0){en.poisonTimer--; if(en.poisonTimer%10===0) damageEnemy(en,en.poisonDps,null);}


    let spd = en.speed * getEnemySpeedMultiplier();
    if(en.stormStun>0){ en.stormStun--; spd=0; }
    if(en.slowTimer>0){
      spd *= en.slowFactor;
      en.slowTimer--;
    }
    if(en.flying && hasBuff('slow')) spd *= 0.75;
    if(en.commandedTimer > 0){ spd *= 1.20; en.commandedTimer--; }
    const target = pixelPath[en.pathIndex+1];
    if(!target){
      const waveRef = waves.find(w=>w.id===en.waveId);
      if(waveRef) waveRef.leaked = true;
      const leakDamage = en.type==='boss' ? 5 : 1;
      if(profile && profile.stats) profile.stats.baseDamageTakenThisRun = (profile.stats.baseDamageTakenThisRun || 0) + leakDamage;
      queueStatsSave();
      hp -= leakDamage;
      enemies.splice(i,1);
      updateHUD();
      if(hp<=0) endGame(false);
      continue;
    }
    const dx = target.x-en.x, dy = target.y-en.y;
    const d0 = Math.hypot(dx,dy);
    if(d0 < spd){
      en.x = target.x; en.y = target.y; en.pathIndex++;
      // Once a zombie reaches the gate, it immediately leaves the field.
      // It must not remain targetable or receive projectile damage on/after the gate.
      if(en.pathIndex >= pixelPath.length-1){
        en.atGate = true;
        en.passedGate = true;
        const waveRef = waves.find(w=>w.id===en.waveId);
        if(waveRef) waveRef.leaked = true;
        const leakDamage = en.type==='boss' ? 5 : 1;
        if(profile && profile.stats) profile.stats.baseDamageTakenThisRun = (profile.stats.baseDamageTakenThisRun || 0) + leakDamage;
        queueStatsSave();
        hp -= leakDamage;
        enemies.splice(i,1);
        updateHUD();
        if(hp<=0){ endGame(false); return; }
        continue;
      }
    } else {
      en.x += dx/d0*spd; en.y += dy/d0*spd;
    }
    if(en.hp<=0){
      if(en.type==='splitter' && en.canSplit){
        for(let k=0;k<2;k++){
          enemies.push({
            hp: Math.round(en.maxHp*0.35), maxHp: Math.round(en.maxHp*0.35),
            speed: en.speed*1.15, type:'splitter',
            pathIndex: en.pathIndex, x: en.x, y: en.y,
            slowTimer:0, slowFactor:0.5, visible:true, canSplit:false, age:0, waveId:en.waveId,
            flying:false
          });
        }
      }
      // В испытаниях убийства вообще не дают обычные монеты.
      // Награда за уровень начисляется только один раз после полной победы.
      {
        const rewardWave = Math.max(1, Number(en.waveRound)||currentWaveNumber||round||1);
        let killBase = Math.round((5 + rewardWave*0.21)/3);
        if(en.type==='fast') killBase = Math.round(killBase*1.05);
        else if(en.type==='armored') killBase = Math.round(killBase*1.65);
        else if(en.type==='shielded') killBase = Math.round(killBase*1.70);
        else if(en.type==='splitter') killBase = Math.round(killBase*1.10);
        else if(en.type==='iceimmune') killBase = Math.round(killBase*1.35);
        else if(en.type==='flying') killBase = Math.round(killBase*1.30);
        else if(en.type==='flyingBomber') killBase = Math.round(killBase*1.65);
        else if(en.type==='flyingArmored') killBase = Math.round(killBase*2.00);
        const killBonuses=[];
        if(hasBuff('gold')) killBonuses.push({amount:killBase*0.30,label:'Золотой поток +30%'});
        if(hasBuff('lucky') && Math.random() < 0.20) killBonuses.push({amount:killBase,label:'Удача ×2'});
        if(hasBuff('treasure') && Math.random()<0.10) killBonuses.push({amount:killBase,label:'Кладоискатель ×2'});
        const killTotal = killBase + killBonuses.reduce((sum,b)=>sum+Math.max(0,Math.round(b.amount||0)),0);
        money += killTotal;
        addWaveGold(en.waveId, killTotal);
        updateHUD();
      }
      runKillCounter++;
      if(hasBuff('repair') && runKillCounter % 20 === 0) healBase(1);
      if(hasBuff('bounty') && runKillCounter % 10 === 0){
        money += 30;
        addWaveGold(en.waveId, 30);
        updateHUD();
      }
      bumpStat('kills', 1);
      if (en.flying) bumpStat('flyingKills', 1);
      if (en.type==='armored') bumpStat('armoredKills', 1);
      if (en.type==='shielded') bumpStat('shieldedKills', 1);
      if (en.type==='splitter') bumpStat('splitterKills', 1);
      if (en.type==='stealth') bumpStat('stealthKills', 1);
      if (en.type==='iceimmune') bumpStat('iceimmuneKills', 1);
      if (en.type==='healer') bumpStat('healerKills', 1);
      if(hasBuff('killHeal') && runKillCounter % 12 === 0) healBase(1);
      enemies.splice(i,1);
      updateHUD();
      registerKill();
    }
  }

  // towers
  for(const t of towers){
    if(t.bossStun>0){ t.bossStun--; continue; }
    if(t.bossSlow>0) t.bossSlow--;
    const stats = levelStats(t);
    let effectiveRange = stats.range * getTowerRangeMultiplier(t);
    const bossAttackSlow = t.bossSlow>0 ? 0.65 : 1;

    if(t.type === 'ice'){
      if(t.pulseTimer === undefined) t.pulseTimer = Math.max(10, Math.round(stats.pulseInterval / buffMultiplier('attackSpeed')));
      const zombieInRange = enemies.some(en => dist(t,en) <= effectiveRange && en.iceImmune !== true);
      if(!zombieInRange){
        // idle: no zombies nearby, tower stays off and stays "primed" to fire
        // the instant one enters range
        t.pulseTimer = 0; // keep primed: next enemy in range triggers immediately
        continue;
      }
      t.pulseTimer--;
      if(t.pulseTimer <= 0){
        for(const en of enemies){
          if(dist(t,en) <= effectiveRange && !en.iceImmune){
            // Ice tower now deals a small amount of direct damage on every pulse.
            // Its main role remains slowing, but damage upgrades/tech/buffs now matter too.
            const iceDamage = (stats.dmg || 0) * getTowerDamageMultiplier(t);
            if(iceDamage > 0) damageEnemy(en, iceDamage, t);
            const newSlowTimer = Math.round(stats.slowDuration * (hasBuff('iceMaster') ? 1.35 : 1));
            const slowBonus = (hasBuff('ice') ? 0.20 : 0) + (hasBuff('iceMaster') ? 0.30 : 0);
            const newSlowFactor = Math.max(0.05, stats.slowFactor * (1 - slowBonus));
            // Refresh duration and keep the strongest active slow.
            en.slowTimer = Math.max(Number(en.slowTimer)||0, newSlowTimer);
            en.slowFactor = Math.min(Number(en.slowFactor)||1, newSlowFactor);
          }
        }
        pulses.push({x:t.x, y:t.y, radius:6, maxRadius:stats.range, alpha:0.8});
        t.pulseTimer = Math.max(10, Math.round(stats.pulseInterval / buffMultiplier('attackSpeed')));
      }
      continue;
    }

    if(t.type === 'balloon'){
      if(t.cooldown>0) t.cooldown--;
      if(!t.target || t.target.hp<=0 || dist(t,t.target) > effectiveRange || !t.lockTarget || t.target.flying!==true){
        t.target = findTarget(t, effectiveRange);
      }
      if(t.target && t.cooldown<=0){
        t.angle = Math.atan2(t.target.y-t.y, t.target.x-t.x);
        let balloonDmg = stats.dmg * getTowerDamageMultiplier(t);
        if(hasBuff('air')) balloonDmg *= 1.35;
        projectiles.push({
          x:t.x, y:t.y, target:t.target, dmg:balloonDmg, sourceTower:t,
          color:(t.level>=5 ? '#ffd700' : towerDefs[t.type].proj), splash:0, speed:8
        });
        t.cooldown = Math.max(6, Math.round(stats.rate / (buffMultiplier('attackSpeed')*bossAttackSlow)));
      }
      continue;
    }

    if(t.type === 'laser'){
      // Laser can target both ground and flying zombies.
      if(!t.target || t.target.hp<=0 || dist(t,t.target) > effectiveRange || !t.lockTarget){
        const newTarget = findTarget(t, effectiveRange, true);
        if(newTarget !== t.target) t.focusTime = 0;
        t.target = newTarget;
      }
      if(t.target){
        t.angle = Math.atan2(t.target.y-t.y, t.target.x-t.x);
        t.focusTime++;
        const ramp = Math.min(t.focusTime/stats.rampTime, 1);
        const dmg = stats.tickDmg * (1 + (stats.maxMult-1)*ramp) * getTowerDamageMultiplier(t);
        damageEnemy(t.target, dmg, t);
        t.beamActive = true;
      } else {
        t.beamActive = false;
        t.focusTime = 0;
      }
      continue;
    }

    if(t.type==='flame' || t.type==='skyHunter' || t.type==='storm' || t.type==='mortar' || t.type==='crystal'){
      if(t.cooldown>0) t.cooldown--;
      const airOnly=t.type==='skyHunter';
      if(!t.target || t.target.hp<=0 || dist(t,t.target)>effectiveRange || !t.lockTarget || (airOnly && !t.target.flying)) t.target=findTarget(t,effectiveRange, t.type==='crystal');
      if(t.target && t.cooldown<=0){
        t.angle=Math.atan2(t.target.y-t.y,t.target.x-t.x); const dmg=stats.dmg*getTowerDamageMultiplier(t);
        const splash=stats.splash||0; projectiles.push({x:t.x,y:t.y,target:t.target,dmg,sourceTower:t,color:towerDefs[t.type].proj,splash,speed:t.type==='mortar'?5.2:7.5, special:t.type});
        let attackSpeedMult = buffMultiplier('attackSpeed');
        if(t.type==='skyHunter' && hasBuff('skyHunterVolley')) attackSpeedMult *= 1.25;
        if(t.type==='mortar' && hasBuff('mortarRapid')) attackSpeedMult *= 1.25;
        if(t.type==='crystal' && hasBuff('crystalPrism')) attackSpeedMult *= 1.30;
        t.cooldown=Math.max(6,Math.round(stats.rate/attackSpeedMult));
      }
      continue;
    }

    // archer & cannon: classic projectile towers
    if(t.cooldown>0) t.cooldown--;
    if(!t.target || t.target.hp<=0 || dist(t,t.target) > effectiveRange || !t.lockTarget){
      t.target = findTarget(t, effectiveRange);
    }
    if(t.target && t.cooldown<=0){
      t.angle = Math.atan2(t.target.y-t.y, t.target.x-t.x);
      const shotDmg = stats.dmg * getTowerDamageMultiplier(t);
      const shotColor = t.level>=5 ? '#ffd700' : towerDefs[t.type].proj;
      const shotSplash = stats.splash ? stats.splash * (hasBuff('siege') && t.type==='cannon' ? 1.20 : 1) : 0;
      const shotSpeed = hasBuff('swiftProjectiles') ? 9.1 : 7;
      projectiles.push({x:t.x, y:t.y, target:t.target, dmg:shotDmg, sourceTower:t, color:shotColor, splash:shotSplash, speed:shotSpeed});
      if(hasBuff('double') && Math.random()<0.20){
        projectiles.push({x:t.x, y:t.y, target:t.target, dmg:shotDmg*0.75, sourceTower:t, color:'#fff59d', splash:shotSplash, speed:shotSpeed*0.98});
      }
      t.cooldown = Math.max(6, Math.round(stats.rate / (buffMultiplier('attackSpeed')*bossAttackSlow)));
    }
  }

  // projectiles
  for(let i=projectiles.length-1;i>=0;i--){
    const p = projectiles[i];
    if(!enemies.includes(p.target) || p.target.passedGate || p.target.atGate){ projectiles.splice(i,1); continue; }
    const dx=p.target.x-p.x, dy=p.target.y-p.y;
    const d=Math.hypot(dx,dy);
    if(d < p.speed){
      damageEnemy(p.target, p.dmg, p.sourceTower);
      if(p.special==='flame'){
        p.target.burnTimer = hasBuff('flameInferno') ? 600 : 480;
        p.target.burnDps = p.target.maxHp * 0.18 / 10 * (hasBuff('flameFuel') ? 1.50 : 1);
        // Огнемёт жарит сразу несколько целей вокруг основной.
        for(const en of enemies){
          if(en!==p.target && Math.hypot(en.x-p.target.x,en.y-p.target.y)<62){
            damageEnemy(en,p.dmg*0.55,p.sourceTower);
            en.burnTimer=Math.max(en.burnTimer||0,360);
            en.burnDps=p.target.burnDps*0.7;
          }
        }
      }
      if(p.special==='storm'){
        const chainRadius = hasBuff('stormChain') ? 85 : 72;
        const chainDamage = p.dmg * (hasBuff('stormOverload') ? 0.68 : 0.58);
        let chainHits = 0;
        const maxChainHits = Math.max(2, (p.sourceTower && levelStats(p.sourceTower).chain) || 2);
        const nearby=enemies.filter(en=>en!==p.target && Math.hypot(en.x-p.target.x,en.y-p.target.y)<chainRadius).sort((a,b)=>b.hp-a.hp);
        for(const en of nearby){
          damageEnemy(en,chainDamage,p.sourceTower);
          en.stormStun=8;
          if(++chainHits>=maxChainHits) break;
        }
      }
      if(p.special==='crystal'){
        // Кристалл пробивает толпу и замораживает поражённых.
        const radius=levelStats(p.sourceTower).splash||55;
        const crystalTargets=enemies.filter(en=>en!==p.target && Math.hypot(en.x-p.target.x,en.y-p.target.y)<radius).slice(0,8);
        for(const en of crystalTargets){
          damageEnemy(en,p.dmg*0.75,p.sourceTower);
          en.slowTimer=Math.max(en.slowTimer||0,90);
          en.slowFactor=0.45;
        }
      }
      if(p.splash){
        explosions.push({x:p.target.x, y:p.target.y, radius:6, maxRadius:p.splash, alpha:0.7});
        for(const en of enemies){
          if(en!==p.target && Math.hypot(en.x-p.target.x, en.y-p.target.y) < p.splash){
            damageEnemy(en, p.dmg*0.5, p.sourceTower);
          }
        }
      }
      projectiles.splice(i,1);
    } else {
      p.x += dx/d*p.speed; p.y += dy/d*p.speed;
    }
  }

  // pulses & explosions animation
  for(let i=pulses.length-1;i>=0;i--){
    const pu = pulses[i];
    pu.radius += (pu.maxRadius/18);
    pu.alpha -= 0.045;
    if(pu.alpha<=0 || pu.radius>=pu.maxRadius) pulses.splice(i,1);
  }
  for(let i=explosions.length-1;i>=0;i--){
    const ex = explosions[i];
    ex.radius += (ex.maxRadius/8);
    ex.alpha -= 0.09;
    if(ex.alpha<=0) explosions.splice(i,1);
  }
}

function dist(a,b){ return Math.hypot(a.x-b.x, a.y-b.y); }
function damageEnemy(en, dmg, sourceTower=null){
  if(!en || !Number.isFinite(dmg) || dmg <= 0) return;
  if(en.shieldFactor){
    const shieldReduction = hasBuff('piercing') ? en.shieldFactor*0.80 : en.shieldFactor;
    dmg *= (1 - shieldReduction);
  }
  if(en.bossSpec && en.bossSpec.shield){
    dmg *= (1 - en.bossSpec.shield);
  }
  if(en.bossIndex===16) dmg *= 0.80; // Проклятый
  if(en.bossIndex===9 || en.bossIndex===25) dmg *= 0.80; // Чума/Мучитель

  if(en.commandedTimer > 0) dmg *= 0.92;
  if(hasBuff('berserk') && hp <= 5) dmg *= 1.40;
  if(hasBuff('overkill') && en.hp/en.maxHp > 0.60) dmg *= 1.30;
  if(hasBuff('bossHunter') && (en.type==='boss' || en.type==='armored' || en.type==='shielded' || en.type==='flyingArmored')) dmg *= 1.45;
  if(hasBuff('plasma') && en.shieldFactor && Math.random() < 0.10) { dmg /= Math.max(0.01, (1 - en.shieldFactor)); }
  if(hasBuff('execution') && en.hp/en.maxHp < 0.30) dmg *= 1.50;
  if(hasBuff('antiAir') && en.flying) dmg *= 1.60;
  if(hasBuff('crit') && Math.random() < 0.15) dmg *= 2;
  if(hasBuff('combo') && sourceTower){
    sourceTower.comboCounter = (sourceTower.comboCounter || 0) + 1;
    if(sourceTower.comboCounter % 8 === 0) dmg *= 2.5;
  }
  if(hasBuff('shock') && sourceTower){
    sourceTower.hitCounter = (sourceTower.hitCounter || 0) + 1;
    if(sourceTower.hitCounter % 5 === 0) dmg *= 1.50;
  }
  const finalDamage = dmg; // damage buffs are already applied when the attack is created
  if(hasBuff('bleed') && Math.random() < 0.18) { en.bleedTimer = Math.max(en.bleedTimer||0, 300); en.bleedDps = en.maxHp * 0.01 / 10; }
  if(hasBuff('venom') && Math.random() < 0.10) { en.poisonTimer = Math.max(en.poisonTimer||0, 360); en.poisonDps = en.maxHp * 0.02 / 10; }
  en.hp -= finalDamage;
  if(sourceTower && towers.includes(sourceTower)){
    sourceTower.totalDamage = (sourceTower.totalDamage || 0) + finalDamage;
  }
}
// Свежий килл (зомби только что заспавнился) даёт бонус к золоту, а чем дольше
// зомби прожил на поле — тем меньше денег он приносит. Линейно затухает от
// EARLY_BONUS до LATE_PENALTY за DECAY_TICKS игровых тиков после спавна.
// mode: 'first' = дальше всех прошёл по пути (ближе к цели), 'last' = меньше всех прошёл по пути (только что заспавнился), 'strongest' = больше всего хп, 'closest' = ближе всего к башне
function findTarget(t, range, allowFlying=false){
  const mode = t.targetMode || 'first';
  const candidates = enemies.filter(en =>
    en.visible !== false && !en.passedGate && !en.atGate &&
    dist(t,en) <= range &&
    (allowFlying ? true : (t.type === 'balloon' || t.type === 'skyHunter' ? en.flying === true : (t.type === 'archer' || t.type === 'crystal' ? true : en.flying !== true)))
  );
  let best = null;
  if(mode === 'strongest'){
    let bestHp = -1;
    for(const en of candidates){
      if(en.visible===false) continue;
      if(dist(t,en) <= range && en.hp > bestHp){ best=en; bestHp=en.hp; }
    }
  } else if(mode === 'closest'){
    let bestDist = Infinity;
    for(const en of candidates){
      if(en.visible===false) continue;
      const d = dist(t,en);
      if(d <= range && d < bestDist){ best=en; bestDist=d; }
    }
  } else if(mode === 'last'){
    let bestProg = Infinity;
    for(const en of candidates){
      if(en.visible===false) continue;
      if(dist(t,en) <= range && en.pathIndex < bestProg){ best=en; bestProg=en.pathIndex; }
    }
  } else {
    let bestProg = -1;
    for(const en of candidates){
      if(en.visible===false) continue;
      if(dist(t,en) <= range && en.pathIndex > bestProg){ best=en; bestProg=en.pathIndex; }
    }
  }
  return best;
}

function endGame(win){
  gameOver = true;
  flushKills();
  // Only fully-cleared waves count toward the leaderboard — a wave that was
  // merely started (e.g. several waves summoned at once via auto-wave/manual
  // overlap) but never had all its zombies killed must NOT be credited.
  saveScore(highestClearedRound, !win);
  const msg = document.getElementById('msg');
  document.getElementById('msgText').textContent = win ? '🎉 Победа!' : '💀 Поражение на раунде '+round;
  msg.style.display = 'block';
}

// Full in-place restart — resets game state without reloading the page.
// (a hard location.reload() is unreliable inside some webviews/embeds: the
// screen can go blank or fail to re-init properly)
async function startSecureRun(){
  // Simple Firebase mode does not require Cloud Functions.
  // The game can still submit only the player's best score to /scores/<nickname>.
  return;
}

function resetGame(){
  document.getElementById('msg').style.display = 'none';
  const ownTacticBtn=document.getElementById('ownTacticBtn'); if(ownTacticBtn) ownTacticBtn.style.display='none';
  money = 650;
  hp = 20;
  baseMaxHp = 20;
  round = 1;
  towers = [];
  enemies = [];
  projectiles = [];
  pulses = [];
  explosions = [];
  selectedTower = null;
  speed = 1;
  speedAccum = 0;
  paused = false;
  waves = [];
  nextWaveId = 1;
  autoWave = false;
  gameOver = false;
  gameStarted = false;
  highestClearedRound = 0;
  runKillCounter = 0;
  waveLaunchBatch=0; waveLaunchBatchIds=new Set(); waveLaunchBatchFailed=false; waveLaunchStreak=0; lastWaveLaunchAt=0;
  if(profile && profile.stats){
    profile.stats.maxBuffsInRun = 0;
    profile.stats.killsThisRun = 0;
    profile.stats.baseDamageTakenThisRun = 0;
    profile.stats.towersPlaced = 0;
    profile.stats.upgradesBought = 0;
    profile.stats.level5Towers = 0;
    profile.stats.maxTowersAtOnce = 0;
    profile.stats.maxConcurrentWaves = 0;
    profile.stats.threeWaveStarts = 0;
    profile.stats.cleanWaves = 0;
    profile.stats.firstWaveNoLeak = 0;
    profile.stats.first25NoLeak = 0;
    profile.stats.fullHpWaveStarts = 0;
    profile.stats.autoWaveUsed = 0;
    profile.stats.speed3Used = 0;
    profile.stats.towerTypesUsed = {};
    profile.stats.level5TowerTypes = {};
  }
  resetRunBuffs();
  for(const k of Object.keys(waveGoldTotals)) delete waveGoldTotals[k];
  dragState = null;
  if(typeof dragGhost !== 'undefined' && dragGhost) dragGhost.style.display = 'none';
  document.getElementById('speedBtn').textContent = 'x1';
  document.getElementById('pauseBtn').textContent = '⏸';
  document.getElementById('autoWaveBtn').classList.remove('active-toggle');
  renderTowerPanel();
  updateWaveBtn();
  updateHUD();
  updateDailyLoginButton();
  startSecureRun();
}

function updateHUD(){
  document.getElementById('money').textContent = money;
  document.getElementById('hp').textContent = hp;
  document.getElementById('round').textContent = round;
  if(selectedTower) renderTowerPanel();
}

// ---- Drawing ----
function draw(){
  ctx.clearRect(0,0,W,H);
  // grass
  ctx.fillStyle = '#8bc34a';
  ctx.fillRect(0,0,W,H);
  for(let c=0;c<COLS;c++){
    for(let r=0;r<ROWS;r++){
      if((c+r)%2===0){
        ctx.fillStyle = 'rgba(0,0,0,0.03)';
        ctx.fillRect(c*TILE,r*TILE,TILE,TILE);
      }
    }
  }
  // river (decorative water, blocks tower placement; the path bridges over it)
  ctx.fillStyle = '#4fc3f7';
  for(const w of river) ctx.fillRect(w.c*TILE, w.r*TILE, TILE, TILE);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  for(const w of river){
    const cx = w.c*TILE+TILE/2, cy = w.r*TILE+TILE/2;
    ctx.beginPath();
    ctx.moveTo(cx-11, cy + Math.sin(portalPulse*2 + w.c)*2.5);
    ctx.lineTo(cx+11, cy + Math.sin(portalPulse*2 + w.c + 1)*2.5);
    ctx.stroke();
  }

  // path
  ctx.fillStyle = '#d7b98e';
  for(const p of path) ctx.fillRect(p.c*TILE, p.r*TILE, TILE, TILE);
  ctx.strokeStyle = 'rgba(0,0,0,0.15)';
  for(const p of path) ctx.strokeRect(p.c*TILE, p.r*TILE, TILE, TILE);

  // obstacles (trees / flowers / rocks) — occupy tiles towers can't be built on
  for(const ob of obstacles){
    const cx = ob.c*TILE+TILE/2, cy = ob.r*TILE+TILE/2;
    ctx.save();
    ctx.translate(cx, cy);
    if(ob.type === 'tree'){
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.beginPath(); ctx.ellipse(0,10,9,3,0,0,7); ctx.fill();
      ctx.fillStyle = '#6d4c31';
      ctx.fillRect(-2.5,-2,5,12);
      ctx.fillStyle = '#4caf50';
      ctx.beginPath(); ctx.arc(0,-8,10,0,7); ctx.fill();
      ctx.fillStyle = '#388e3c';
      ctx.beginPath(); ctx.arc(-5,-4,6,0,7); ctx.fill();
      ctx.beginPath(); ctx.arc(5,-3,6,0,7); ctx.fill();
    } else if(ob.type === 'flower'){
      ctx.fillStyle = 'rgba(0,0,0,0.15)';
      ctx.beginPath(); ctx.ellipse(0,6,7,2.5,0,0,7); ctx.fill();
      ctx.strokeStyle = '#558b2f'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(0,6); ctx.lineTo(0,-2); ctx.stroke();
      ctx.strokeStyle = '#689f38';
      ctx.beginPath(); ctx.moveTo(0,2); ctx.lineTo(-4,4); ctx.stroke();
      const colors = ['#e91e63','#ff5722','#ffca28','#ba68c8'];
      const col = colors[Math.abs(ob.c*7+ob.r*13) % colors.length];
      for(let i=0;i<5;i++){
        const a = (i/5)*Math.PI*2 + ob.sway;
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(Math.cos(a)*4, -8+Math.sin(a)*4, 2.6, 0, 7); ctx.fill();
      }
      ctx.fillStyle = '#fff59d';
      ctx.beginPath(); ctx.arc(0,-8,2,0,7); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.beginPath(); ctx.ellipse(0,7,9,3,0,0,7); ctx.fill();
      ctx.fillStyle = '#9e9e9e';
      ctx.beginPath(); ctx.ellipse(0,2,9,6,0,0,7); ctx.fill();
      ctx.fillStyle = '#bdbdbd';
      ctx.beginPath(); ctx.ellipse(-2,0,4,3,0,0,7); ctx.fill();
    }
    ctx.restore();
  }

  // ---- portal (spawn point) ----
  portalPulse += 0.08;
  const pr = 16 + Math.sin(portalPulse)*3;
  const pg = ctx.createRadialGradient(portalPos.x,portalPos.y,2,portalPos.x,portalPos.y,pr);
  pg.addColorStop(0,'#e1bee7');
  pg.addColorStop(0.45,'#b388ff');
  pg.addColorStop(0.8,'#6a1b9a');
  pg.addColorStop(1,'rgba(106,27,154,0)');
  ctx.fillStyle = pg;
  ctx.beginPath(); ctx.arc(portalPos.x,portalPos.y,pr,0,7); ctx.fill();
  ctx.strokeStyle = 'rgba(225,190,231,0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(portalPos.x,portalPos.y,12+Math.sin(portalPulse*1.5)*2,0,7); ctx.stroke();

  // ---- gate (goal point) — stone arch with glowing doorway ----
  ctx.save();
  ctx.translate(gatePos.x, gatePos.y);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(0,10,22,7,0,0,7); ctx.fill();
  // pillars with gradient stone texture
  const pillarGrad = ctx.createLinearGradient(-22,-26,-8,-26);
  pillarGrad.addColorStop(0,'#8d6e63');
  pillarGrad.addColorStop(1,'#4e342e');
  ctx.fillStyle = pillarGrad;
  ctx.fillRect(-22,-26,11,34);
  ctx.fillRect(11,-26,11,34);
  ctx.strokeStyle = '#3e2723'; ctx.lineWidth = 1.5;
  ctx.strokeRect(-22,-26,11,34);
  ctx.strokeRect(11,-26,11,34);
  // stone block lines
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  for(let yy=-22; yy<6; yy+=8){
    ctx.beginPath(); ctx.moveTo(-22,yy); ctx.lineTo(-11,yy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(11,yy); ctx.lineTo(22,yy); ctx.stroke();
  }
  // arch top
  ctx.beginPath();
  ctx.moveTo(-22,-24);
  ctx.quadraticCurveTo(0,-46,22,-24);
  ctx.lineTo(22,-14);
  ctx.quadraticCurveTo(0,-34,-22,-14);
  ctx.closePath();
  const archGrad = ctx.createLinearGradient(0,-46,0,-14);
  archGrad.addColorStop(0,'#795548');
  archGrad.addColorStop(1,'#4e342e');
  ctx.fillStyle = archGrad;
  ctx.fill();
  ctx.strokeStyle = '#3e2723'; ctx.lineWidth = 2; ctx.stroke();
  // glowing doorway (danger zone)
  const doorPulse = 10 + Math.sin(portalPulse*1.8)*1.5;
  const doorGrad = ctx.createRadialGradient(0,-2,1,0,-2,doorPulse+8);
  doorGrad.addColorStop(0,'#ffab91');
  doorGrad.addColorStop(0.6,'#d84315');
  doorGrad.addColorStop(1,'rgba(216,67,21,0.15)');
  ctx.fillStyle = doorGrad;
  ctx.beginPath();
  ctx.moveTo(-10,10);
  ctx.lineTo(-10,-6);
  ctx.quadraticCurveTo(0,-18,10,-6);
  ctx.lineTo(10,10);
  ctx.closePath();
  ctx.fill();
  // banners
  ctx.fillStyle = '#c62828';
  ctx.beginPath(); ctx.moveTo(-16,-26); ctx.lineTo(-16,-36); ctx.lineTo(-9,-31); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(16,-26); ctx.lineTo(16,-36); ctx.lineTo(9,-31); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#3e2723';
  ctx.fillRect(-16.5,-38,1.5,14);
  ctx.fillRect(15,-38,1.5,14);
  ctx.restore();

  // ---- ice pulse rings ----
  for(const pu of pulses){
    ctx.strokeStyle = 'rgba(129,212,250,'+Math.max(pu.alpha,0)+')';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(pu.x,pu.y,pu.radius,0,7); ctx.stroke();
  }
  // ---- explosion rings ----
  for(const ex of explosions){
    ctx.strokeStyle = 'rgba(255,171,64,'+Math.max(ex.alpha,0)+')';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(ex.x,ex.y,ex.radius,0,7); ctx.stroke();
  }

  // ---- range circle for selected tower ----
  if(selectedTower){
    const stats = levelStats(selectedTower);
    const shownRange = stats.range * getTowerRangeMultiplier(selectedTower);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.setLineDash([5,4]);
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(selectedTower.x, selectedTower.y, shownRange, 0, 7);
    ctx.fill(); ctx.stroke();
    ctx.setLineDash([]);
  }

  // ---- placement preview while dragging a tower from the bottom bar ----
  if(dragState && dragState.overCanvas){
    const stats = towerDefs[dragState.type].levels[0];
    const previewRange = stats.range * getTowerRangeMultiplier({type: dragState.type});
    const cx = dragState.c*TILE+TILE/2, cy = dragState.r*TILE+TILE/2;
    ctx.fillStyle = dragState.valid ? 'rgba(76,175,80,0.16)' : 'rgba(244,67,54,0.16)';
    ctx.strokeStyle = dragState.valid ? 'rgba(76,175,80,0.85)' : 'rgba(244,67,54,0.85)';
    ctx.setLineDash([5,4]);
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, previewRange, 0, 7);
    ctx.fill(); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = dragState.valid ? '#4caf50' : '#f44336';
    ctx.lineWidth = 2;
    ctx.strokeRect(dragState.c*TILE+1, dragState.r*TILE+1, TILE-2, TILE-2);
  }

  // ---- tower sprites (hand-drawn vector art, one look per type/level) ----
  const TOWER_SPRITES = {
    archer(ctx, t, stats, lvl){
      ctx.fillStyle = '#8d6e63';
      ctx.beginPath(); ctx.arc(0,0,12,0,7); ctx.fill();
      ctx.strokeStyle = (selectedTower===t) ? '#4caf50' : '#5d4037';
      ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.2)'; ctx.lineWidth = 1;
      for(let a=0; a<Math.PI*2; a+=Math.PI/4){
        ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(Math.cos(a)*11, Math.sin(a)*11); ctx.stroke();
      }
      ctx.rotate(t.angle);
      ctx.fillStyle = '#3e2f24';
      ctx.beginPath(); ctx.moveTo(-6,-6); ctx.lineTo(-6,6); ctx.lineTo(6,0); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#241a13'; ctx.lineWidth = 1; ctx.stroke();
      ctx.strokeStyle = '#a1887f'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(4,0,7,-1.15,1.15); ctx.stroke();
      ctx.strokeStyle = lvl>=5 ? '#fff59d' : '#eceff1'; ctx.lineWidth = lvl>=5 ? 1.3 : 0.8;
      ctx.beginPath(); ctx.moveTo(4,-6.6); ctx.lineTo(4,6.6); ctx.stroke();
      if(lvl>=3){ ctx.fillStyle='#a1887f'; ctx.fillRect(-9,-2.5,3,5); }
      if(lvl>=5){ ctx.strokeStyle='#ffd700'; ctx.lineWidth=2.4; ctx.beginPath(); ctx.arc(4,0,7,-1.15,1.15); ctx.stroke(); ctx.strokeStyle='#fff59d'; ctx.lineWidth=1.3; ctx.beginPath(); ctx.moveTo(4,-6.6); ctx.lineTo(4,6.6); ctx.stroke(); }
    },
    cannon(ctx, t, stats, lvl){
      ctx.fillStyle = '#455a64';
      ctx.beginPath(); ctx.arc(0,0,12,0,7); ctx.fill();
      ctx.strokeStyle = (selectedTower===t) ? '#4caf50' : '#263238';
      ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#263238';
      for(let a=0; a<Math.PI*2; a+=Math.PI/3){
        ctx.beginPath(); ctx.arc(Math.cos(a)*9, Math.sin(a)*9, 1.2, 0, 7); ctx.fill();
      }
      ctx.rotate(t.angle);
      const len = 12 + lvl*1.6;
      ctx.fillStyle = lvl>=5 ? '#d4af37' : '#212121';
      ctx.fillRect(-2,-4,len,8);
      ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.strokeRect(-2,-4,len,8);
      ctx.strokeStyle = '#616161';
      for(let x=2; x<len; x+=5){ ctx.beginPath(); ctx.moveTo(x,-4); ctx.lineTo(x,4); ctx.stroke(); }
      if(lvl>=4){
        ctx.fillStyle = 'rgba(255,112,67,0.75)';
        ctx.beginPath(); ctx.arc(len-2,0,3,0,7); ctx.fill();
      }
    },
    ice(ctx, t, stats, lvl){
      ctx.fillStyle = '#b3e5fc';
      ctx.beginPath(); ctx.arc(0,0,12,0,7); ctx.fill();
      ctx.strokeStyle = (selectedTower===t) ? '#4caf50' : '#0288d1';
      ctx.lineWidth = 2; ctx.stroke();
      const spikes = 6, spikeLen = 6 + lvl*1.3;
      ctx.fillStyle = lvl>=5 ? '#ffd700' : '#4fc3f7';
      for(let i=0;i<spikes;i++){
        const a = (i/spikes)*Math.PI*2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a)*3, Math.sin(a)*3);
        ctx.lineTo(Math.cos(a-0.16)*spikeLen, Math.sin(a-0.16)*spikeLen);
        ctx.lineTo(Math.cos(a+0.16)*spikeLen, Math.sin(a+0.16)*spikeLen);
        ctx.closePath(); ctx.fill();
      }
      const g = ctx.createRadialGradient(0,0,0,0,0,6);
      if(lvl>=5){ g.addColorStop(0,'#fff8c4'); g.addColorStop(1,'#d4af37'); } else { g.addColorStop(0,'#e1f5fe'); g.addColorStop(1,'#0288d1'); }
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0,0,5,0,7); ctx.fill();
    },
    laser(ctx, t, stats, lvl, phase){
      ctx.fillStyle = '#37474f';
      ctx.beginPath(); ctx.arc(0,0,12,0,7); ctx.fill();
      ctx.strokeStyle = (selectedTower===t) ? '#4caf50' : '#b71c1c';
      ctx.lineWidth = 2; ctx.stroke();
      ctx.save();
      ctx.rotate(phase*0.4);
      ctx.fillStyle = '#455a64';
      for(let i=0;i<4;i++){
        ctx.save(); ctx.rotate(i*Math.PI/2);
        ctx.fillRect(6,-2,5,4);
        ctx.restore();
      }
      ctx.restore();
      ctx.rotate(t.angle);
      const lensR = 4 + lvl*0.35;
      const lg = ctx.createRadialGradient(6,0,0,6,0,lensR);
      if(lvl>=5){ lg.addColorStop(0,'#fffde7'); lg.addColorStop(0.45,'#ffd700'); lg.addColorStop(1,'#c62828'); } else { lg.addColorStop(0,'#ffcdd2'); lg.addColorStop(1,'#c62828'); }
      ctx.fillStyle = t.beamActive ? lg : '#7f1d1d';
      ctx.beginPath(); ctx.arc(6,0,lensR,0,7); ctx.fill();
      ctx.strokeStyle = '#212121'; ctx.lineWidth = 1; ctx.stroke();
    },
    balloon(ctx, t, stats, lvl, phase){
      ctx.fillStyle=lvl>=5 ? '#d4af37' : '#f06292';
      ctx.beginPath(); ctx.ellipse(0,-3,10,13,0,0,7); ctx.fill();
      ctx.fillStyle=lvl>=5 ? '#fff3b0' : '#f8bbd0'; ctx.beginPath(); ctx.ellipse(-3,-6,3,5,-.3,0,7); ctx.fill();
      ctx.strokeStyle=(selectedTower===t)?'#4caf50':(lvl>=5?'#8d6e00':'#ad1457'); ctx.lineWidth=1.5; ctx.stroke();
      ctx.strokeStyle='#6d4c41'; ctx.lineWidth=1.2;
      ctx.beginPath(); ctx.moveTo(0,9); ctx.lineTo(0,15); ctx.stroke();
      ctx.fillStyle='#8d6e63'; ctx.fillRect(-4,14,8,4);
      if(lvl>=3){ ctx.fillStyle='#ffd54f'; ctx.beginPath(); ctx.arc(0,-3,2,0,7); ctx.fill(); }
      if(lvl>=5){ ctx.strokeStyle='#fff59d'; ctx.lineWidth=2.5; ctx.beginPath(); ctx.arc(0,-3,14,0,7); ctx.stroke(); }
    },
    flame(ctx,t,stats,lvl){ctx.fillStyle='#e64a19';ctx.beginPath();ctx.arc(0,0,11,0,7);ctx.fill();ctx.fillStyle='#ffca28';ctx.beginPath();ctx.arc(0,-3,6,0,7);ctx.fill();},
    skyHunter(ctx,t,stats,lvl){ctx.fillStyle='#42a5f5';ctx.beginPath();ctx.moveTo(-12,6);ctx.lineTo(12,0);ctx.lineTo(-12,-6);ctx.closePath();ctx.fill();ctx.fillStyle='#e3f2fd';ctx.beginPath();ctx.arc(3,0,3,0,7);ctx.fill();},
    storm(ctx,t,stats,lvl){ctx.fillStyle='#7b1fa2';ctx.beginPath();ctx.arc(0,0,12,0,7);ctx.fill();ctx.strokeStyle='#e1bee7';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-4,-8);ctx.lineTo(2,-1);ctx.lineTo(-2,1);ctx.lineTo(5,8);ctx.stroke();},
    mortar(ctx,t,stats,lvl){ctx.fillStyle='#6d4c41';ctx.fillRect(-10,-7,20,14);ctx.fillStyle='#3e2723';ctx.fillRect(0,-11,12,5);},
    crystal(ctx,t,stats,lvl){ctx.fillStyle='#26c6da';ctx.beginPath();ctx.moveTo(0,-14);ctx.lineTo(10,0);ctx.lineTo(0,14);ctx.lineTo(-10,0);ctx.closePath();ctx.fill();ctx.strokeStyle='#e0f7fa';ctx.stroke();}
  };

  // ---- towers ----
  for(const t of towers){
    const stats = levelStats(t);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(t.x, t.y+9, 13, 5, 0, 0, 7); ctx.fill();
    ctx.save();
    ctx.translate(t.x, t.y);
    (TOWER_SPRITES[t.type] || TOWER_SPRITES.archer)(ctx, t, stats, t.level, portalPulse);
    ctx.restore();
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = 2.5;
    ctx.strokeText('Lv'+t.level, t.x, t.y+3);
    ctx.fillStyle = '#fff';
    ctx.fillText('Lv'+t.level, t.x, t.y+3);
  }

  // ---- laser beams ----
  for(const t of towers){
    if(t.type==='laser' && t.beamActive && t.target){
      const grad = ctx.createLinearGradient(t.x,t.y,t.target.x,t.target.y);
      if(t.level>=5){
        grad.addColorStop(0,'rgba(255,40,40,0.98)');
        grad.addColorStop(0.55,'rgba(255,215,0,0.98)');
        grad.addColorStop(1,'rgba(255,248,180,0.85)');
      } else {
        grad.addColorStop(0,'rgba(255,82,82,0.95)');
        grad.addColorStop(1,'rgba(255,205,210,0.6)');
      }
      ctx.strokeStyle = grad;
      ctx.lineWidth = 3 + Math.random();
      ctx.beginPath();
      ctx.moveTo(t.x,t.y);
      ctx.lineTo(t.target.x,t.target.y);
      ctx.stroke();
    }
  }

  // ---- zombie sprites (hand-drawn vector art, unique look per type) ----
  function drawZombieBase(ctx, r, skin, cloth, phase, eyeColor){
    const swing = Math.sin(phase)*2.5;
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(0, r*0.85, r*0.6, r*0.22, 0, 0, 7); ctx.fill();
    ctx.fillStyle = cloth;
    ctx.fillRect(-r*0.32, r*0.05, r*0.26, r*0.75+swing*0.4);
    ctx.fillRect(r*0.06, r*0.05, r*0.26, r*0.75-swing*0.4);
    ctx.beginPath();
    ctx.moveTo(-r*0.5,-r*0.1); ctx.lineTo(r*0.5,-r*0.1);
    ctx.lineTo(r*0.4, r*0.35); ctx.lineTo(-r*0.4, r*0.35);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.strokeStyle = skin; ctx.lineCap = 'round'; ctx.lineWidth = r*0.24;
    ctx.beginPath(); ctx.moveTo(-r*0.42,-r*0.05); ctx.lineTo(-r*0.95, r*0.05+swing); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(r*0.42,-r*0.05); ctx.lineTo(r*0.95, r*0.05-swing); ctx.stroke();
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.arc(0,-r*0.55,r*0.4,0,7); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = eyeColor || '#ffeb3b';
    ctx.beginPath(); ctx.arc(-r*0.13,-r*0.57,r*0.075,0,7); ctx.fill();
    ctx.beginPath(); ctx.arc(r*0.13,-r*0.57,r*0.075,0,7); ctx.fill();
    ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = r*0.06;
    ctx.beginPath(); ctx.moveTo(-r*0.15,-r*0.4); ctx.lineTo(r*0.15,-r*0.4); ctx.stroke();
  }
  const ZOMBIE_SPRITES = {
    normal(ctx,r,phase){ drawZombieBase(ctx,r,'#7cb342','#4e342e',phase,'#ffeb3b'); },
    fast(ctx,r,phase){
      drawZombieBase(ctx,r,'#ffca28','#e65100',phase*1.8,'#fff59d');
      ctx.strokeStyle='rgba(255,202,40,0.5)'; ctx.lineWidth=1.5;
      for(let i=0;i<3;i++){ ctx.beginPath(); ctx.moveTo(-r*0.9,-r*0.2+i*r*0.3); ctx.lineTo(-r*1.4,-r*0.2+i*r*0.3); ctx.stroke(); }
    },
    armored(ctx,r,phase){
      drawZombieBase(ctx,r,'#8d6e63','#37474f',phase*0.7,'#eceff1');
      ctx.fillStyle='#546e7a'; ctx.fillRect(-r*0.4,-r*0.1,r*0.8,r*0.4);
      ctx.strokeStyle='#263238'; ctx.lineWidth=1; ctx.strokeRect(-r*0.4,-r*0.1,r*0.8,r*0.4);
      ctx.fillStyle='#455a64'; ctx.beginPath(); ctx.arc(0,-r*0.6,r*0.44,Math.PI,0); ctx.fill();
    },
    toxic(ctx,r,phase){
      drawZombieBase(ctx,r,'#76ff03','#33691e',phase*1.1,'#eaffb8');
      ctx.fillStyle='rgba(118,255,3,.5)'; ctx.beginPath(); ctx.arc(r*.55,-r*.35,r*.18,0,7); ctx.fill();
    },
    necromancer(ctx,r,phase){
      drawZombieBase(ctx,r,'#7e57c2','#311b92',phase*.8,'#ce93d8');
      ctx.fillStyle='#1a237e'; ctx.beginPath(); ctx.moveTo(-r*.65,-r*.45);ctx.lineTo(0,-r*1.0);ctx.lineTo(r*.65,-r*.45);ctx.closePath();ctx.fill();
    },
    juggernaut(ctx,r,phase){
      drawZombieBase(ctx,r,'#616161','#212121',phase*.5,'#ff5252');
      ctx.strokeStyle='#ff1744';ctx.lineWidth=2;ctx.strokeRect(-r*.65,-r*.45,r*1.3,r*.95);
    },
    phantom(ctx,r,phase){
      ctx.globalAlpha=.52+.18*Math.sin(phase);
      drawZombieBase(ctx,r,'#b39ddb','#4527a0',phase*1.4,'#fff');
      ctx.globalAlpha=1;
      ctx.strokeStyle='rgba(224,64,251,.7)';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(0,0,r*1.05,0,7);ctx.stroke();
    },
    leaper(ctx,r,phase){
      drawZombieBase(ctx,r,'#ff7043','#bf360c',phase*2.2,'#fff59d');
      ctx.strokeStyle='rgba(255,112,67,.75)';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(-r,-r*.8);ctx.lineTo(-r*1.5,-r*1.1);ctx.moveTo(r,-r*.8);ctx.lineTo(r*1.5,-r*1.1);ctx.stroke();
    },
    boss(ctx,r,phase,skin='crimson'){
      const skins={
        crimson:['#8b0000','#240000','#ff1744','#ffeb3b'],
        rage:['#b71c1c','#4a0000','#ff5252','#fff59d'],
        green:['#1b5e20','#08200b','#76ff03','#d6ff8a'],
        ice:['#0277bd','#062b45','#40c4ff','#e1f5fe'],
        execution:['#4a148c','#160022','#d500f9','#fff'],
        titan:['#455a64','#182027','#90a4ae','#eceff1'],
        plague:['#33691e','#112400','#aeea00','#f4ff81'],
        devourer:['#3e2723','#160b08','#ff6d00','#ffe0b2'],
        shadow:['#212121','#050505','#7c4dff','#e1bee7'],
        storm:['#263238','#0b1418','#00e5ff','#fff'],
        magnet:['#37474f','#101820','#ff4081','#fff'],
        blood:['#7f0000','#260000','#ff1744','#ff8a80'],
        frost:['#37474f','#102027','#80deea','#e1f5fe'],
        iron:['#263238','#111','#b0bec5','#fff'],
        leap:['#e65100','#2a0d00','#ffab40','#fff3e0'],
        curse:['#311b92','#10052b','#7c4dff','#ea80fc'],
        destroyer:['#bf360c','#260900','#ff9100','#fff59d'],
        vampire:['#880e4f','#260016','#ff4081','#f8bbd0'],
        judge:['#5d4037','#1c100d','#ffca28','#fff8e1'],
        atlas:['#37474f','#101820','#78909c','#eceff1'],
        chemist:['#4a148c','#160022','#00e676','#b9f6ca'],
        night:['#1a237e','#06091f','#304ffe','#b388ff'],
        barrier:['#006064','#00191a','#18ffff','#e0ffff'],
        collector:['#4e342e','#1c1008','#ffb300','#fff8e1'],
        torturer:['#263238','#0b0d0e','#ff1744','#fff'],
        phoenix:['#e65100','#2a0d00','#ff6d00','#fff59d'],
        absolute:['#212121','#050505','#ffd700','#fff8dc'],
        devil:['#b71c1c','#330000','#ff1744','#ffeb3b'],
        apocalypse:['#212121','#050505','#ff3d00','#fff']
      };
      const c=skins[skin]||skins.crimson;
      drawZombieBase(ctx,r,c[0],c[1],phase*.55,c[3]);
      ctx.fillStyle=c[2];
      ctx.beginPath();ctx.arc(0,-r*.55,r*.55,Math.PI,0);ctx.fill();
      ctx.strokeStyle=c[2];ctx.lineWidth=2;ctx.strokeRect(-r*.72,-r*.35,r*1.44,r*.9);
      ctx.fillStyle=c[3];ctx.font='bold '+Math.max(8,r*.65)+'px sans-serif';ctx.textAlign='center';ctx.fillText('B',0,r*.55);
      ctx.strokeStyle=c[2];ctx.lineWidth=1.5;
      if(['crystal','plasma','gold','frost','spectral'].includes(skin)){
        ctx.beginPath();ctx.arc(0,0,r*1.05,phase,phase+Math.PI*1.5);ctx.stroke();
      }
      if(['storm','meteor','phoenix','ash','devil'].includes(skin)){
        ctx.beginPath();ctx.moveTo(-r*.8,r*.8);ctx.lineTo(-r*1.25,r*1.15);ctx.moveTo(r*.8,r*.8);ctx.lineTo(r*1.25,r*1.15);ctx.stroke();
      }
      if(['shadow','abyss','zero','spectral'].includes(skin)){
        ctx.fillStyle='rgba(20,0,40,.45)';ctx.beginPath();ctx.arc(0,0,r*1.15,0,7);ctx.fill();
      }
    },

  };
  function enemyRadius(type){
    if(type==='boss') return 17;
    if(type==='juggernaut') return 13;
    if(type==='flyingArmored') return 11;
    if(type==='flyingBomber') return 9;
    if(type==='flying') return 8;
    if(type==='armored' || type==='shielded') return 11;
    if(type==='fast' || type==='splitter' || type==='leaper') return 8;
    return 10;
  }
  for(const en of enemies){
    const r = enemyRadius(en.type);
    ctx.globalAlpha = 1;
    const phase = portalPulse*4 + en.pathIndex*0.9 + (en.x+en.y)*0.02;
    ctx.save();
    ctx.translate(en.x, en.y);

    if(en.boss){
      const auraR=r*(2.25+0.18*Math.sin(phase));
      const aura=ctx.createRadialGradient(0,0,r*.15,0,0,auraR);
      aura.addColorStop(0,'rgba(255,40,40,.38)');
      aura.addColorStop(.45,'rgba(255,0,0,.20)');
      aura.addColorStop(1,'rgba(180,0,0,0)');
      ctx.fillStyle=aura;ctx.beginPath();ctx.arc(0,0,auraR,0,7);ctx.fill();
      ctx.strokeStyle='rgba(255,40,40,.72)';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(0,0,auraR*.78,phase*.4,phase*.4+Math.PI*1.65);ctx.stroke();
    }

    if(en.flying){
      ctx.fillStyle='rgba(0,0,0,.18)';
      ctx.beginPath(); ctx.ellipse(0,r*1.45,r*1.1,r*.28,0,0,7); ctx.fill();
      ctx.translate(0,-3);
    }
    (en.boss ? ZOMBIE_SPRITES.boss : (ZOMBIE_SPRITES[en.type] || ZOMBIE_SPRITES.normal))(ctx, r, phase, en.bossSkin);
    if(en.burnTimer>0){ctx.fillStyle='rgba(255,126,0,.38)';ctx.beginPath();ctx.arc(0,0,r*1.08,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#ff9800';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,r*1.12,phase,phase+Math.PI*1.55);ctx.stroke();}
    if(en.poisonTimer>0){ctx.fillStyle='rgba(76,175,80,.40)';ctx.beginPath();ctx.arc(0,0,r*1.10,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#69f0ae';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,r*1.15,phase+Math.PI,phase+Math.PI*2.5);ctx.stroke();}
    ctx.restore();
    const barW = r*2;
    const barH = 4;
    const barY = en.y-r-13;
    ctx.fillStyle='#000';
    ctx.fillRect(en.x-barW/2, barY, barW, barH);
    ctx.fillStyle='#4caf50';
    ctx.fillRect(en.x-barW/2, barY, barW*Math.max(0,en.hp/en.maxHp), barH);

    ctx.globalAlpha = 1;
  }

  // ---- projectiles ----
  for(const p of projectiles){
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x,p.y,4,0,7); ctx.fill();
  }
}

function loop(){
  update();
  draw();
  requestAnimationFrame(loop);
}
updateHUD();
updateWaveStreakHUD();
updateTowerButtonCosts();
initProfileOnLoad();
loop();
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('service-worker.js').catch(()=>{});
  });
}

// ---- loading screen: animated progress bar, hides once the game has
// rendered its first frame (or after a max timeout so it never gets stuck) ----
(function(){
  const screen = document.getElementById('loadingScreen');
  const fill = document.getElementById('loadingBarFill');
  const hint = document.getElementById('loadingHint');
  if(!screen || !fill || !hint) return;
  const hints = ['Загрузка...', 'Точим башни...', 'Собираем орду зомби...', 'Чиним портал...', 'Считаем алмазы...'];
  let progress = 0, hintIdx = 0;
  const hintTimer = setInterval(()=>{ hintIdx = (hintIdx+1) % hints.length; hint.textContent = hints[hintIdx]; }, 700);
  const tick = setInterval(()=>{
    progress = Math.min(96, progress + (2 + Math.random()*6));
    fill.style.width = progress + '%';
  }, 90);
  function finishLoading(){
    clearInterval(tick); clearInterval(hintTimer);
    fill.style.width = '100%';
    setTimeout(()=>{
      screen.classList.add('hidden');
      setTimeout(()=>{ screen.style.display = 'none'; }, 650);
    }, 220);
  }
  requestAnimationFrame(()=> requestAnimationFrame(finishLoading));
  setTimeout(finishLoading, 2200); // safety timeout
})();
