// Fills the landlords' original paper forms (templates/*.pdf) with an
// applicant's answers, so agents can hand over the exact form the landlord
// asked for. The PDFs have no form fields, so each value is drawn at the
// position of its blank. Positions are in PDF points measured from the TOP of
// the page (as pdftotext reports them) and flipped when drawn.
const fs = require('fs');
const path = require('path');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

const INK = rgb(0.05, 0.12, 0.45);
const TEMPLATES = path.join(__dirname, '..', 'templates');

const num = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.-]/g, '')); return isFinite(n) ? n : 0; };
const money = (v) => (v == null || String(v).trim() === '' ? '' : num(v).toLocaleString('en-US', { minimumFractionDigits: num(v) % 1 ? 2 : 0, maximumFractionDigits: 2 }));
const date = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v.slice(5, 7) + '/' + v.slice(8, 10) + '/' + v.slice(0, 4) : v || '');
const today = (iso) => date(String(iso || new Date().toISOString()).slice(0, 10));
const join = (...parts) => parts.filter((p) => p != null && String(p).trim() !== '').join(', ');
const yes = (v) => v === 'Yes';
const has = (app, docType) => app.files.some((f) => f.docType === docType);

/* ----------------------------- field maps ------------------------------ */
// Each map returns a list of drawing ops:
//   { p, x, y, t, w }        text on page p (1-based), baseline y, max width w
//   { p, x, y, mark: true }  an X centred on (x, y)
//   { p, x, y, circle: [rx, ry] }  an ellipse around a printed word
//   { p, x, y, w, h, sig: true }   the signature image in that box (top-left x, y)

function beantown({ a, sig, sheet, app, otherSigners }) {
  // Beantown Rental Application, Rev 02-2026. Positions measured from the PDF's
  // own label and underline boxes.
  const ops = [];
  const t = (p, x, y, text, w) => ops.push({ p, x, y, t: text, w });
  const mark = (p, x, y, on) => on && ops.push({ p, x, y, mark: true });

  // Page 1
  t(1, 101, 166, date(sheet.dateReceived) || today(app.createdAt), 70);
  t(1, 103, 187, sheet.timeReceived || new Date(app.createdAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }), 70);
  t(1, 130, 262, a.name, 355);
  t(1, 133, 286, a.phone, 335);
  t(1, 77, 310, a.email, 425);
  t(1, 134, 330, a.curStreet, 160);
  t(1, 299, 330, a.curCity, 100);
  t(1, 403, 330, a.curState, 55);
  t(1, 461, 330, a.curZip, 60);
  const sizes = { Studio: 76.5, 'One bedroom': 180.6, 'Two bedroom': 286.9, 'Three bedroom': 398.9, 'Four bedroom': 498.5 };
  if (sizes[a.preferredSize]) mark(1, sizes[a.preferredSize], 404.3, true);
  mark(1, 205.3, 430.3, yes(a.mobileVoucher));
  mark(1, 255.9, 430.3, a.mobileVoucher === 'No');
  t(1, 432, 435, a.housingAuthority, 130);
  t(1, 164, 461, money(a.currentRent), 75);
  mark(1, 437.4, 456.3, yes(a.rentIncludesUtilities));
  mark(1, 478.5, 456.3, a.rentIncludesUtilities === 'No');
  t(1, 287, 487, a.timeAtAddress, 118);
  const reason = String(a.reasonForMoving || '');
  const cut = reason.length > 60 ? Math.max(reason.lastIndexOf(' ', 60), 40) : reason.length;
  t(1, 222, 511, reason.slice(0, cut), 295);
  t(1, 38, 529.5, reason.slice(cut).trim(), 482);

  // Household: up to 5 people. Person 1 on page 1, people 2-5 on page 2.
  // `r` is the y of the person's first line (the number / relationship line).
  const members = a.members || [];
  const member = (m, p, r, withRelationship, withCar) => {
    if (!m) return;
    if (withRelationship) t(p, 258, r - 1.2, m.relationship, 278);
    t(p, 136, r + 14.5, m.fullName, 400);
    t(p, 149, r + 30.5, date(m.dob), 385);
    t(p, 113, r + 46.5, m.email, 420);
    t(p, 158, r + 62.6, m.phone, 375);
    t(p, 104, r + 78.6, m.ssn, 75);
    mark(p, 182.8, r + 89.9, yes(m.student));
    mark(p, 250.6, r + 89.9, m.student === 'No');
    if (withCar) {
      t(p, 208, r + 110.3, m.carMake, 80);
      t(p, 295, r + 110.3, m.carModel, 80);
      t(p, 382, r + 110.3, m.carYear, 80);
      t(p, 469, r + 110.3, m.carPlate, 80);
    }
  };
  member(members[0], 1, 602.1, false, true);
  member(members[1], 2, 141.4, true, true);
  [294.2, 421.7, 549.3].forEach((r, i) => member(members[i + 2], 2, r, true, false));

  // Page 3: references, emergency contact, employment
  t(3, 237, 209.5, a.presLandlordName, 262);
  t(3, 96, 225.2, a.presLandlordPhone, 92);
  t(3, 245, 225.2, a.presLandlordAddress, 252);
  t(3, 224, 267.2, a.formLandlordName, 275);
  t(3, 98, 283, a.formLandlordPhone, 90);
  t(3, 245, 283, a.formLandlordAddress, 252);
  const ref = (a.charRefs || [])[0];
  if (ref) {
    t(3, 199, 397.3, ref.name, 252);
    t(3, 38, 429, ref.phone, 105);
    t(3, 199, 429, ref.address, 185);
    t(3, 260, 445, ref.howLong, 75);
  }
  t(3, 194, 511.5, a.emergencyName, 140);
  t(3, 406, 511.5, a.emergencyPhone, 92);
  t(3, 88, 527.3, a.emergencyAddress, 398);
  const jobs = a.employment || [];
  // Job 1 fits on page 3; job 2 starts there and its tax line is at the top of page 4.
  [[jobs[0], 584.1, 3, 666.8], [jobs[1], 698.4, 4, 128.7]].forEach(([j, y, taxPage, taxY]) => {
    if (!j) return;
    t(3, 217, y, j.member, 200);
    t(3, 184, y + 20.5, j.employer, 300);
    t(3, 115, y + 41.2, j.position, 170);
    t(3, 179, y + 62, money(j.monthlySalary), 68);
    t(taxPage, 317, taxY, money(j.taxIncome), 68);
    t(taxPage, 443, taxY, j.taxYear, 52);
  });

  // Page 4: other income, questions, signatures
  (a.otherIncome || []).slice(0, 2).forEach((o, i) => {
    const y = 244.3 + i * 18.9;
    t(4, 40, y, o.member, 170);
    t(4, 218, y, o.type, 130);
    t(4, 352, y, '$' + money(o.amount), 80);
    t(4, 460, y, String(o.per || 'per month').replace(/^per /, ''), 57);
  });
  mark(4, 441.2, 316.5, yes(a.felony));
  mark(4, 472.1, 316.5, a.felony === 'No');
  mark(4, 366.2, 334.3, yes(a.evicted));
  mark(4, 401.9, 334.3, a.evicted === 'No');
  mark(4, 150.1, 352.3, yes(a.hasPet));
  mark(4, 185.8, 352.3, a.hasPet === 'No');
  if (a.petDetails) t(4, 214, 357, '(' + a.petDetails + ')', 350);
  ops.push({ p: 4, x: 190, y: 501.5, w: 210, h: 21, sig: true });
  t(4, 439, 522.3, today(sig.signedAt), 58);
  otherSigners.slice(0, 3).forEach((s, i) => {
    const y = [543.1, 563.6, 584.3][i];
    t(4, 200, y, s.name + ' (e-signed)', 205);
    t(4, 441, y, today(sig.signedAt), 56);
  });
  // Documents go to Dibiasio Realty, not to the printed Beantown leasing address.
  ops.push({ p: 4, x: 247, y: 748, w: 124, h: 14, replace: 'James@dibiasiorealty.com' });
  return ops;
}

function hamilton({ a, sig, sheet, app, agent, form }) {
  const ops = [];
  const t = (p, x, y, text, w, size) => ops.push({ p, x, y, t: text, w, size });
  const mark = (p, x, y, on) => on && ops.push({ p, x, y, mark: true });
  const circle = (p, x, y, on, rx = 14) => on && ops.push({ p, x, y, circle: [rx, 7] });

  // Page 1: application checklist
  const student = a.applicantType === 'Student';
  mark(1, 48.5, 230.5, true);
  mark(1, 48.5, 272.5, true);
  mark(1, 48.5, 329.5, has(app, 'pay_stubs'));
  mark(1, 48.5, 398.5, student && has(app, 'student_verification'));
  mark(1, 48.5, 465.5, has(app, 'photo_id'));
  mark(1, 48.5, 507.5, has(app, 'guarantor'));
  mark(1, 81.5, 528.5, num(a.pets) > 0);
  const freeRent = sheet.freeRent;
  mark(1, 51.5, 556.5, Boolean(freeRent));
  circle(1, 330.5, 556.5, freeRent === 'Yes');
  circle(1, 436, 556.5, freeRent === 'No', 12);
  mark(1, 51.5, 573.5, Boolean(sheet.freeRentAmount));
  t(1, 249, 577, money(sheet.freeRentAmount), 65);
  t(1, 388, 577, sheet.freeRentMonths, 40);
  mark(1, 51.5, 589, Boolean(sheet.transfer));
  circle(1, 336.5, 589, sheet.transfer === 'Yes');
  circle(1, 439, 589, sheet.transfer === 'No', 12);
  circle(1, 128, 614, true, 19); // "applicant" in "rental agent / applicant [select one]"
  ops.push({ p: 1, x: 30, y: 652, w: 170, h: 22, sig: true });
  t(1, 460, 665, today(sig.signedAt), 80);

  // Page 2: lease application
  const small = 8;
  t(2, 22, 123, a.name, 270);
  t(2, 300, 121, a.phone, 180);
  t(2, 22, 152, date(a.dob), 110);
  t(2, 160, 152, a.ssn, 130);
  t(2, 470, 152, a.itin, 110);
  t(2, 25, 181, a.email, 260);
  t(2, 300, 178, a.leaseInName, 160);
  t(2, 22, 202, join(a.curStreet, a.curCity, [a.curState, a.curZip].filter(Boolean).join(' ')), 270, small);
  t(2, 300, 202, a.curLandlord, 135, small);
  t(2, 340, 213, a.curLandlordPhone, 95, small);
  t(2, 463, 202, date(a.curFrom), 48, 7);
  t(2, 524, 202, date(a.curTo) || a.curTo, 55, 7);
  t(2, 500, 217, money(a.curRent) && '$' + money(a.curRent), 75, small);
  t(2, 22, 236, join(a.prevStreet, a.prevCity, [a.prevState, a.prevZip].filter(Boolean).join(' ')), 270, small);
  t(2, 300, 233, a.prevLandlord, 135, small);
  t(2, 340, 244, a.prevLandlordPhone, 95, small);
  t(2, 463, 235, date(a.prevFrom), 46, 7);
  t(2, 522, 235, date(a.prevTo), 55, 7);
  t(2, 500, 251, money(a.prevRent) && '$' + money(a.prevRent), 75, small);
  t(2, 135, 258, a.hearAbout, 300, small);
  t(2, 22, 296, a.occupation, 125, small);
  t(2, 155, 296, a.company, 150, small);
  t(2, 312, 296, a.employerContact, 270, small);
  t(2, 22, 322, date(a.hireDate), 68, small);
  t(2, 95, 322, money(a.monthlySalary) && '$' + money(a.monthlySalary), 95, small);
  t(2, 197, 322, money(a.otherIncome) && '$' + money(a.otherIncome), 195, small);
  t(2, 400, 322, a.otherIncomeContact, 180, small);
  if (student) {
    t(2, 22, 358, a.school, 170, small);
    t(2, 197, 358, a.schoolId, 100, small);
    t(2, 305, 358, a.schoolAddress, 280, small);
    t(2, 22, 383, a.program, 92, small);
    t(2, 118, 383, a.gradYear, 70, small);
    t(2, 197, 383, a.enrollment, 180, small);
    t(2, 392, 383, a.registrarPhone, 190, small);
  }
  t(2, 22, 415, a.emergencyName, 165, small);
  t(2, 191, 415, a.emergencyAddress, 265, small);
  t(2, 465, 415, a.emergencyPhone, 120, small);
  t(2, 22, 448, a.children || 'None', 350, small);
  mark(2, 428, 447, yes(a.childrenUnder7));
  mark(2, 485, 447, a.childrenUnder7 === 'No');
  t(2, 22, 474, a.coTenants || 'None', 560, small);
  t(2, 22, 499, a.aptAddress, 270, small);
  t(2, 300, 499, a.bedrooms, 60, small);
  t(2, 368, 499, a.occupants, 90, small);
  t(2, 470, 499, a.pets, 100, small);
  t(2, 40, 529, date(a.occFrom), 65, small);
  t(2, 120, 529, date(a.occTo), 175, small);
  t(2, 300, 529, a.leaseMonths, 60, small);
  t(2, 368, 529, date(sheet.rentBegins) || date(a.occFrom), 200, small);
  // Office use / payments, from the agent's deal sheet
  t(2, 58, 557, sheet.pcReview, 245, 7);
  t(2, 311, 557, money(sheet.depositCollected) && '$' + money(sheet.depositCollected), 50, 7);
  t(2, 58, 597, sheet.managerReview, 245, 7);
  t(2, 105, 615, money(sheet.commission) && '$' + money(sheet.commission), 75, 7);
  t(2, 228, 615, money(sheet.finalRent), 75, 7);
  t(2, 526, 564, money(sheet.firstMonth || sheet.rent), 60, small);
  t(2, 526, 580, money(sheet.lastMonth), 60, small);
  t(2, 526, 596, money(sheet.securityDeposit), 60, small);
  const due = num(sheet.firstMonth || sheet.rent) + num(sheet.lastMonth) + num(sheet.securityDeposit) - num(sheet.depositCollected);
  t(2, 526, 611, due ? money(due) : '', 60, small);
  ops.push({ p: 2, x: 128, y: 748, w: 195, h: 22, sig: true });
  t(2, 488, 763, today(sig.signedAt), 80);

  // Page 3: verification request
  t(3, 136, 105, a.name, 232);
  ops.push({ p: 3, x: 142, y: 150, w: 200, h: 22, sig: true });
  t(3, 400, 171, today(sig.signedAt), 100);
  t(3, 35, 247, a.name, 160);
  t(3, 473, 288, agent ? agent.name : '', 110);
  t(3, 116, 400, sheet.refTenantAddress || join(a.curStreet, a.curCity), 450);
  t(3, 130, 413, sheet.refDates || [date(a.curFrom), a.curTo || 'present'].filter(Boolean).join(' - '), 430);
  t(3, 110, 427, money(sheet.refRent || a.curRent) && '$' + money(sheet.refRent || a.curRent), 135);
  t(3, 352, 427, sheet.refOnTime, 220);
  t(3, 190, 441, sheet.refReRent, 380);
  t(3, 104, 455, sheet.refProblems, 470);
  t(3, 150, 469, sheet.refBy, 420);
  t(3, 99, 558, agent ? agent.name : '', 220);
  t(3, 368, 558, 'Dibiasio Realty', 200);
  return ops;
}

function standard({ a, sig, sheet, app }) {
  const ops = [];
  const s = 8;
  const t = (x, y, text, w, size = s) => ops.push({ p: 1, x, y, t: text, w, size });
  const initials = String(a.name || '').split(/\s+/).filter(Boolean).map((w) => w[0].toUpperCase()).join('');

  t(449, 31, [sheet.address || a.aptAddress, sheet.unit && 'Unit ' + sheet.unit].filter(Boolean).join(', '), 120, 7);
  t(415, 79, today(app.createdAt), 80);
  t(500, 79, app.id.slice(0, 8).toUpperCase(), 90);
  // Each row's value sits on the underscore line just above its labels.
  t(19, 103, a.name, 222); t(248, 103, a.phone, 170); t(424, 103, yes(a.over18) ? initials : '', 140);
  t(19, 127, a.curStreet, 222); t(424, 127, date(a.curFrom), 68); t(496, 127, a.curTo || 'Present', 68);
  t(19, 151, a.curCity, 86); t(109, 151, a.curState, 76); t(190, 151, a.curZip, 54);
  t(248, 151, [a.carMakeYear, a.carPlate].filter(Boolean).join(' / '), 192); t(446, 151, a.ssn, 118);
  t(19, 175, a.presLandlord, 166); t(190, 175, a.presLandlordAddress, 250); t(446, 175, a.presLandlordPhone, 118);
  t(19, 199, a.formLandlord, 166); t(190, 199, a.formOccupancy, 126); t(320, 199, a.formLandlordAddress, 122); t(446, 199, a.formLandlordPhone, 118);
  t(19, 223, a.employer, 166); t(190, 223, a.employerAddress, 250); t(446, 223, a.employerPhone, 118);
  t(19, 247, a.occupation, 166); t(190, 247, a.businessType, 126);
  t(320, 247, money(a.salary) && '$' + money(a.salary) + ' ' + String(a.salaryPer || '').replace('every 2 weeks', 'biweekly'), 122); t(446, 247, a.employmentLength, 118);
  t(19, 271, a.formEmployer, 166); t(190, 271, a.formEmploymentLength, 126); t(320, 271, a.formEmployerAddress, 122); t(446, 271, a.formEmployerPhone, 118);
  t(19, 295, a.refName, 166); t(190, 295, a.refAddress, 250); t(446, 295, a.refPhone, 118);
  t(19, 319, a.emergencyName, 166); t(190, 319, a.emergencyAddress, 250); t(446, 319, a.emergencyPhone, 118);
  t(19, 343, a.creditRef, 166); t(190, 343, a.creditRefAddress, 250); t(446, 343, a.creditRefPhone, 118);
  t(19, 367, a.checkingBank, 166); t(190, 367, a.checkingBranch, 250); t(446, 367, a.checkingLast4 && 'xxxx' + a.checkingLast4, 118);
  t(19, 391, a.savingsBank, 166); t(190, 391, a.savingsBranch, 250); t(446, 391, a.savingsLast4 && 'xxxx' + a.savingsLast4, 118);
  t(19, 415, a.coTenants, 385);
  t(19, 439, a.aptUnit, 95); t(118, 439, a.occupants, 115); t(239, 439, a.adults, 68); t(311, 439, a.pets, 60);
  t(19, 463, a.aptAddress, 166); t(190, 463, a.minors, 180);
  t(19, 487, a.aptCity, 166); t(190, 487, date(a.occupancyDate), 115); t(311, 487, date(a.rentBegins), 60);
  t(19, 511, a.leaseMonths, 166); t(190, 511, date(a.leaseFrom), 115); t(311, 511, date(a.leaseTo), 60);
  t(175, 543, a.felony === 'Yes' ? 'Y' : a.felony === 'No' ? 'N' : '', 22);
  if (a.felony === 'Yes' && a.felonyDetail) t(19, 562, 'Conviction details: ' + a.felonyDetail, 390, 7);
  // Deal terms column, from the agent's deal sheet
  t(466, 433, money(sheet.brokerFee), 55);
  t(496, 446, money(sheet.rent), 95);
  t(522, 465, money(sheet.otherMonthly), 70);
  t(456, 494, money(sheet.keyLock), 135);
  t(491, 503, money(sheet.lastMonth), 100);
  t(482, 513, money(sheet.securityDeposit), 110);
  t(489, 522, money(sheet.depositOnAccount || sheet.depositCollected), 102);
  t(492, 542, money(sheet.balanceOnAcceptance), 100);
  t(280, 677, date(sheet.ownerDeadline), 310);
  ops.push({ p: 1, x: 382, y: 693, w: 205, h: 18, sig: true });
  return ops;
}

// The Guarantor Form is a one-page scan; positions were measured on its underlines.
// The notary block is left blank for the landlord to complete if they want it.
function guarantor({ a, sig, sheet }) {
  const ops = [];
  const t = (x, y, text, w, size = 10) => ops.push({ p: 1, x, y, t: text, w, size });
  const premises = sheet.address ? [sheet.address, sheet.unit && 'Unit ' + sheet.unit, sheet.city].filter(Boolean).join(', ') : a.aptAddress;
  const salary = money(a.salary) && '$' + money(a.salary) + ' ' + String(a.salaryPer || '').replace('every 2 weeks', 'biweekly');
  t(124, 143, premises, 296);
  t(118, 164, a.name, 268);
  t(104, 185, [a.curCity, a.curState].filter(Boolean).join(', '), 152);
  t(300, 226, a.tenantName, 112);
  ops.push({ p: 1, x: 300, y: 244, w: 170, h: 22, sig: true });
  // Guarantor's credit information
  t(186, 512, a.name, 172); t(382, 512, a.ssn, 92);
  t(166, 527, a.tenantName, 306);
  t(204, 540, a.relationship, 252);
  t(198, 554, a.curStreet, 280);
  t(198, 567, [a.curCity, a.curState, a.curZip].filter(Boolean).join(', '), 280);
  t(198, 581, a.phone, 210);
  t(212, 594, a.employer, 254);
  t(198, 608, a.employerAddress, 278);
  t(210, 622, a.employerPhone, 204);
  t(136, 635, a.position, 186); t(388, 635, a.howLong, 90);
  t(126, 649, salary, 150, 9);
  t(366, 649, [money(a.otherIncome) && '$' + money(a.otherIncome) + '/mo', a.otherIncomeSource].filter(Boolean).join(' '), 116, 8);
  return ops;
}

// The Fairways: positions come from the label boxes in the PDF itself; each
// answer starts just after its label, on the label's baseline.
function fairways({ a, sig, sheet, app }) {
  const ops = [];
  const t = (p, x, y, text, w, size = 9) => ops.push({ p, x, y, t: text, w, size });
  const mark = (x, y, on) => on && ops.push({ p: 1, x, y, mark: true });
  const L = 288, R = 576; // right edge of the left and right columns' lines
  const usd = (v) => (money(v) ? '$' + money(v) : '');
  const nameTel = (n, tel) => [n, tel].filter(Boolean).join(' / ');

  // Resident information
  t(1, 70, 196, a.name, L - 70);
  t(1, 112, 212, a.phone, L - 112);
  mark(40, 223.5, a.phoneType === 'Home'); mark(119.5, 223.5, a.phoneType === 'Mobile'); mark(200.5, 223.5, a.phoneType === 'Work');
  t(1, 69, 244, a.email, L - 69);
  t(1, 156, 260, a.license, L - 156);
  t(1, 103, 276, date(a.dob), L - 103);
  t(1, 83, 292, a.ssn, L - 83);
  // Office use (from the agent's deal sheet)
  t(1, 446, 213, sheet.dateTimeReceived || today(app.createdAt) + ' ' + new Date(app.createdAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }), R - 446);
  t(1, 421, 229, sheet.apartmentNumber || sheet.unit, R - 421);
  t(1, 409, 245, date(sheet.leaseStart), R - 409);
  t(1, 404, 261, date(sheet.leaseEnd), R - 404);
  t(1, 393, 277, usd(sheet.rent), R - 393);
  const co = String(a.coResidents || '').replace(/\s*\n\s*/g, ', ');
  // Two lines: break at the last word that fits on the first.
  const cut = co.length > 26 ? Math.max(co.lastIndexOf(' ', 26), 0) : co.length;
  t(1, 454, 293, co.slice(0, cut), R - 454); t(1, 328, 309, co.slice(cut).trim(), R - 328);
  // Employment
  t(1, 125, 333, a.employer, L - 125); t(1, 128, 349, a.employerAddress, L - 128);
  t(1, 123, 381, a.supervisorName, L - 123); t(1, 124, 397, a.supervisorPhone, L - 124); t(1, 121, 413, a.supervisorEmail, L - 121);
  t(1, 80, 429, a.jobTitle, L - 80); t(1, 112, 445, usd(a.annualIncome), L - 112); t(1, 91, 461, date(a.startDate), L - 91);
  t(1, 123, 481, a.formEmployer, L - 123); t(1, 128, 497, a.formEmployerAddress, L - 128);
  t(1, 123, 529, a.formSupervisorName, L - 123); t(1, 124, 545, a.formSupervisorPhone, L - 124); t(1, 121, 561, a.formSupervisorEmail, L - 121);
  t(1, 80, 577, a.formJobTitle, L - 80); t(1, 112, 593, usd(a.formAnnualIncome), L - 112); t(1, 91, 609, date(a.formStartDate), L - 91);
  t(1, 40, 640, a.otherIncome, L - 40);
  mark(241.5, 683.5, yes(a.felony)); mark(282, 683.5, a.felony === 'No');
  mark(241.5, 705.5, yes(a.evicted)); mark(282, 705.5, a.evicted === 'No');
  // Residential history
  t(1, 407, 350, a.curStreet, R - 407); t(1, 328, 366, join(a.curCity, a.curState, a.curZip), R - 328);
  t(1, 425, 382, a.curDates, R - 425); t(1, 434, 398, nameTel(a.curLandlord, a.curLandlordPhone), R - 434);
  t(1, 401, 414, a.curLandlordEmail, R - 401); t(1, 412, 430, a.curLandlordAddress, R - 412); t(1, 393, 446, usd(a.curRent), R - 393);
  t(1, 405, 470, join(a.prevStreet, a.prevCity, a.prevState, a.prevZip), R - 405);
  t(1, 425, 486, a.prevDates, R - 425); t(1, 434, 502, nameTel(a.prevLandlord, a.prevLandlordPhone), R - 434);
  t(1, 401, 518, a.prevLandlordEmail, R - 401); t(1, 412, 534, a.prevLandlordAddress, R - 412); t(1, 393, 566, usd(a.prevRent), R - 393);
  // Emergency contact & pets
  t(1, 359, 607, a.emergencyName, R - 359); t(1, 389, 623, a.emergencyRelationship, R - 389);
  t(1, 369, 639, a.emergencyAddress, R - 369); t(1, 400, 655, a.emergencyPhone, R - 400); t(1, 397, 671, a.emergencyEmail, R - 397);
  mark(529.5, 683.5, yes(a.hasPet)); mark(570, 683.5, a.hasPet === 'No');
  t(1, 403, 710, a.hasPet === 'Yes' ? a.petType : '', R - 403);
  // Signatures: the application, and the acknowledgment on page 2.
  ops.push({ p: 1, x: 135, y: 716, w: 150, h: 19, sig: true });
  t(1, 353, 736, today(sig.signedAt || app.createdAt), R - 353);
  ops.push({ p: 2, x: 322, y: 704, w: 170, h: 21, sig: true });
  t(2, 512, 725, today(sig.signedAt || app.createdAt), 64);
  return ops;
}

// JCM "Prospective Tenant Rental Application" (version 2). Each answer sits on
// its underline, 5pt above the bottom of its label's box; the checkboxes are
// small images whose centres were read from the page's drawing instructions.
function jcm({ a, sig, sheet, app }) {
  const ops = [];
  const t = (p, x, y, text, w, size = 10) => ops.push({ p, x, y, t: text, w, size });
  const mark = (p, x, y, on) => on && ops.push({ p, x, y, mark: true });
  const usd = (v) => (money(v) ? '$' + money(v) : '');
  // Long text goes in a box over two lines, broken at a word.
  const box = (p, x, y, text, w, perLine = 105) => {
    const s = String(text || '').replace(/\s+/g, ' ').trim();
    const cut = s.length > perLine ? Math.max(s.lastIndexOf(' ', perLine), 60) : s.length;
    t(p, x, y, s.slice(0, cut), w); t(p, x, y + 15, s.slice(cut).trim(), w);
  };
  const place = (p, y, k) => { // an address block: current (p1) or previous (p2)
    t(p, 85, y, a[k + 'Street'], 385); t(p, 512, y, a[k + 'No'], 72);
    t(p, 53, y + 24.3, a[k + 'City'], 332); t(p, 450, y + 24.3, a[k + 'State'], 26); t(p, 516, y + 24.3, a[k + 'Zip'], 68);
    t(p, 85, y + 48.6, a[k + 'Country'] || (a[k + 'Street'] ? 'USA' : ''), 140); t(p, 347, y + 48.6, date(a[k + 'From']), 40, 8); t(p, 501, y + 48.6, usd(a[k + 'Rent']), 105);
    t(p, 143, y + 72.9, a[k + 'Landlord'], 460);
    t(p, 214, y + 97.2, a[k + 'LandlordPhone'], 100);
    t(p, 212, y + 121.5, a[k + 'LandlordEmail'], 392);
  };

  // Page 1: contact info and current address
  t(1, 150, 85.4, date(a.moveIn || sheet.moveIn), 200);
  mark(1, 26.3, 103.9, true); // "I am applying as a tenant"
  t(1, 150, 231.1, a.firstName, 210); t(1, 473, 231.1, a.middleName, 135);
  t(1, 110, 255.4, a.lastName, 495);
  mark(1, 23.8, 277.2, !a.middleName && !!a.firstName); t(1, 432, 279.7, a.suffix, 170);
  t(1, 122, 304, date(a.dob), 88); t(1, 479, 304, a.ssn, 125);
  t(1, 141, 328.2, a.license, 220); t(1, 422, 328.2, a.licenseState, 35);
  t(1, 141, 352.5, a.phone, 104);
  mark(1, 434.3, 347.3, a.phoneType === 'Mobile'); mark(1, 495.6, 349.2, a.phoneType === 'Home'); mark(1, 563.2, 349.2, a.phoneType === 'Office');
  t(1, 132, 376.8, a.email, 475);
  t(1, 262, 401.1, a.phone2, 120);
  t(1, 20, 450, a.hearAbout, 585);
  place(1, 571.1, 'cur');
  box(1, 20, 748, a.curReason, 580);

  // Page 2: previous address, reference, emergency contact, co-applicants
  place(2, 72.2, 'prev');
  box(2, 20, 241, a.prevReason, 580, 120);
  t(2, 172, 290.8, a.refName, 428); t(2, 87, 315.1, a.refAddress, 515);
  t(2, 118, 339.4, a.refRelationship, 218); t(2, 141, 363.7, a.refPhone, 130);
  t(2, 176, 436.6, a.emergencyName, 430); t(2, 87, 460.8, a.emergencyAddress, 515);
  t(2, 123, 485.1, a.emergencyRelationship, 205); t(2, 75, 509.4, a.emergencyPhone, 108);
  mark(2, 68.8, 626.4, yes(a.coApplicants)); mark(2, 143.3, 625.8, a.coApplicants === 'No');
  mark(2, 69.5, 700.2, yes(a.adultOccupants)); mark(2, 146.4, 699.0, a.adultOccupants === 'No');
  if (yes(a.adultOccupants)) { t(2, 130, 728, a.adultNames, 478); t(2, 116, 752.3, a.adultRelationship, 490); }

  // Page 3: minors, pets, income
  mark(3, 67.6, 68.8, yes(a.minorOccupants)); mark(3, 141.4, 68.2, a.minorOccupants === 'No');
  if (yes(a.minorOccupants)) { t(3, 179, 96.5, a.minorNames, 428); t(3, 119, 120.8, a.minorRelationship, 488); }
  mark(3, 115.1, 189.6, yes(a.hasPet));
  if (yes(a.hasPet)) {
    t(3, 123, 218, a.petName, 185); t(3, 124, 242.3, a.petType, 322);
    t(3, 123, 266.5, a.petWeight, 90); t(3, 56, 290.8, a.petAge, 66);
  }
  t(3, 147, 412.3, a.employer, 460);
  t(3, 87, 436.6, a.employerAddress, 520);
  t(3, 55, 460.8, a.employerCity, 335); t(3, 448, 460.8, a.employerState, 34); t(3, 534, 460.8, a.employerZip, 68);
  t(3, 87, 485.1, a.employerCountry || (a.employerAddress ? 'USA' : ''), 203);
  t(3, 218, 509.4, a.employerPhone, 148); t(3, 516, 509.4, usd(a.monthlySalary), 92);
  t(3, 127, 533.7, a.position, 262); t(3, 516, 533.7, a.yearsWorked, 90);
  t(3, 157, 558, a.supervisorName, 229); t(3, 518, 558, a.supervisorPhone, 88);
  t(3, 227, 582.3, a.supervisorEmail, 380);
  t(3, 152, 679.4, usd(a.otherIncome), 93); t(3, 79, 703.7, a.otherIncomeSource, 528);

  // Page 4: questions (No box above Yes), then signature and date
  [['felony', 91.4, 116.4, 58.2, 172], ['housingCourt', 238.4, 262.8, 53.8, 316], ['evicted', 359.8, 383.6, 60.1, 435], ['suedBills', 482.5, 505.6, 62.6, 557]]
    .forEach(([k, noY, yesY, yesX, explainY]) => {
      const noX = { felony: 56.9, housingCourt: 53.2, evicted: 56.9, suedBills: 53.2 }[k];
      mark(4, noX, noY, a[k] === 'No'); mark(4, yesX, yesY, yes(a[k]));
      if (yes(a[k])) t(4, 20, explainY, a[k + 'Explain'], 580);
    });
  ops.push({ p: 4, x: 20, y: 639, w: 198, h: 23, sig: true });
  t(4, 258, 659, today(sig.signedAt || app.createdAt), 60, 9);
  return ops;
}

// The Hamilton Company's Guarantor Form: page 1 is their checklist, page 2 the
// credit information, application terms, signature and the Guaranty. The
// notary block is left blank: Hamilton requires a notarized signature.
function hamiltonGuarantor({ a, sig, sheet, app }) {
  const ops = [];
  const t = (x, y, text, w, size = 9.5) => ops.push({ p: 2, x, y, t: text, w, size });
  const ownRent = (y, v) => {
    if (v === 'Own') ops.push({ p: 2, x: 522.5, y, circle: [12.5, 7] });
    if (v === 'Rent') ops.push({ p: 2, x: 553.5, y, circle: [16, 7] });
  };
  // "(508) 555-0101" → area code inside the printed ( ), the rest after it.
  const phone = (areaX, restX, y, v, w) => {
    const d = String(v || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
    if (d.length === 10) { t(areaX, y, d.slice(0, 3), 30); t(restX, y, d.slice(3, 6) + '-' + d.slice(6), w); } else t(restX, y, v, w);
  };
  const where = (k) => join(a[k + 'Street'], a[k + 'City'], [a[k + 'State'], a[k + 'Zip']].filter(Boolean).join(' '));
  const premisesStreet = sheet.address ? join(sheet.address, sheet.city) : a.aptAddress;
  const unit = sheet.unit || '';
  const salary = money(a.salary) ? money(a.salary) : '';
  const other = [money(a.otherIncome) && '$' + money(a.otherIncome) + '/mo', a.otherIncomeSource].filter(Boolean).join(' ');

  t(146, 64, sheet.address ? [premisesStreet, unit && 'Unit ' + unit].filter(Boolean).join(', ') : a.aptAddress, 410);
  t(73, 87, a.firstName, 192); t(295, 87, a.lastName, 188); t(524, 87, a.middleInitial, 34);
  t(83, 110, a.tenantName, 475);
  t(79, 133, date(a.dob), 225); t(383, 133, a.ssn, 175);
  phone(100, 131, 156, a.homePhone, 135); phone(352, 383, 156, a.workPhone, 175);
  t(96, 179, where('cur'), 352); ownRent(174.5, a.curOwnRent);
  t(95, 202, where('prev'), 353); ownRent(197.5, a.prevOwnRent);
  t(121, 225, a.employer, 255); t(421, 225, a.employerPhone, 137);
  t(59, 248, a.position, 280); t(384, 248, salary, 100); t(503, 248, String(a.salaryPer || '').replace(/^per /, '').replace('every 2 weeks', '2 weeks'), 55);
  t(124, 271, a.lengthOfEmployment, 144); t(336, 271, other, 222, 8.5);
  // Guarantor's signature on the application
  ops.push({ p: 2, x: 158, y: 442, w: 210, h: 18, sig: true });
  t(410, 460, today(sig.signedAt || app.createdAt), 140);
  // The Guaranty
  t(202, 505, a.relationship, 136); t(354, 505, a.tenantName, 164, 8.5);
  t(88, 525, sheet.landlord || 'The Hamilton Company', 180, 8.5); t(359, 525, a.tenantName, 160, 8.5);
  t(131, 535.6, premisesStreet, 209, 8.5); t(350, 535.6, unit, 62, 8.5);
  ops.push({ p: 2, x: 90, y: 636, w: 200, h: 18, sig: true });
  return ops;
}

const MAPS = { beantown, hamilton, standard, fairways, jcm, hamiltonGuarantor, guarantor };

/* ------------------------------- drawing ------------------------------- */
// The built-in Helvetica only has Western European letters (WinAnsi), so keep
// accents like ã, ç, é; other accented letters lose the accent (ő → o) and
// anything else is left out.
const WIN_ANSI_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
function pdfText(v) {
  return String(v == null ? '' : v).replace(/\s+/g, ' ').replace(/[^\x20-\x7E\xA0-\xFF]/g, (c) => (WIN_ANSI_EXTRA.includes(c) ? c
    : c.normalize('NFD').replace(/[^\x20-\x7E\xA0-\xFF]/g, ''))).replace(/ {2,}/g, ' ').trim();
}

async function fillOriginal({ formType, app, application, sheet, agent }) {
  const map = MAPS[formType];
  if (!map) throw new Error('No original form for ' + formType);
  const doc = await PDFDocument.load(fs.readFileSync(path.join(TEMPLATES, formType + '.pdf')));
  const font = await doc.embedFont(StandardFonts.Helvetica);
  let formFont = null;
  const pages = doc.getPages();
  const sig = application.signature || {};
  let sigImage = null;
  if (/^data:image\/png;base64,/.test(sig.image || '')) {
    try { sigImage = await doc.embedPng(Buffer.from(sig.image.split(',')[1], 'base64')); } catch { sigImage = null; }
  }

  const ops = map({ a: application.answers || {}, sig, sheet: sheet || {}, app, agent, otherSigners: application.otherSigners || [] });
  for (const op of ops) {
    const page = pages[op.p - 1];
    if (!page) continue;
    const H = page.getHeight();
    if (op.mark) {
      const d = 3.6;
      page.drawLine({ start: { x: op.x - d, y: H - op.y - d }, end: { x: op.x + d, y: H - op.y + d }, thickness: 1.4, color: INK });
      page.drawLine({ start: { x: op.x - d, y: H - op.y + d }, end: { x: op.x + d, y: H - op.y - d }, thickness: 1.4, color: INK });
    } else if (op.replace) {
      // Swap a piece of the form's own printed text: white out the original, then
      // print the replacement in the form's typeface (Times, 12pt, black).
      formFont = formFont || await doc.embedFont(StandardFonts.TimesRoman);
      page.drawRectangle({ x: op.x - 1, y: H - op.y - 1.5, width: op.w + 2, height: op.h, color: rgb(1, 1, 1) });
      page.drawText(pdfText(op.replace), { x: op.x, y: H - op.y + 2, size: 12, font: formFont, color: rgb(0, 0, 0) });
    } else if (op.circle) {
      page.drawEllipse({ x: op.x, y: H - op.y, xScale: op.circle[0], yScale: op.circle[1], borderColor: INK, borderWidth: 1 });
    } else if (op.sig) {
      if (sigImage) {
        const scale = Math.min(op.w / sigImage.width, op.h / sigImage.height);
        page.drawImage(sigImage, { x: op.x, y: H - op.y - op.h, width: sigImage.width * scale, height: sigImage.height * scale });
      } else if (sig.typedName) {
        page.drawText('/s/ ' + pdfText(sig.typedName), { x: op.x, y: H - op.y - op.h + 4, size: 10, font, color: INK });
      }
    } else {
      let text = pdfText(op.t);
      if (!text) continue;
      let size = op.size || 9;
      const max = op.w || 200;
      while (size > 5.5 && font.widthOfTextAtSize(text, size) > max) size -= 0.5;
      while (text.length > 1 && font.widthOfTextAtSize(text, size) > max) text = text.slice(0, -1);
      // Sit 2pt above the measured baseline so descenders clear the printed underline.
      page.drawText(text, { x: op.x, y: H - op.y + 2, size, font, color: INK });
    }
  }
  return Buffer.from(await doc.save());
}

module.exports = { fillOriginal, pdfText };
