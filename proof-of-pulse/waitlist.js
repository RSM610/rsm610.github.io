// POP waitlist: sends signups to the team's Google Form, then shows a thank-you.
(() => {
  if (window.top !== window.self) { document.documentElement.innerHTML = ''; try { window.top.location = window.self.location.href; } catch {} return; }

  // ---- Google Form connection (fill these in from the form's prefilled link) ----
  const FORM_ID = '1FAIpQLSe4YMyza-BA-JA_HZnDCZZeMujcp7WpTlBWTk5RJVW7ChjsGw';
  const ENTRY = { name: 'entry.1631341795', email: 'entry.2040037950', role: 'entry.989350781', city: 'entry.1205793858' };
  // ---------------------------------------------------------------------------------

  const $ = id => document.getElementById(id);
  const form = $('wl'), btn = $('wlBtn'), err = $('wlErr');
  const showErr = msg => { err.textContent = msg; err.hidden = false; };
  const ready = /^[A-Za-z0-9_-]{20,}$/.test(FORM_ID) && Object.values(ENTRY).every(v => /^entry\.\d+$/.test(v));

  form.addEventListener('submit', async e => {
    e.preventDefault();
    err.hidden = true;
    const name = $('wlName').value.trim();
    const email = $('wlEmail').value.trim();
    const role = (form.querySelector('input[name="role"]:checked') || {}).value || '';
    const city = $('wlCity').value.trim();
    if (!name) return showErr('Please add your name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return showErr('That email doesn’t look right.');
    if (!ready) return showErr('The waitlist isn’t connected yet. Please try again soon.');

    const body = new URLSearchParams();
    body.set(ENTRY.name, name); body.set(ENTRY.email, email); body.set(ENTRY.role, role); body.set(ENTRY.city, city);
    btn.disabled = true; btn.textContent = 'Sending…';
    try {
      // Google Forms doesn't allow reading the reply from another site, so the request is sent without reading it back.
      await fetch(`https://docs.google.com/forms/d/e/${FORM_ID}/formResponse`, { method: 'POST', mode: 'no-cors', body });
      form.hidden = true; $('wlDone').hidden = false;
    } catch {
      showErr('Couldn’t send. Check your connection and try again.');
    } finally {
      btn.disabled = false; btn.textContent = 'Join the waitlist';
    }
  });
})();
