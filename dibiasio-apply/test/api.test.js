// End-to-end API tests: boots the server against a temp data dir and walks the
// agent + applicant flows. Run with `npm test`.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 5600 + Math.floor(Math.random() * 300);
const BASE = 'http://127.0.0.1:' + PORT;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dr-test-'));
let server;
let cookie = '';

async function call(p, opts = {}) {
  const res = await fetch(BASE + p, {
    method: opts.method || 'GET',
    headers: { ...(opts.json ? { 'Content-Type': 'application/json' } : {}), ...(opts.auth === false ? {} : { cookie }) },
    body: opts.json ? JSON.stringify(opts.json) : opts.body,
  });
  const set = res.headers.get('set-cookie');
  if (set && opts.keepCookie) cookie = set.split(';')[0];
  const type = res.headers.get('content-type') || '';
  return { status: res.status, body: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
}

function application(extra = {}) {
  return {
    form: 'hamilton',
    answers: {
      name: 'Jamie Tenant', phone: '(617) 555-0100', email: 'jamie@example.com', dob: '1995-04-02', ssn: '123-45-6789',
      curStreet: '1 Main St', curCity: 'Boston', curState: 'MA', curZip: '02134', curFrom: '2022-01-01',
      curLandlord: 'Pat Owner', curLandlordPhone: '(617) 555-0111', applicantType: 'Employed', monthlySalary: '7000',
      aptAddress: '9 Elm St, Unit 2', occupants: '1', pets: '0', childrenUnder7: 'No', emergencyName: 'Sam', emergencyPhone: '(617) 555-0122',
    },
    signature: { typedName: 'Jamie Tenant', image: 'data:image/png;base64,iVBORw0KGgo=' },
    consents: { terms: true, credit: true, esign: true },
    ...extra,
  };
}

before(async () => {
  server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, SUBMIT_LIMIT: '100', STORAGE_WARN_PCT: '101', STORAGE_CRITICAL_PCT: '101', PORT: String(PORT), DATA_DIR: dataDir, PUBLIC_URL: BASE, DATA_KEY: 'a'.repeat(64), ADMIN_EMAIL: '', SMTP_URL: '', CREDIT_SCREENING_URL: 'https://screening.example.com/apply' },
    stdio: 'pipe',
  });
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => /running at/.test(d) && resolve());
    server.stderr.on('data', (d) => process.stderr.write(d));
    server.on('exit', (code) => reject(new Error('server exited ' + code)));
  });
});
after(() => { server.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); });

test('first visit requires setup, then admin can sign in', async () => {
  assert.equal((await call('/api/me')).body.needsSetup, true);
  const weak = await call('/api/setup', { method: 'POST', json: { name: 'James', email: 'james@dibiasiorealty.com', password: 'short' } });
  assert.equal(weak.status, 400);
  const ok = await call('/api/setup', { method: 'POST', json: { name: 'James', email: 'james@dibiasiorealty.com', password: 'correct horse battery' }, keepCookie: true });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.agent.role, 'admin');
  assert.equal((await call('/api/setup', { method: 'POST', json: { name: 'X', email: 'x@x.com', password: 'another long one' } })).status, 403);
});

test('agent endpoints reject anonymous requests', async () => {
  assert.equal((await call('/api/deals', { auth: false })).status, 401);
  assert.equal((await call('/api/files/x/y', { auth: false })).status, 401);
});

test('full flow: link → application with documents → agent review', async () => {
  const deal = (await call('/api/deals', { method: 'POST', json: { formType: 'hamilton', sheet: { address: '9 Elm St', unit: '2', city: 'Allston', rent: '2500', moveIn: '2026-12-01' } } })).body;
  assert.ok(deal.link.includes('/apply?d='));

  const pub = (await call('/api/public/deal/' + deal.token, { auth: false })).body;
  assert.equal(pub.formType, 'hamilton');
  assert.equal(pub.prefill.addressUnit, '9 Elm St, Unit 2, Allston');
  assert.equal(pub.agent.name, 'James');

  // Missing required answers are rejected with a list.
  const bad = new FormData();
  bad.append('payload', JSON.stringify({ ...application({ dealToken: deal.token }), answers: { name: 'Only a name' } }));
  const rejected = await call('/api/public/applications', { method: 'POST', body: bad, auth: false });
  assert.equal(rejected.status, 400);
  assert.ok(rejected.body.missing.includes('Phone'));

  const fd = new FormData();
  fd.append('payload', JSON.stringify(application({ dealToken: deal.token })));
  fd.append('doc_photo_id', new Blob([Buffer.from('%PDF-1.4 id')], { type: 'application/pdf' }), 'license.pdf');
  fd.append('doc_pay_stubs', new Blob([Buffer.from('stub')], { type: 'image/png' }), 'stub.png');
  const sub = await call('/api/public/applications', { method: 'POST', body: fd, auth: false });
  assert.equal(sub.status, 200, JSON.stringify(sub.body));
  assert.equal(sub.body.creditScreeningUrl, 'https://screening.example.com/apply');

  // Sensitive data is encrypted on disk.
  const raw = fs.readdirSync(path.join(dataDir, 'apps')).map((f) => fs.readFileSync(path.join(dataDir, 'apps', f), 'utf8')).join('');
  assert.ok(!raw.includes('123-45-6789'));
  const fileDir = fs.readdirSync(path.join(dataDir, 'files'))[0];
  const stored = fs.readdirSync(path.join(dataDir, 'files', fileDir)).map((f) => fs.readFileSync(path.join(dataDir, 'files', fileDir, f)).toString());
  assert.ok(!stored.some((s) => s.includes('%PDF')));

  const full = (await call('/api/deals/' + deal.id)).body;
  assert.equal(full.applicants.length, 1);
  const a = full.applicants[0];
  assert.equal(a.application.answers.ssn, '123-45-6789');
  assert.equal(a.application.answers.aptAddress, '9 Elm St, Unit 2, Allston', 'prefilled fields come from the deal');
  assert.equal(a.monthlyIncome, 7000);
  assert.equal(a.files.length, 2);

  const file = await call('/api/files/' + a.id + '/' + a.files.find((f) => f.docType === 'photo_id').id);
  assert.equal(file.body.toString(), '%PDF-1.4 id');

  // Applicant adds a document later via their private link.
  const token = new URL(sub.body.statusUrl).searchParams.get('t');
  const more = new FormData();
  more.append('doc_student_verification', new Blob(['sched'], { type: 'application/pdf' }), 'schedule.pdf');
  assert.equal((await call('/api/public/status/' + token + '/files', { method: 'POST', body: more, auth: false })).status, 200);
  const status = (await call('/api/public/status/' + token, { auth: false })).body;
  assert.equal(status.files.length, 3);
  assert.ok(!JSON.stringify(status).includes('123-45-6789'), 'status page never exposes answers');
  assert.equal(status.agent.email, 'james@dibiasiorealty.com', 'status page knows the agent for the guarantor message');

  // Agents choose which uploads go into the merged PDF.
  const stubs = a.files.find((f) => f.docType === 'pay_stubs');
  assert.equal(stubs.inPackage, true, 'uploads are included by default');
  const before = (await call('/api/apps/' + a.id + '/package.pdf')).body;
  const toggled = await call('/api/apps/' + a.id + '/files/' + stubs.id, { method: 'PUT', json: { inPackage: false } });
  assert.equal(toggled.body.inPackage, false);
  const { PDFDocument: PD } = require('pdf-lib');
  const after = (await call('/api/apps/' + a.id + '/package.pdf')).body;
  assert.equal((await PD.load(after)).getPageCount(), (await PD.load(before)).getPageCount() - 1, 'unticked pay stub is left out');
  assert.equal((await call('/api/apps/' + a.id + '/files/' + stubs.id, { method: 'PUT', json: { inPackage: 'no' } })).status, 400);
  assert.equal((await call('/api/apps/' + a.id + '/files/' + stubs.id, { method: 'PUT', json: { inPackage: true }, auth: false })).status, 401);
  await call('/api/apps/' + a.id + '/files/' + stubs.id, { method: 'PUT', json: { inPackage: true } });

  // The answers printed on the landlord's original form.
  const original = await call('/api/apps/' + a.id + '/original.pdf');
  assert.equal(original.status, 200);
  assert.equal(original.body.subarray(0, 5).toString(), '%PDF-');
  const { PDFDocument } = require('pdf-lib');
  assert.equal((await PDFDocument.load(original.body)).getPageCount(), 3, 'Hamilton form has 3 pages');
  assert.equal((await call('/api/apps/' + a.id + '/original.pdf', { auth: false })).status, 401);

  // Agent: deal sheet, status, credit.
  await call('/api/deals/' + deal.id, { method: 'PUT', json: { sheet: { ...full.sheet, brokerFee: '2500', feePaidBy: 'Landlord' }, status: 'Sent to landlord' } });
  const credit = new FormData();
  credit.append('doc_credit_report', new Blob(['report'], { type: 'application/pdf' }), 'credit.pdf');
  const afterCredit = (await call('/api/apps/' + a.id + '/files', { method: 'POST', body: credit })).body;
  assert.equal(afterCredit.credit.status, 'Received');

  const list = (await call('/api/deals')).body;
  assert.equal(list[0].status, 'Sent to landlord');
  assert.equal(list[0].sheet.brokerFee, '2500');
});

test('generic link without a deal creates its own deal', async () => {
  const fd = new FormData();
  fd.append('payload', JSON.stringify(application({ form: 'standard', answers: {
    name: 'Riley Renter', phone: '(508) 555-0101', email: 'riley@example.com', over18: 'Yes', curStreet: '2 Oak', curCity: 'Marlboro', curState: 'MA', curZip: '01752', curFrom: '2020-05-01',
    presLandlord: 'L', presLandlordPhone: '(508) 555-0102', employer: 'Acme', occupation: 'Engineer', salary: '90000', salaryPer: 'per year',
    refName: 'R', refPhone: '(508) 555-0103', emergencyName: 'E', emergencyPhone: '(508) 555-0104', aptAddress: '5 Pine St', occupants: '1', adults: '1', pets: '0', felony: 'No',
  } })));
  const res = await call('/api/public/applications', { method: 'POST', body: fd, auth: false });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const deals = (await call('/api/deals')).body;
  const created = deals.find((d) => d.applicants.some((a) => a.name === 'Riley Renter'));
  assert.equal(created.formType, 'standard');
  assert.equal(created.agentName, 'Unassigned');
  assert.equal(created.applicants[0].monthlyIncome, 7500);
});

test('rejects unsupported file types', async () => {
  const fd = new FormData();
  fd.append('payload', JSON.stringify(application()));
  fd.append('doc_photo_id', new Blob(['MZ'], { type: 'application/x-msdownload' }), 'evil.exe');
  const res = await call('/api/public/applications', { method: 'POST', body: fd, auth: false });
  assert.equal(res.status, 400);
});

test('agents can update their profile; email requires SMTP', async () => {
  const me = (await call('/api/me')).body.agent;
  const updated = await call('/api/agents/' + me.id, { method: 'PUT', json: { name: 'James Guilford', phone: '617-555-0000' } });
  assert.equal(updated.body.name, 'James Guilford');
  assert.equal((await call('/api/agents/' + me.id, { method: 'PUT', json: { name: '  ' } })).status, 400);
  assert.equal((await call('/api/public/config', { auth: false })).body.emailEnabled, false);
  const res = await call('/api/email', { method: 'POST', json: { to: 'a@example.com', subject: 'Hi', text: 'Hello' } });
  assert.equal(res.status, 400);
  assert.equal((await call('/api/email', { method: 'POST', json: { to: 'a@example.com', subject: 'Hi', text: 'x' }, auth: false })).status, 401);
});

test('agents can add and delete notes on an application; others cannot delete them', async () => {
  const deal = (await call('/api/deals', { method: 'POST', json: { formType: 'standard', sheet: { address: '7 Note St' } } })).body;
  assert.equal((await call('/api/deals/' + deal.id + '/notes', { method: 'POST', json: { text: '  ' } })).status, 400);
  const notes = (await call('/api/deals/' + deal.id + '/notes', { method: 'POST', json: { text: 'Called landlord, waiting on reference' } })).body;
  assert.equal(notes.length, 1);
  assert.match(notes[0].by, /^James/);
  const listed = (await call('/api/deals')).body.find((d) => d.id === deal.id);
  assert.equal(listed.notes[0].text, 'Called landlord, waiting on reference');
  assert.equal((await call('/api/deals/' + deal.id + '/notes', { method: 'POST', json: { text: 'x' }, auth: false })).status, 401);

  // A regular agent can't delete someone else's note; the admin who wrote it can.
  const adminCookie = cookie;
  await call('/api/agents', { method: 'POST', json: { name: 'Aaron', email: 'aaron@dibiasiorealty.com', password: 'another long password', role: 'agent' } });
  await call('/api/login', { method: 'POST', json: { email: 'aaron@dibiasiorealty.com', password: 'another long password' }, keepCookie: true });
  assert.equal((await call('/api/deals/' + deal.id + '/notes/' + notes[0].id, { method: 'DELETE' })).status, 403);
  cookie = adminCookie;
  assert.deepEqual((await call('/api/deals/' + deal.id + '/notes/' + notes[0].id, { method: 'DELETE' })).body, []);
});

async function submit(payload) {
  const fd = new FormData();
  fd.append('payload', JSON.stringify(payload));
  return call('/api/public/applications', { method: 'POST', body: fd, auth: false });
}
async function resubmit(token, payload, file) {
  const fd = new FormData();
  fd.append('payload', JSON.stringify(payload));
  if (file) fd.append('doc_pay_stubs', new Blob([file], { type: 'application/pdf' }), 'stub.pdf');
  return call('/api/public/edit/' + token, { method: 'POST', body: fd, auth: false });
}

test('agent sends an application back; applicant updates and re-signs it', async () => {
  const deal = (await call('/api/deals', { method: 'POST', json: { formType: 'hamilton' } })).body;
  const sub = await submit(application({ dealToken: deal.token, answers: { ...application().answers, itin: '912-34-5678' } }));
  assert.equal(sub.status, 200);
  const token = new URL(sub.body.statusUrl).searchParams.get('t');
  let app = (await call('/api/deals/' + deal.id)).body.applicants[0];

  // Not readable until the agent sends it back.
  assert.equal((await call('/api/public/edit/' + token, { auth: false })).status, 403);
  assert.equal((await call('/api/apps/' + app.id + '/reopen', { method: 'POST', json: { note: 'Add your previous landlord' }, auth: false })).status, 401);

  const reopened = (await call('/api/apps/' + app.id + '/reopen', { method: 'POST', json: { note: 'Add your previous landlord' } })).body;
  assert.equal(reopened.reopened.note, 'Add your previous landlord');
  assert.ok(reopened.editUrl.endsWith('/apply?u=' + token));
  const status = (await call('/api/public/status/' + token, { auth: false })).body;
  assert.equal(status.reopened.note, 'Add your previous landlord');
  assert.ok(status.editUrl);

  const edit = (await call('/api/public/edit/' + token, { auth: false })).body;
  assert.equal(edit.answers.ssn, '•••-••-6789', 'SSN is masked');
  assert.equal(edit.answers.itin, '•••-••-5678', 'ITIN is masked');
  assert.equal(edit.answers.name, 'Jamie Tenant');
  assert.equal(edit.note, 'Add your previous landlord');

  // Missing signature is rejected and nothing changes.
  const noSig = await resubmit(token, { answers: edit.answers, consents: { terms: true, credit: true } });
  assert.equal(noSig.status, 400);

  const updated = await resubmit(token, {
    answers: { ...edit.answers, prevLandlord: 'Old Landlord LLC', phone: '(617) 555-0199' },
    signature: { typedName: 'Jamie Tenant', image: 'data:image/png;base64,iVBORw0KGgo=' },
    consents: { terms: true, credit: true, esign: true },
  }, Buffer.from('%PDF-1.4 stub'));
  assert.equal(updated.status, 200, JSON.stringify(updated.body));

  const full = (await call('/api/deals/' + deal.id)).body;
  app = full.applicants[0];
  assert.equal(app.reopened, null);
  assert.ok(app.resubmittedAt);
  assert.equal(app.versions, 2);
  assert.equal(app.application.answers.ssn, '123-45-6789', 'stored SSN kept');
  assert.equal(app.application.answers.itin, '912-34-5678', 'stored ITIN kept');
  assert.equal(app.application.answers.prevLandlord, 'Old Landlord LLC');
  assert.equal(app.phone, '(617) 555-0199', 'summary refreshed');
  assert.equal(app.history.length, 1);
  assert.equal(app.history[0].application.answers.phone, '(617) 555-0100', 'previous version kept');
  assert.equal(app.history[0].note, 'Add your previous landlord');
  assert.equal(app.files.filter((f) => f.docType === 'pay_stubs').length, 1, 'new document added');
  assert.ok(full.activity.some((x) => /Updated and re-signed/.test(x.text)));

  // Closed again after resubmitting.
  assert.equal((await call('/api/public/edit/' + token, { auth: false })).status, 403);
});

test('Beantown (Rev 02-2026): emergency contact required, up to 5 people, cars for the first two', async () => {
  const { FORMS } = require('../public/js/forms');
  const form = FORMS.beantown;
  const members = form.steps.find((s) => s.id === 'household').fields[0];
  assert.equal(members.max, 5);
  assert.deepEqual(members.fields.filter((f) => f.upTo === 1).map((f) => f.k), ['carMake', 'carModel', 'carYear', 'carPlate']);
  const deal = (await call('/api/deals', { method: 'POST', json: { formType: 'beantown' } })).body;
  const answers = {
    name: 'Ana Lima', phone: '(617) 555-0100', email: 'ana@example.com', curStreet: '3 Elm', curCity: 'Waltham', curState: 'MA', curZip: '02453',
    preferredSize: 'Two bedroom', mobileVoucher: 'No', felony: 'No', evicted: 'No', hasPet: 'No',
    members: [{ fullName: 'Ana Lima', dob: '1990-01-01', carMake: 'Toyota', carModel: 'Camry', carYear: '2019', carPlate: '1ABC23' }],
  };
  const sig = { typedName: 'Ana Lima', image: 'data:image/png;base64,iVBORw0KGgo=' }, consents = { terms: true, credit: true, esign: true };
  const missing = await submit({ dealToken: deal.token, answers, signature: sig, consents });
  assert.equal(missing.status, 400);
  assert.ok(missing.body.missing.includes('Name') && missing.body.missing.includes('Phone'), JSON.stringify(missing.body.missing));
  const ok = await submit({ dealToken: deal.token, answers: { ...answers, emergencyName: 'Rui Lima', emergencyPhone: '(617) 555-0199' }, signature: sig, consents });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const app = (await call('/api/deals/' + deal.id)).body.applicants[0];
  assert.equal(app.application.answers.members[0].carPlate, '1ABC23');
  const pdf = await call('/api/apps/' + app.id + '/original.pdf');
  assert.equal(pdf.status, 200);
  assert.equal(pdf.body.subarray(0, 4).toString(), '%PDF');
});

test('household SSNs are matched back even when members are reordered; agent can cancel', async () => {
  const deal = (await call('/api/deals', { method: 'POST', json: { formType: 'beantown' } })).body;
  const answers = {
    name: 'Ana Lima', phone: '(617) 555-0100', email: 'ana@example.com', curStreet: '3 Elm', curCity: 'Waltham', curState: 'MA', curZip: '02453',
    preferredSize: 'Two bedroom', mobileVoucher: 'No', felony: 'No', evicted: 'No', hasPet: 'No',
    emergencyName: 'Rui Lima', emergencyPhone: '(617) 555-0199',
    members: [{ fullName: 'Ana Lima', dob: '1990-01-01', ssn: '111-22-3333' }, { fullName: 'Bo Lima', dob: '1991-01-01', ssn: '444-55-6666' }],
  };
  const sub = await submit({ dealToken: deal.token, answers, signature: { typedName: 'Ana Lima', image: 'data:image/png;base64,iVBORw0KGgo=' }, consents: { terms: true, credit: true, esign: true } });
  const token = new URL(sub.body.statusUrl).searchParams.get('t');
  const app = (await call('/api/deals/' + deal.id)).body.applicants[0];

  // Cancelling closes the link again.
  await call('/api/apps/' + app.id + '/reopen', { method: 'POST', json: {} });
  assert.equal((await call('/api/apps/' + app.id + '/reopen', { method: 'DELETE' })).body.reopened, null);
  assert.equal((await call('/api/public/edit/' + token, { auth: false })).status, 403);

  await call('/api/apps/' + app.id + '/reopen', { method: 'POST', json: {} });
  const edit = (await call('/api/public/edit/' + token, { auth: false })).body;
  const [ana, bo] = edit.answers.members;
  const res = await resubmit(token, {
    answers: { ...edit.answers, members: [bo, ana, { fullName: 'Cy Lima', dob: '2015-01-01' }] },
    signature: { typedName: 'Ana Lima', image: 'data:image/png;base64,iVBORw0KGgo=' }, consents: { terms: true, credit: true, esign: true },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const members = (await call('/api/deals/' + deal.id)).body.applicants[0].application.answers.members;
  assert.deepEqual(members.map((m) => m.fullName + ':' + (m.ssn || '')), ['Bo Lima:444-55-6666', 'Ana Lima:111-22-3333', 'Cy Lima:']);
});

test('agents record eviction / court-record check results', async () => {
  const deal = (await call('/api/deals')).body.find((d) => d.applicants.length);
  const app = deal.applicants[0];
  assert.equal(app.eviction.status, 'Not checked');
  assert.equal((await call('/api/apps/' + app.id + '/eviction', { method: 'PUT', json: { status: 'Bogus' } })).status, 400);
  assert.equal((await call('/api/apps/' + app.id + '/eviction', { method: 'PUT', json: { status: 'No records found' }, auth: false })).status, 401);
  const saved = (await call('/api/apps/' + app.id + '/eviction', { method: 'PUT', json: {
    status: 'Records found', notes: 'Matched by DOB',
    cases: [{ person: app.name, type: 'Eviction (summary process)', outcome: 'Dismissed', court: 'Eastern Housing Court', caseNo: '24H84SP001234', filed: '2024-03-01' }, { filed: 'not a date' }],
  } })).body;
  assert.equal(saved.eviction.status, 'Records found');
  assert.equal(saved.eviction.cases.length, 2);
  assert.equal(saved.eviction.cases[0].caseNo, '24H84SP001234');
  assert.equal(saved.eviction.cases[1].filed, '', 'bad dates dropped');
  assert.match(saved.eviction.by, /^James/);
  const full = (await call('/api/deals/' + deal.id)).body;
  assert.ok(full.activity.some((x) => /Eviction check for .*Records found \(2 cases\)/.test(x.text)));
});

const guarantorAnswers = (extra = {}) => ({
  name: 'Maria Rivera', phone: '(508) 555-0144', email: 'maria@example.com', dob: '1965-03-02', ssn: '222-33-4444',
  curStreet: '14 Elm Road', curCity: 'Framingham', curState: 'MA', curZip: '01701',
  tenantName: 'Jordan Rivera', relationship: 'Mother', employer: 'Framingham Public Schools', salary: '98000', salaryPer: 'per year', ...extra,
});

test('guarantor link adds a guarantor application to the same deal', async () => {
  const deal = (await call('/api/deals', { method: 'POST', json: { formType: 'standard', sheet: { address: '45 Moody Street', unit: '3', city: 'Waltham', rent: '2650' } } })).body;
  assert.match(deal.guarantorLink, /\/apply\?d=/);
  assert.notEqual(deal.guarantorLink, deal.link);
  const gToken = new URL(deal.guarantorLink).searchParams.get('d');

  const pub = (await call('/api/public/deal/' + gToken, { auth: false })).body;
  assert.equal(pub.formType, 'guarantor');
  assert.equal(pub.prefill.addressUnit, '45 Moody Street, Unit 3, Waltham');

  // A tenant on the normal link, then the guarantor on theirs.
  assert.equal((await submit(application({ dealToken: deal.token, form: 'standard', answers: {
    name: 'Jordan Rivera', phone: '(617) 555-0100', email: 'jr@example.com', over18: 'Yes', curStreet: '2 Oak', curCity: 'Marlboro', curState: 'MA', curZip: '01752', curFrom: '2020-05-01',
    presLandlord: 'L', presLandlordPhone: '(508) 555-0102', employer: 'Acme', occupation: 'Engineer', salary: '60000', salaryPer: 'per year',
    refName: 'R', refPhone: '(508) 555-0103', emergencyName: 'E', emergencyPhone: '(508) 555-0104', occupants: '1', adults: '1', pets: '0', felony: 'No',
  } }))).status, 200);
  const missing = await submit({ dealToken: gToken, answers: guarantorAnswers({ tenantName: '' }), signature: { typedName: 'Maria Rivera', image: 'data:image/png;base64,iVBORw0KGgo=' }, consents: { terms: true, credit: true, esign: true } });
  assert.equal(missing.status, 400);
  assert.ok(missing.body.missing.some((m) => /Tenant/.test(m)));
  const sub = await submit({ dealToken: gToken, answers: guarantorAnswers(), signature: { typedName: 'Maria Rivera', image: 'data:image/png;base64,iVBORw0KGgo=' }, consents: { terms: true, credit: true, esign: true } });
  assert.equal(sub.status, 200, JSON.stringify(sub.body));
  assert.ok(sub.body.coApplicantUrl.endsWith(gToken), 'a second guarantor gets the guarantor link');

  const full = (await call('/api/deals/' + deal.id)).body;
  assert.equal(full.applicants.length, 2);
  const g = full.applicants.find((a) => a.formType === 'guarantor');
  assert.equal(g.name, 'Maria Rivera');
  assert.equal(g.monthlyIncome, 8167);
  assert.equal(g.application.answers.aptAddress, '45 Moody Street, Unit 3, Waltham', 'apartment prefilled from the deal');
  // Same tools as any applicant: status page, original form, landlord package, eviction check.
  const token = new URL(sub.body.statusUrl).searchParams.get('t');
  assert.equal((await call('/api/public/status/' + token, { auth: false })).body.formType, 'guarantor');
  const pdf = await call('/api/apps/' + g.id + '/original.pdf');
  assert.equal(pdf.status, 200);
  assert.equal(pdf.body.subarray(0, 4).toString(), '%PDF');
  const pkg = await call('/api/deals/' + deal.id + '/package.pdf');
  assert.equal(pkg.status, 200, 'package mixes the standard form and the guarantor form');
  assert.equal((await call('/api/apps/' + g.id + '/eviction', { method: 'PUT', json: { status: 'No records found' } })).status, 200);
});

test('a guarantor-only link works like any other application link', async () => {
  const deal = (await call('/api/deals', { method: 'POST', json: { formType: 'guarantor', sheet: { address: '8 Main Street', city: 'Marlboro' } } })).body;
  assert.equal(deal.guarantorLink, deal.link);
  assert.equal((await call('/api/public/deal/' + deal.token, { auth: false })).body.formType, 'guarantor');
  const sub = await submit({ dealToken: deal.token, answers: guarantorAnswers(), signature: { typedName: 'Maria Rivera', image: 'data:image/png;base64,iVBORw0KGgo=' }, consents: { terms: true, credit: true, esign: true } });
  assert.equal(sub.status, 200, JSON.stringify(sub.body));
});

test('JCM: applications work like the others, with a guarantor link and a split name', async () => {
  const deal = (await call('/api/deals', { method: 'POST', json: { formType: 'jcm', sheet: { address: '9 Elm St', unit: '2', city: 'Worcester', rent: '1800', moveIn: '2027-01-15' } } })).body;
  assert.match(deal.guarantorLink, /\/apply\?d=/, 'guarantor option kept');
  const pub = (await call('/api/public/deal/' + deal.token, { auth: false })).body;
  assert.equal(pub.formType, 'jcm');
  assert.equal(pub.prefill.moveIn, '2027-01-15');
  const answers = {
    firstName: 'Riley', lastName: 'Renter', suffix: 'Jr.', dob: '1990-04-12', ssn: '123-45-6789', phone: '(508) 555-0101', email: 'riley@example.com',
    curStreet: '22 Pleasant St', curCity: 'Worcester', curState: 'MA', curZip: '01609', curFrom: '2021-06-01',
    emergencyName: 'Morgan Renter', emergencyPhone: '(508) 555-0144', coApplicants: 'No', adultOccupants: 'No', minorOccupants: 'Yes', hasPet: 'No',
    employer: 'UMass Memorial Health', monthlySalary: '4800', otherIncome: '600',
    felony: 'No', housingCourt: 'No', evicted: 'No', suedBills: 'No',
  };
  const sig = { typedName: 'Riley Renter Jr.', image: 'data:image/png;base64,iVBORw0KGgo=' }, consents = { terms: true, credit: true, esign: true };
  const missing = await submit({ dealToken: deal.token, answers, signature: sig, consents });
  assert.equal(missing.status, 400, 'names & ages required when there are minors');
  assert.ok(missing.body.missing.some((m) => /name\(s\) & age/.test(m)), JSON.stringify(missing.body.missing));
  const sub = await submit({ dealToken: deal.token, answers: { ...answers, minorNames: 'Sam (7)' }, signature: sig, consents });
  assert.equal(sub.status, 200, JSON.stringify(sub.body));
  const a = (await call('/api/deals/' + deal.id)).body.applicants[0];
  assert.equal(a.name, 'Riley Renter Jr.');
  assert.equal(a.monthlyIncome, 5400);
  assert.equal(a.application.answers.moveIn, '2027-01-15', 'move-in prefilled from the deal');
  const pdf = await call('/api/apps/' + a.id + '/original.pdf');
  assert.equal(pdf.status, 200);
  assert.equal(pdf.body.subarray(0, 4).toString(), '%PDF');
  assert.equal((await call('/api/deals/' + deal.id + '/package.pdf')).status, 200);
});

test('The Fairways: applications work like the others, with no guarantor link', async () => {
  const deal = (await call('/api/deals', { method: 'POST', json: { formType: 'fairways', sheet: { address: '200A E Mountain St', unit: 'B-204', city: 'Worcester', rent: '1675' } } })).body;
  assert.equal(deal.guarantorLink, '', 'no guarantor option');
  assert.equal((await call('/api/public/deal/' + deal.token, { auth: false })).body.formType, 'fairways');
  const answers = {
    name: 'Riley Renter', phone: '(508) 555-0101', phoneType: 'Mobile', email: 'riley@example.com', dob: '1990-04-12', ssn: '123-45-6789',
    employer: 'UMass Memorial Health', annualIncome: '60000', curStreet: '22 Pleasant St', curCity: 'Worcester', curState: 'MA', curZip: '01609', curDates: '2021 – present',
    emergencyName: 'Morgan Renter', emergencyPhone: '(508) 555-0144', felony: 'No', evicted: 'No', hasPet: 'No',
  };
  const missing = await submit({ dealToken: deal.token, answers: { ...answers, annualIncome: '' }, signature: { typedName: 'Riley Renter', image: 'data:image/png;base64,iVBORw0KGgo=' }, consents: { terms: true, credit: true, esign: true } });
  assert.equal(missing.status, 400);
  const sub = await submit({ dealToken: deal.token, answers, signature: { typedName: 'Riley Renter', image: 'data:image/png;base64,iVBORw0KGgo=' }, consents: { terms: true, credit: true, esign: true } });
  assert.equal(sub.status, 200, JSON.stringify(sub.body));
  const full = (await call('/api/deals/' + deal.id)).body;
  assert.equal(full.guarantorLink, '', 'still none after opening the deal');
  const a = full.applicants[0];
  assert.equal(a.monthlyIncome, 5000);
  assert.equal(a.application.answers.aptAddress, '200A E Mountain St, Unit B-204, Worcester');
  const pdf = await call('/api/apps/' + a.id + '/original.pdf');
  assert.equal(pdf.status, 200);
  assert.equal(pdf.body.subarray(0, 4).toString(), '%PDF');
  assert.equal((await call('/api/deals/' + deal.id + '/package.pdf')).status, 200);
});

test('saved applicants: keep on file, convert to another form, reuse for another apartment', async () => {
  const deal = (await call('/api/deals', { method: 'POST', json: { formType: 'hamilton', sheet: { address: '12 Reuse Rd', unit: '3', city: 'Allston', rent: '2400' } } })).body;
  const fd = new FormData();
  fd.append('payload', JSON.stringify(application({ dealToken: deal.token, answers: { ...application().answers, email: 'reuse@example.com', company: 'Acme' }, consents: { terms: true, credit: true, esign: true } })));
  fd.append('doc_photo_id', new Blob([Buffer.from('%PDF-1.4 id')], { type: 'application/pdf' }), 'license.pdf');
  fd.append('doc_pay_stubs', new Blob([Buffer.from('stub')], { type: 'application/pdf' }), 'stub.pdf');
  assert.equal((await call('/api/public/applications', { method: 'POST', body: fd, auth: false })).status, 200);
  let src = (await call('/api/deals/' + deal.id)).body.applicants[0];
  assert.equal(src.onFile, null, 'not on file unless they agree');
  await call('/api/apps/' + src.id + '/files', { method: 'POST', body: (() => { const c = new FormData(); c.append('doc_credit_report', new Blob(['report'], { type: 'application/pdf' }), 'credit.pdf'); return c; })() });

  // Converting to another form for the same apartment works without the on-file agreement.
  const same = await call('/api/apps/' + src.id + '/reuse', { method: 'POST', json: { formType: 'standard', sameApartment: true } });
  assert.equal(same.status, 200, JSON.stringify(same.body));
  assert.equal(same.body.deal.formType, 'standard');
  assert.equal(same.body.deal.sheet.address, '12 Reuse Rd', 'same apartment');
  assert.ok(same.body.app.draft);
  assert.equal(same.body.app.files.length, 2, 'ID and pay stub copied, credit report left behind');
  assert.equal((await call('/api/apps/' + src.id + '/reuse', { method: 'POST', json: { formType: 'hamilton', sameApartment: true } })).status, 400);
  assert.equal((await call('/api/apps/' + src.id + '/reuse', { method: 'POST', json: { formType: 'guarantor', sameApartment: true } })).status, 400);

  // Another apartment needs their agreement first.
  const blocked = await call('/api/apps/' + src.id + '/reuse', { method: 'POST', json: { formType: 'beantown', sheet: { address: '40 Next St' } } });
  assert.equal(blocked.status, 403);
  assert.equal((await call('/api/apps/' + src.id + '/on-file', { method: 'POST', json: { how: '' } })).status, 400);
  src = (await call('/api/apps/' + src.id + '/on-file', { method: 'POST', json: { how: 'Texted OK on 12/20' } })).body;
  assert.equal(src.onFile.how, 'Texted OK on 12/20');
  const other = await call('/api/apps/' + src.id + '/reuse', { method: 'POST', json: { formType: 'beantown', sheet: { address: '40 Next St', city: 'Waltham' } } });
  assert.equal(other.status, 200, JSON.stringify(other.body));

  // The draft can't go to a landlord until the applicant signs.
  const draft = other.body.app;
  assert.equal((await call('/api/apps/' + draft.id + '/original.pdf')).status, 409);
  assert.equal((await call('/api/apps/' + draft.id + '/package.pdf')).status, 409);
  assert.equal((await call('/api/deals/' + other.body.deal.id + '/package.pdf')).status, 400);

  // The applicant opens it, sees their saved answers (SSN masked), and signs.
  const token = new URL(draft.editUrl).searchParams.get('u');
  const edit = (await call('/api/public/edit/' + token, { auth: false })).body;
  assert.equal(edit.reuse, true);
  assert.equal(edit.formType, 'beantown');
  assert.equal(edit.answers.members[0].ssn, '•••-••-6789');
  assert.equal(edit.answers.presLandlordName, 'Pat Owner');
  assert.equal(edit.files.length, 2);
  const signed = await resubmit(token, {
    answers: { ...edit.answers, mobileVoucher: 'No', preferredSize: 'Two bedroom', felony: 'No', evicted: 'No', hasPet: 'No' },
    signature: { typedName: 'Jamie Tenant', image: 'data:image/png;base64,iVBORw0KGgo=' },
    consents: { terms: true, credit: true, esign: true },
  });
  assert.equal(signed.status, 200, JSON.stringify(signed.body));
  assert.ok(signed.body.coApplicantUrl);
  const full = (await call('/api/deals/' + other.body.deal.id)).body;
  const a = full.applicants[0];
  assert.equal(a.draft, null);
  assert.equal(a.history.length, 0, 'the unsigned draft is not kept as a version');
  assert.equal(a.reusedFrom.fromAppId, src.id);
  assert.equal(a.application.answers.members[0].ssn, '123-45-6789', 'stored SSN kept');
  assert.equal(a.monthlyIncome, 7000);
  assert.ok(full.activity.some((x) => /signed and submitted/.test(x.text)));
  assert.equal((await call('/api/apps/' + a.id + '/original.pdf')).status, 200);
  assert.equal((await call('/api/public/edit/' + token, { auth: false })).status, 403, 'link closes after signing');

  // Saved applicants list, copy sheet (SSN masked unless asked), and removal.
  const people = (await call('/api/profiles')).body;
  const person = people.find((p) => p.email === 'reuse@example.com');
  assert.ok(person);
  assert.equal(person.applications.length, 3);
  const sheet = (await call('/api/apps/' + src.id + '/profile')).body;
  assert.equal(sheet.profile.ssn, '•••-••-6789');
  assert.equal(sheet.profile.employer, 'Acme');
  assert.equal((await call('/api/apps/' + src.id + '/profile?reveal=1')).body.profile.ssn, '123-45-6789');
  assert.equal((await call('/api/apps/' + src.id + '/profile', { auth: false })).status, 401);

  // Another agent can't use applicants on deals that aren't theirs.
  const admin = cookie;
  await call('/api/agents', { method: 'POST', json: { name: 'Other Agent', email: 'other@example.com', password: 'another long password', role: 'agent' } });
  await call('/api/login', { method: 'POST', json: { email: 'other@example.com', password: 'another long password' }, keepCookie: true });
  assert.equal((await call('/api/apps/' + src.id + '/profile')).status, 403);
  assert.equal((await call('/api/apps/' + src.id + '/reuse', { method: 'POST', json: { formType: 'standard', sameApartment: true } })).status, 403);
  assert.ok(!(await call('/api/profiles')).body.some((p) => p.email === 'reuse@example.com'));
  cookie = admin;

  await call('/api/apps/' + src.id + '/on-file', { method: 'DELETE' });
  assert.ok(!(await call('/api/profiles')).body.some((p) => p.email === 'reuse@example.com'), 'removed from saved applicants');
});

test('applicants can agree to keep their application on file when they sign', async () => {
  const deal = (await call('/api/deals', { method: 'POST', json: { formType: 'hamilton' } })).body;
  const sub = await submit(application({ dealToken: deal.token, consents: { terms: true, credit: true, esign: true, keepOnFile: true } }));
  assert.equal(sub.status, 200);
  const a = (await call('/api/deals/' + deal.id)).body.applicants[0];
  assert.equal(a.onFile.by, 'Applicant');
});
