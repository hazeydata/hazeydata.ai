// Shared TPCR waitlist form wiring -> POST /api/subscribe (source=tpcr-trip-planner).
// Server-side Pages Function handles Beehiiv; no API key in client code.
(function () {
  function wire(form) {
    var input = form.querySelector('input[type="email"]');
    var status = form.querySelector('.wl-status');
    var btn = form.querySelector('button[type="submit"]');
    if (!input || !status || !btn) return;
    var defaultLabel = btn.textContent;
    var confirmText = form.dataset.confirmation || "You're on the waitlist. Check your inbox to confirm your email. We'll email you when it opens.";

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var email = (input.value || '').trim();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        status.dataset.state = 'error';
        status.textContent = 'Enter a valid email address to join the waitlist.';
        input.focus();
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Joining...';
      status.dataset.state = '';
      status.textContent = '';

      try {
        var fd = new FormData();
        fd.set('email', email);
        fd.set('source', 'tpcr-trip-planner');
        var res = await fetch('/api/subscribe', {
          method: 'POST',
          headers: { Accept: 'application/json' },
          body: fd
        });
        var data = await res.json().catch(function () { return {}; });
        if (res.ok && (data.status === 'subscribed' || data.status === 'pending_confirmation' || data.status === 'already_subscribed' || data.status === 'duplicate' || data.status === 'ok')) {
          status.dataset.state = 'ok';
          status.textContent = confirmText;
          input.value = '';
        } else {
          status.dataset.state = 'error';
          status.textContent = data.error || 'Could not join the waitlist right now. Try again in a moment.';
        }
      } catch (_err) {
        status.dataset.state = 'error';
        status.textContent = 'Could not reach the waitlist right now. Try again in a moment.';
      } finally {
        btn.disabled = false;
        btn.textContent = defaultLabel;
      }
    });
  }

  document.querySelectorAll('form[data-tpcr-waitlist]').forEach(wire);
})();
