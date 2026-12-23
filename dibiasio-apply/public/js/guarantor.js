// "Need a guarantor or cosigner?" box for applicants: download the blank form,
// or send it on. On phones the share sheet sends the PDF itself (email, text,
// etc.); elsewhere an email opens with a download link, since mailto links
// can't carry attachments.
(function (root) {
  const { esc } = DRUI;
  // Each application names its guarantor PDF (Hamilton has its own); default the general one.
  const pdfOf = (o) => (o && o.pdf) || DR.GUARANTOR_URL;
  const nameOf = (o) => (pdfOf(o) === DR.HAMILTON_GUARANTOR_URL ? 'Hamilton Guarantor Form' : 'Guarantor Form');

  function message({ applicantName, property, agent, pdf }) {
    const o = { pdf };
    const lines = [
      'Hi,',
      '',
      'I\'m applying for an apartment' + (property ? ' at ' + property : '') + ' and need a guarantor (cosigner). Would you be willing to help?',
      '',
      'Here is the ' + nameOf(o) + ': ' + location.origin + pdfOf(o),
      '',
      'Please fill it out, sign it, and send it back to me' +
        (agent && agent.email ? ', or straight to my agent, ' + agent.name + ', at ' + agent.email : '') + '.',
      '',
      'Thank you!',
    ];
    if (applicantName) lines.push(applicantName);
    return lines.join('\n');
  }

  function html(pdf) {
    const o = { pdf };
    return '<div class="card" data-guarantor><h2>Need a guarantor or cosigner?</h2>' +
      '<p class="muted">If someone is guaranteeing your lease, they need to fill out and sign this form. Download it, or send it straight to them.</p>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap">' +
      '<a class="btn secondary" href="' + esc(pdfOf(o)) + '" target="_blank" download="' + esc(nameOf(o)) + '.pdf">⬇ Download ' + esc(nameOf(o)) + ' (PDF)</a>' +
      '<button type="button" class="btn secondary" data-guarantor-send>✉ Email / share with my guarantor</button></div>' +
      '<p class="small muted" style="margin:10px 0 0">When it comes back signed, upload it under <b>' + esc(o.pdf === DR.HAMILTON_GUARANTOR_URL ? 'Hamilton Guarantor Form' : 'Guarantor form') + '</b>.</p></div>';
  }

  // opts: { applicantName, property, agent: { name, email } } — read when clicked, so they can change.
  function bind(container, opts) {
    const btn = container.querySelector('[data-guarantor-send]');
    if (!btn) return;
    btn.onclick = async () => {
      const o = typeof opts === 'function' ? opts() : opts || {};
      const subject = nameOf(o) + ' for my apartment application';
      const text = message(o);
      if (navigator.canShare) {
        try {
          const blob = await fetch(pdfOf(o)).then((r) => r.blob());
          const file = new File([blob], nameOf(o) + '.pdf', { type: 'application/pdf' });
          if (navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], title: subject, text });
            return;
          }
        } catch (e) {
          if (e && e.name === 'AbortError') return; // they closed the share sheet
        }
      }
      location.href = 'mailto:?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(text);
    };
  }

  root.DRGuarantor = { html, bind, message };
})(this);
