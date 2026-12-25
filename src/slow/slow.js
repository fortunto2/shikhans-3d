// The guide for a visitor whose picture stutters, one for both pages: the flight joins this file (page/parts.txt), the forest imports it (src/card.ts).
// On a Windows laptop with two graphics cards the browser takes the weak one whatever a page asks for (developer.chrome.com/docs/web-platform/webgpu/
// troubleshooting-tips); a page can neither switch it nor open chrome:// addresses, so it says what to do and copies the address.
export const SLOW = {
  /** Weak cards that sit in the processor, and software ones, by the WebGL name of the card. */
  builtIn: name => (/Intel|SwiftShader|Basic Render|llvmpipe/i.test(name) && !/\bArc\b/i.test(name)) || (/Radeon.*Graphics/i.test(name) && !/RX \d{4}/i.test(name)),
  windows: () => navigator.userAgent.includes('Windows'),
  /** 'ANGLE (Intel, Intel(R) UHD Graphics 620 (0x3EA0) Direct3D11 vs_5_0 ps_5_0, D3D11)' -> 'Intel UHD Graphics 620' */
  plain: name => (/^ANGLE \([^,]*, (?:ANGLE Metal Renderer: )?(.*)$/.exec(name)?.[1] ?? name).replace(/\((?:R|TM)\)/gi, '').replace(/\s*(?:\(0x|Direct3D|vs_\d|OpenGL|, ).*$/i, '').replace(/\)+$/, '').replace(/\s+/g, ' ').trim(),
  /** Fills `box` and shows it. `card`: the WebGL name; `weak`: built in; `touch`: a phone; `tip`: the page's own way to draw less, a sentence; `less`: a button that does it; `done`: the guide was read. */
  show(box, { card, weak, touch, english, tip, less, done }) {
    const L = english ? {
      head: 'Is it slow?', now: 'Now drawing: ', weak: ', the built-in card', copy: 'Copy the address', copied: 'Copied', open: 'Open Windows settings', ok: 'Got it',
      flag: 'If the laptop has a second, stronger card, switch it on. Copy this address, paste it into the address bar, choose Enabled and press Restart:',
      app: 'It did not help? Windows Settings, System, Display, Graphics, @, High performance. Then close every browser window and open it again.',
      power: touch ? 'Close the other tabs and heavy apps. A hot or nearly empty phone slows down by itself.' : 'Plug the laptop in and close the other heavy tabs.',
    } : {
      head: 'Тормозит?', now: 'Сейчас рисует: ', weak: ', встроенная карта', copy: 'Скопировать адрес', copied: 'Скопировано', open: 'Открыть настройки Windows', ok: 'Понятно',
      flag: 'Если в ноутбуке есть вторая, мощная карта, включите её. Скопируйте этот адрес, вставьте в адресную строку, выберите Enabled и нажмите «Перезапустить»:',
      app: 'Не помогло? Параметры Windows, Система, Дисплей, Графика, @, «Высокая производительность». Потом закройте все окна браузера и откройте снова.',
      power: touch ? 'Закройте другие вкладки и тяжёлые приложения. Горячий или почти севший телефон замедляется сам.' : 'Включите ноутбук в розетку и закройте другие тяжёлые вкладки.',
    };
    const [, app, scheme] = [['Edg/', 'Microsoft Edge', 'edge'], ['YaBrowser/', 'Yandex', 'browser'], ['OPR/', 'Opera', 'opera'], ['Firefox/', 'Firefox', ''], ['', 'Google Chrome', 'chrome']].find(([k]) => navigator.userAgent.includes(k));
    const el = (tag, text, into) => { const e = document.createElement(tag); e.textContent = text; into.append(e); return e; };
    const button = (text, into, on) => { const b = el('button', text, into); b.type = 'button'; b.onclick = on; return b; };
    box.replaceChildren(); el('h2', L.head, box); if (!touch) el('p', L.now + SLOW.plain(card) + (weak ? L.weak : ''), box).className = 'card-now';
    const steps = el('ol', '', box);
    if (SLOW.windows() && weak) {
      if (scheme) {
        const li = el('li', L.flag, steps), row = el('div', '', li), at = el('code', `${scheme}://flags/#force-high-performance-gpu`, row); row.className = 'row';
        const b = button(L.copy, row, () => navigator.clipboard.writeText(at.textContent).then(() => { b.textContent = L.copied; }, () => getSelection().selectAllChildren(at))); // (no clipboard: it stands selected)
      }
      const li = el('li', L.app.replace('@', app), steps), row = el('div', '', li); row.className = 'row'; button(L.open, row, () => { location.href = 'ms-settings:display-advancedgraphics'; });
    }
    el('li', L.power, steps); if (tip) el('li', tip, steps);
    const end = el('div', '', box); end.className = 'row'; if (less) button(less.text, end, less.on); button(L.ok, end, () => { box.hidden = true; done?.(); });
    box.hidden = false; box.scrollTop = 0;
  },
};
