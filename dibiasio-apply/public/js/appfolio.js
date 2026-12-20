// Copy sheet: one applicant's saved details in the order most online rental
// applications (AppFolio and similar) ask for them, with a Copy button on each line.
(function () {
  const { esc, money, date } = DRUI;
  const { FORMS } = DR;
  const appId = new URLSearchParams(location.search).get('app');
  const out = document.getElementById('out');
  let revealed = false;

  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.add('hidden'), 1800);
  }

  // [section title, [[label, value], ...]]; empty lines are left out.
  function sections(p) {
    const addr = (pre) => [p[pre + 'Street'], p[pre + 'Unit'] && 'Unit ' + p[pre + 'Unit']].filter(Boolean).join(', ');
    const since = (pre) => (p[pre + 'From'] ? date(p[pre + 'From']) : '') || p[pre + 'Since'] || p[pre + 'Dates'] || '';
    const m = (v) => (v ? money(v) : '');
    return [
      ['Applicant', [
        ['First name', p.firstName], ['Middle name', p.middleName], ['Last name', p.lastName], ['Suffix', p.suffix],
        ['Email', p.email], ['Phone', p.phone], ['Other phone', p.phone2], ['Date of birth', date(p.dob)],
        ['Social Security number', p.ssn], ['ITIN', p.itin], ['Driver\'s license #', p.license], ['License state', p.licenseState],
      ]],
      ['Current residence', [
        ['Street address', addr('cur')], ['City', p.curCity], ['State', p.curState], ['ZIP code', p.curZip],
        ['Moved in / how long', since('cur')], ['Monthly rent', m(p.curRent)],
        ['Landlord name', p.curLandlord], ['Landlord phone', p.curLandlordPhone], ['Landlord email', p.curLandlordEmail], ['Landlord address', p.curLandlordAddress],
        ['Reason for leaving', p.reasonForMoving],
      ]],
      ['Previous residence', [
        ['Street address', addr('prev')], ['City', p.prevCity], ['State', p.prevState], ['ZIP code', p.prevZip],
        ['Dates', p.prevDates || [date(p.prevFrom), date(p.prevTo)].filter(Boolean).join(' – ')], ['Monthly rent', m(p.prevRent)],
        ['Landlord name', p.prevLandlord], ['Landlord phone', p.prevLandlordPhone], ['Landlord email', p.prevLandlordEmail], ['Landlord address', p.prevLandlordAddress],
        ['Reason for leaving', p.prevReason],
      ]],
      ['Employment', [
        ['Employer', p.employer], ['Position', p.position], ['Employer address', p.employerAddress], ['Employer phone', p.employerPhone],
        ['Start date', date(p.startDate)], ['Length of employment', p.employmentLength], ['Monthly income (before taxes)', m(p.monthlyIncome)],
        ['Supervisor', p.supervisorName], ['Supervisor phone', p.supervisorPhone], ['Supervisor email', p.supervisorEmail],
        ['Previous employer', p.prevEmployer], ['Previous employer address', p.prevEmployerAddress], ['Previous employer phone', p.prevEmployerPhone], ['Previous length of employment', p.prevEmploymentLength],
      ]],
      ['Additional income', [['Monthly amount', m(p.otherIncomeMonthly)], ['Source', p.otherIncomeSource]]],
      ['Other occupants', [['Adults', p.coTenants], ['Children under 18', p.minors]]],
      ['Pets', [['Any pets?', p.hasPet], ['Details', p.petDetails]]],
      ['Vehicle', [['Vehicle', p.vehicle], ['Make', p.carMake], ['Model', p.carModel], ['Year', p.carYear], ['License plate', p.carPlate]]],
      ['Emergency contact', [['Name', p.emergencyName], ['Relationship', p.emergencyRelationship], ['Phone', p.emergencyPhone], ['Email', p.emergencyEmail], ['Address', p.emergencyAddress]]],
      ['Reference', [['Name', p.refName], ['Relationship', p.refRelationship], ['Phone', p.refPhone], ['Address', p.refAddress]]],
    ].map(([title, rows]) => [title, rows.filter(([, v]) => v != null && String(v).trim() !== '')]).filter(([, rows]) => rows.length);
  }

  function draw(data) {
    const first = (data.profile.firstName || data.name || '').split(' ')[0];
    const docLabel = (id) => {
      for (const f of Object.values(FORMS)) { const d = f.documents.find((x) => x.id === id); if (d) return d.label; }
      return { credit_report: 'Credit report', eviction_check: 'Court records search' }[id] || 'Other document';
    };
    let n = 0;
    out.innerHTML = `
      <h1 style="margin-bottom:4px">${esc(data.name)}</h1>
      <p class="muted" style="margin-top:0">From their ${esc((FORMS[data.formType] || {}).short || '')} application${data.property ? ' for ' + esc(data.property) : ''}${data.draft ? ' (not signed yet)' : ''}.</p>
      <div class="notice small no-print">${esc(first)} answers the background questions (evictions, convictions and so on), agrees to the screening and signs the online application themselves. Check that nothing has changed (pay, address, phone) before you use these details.</div>
      ${sections(data.profile).map(([title, rows]) => '<section class="block"><h2>' + esc(title) + '</h2><table class="copy">' +
        rows.map(([label, v]) => '<tr><td class="l">' + esc(label) + '</td><td class="v" id="v' + (++n) + '">' + esc(v) + '</td><td class="c">' + (String(v).includes('•') ? '' : '<button class="btn ghost small" data-copy="v' + n + '">Copy</button>') + '</td></tr>').join('') +
        '</table></section>').join('')}
      <section class="block no-print"><h2>Documents on file</h2><table class="copy">
        ${data.files.length ? data.files.map((f) => '<tr><td class="l">' + esc(docLabel(f.docType)) + '</td><td class="v"><a href="/api/files/' + esc(data.appId) + '/' + esc(f.id) + '" target="_blank">' + esc(f.name) + '</a></td><td class="c"><a class="btn ghost small" href="/api/files/' + esc(data.appId) + '/' + esc(f.id) + '?download=1">Download</a></td></tr>').join('') : '<tr><td class="muted">No documents uploaded.</td></tr>'}
      </table></section>
      <p class="small muted">Prepared by Dibiasio Realty. Contains confidential personal information — handle and dispose of securely.</p>`;
    out.querySelectorAll('[data-copy]').forEach((b) => b.onclick = () => {
      const text = document.getElementById(b.dataset.copy).textContent;
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast('Copied'), () => prompt('Copy this:', text));
    });
  }

  async function load() {
    const r = await fetch('/api/apps/' + encodeURIComponent(appId) + '/profile' + (revealed ? '?reveal=1' : ''));
    if (r.status === 401) { out.innerHTML = '<p>Please <a href="/agent">sign in</a> first.</p>'; return; }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) { out.innerHTML = '<div class="notice bad">' + esc(data.error || 'Not found.') + '</div>'; return; }
    document.title = 'Copy sheet – ' + data.name + ' | Dibiasio Realty';
    document.getElementById('reveal').textContent = revealed ? 'Hide full SSN' : 'Show full SSN';
    draw(data);
  }
  document.getElementById('print').onclick = () => window.print();
  document.getElementById('reveal').onclick = () => { revealed = !revealed; load(); };
  load();
})();
