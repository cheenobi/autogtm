(function () {
  const qs = new URLSearchParams(location.search);
  const mode = qs.get('mode') || 'ok';
  const extra = qs.get('extra');
  const slot = document.getElementById('extra');
  if (extra && slot) {
    slot.innerHTML = '<div class="text-input-wrapper"><label for="question_x"></label><div class="input-wrapper"><textarea id="question_x" aria-required="true"></textarea></div></div>';
    slot.querySelector('label').textContent = extra + '*';
  }
  if (qs.get('pay') && slot) {
    const d = document.createElement('div');
    d.className = 'field-wrapper';
    d.innerHTML = '<div class="text-input-wrapper"><label for="question_pay">What are your salary expectations?*</label><div class="input-wrapper"><input id="question_pay" type="text" aria-required="true"></div></div>';
    slot.parentNode.insertBefore(d, slot);
  }
  document.querySelectorAll('input[role="combobox"][data-options]').forEach(inp => {
    const ctl = inp.closest('.select__control') || inp.parentElement;
    const options = inp.dataset.options.split('|');
    let menu = null;
    const close = () => { if (menu) { menu.remove(); menu = null; } };
    const open = () => {
      close();
      menu = document.createElement('div');
      menu.className = 'select__menu';
      const t = inp.value.toLowerCase();
      options.filter(o => o.toLowerCase().includes(t)).forEach(o => {
        const d = document.createElement('div');
        d.className = 'select__option';
        d.setAttribute('role', 'option');
        d.textContent = o;
        d.addEventListener('mousedown', e => { e.preventDefault(); ctl.querySelector('.select__single-value').textContent = o; inp.value = ''; inp.dataset.chosen = o; close(); });
        menu.appendChild(d);
      });
      ctl.parentElement.appendChild(menu);
    };
    inp.addEventListener('focus', open);
    inp.addEventListener('click', open);
    inp.addEventListener('input', open);
  });
  document.querySelectorAll('[class*="_yesno_"]').forEach(g => {
    g.querySelectorAll('button').forEach(b => b.addEventListener('click', e => {
      e.preventDefault();
      g.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', 'false'));
      b.setAttribute('aria-pressed', 'true');
      const cb = g.querySelector('input[type="checkbox"]');
      if (cb) cb.checked = b.textContent.trim() === 'Yes';
    }));
  });
  function collect() {
    const out = {};
    document.querySelectorAll('input, select, textarea').forEach(el => {
      const key = el.id || el.name;
      if (!key || el.classList.contains('rs-required')) return;
      if (el.type === 'file') out[key] = el.files.length ? el.files[0].name : '';
      else if (el.type === 'radio' || el.type === 'checkbox') { if (el.checked) out[key] = (out[key] ? out[key] + '|' : '') + (el.value || 'on'); }
      else if (el.getAttribute('role') === 'combobox') out[key] = el.dataset.chosen || '';
      else out[key] = el.value;
    });
    document.querySelectorAll('[class*="_yesno_"]').forEach((g, i) => { const b = g.querySelector('button[aria-pressed="true"]'); out['yesno_' + i] = b ? b.textContent.trim() : ''; });
    return out;
  }
  const form = document.querySelector('form') || document.body;
  const handler = async e => {
    if (e) e.preventDefault();
    if (mode === 'hang') return;
    if (mode === 'captcha') {
      const f = document.createElement('iframe');
      f.src = '/recaptcha/enterprise/bframe.html'; f.title = 'recaptcha challenge'; f.width = 320; f.height = 480;
      document.body.appendChild(f);
      return;
    }
    if (mode === 'code') {
      const p = document.createElement('p');
      p.textContent = 'A verification code was sent to your email address. To finish, enter the 8-character code below.';
      document.body.appendChild(p);
      return;
    }
    if (mode === 'invalid') {
      const first = document.querySelector('input[type="text"], input[type="email"]');
      first.setAttribute('aria-invalid', 'true');
      const d = document.createElement('div'); d.className = 'error'; d.textContent = 'This field is required.';
      first.parentNode.appendChild(d);
      return;
    }
    await fetch('/submit' + location.search, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ page: location.pathname, fields: collect() }) });
    if (mode === 'silent') return;
    if (mode === 'redirect') { location.href = '/thanks.html'; return; }
    document.querySelector('main, body').innerHTML = '<h1>Thank you for applying.</h1><p>Your application has been received. Confirmation TEST-12345.</p>';
  };
  if (form.tagName === 'FORM') form.addEventListener('submit', handler);
  const sb = document.querySelector('[data-fixture-submit]');
  if (sb) sb.addEventListener('click', handler);
})();
