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
  document.querySelectorAll('input[role="combobox"]').forEach(inp => {
    const ctl = inp.closest('.select__control') || inp.parentElement;
    const late = inp.dataset.late || inp.dataset.remote;
    const options = (inp.dataset.options || late).split('|');
    let menu = null;
    const close = () => { if (menu) { menu.remove(); menu = null; } };
    const pick = o => { ctl.querySelector('.select__single-value').textContent = o; inp.value = ''; inp.dataset.chosen = o; close(); };
    const open = () => {
      close();
      menu = document.createElement('div');
      menu.className = 'select__menu';
      const t = inp.value.toLowerCase();
      if (inp.dataset.remote && !t) return;
      options.filter(o => o.toLowerCase().includes(t)).forEach(o => {
        const d = document.createElement('div');
        d.className = 'select__option';
        d.setAttribute('role', 'option');
        d.textContent = o;
        d.addEventListener('mousedown', e => { e.preventDefault(); pick(o); });
        menu.appendChild(d);
      });
      ctl.parentElement.appendChild(menu);
    };
    inp.addEventListener('focus', open);
    inp.addEventListener('click', open);
    inp.addEventListener('input', open);
    if (late) {
      inp.addEventListener('blur', () => { inp.value = ''; close(); });
      inp.addEventListener('keydown', e => {
        const first = menu && menu.querySelector('[role="option"]');
        if (e.key === 'Enter' && first) { e.preventDefault(); pick(first.textContent); }
      });
    }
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
    if (mode === 'emailed') {
      document.querySelector('main, body').innerHTML = '<h1>One more step</h1><p>Enter the 6-digit code we emailed you to finish applying.</p><input id="c">';
      return;
    }
    if (mode === 'closed' || mode === 'filled') {
      document.querySelector('main, body').innerHTML = mode === 'closed'
        ? '<p>Thank you for your interest, but this position is no longer accepting applications.</p>'
        : '<p>Thank you for your interest in Example Studio.</p><p>This position has been filled and your application could not be accepted.</p>';
      return;
    }
    if (mode === 'said') {
      document.querySelector('main, body').innerHTML = '<p>Thank you for your interest.</p><p id="said"></p>';
      document.getElementById('said').textContent = qs.get('say');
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
    document.querySelector('main, body').innerHTML = '<h1>Thank you for applying.</h1><p>Your application has been received. Confirmation TEST-12345.</p>' +
      (mode === 'later' ? '<p>We will write to you when the position is filled.</p>' : '');
  };
  if (form.tagName === 'FORM') form.addEventListener('submit', handler);
  const sb = document.querySelector('[data-fixture-submit]');
  if (sb) sb.addEventListener('click', handler);
})();
