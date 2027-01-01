// ARCA Connect — UI. Isolated in a Shadow DOM so it cannot clash with ARCA Player.
import { parseConfig, parseMany, withName, ParseError } from './arca-connect-parser.js';
import * as db from './arca-connect-storage.js';
import { STORES, copyText, openDeepLink, happAddSubscription } from './arca-connect-transfer.js';

// h('button', {class, onclick}, ...children) — text is always inserted as text, never HTML
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) el.setAttribute(k === 'cls' ? 'class' : k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((x) => x != null && x !== false));
  return el;
}
const btn = (label, onclick, cls) => h('button', { type: 'button', cls, onclick }, label);

const host = h('div', { id: 'arca-connect-host' });
const root = host.attachShadow({ mode: 'open' });
const css = h('link', { rel: 'stylesheet', href: new URL('./arca-connect.css', import.meta.url).href });

let configs = [], subs = [];
const view = { q: '', sort: 'date', cat: '' };

const logo = () => {
  const t = document.createElement('template');
  t.innerHTML = '<svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="11" fill="#0f1a33"/><path d="M11 29 20 10l9 19M15 23h10" fill="none" stroke="#4c93ff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  return t.content;
};

const status = h('div', { cls: 'sub' });
const count = h('div', { cls: 'sub' });
const list = h('div', { cls: 'list' });
const search = h('input', { type: 'search', placeholder: 'جست‌وجو', 'aria-label': 'جست‌وجو', oninput: (e) => { view.q = e.target.value.trim().toLowerCase(); render(); } });
const sort = h('select', { 'aria-label': 'مرتب‌سازی', onchange: (e) => { view.sort = e.target.value; render(); } },
  h('option', { value: 'date' }, 'جدیدترین'), h('option', { value: 'name' }, 'بر اساس نام'));
const cat = h('select', { 'aria-label': 'دسته', onchange: (e) => { view.cat = e.target.value; render(); } });
const toastBox = h('div', { cls: 'toast', role: 'status', hidden: true });
const modal = h('div', { cls: 'modal', hidden: true, onclick: (e) => { if (e.target === modal) closeModal(); } });
const app = h('div', { cls: 'app', hidden: true, role: 'dialog', 'aria-label': 'ARCA Connect' },
  h('div', { cls: 'wrap' },
    h('header', {}, logo(), h('div', { cls: 'grow' }, h('h1', {}, 'ARCA Connect'), h('div', { cls: 'sub' }, 'مدیریت اتصال')), btn('بستن', close)),
    status,
    h('div', { cls: 'row' }, btn('＋ افزودن کانفیگ', addDialog, 'primary'), btn('اشتراک‌ها', subsDialog), btn('پشتیبان', backupDialog), btn('راهنمای Happ', guideDialog), btn('حذف همه', wipeDialog, 'danger')),
    h('div', { cls: 'tools' }, search, sort, cat),
    count, list),
  modal, toastBox);
// keep keys, swipes and taps away from the host page (games, swipe gestures)
for (const ev of ['keydown', 'keyup', 'keypress', 'touchstart', 'touchmove', 'touchend', 'pointerdown', 'pointerup']) {
  host.addEventListener(ev, (e) => { if (!app.hidden) e.stopPropagation(); }, { passive: true });
}
app.addEventListener('keydown', (e) => { if (e.key === 'Escape') (modal.hidden ? close : closeModal)(); });

let toastTimer;
function toast(msg) {
  toastBox.textContent = msg; toastBox.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastBox.hidden = true; }, 4500);
}
function openModal(title, ...body) {
  modal.replaceChildren(h('div', { cls: 'sheet' }, h('div', { cls: 'head' }, h('h2', { cls: 'grow' }, title), btn('✕', closeModal)), ...body));
  modal.hidden = false;
}
function closeModal() { modal.hidden = true; modal.replaceChildren(); }

let previousOverflow = '';
export async function open() {
  if (!app.hidden) return;
  previousOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  app.hidden = false;
  await reload();
}
export function close() { closeModal(); app.hidden = true; document.body.style.overflow = previousOverflow; }

async function reload() {
  try {
    [configs, subs] = await Promise.all([db.all('configs'), db.all('subs')]);
    status.textContent = 'ذخیره‌سازی محلی آماده است. این برنامه اتصال VPN برقرار نمی‌کند.';
  } catch {
    status.textContent = 'ذخیره‌سازی مرورگر در دسترس نیست (مثلاً در حالت خصوصی).';
  }
  render();
}

function render() {
  const cats = [...new Set(configs.map((c) => c.category).filter(Boolean))].sort();
  if (view.cat && !cats.includes(view.cat)) view.cat = '';
  cat.replaceChildren(h('option', { value: '' }, 'همه دسته‌ها'), ...cats.map((c) => h('option', { value: c }, c)));
  cat.value = view.cat;
  const shown = configs
    .filter((c) => !view.cat || c.category === view.cat)
    .filter((c) => !view.q || [c.name, c.protocol, c.server, c.category].join(' ').toLowerCase().includes(view.q))
    .sort((a, b) => (view.sort === 'name' ? a.name.localeCompare(b.name, 'fa') : b.added - a.added));
  count.textContent = `${configs.length} کانفیگ ذخیره‌شده` + (shown.length !== configs.length ? ` — ${shown.length} مورد نمایش` : '');
  list.replaceChildren(...(shown.length ? shown.map(card) : [h('div', { cls: 'empty' }, configs.length ? 'موردی پیدا نشد.' : 'هنوز کانفیگی نداری. با «افزودن کانفیگ» شروع کن.')]));
}

function card(c) {
  const meta = [c.network, c.tls && c.tls !== 'none' ? c.tls : ''].filter(Boolean).join(' · ');
  return h('article', { cls: 'card' },
    h('div', { cls: 'head' }, h('div', { cls: 'name grow', dir: 'auto' }, c.name), h('span', { cls: 'tag' }, c.protocol)),
    h('div', { cls: 'addr' }, `${c.server.includes(':') ? `[${c.server}]` : c.server}:${c.port}`),
    h('div', { cls: 'sub' }, ['ذخیره‌شده روی این دستگاه', meta, c.category].filter(Boolean).join(' · ')),
    h('div', { cls: 'row' },
      btn('Open in VPN App', () => sendDialog(c), 'primary'),
      btn('کپی', () => copy(c.raw, 'کانفیگ کپی شد')),
      btn('ویرایش', () => editDialog(c)),
      btn('حذف', () => confirmDialog(`«${c.name}» حذف شود؟`, async () => { await db.remove('configs', c.id); await reload(); }), 'danger')));
}

async function copy(text, msg) {
  toast((await copyText(text)) ? msg : 'مرورگر اجازه کپی نداد. دوباره امتحان کن.');
}

function confirmDialog(question, yes) {
  openModal('تأیید', h('p', {}, question), h('div', { cls: 'row' },
    btn('بله، حذف شود', async () => { closeModal(); await yes(); }, 'danger'), btn('انصراف', closeModal)));
}

function sendDialog(c) {
  openModal('انتقال به اپ خارجی',
    h('p', { cls: 'sub' }, 'اول «باز کردن» را بزن. اگر چیزی باز نشد یا اپ دیگری باز شد، کانفیگ را کپی کن و در Happ از دکمه ＋ از کلیپ‌بورد واردش کن.'),
    btn('باز کردن لینک', async () => {
      // copy first, so the clipboard is ready if nothing handles the link
      toast((await copyText(c.raw)) ? 'کانفیگ کپی هم شد. اگر اپ باز نشد، در Happ از کلیپ‌بورد وارد کن.' : 'در حال باز کردن لینک…');
      openDeepLink(c.raw);
    }, 'primary'),
    btn('فقط کپی', () => copy(c.raw, 'کپی شد. در Happ از کلیپ‌بورد وارد کن.')),
    btn('Happ را نصب ندارم', guideDialog));
}

function guideDialog() {
  const link = (href, label) => h('a', { cls: 'btn', href, target: '_blank', rel: 'noopener noreferrer' }, label);
  openModal('نصب Happ',
    h('p', { cls: 'sub' }, 'مرورگر نمی‌تواند تشخیص دهد Happ نصب است یا نه. اگر نداری، از یکی از این‌ها نصب کن و بعد دوباره «Open in VPN App» را بزن.'),
    link(STORES.ios, 'App Store (آیفون)'), link(STORES.android, 'Google Play (اندروید)'), link(STORES.site, 'سایت رسمی و دسکتاپ'));
}

function editDialog(c) {
  const name = h('input', { value: c.name, 'aria-label': 'نام', dir: 'auto' });
  const category = h('input', { value: c.category || '', placeholder: 'دسته (اختیاری)', 'aria-label': 'دسته', dir: 'auto' });
  openModal('ویرایش', name, category, btn('ذخیره', async () => {
    const n = name.value.trim();
    if (!n) return toast('نام نمی‌تواند خالی باشد');
    await db.put('configs', { ...c, name: n, category: category.value.trim(), raw: n === c.name ? c.raw : withName(c.raw, n) });
    closeModal(); await reload();
  }, 'primary'));
}

// Saves only parsed (validated) configs; skips duplicates.
async function save(parsed, { category = '', name = '' } = {}) {
  const known = new Set((await db.all('configs')).map((c) => c.key));
  let added = 0, dup = 0;
  for (const p of parsed) {
    if (known.has(p.key)) { dup++; continue; }
    known.add(p.key);
    const custom = parsed.length === 1 ? name : '';
    const finalName = custom || p.name || `${p.protocol} ${p.port}`;
    await db.put('configs', { ...p, id: db.newId(), added: Date.now() + added, name: finalName, category, raw: custom ? withName(p.raw, custom) : p.raw });
    added++;
  }
  return { added, dup };
}
const report = ({ added, dup }, bad) => [`${added} کانفیگ اضافه شد`, dup && `${dup} تکراری`, bad && `${bad} نامعتبر`].filter(Boolean).join('، ');

function addDialog() {
  const body = h('div', { cls: 'sheet-body', style: 'display:flex;flex-direction:column;gap:12px' });
  const tabs = h('div', { cls: 'row' }, btn('لینک', linkForm), btn('اشتراک (Subscription)', subForm));
  openModal('افزودن کانفیگ', tabs, body);
  linkForm();

  function mark(i) { [...tabs.children].forEach((b, n) => b.classList.toggle('primary', n === i)); }

  function linkForm() {
    mark(0);
    const text = h('textarea', { placeholder: 'vless://…  vmess://…  trojan://…  ss://…  socks5://…\nچند لینک؟ هر کدام در یک خط', 'aria-label': 'لینک‌ها', autocomplete: 'off', spellcheck: 'false' });
    const name = h('input', { placeholder: 'نام دلخواه (برای یک لینک)', 'aria-label': 'نام', dir: 'auto' });
    const category = h('input', { placeholder: 'دسته (اختیاری)', 'aria-label': 'دسته', dir: 'auto' });
    const err = h('p', { cls: 'err', role: 'alert' });
    body.replaceChildren(text, name, category, err, btn('افزودن', async () => {
      const pasted = text.value.trim();
      if (isHttps(pasted)) return subForm(pasted, name.value.trim()); // a subscription link pasted in the link tab
      const { ok, bad } = parseMany(pasted);
      if (!ok.length) { err.textContent = bad[0] || 'لینکی وارد نشده است'; return; }
      try {
        const r = await save(ok, { name: name.value.trim(), category: category.value.trim() });
        closeModal(); await reload(); toast(report(r, bad.length));
      } catch { err.textContent = 'ذخیره انجام نشد'; }
    }, 'primary'));
  }

  function subForm(prefill, prefillName) {
    mark(1);
    const url = h('input', { type: 'url', placeholder: 'https://…', dir: 'ltr', 'aria-label': 'لینک اشتراک', autocomplete: 'off' });
    const name = h('input', { placeholder: 'نام اشتراک', 'aria-label': 'نام اشتراک', dir: 'auto' });
    const manual = h('textarea', { placeholder: 'اگر دریافت خودکار نشد: لینک اشتراک را در مرورگر باز کن و محتوایش را اینجا بچسبان', 'aria-label': 'محتوای اشتراک', spellcheck: 'false' });
    const err = h('p', { cls: 'err', role: 'alert' });
    const go = btn('دریافت و ذخیره', async () => {
      const link = url.value.trim();
      if (!isHttps(link)) { err.textContent = 'لینک اشتراک باید با https:// شروع شود'; return; }
      go.disabled = true; err.textContent = 'در حال دریافت…';
      try {
        const sub = await upsertSub(link, name.value.trim());
        const content = manual.value.trim() || await fetchSub(link);
        const { ok, bad } = parseMany(content);
        if (!ok.length) throw new ParseError('کانفیگ معتبری در محتوا پیدا نشد. لینک اشتراک ذخیره شد.');
        const r = await save(ok, { category: sub.name });
        closeModal(); await reload(); toast(report(r, bad.length));
      } catch (e) {
        err.textContent = e instanceof ParseError ? e.message : 'دریافت ممکن نشد (احتمالاً محدودیت CORS یا شبکه). لینک ذخیره شد؛ محتوا را دستی بچسبان.';
        await reload();
      } finally { go.disabled = false; }
    }, 'primary');
    body.replaceChildren(url, name, manual, err, go);
    if (typeof prefill === 'string') { url.value = prefill; name.value = prefillName || ''; go.click(); }
  }
}

const isHttps = (s) => { try { return new URL(s).protocol === 'https:' && !/\s/.test(s); } catch { return false; } };
async function fetchSub(url) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const res = await fetch(url, { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
    if (!res.ok) throw new ParseError(`سرور اشتراک خطا داد (${res.status}). لینک ذخیره شد.`);
    return await res.text();
  } finally { clearTimeout(timer); }
}
async function upsertSub(url, name) {
  const old = (await db.all('subs')).find((s) => s.url === url);
  const sub = { id: old?.id || db.newId(), url, name: name || old?.name || new URL(url).hostname };
  await db.put('subs', sub);
  return sub;
}

function subsDialog() {
  openModal('اشتراک‌ها', ...(subs.length ? subs.map((s) => h('div', { cls: 'card' },
    h('div', { cls: 'name', dir: 'auto' }, s.name),
    h('div', { cls: 'row' },
      btn('کپی لینک اشتراک', () => copy(s.url, 'لینک اشتراک کپی شد')),
      btn('به‌روزرسانی', async () => {
        try {
          const { ok, bad } = parseMany(await fetchSub(s.url));
          if (!ok.length) return toast('کانفیگ معتبری پیدا نشد');
          const r = await save(ok, { category: s.name });
          closeModal(); await reload(); toast(report(r, bad.length));
        } catch { toast('دریافت ممکن نشد (CORS یا شبکه). از «افزودن» محتوا را دستی بچسبان.'); }
      }),
      btn('افزودن به Happ (آزمایشی)', () => openDeepLink(happAddSubscription(s.url))),
      btn('حذف', () => confirmDialog('این اشتراک حذف شود؟ کانفیگ‌هایش می‌مانند.', async () => { await db.remove('subs', s.id); await reload(); }), 'danger'))))
    : [h('p', { cls: 'sub' }, 'اشتراکی ذخیره نشده است.')]));
}

function backupDialog() {
  const file = h('input', { type: 'file', accept: '.json,application/json', 'aria-label': 'فایل پشتیبان', onchange: async () => {
    try {
      const data = JSON.parse(await file.files[0].text());
      let added = 0, dup = 0, bad = 0;
      for (const c of data.configs) {
        try {
          const p = parseConfig(c.raw); // re-validate everything from a file
          const r = await save([p], { name: String(c.name || ''), category: String(c.category || '') });
          added += r.added; dup += r.dup;
        } catch { bad++; }
      }
      for (const s of data.subs || []) if (isHttps(s.url)) await upsertSub(s.url, String(s.name || ''));
      closeModal(); await reload(); toast(report({ added, dup }, bad));
    } catch { toast('فایل پشتیبان معتبر نیست'); }
  } });
  openModal('پشتیبان',
    h('p', { cls: 'err' }, 'فایل پشتیبان رمزگذاری نشده است. آن را برای کسی نفرست و در GitHub قرار نده.'),
    btn('دانلود پشتیبان', () => {
      const data = { app: 'arca-connect', version: 1, configs: configs.map(({ raw, name, category }) => ({ raw, name, category })), subs: subs.map(({ url, name }) => ({ url, name })) };
      const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' })), download: 'arca-connect-backup.json' });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }),
    h('p', { cls: 'sub' }, 'بازیابی از فایل:'), file);
}

function wipeDialog() {
  openModal('حذف همه', h('p', {}, 'همه کانفیگ‌ها و اشتراک‌ها پاک شوند؟'), btn('ادامه', () => {
    const word = h('input', { placeholder: 'حذف', 'aria-label': 'عبارت تأیید' });
    openModal('تأیید دوم', h('p', {}, 'برای تأیید نهایی کلمه «حذف» را بنویس.'), word, btn('حذف همیشگی', async () => {
      if (word.value.trim() !== 'حذف') return toast('کلمه تأیید درست نیست');
      await db.clear('configs'); await db.clear('subs'); closeModal(); await reload(); toast('همه چیز پاک شد');
    }, 'danger'));
  }, 'danger'));
}

// Entry point: any element with data-arca-connect opens the module; otherwise add a floating button.
root.append(css, app);
document.body.append(host);
document.addEventListener('click', (e) => { if (e.target.closest?.('[data-arca-connect]')) { e.preventDefault(); open(); } });
if (!document.querySelector('[data-arca-connect]')) {
  const fab = btn('ARCA Connect', open, 'fab');
  fab.hidden = true;
  css.addEventListener('load', () => { fab.hidden = false; });
  root.append(fab);
}
