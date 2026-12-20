// Saved applicant profiles: carry one person's answers from an application they
// already signed onto a new application for another apartment, and lay them out
// for copying into a management company's own application (AppFolio and the like).
//
// Each form asks for the same facts under different keys, so answers are first
// turned into one common profile (toProfile) and then written back in the target
// form's keys (fromProfile). Background questions (felony, eviction, court) are
// worded differently on every form, so they're only carried when the new
// application is the same form as the old one; otherwise the applicant answers
// them fresh.
const { FORMS, num, monthly } = require('../public/js/forms');

const blank = (v) => v == null || String(v).trim() === '';
const str = (v) => (blank(v) ? '' : String(v).trim());
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
const usDate = (v) => (isDate(v) ? v.slice(5, 7) + '/' + v.slice(8, 10) + '/' + v.slice(0, 4) : str(v));
const amount = (n) => (n ? String(Math.round(n * 100) / 100) : '');
const join = (parts, sep = ' ') => parts.map(str).filter(Boolean).join(sep);

function splitName(name) {
  const t = str(name).split(/\s+/).filter(Boolean);
  if (!t.length) return {};
  return { firstName: t[0], middleName: t.length > 2 ? t.slice(1, -1).join(' ') : '', lastName: t.length > 1 ? t[t.length - 1] : '' };
}
const ageOn = (dob) => (isDate(dob) ? (Date.now() - new Date(dob).getTime()) / (365.25 * 864e5) : null);

/* ------------------------- answers → common profile ------------------------- */
function toProfile(formType, a) {
  a = a || {};
  const p = {};
  const set = (k, v) => { if (!blank(v) && blank(p[k])) p[k] = str(v); };
  const address = (prefix) => ['Street', 'City', 'State', 'Zip'].forEach((part) => set(prefix + part, a[prefix + part]));

  if (formType === 'jcm') {
    set('firstName', a.firstName); set('middleName', a.middleName); set('lastName', a.lastName); set('suffix', a.suffix);
    set('name', FORMS.jcm.applicantName(a));
  } else {
    set('name', a.name);
    const parts = splitName(a.name);
    Object.keys(parts).forEach((k) => set(k, parts[k]));
  }
  set('phone', a.phone); set('email', a.email); set('dob', a.dob); set('ssn', a.ssn); set('itin', a.itin);
  address('cur');

  switch (formType) {
    case 'beantown': {
      const [me, ...others] = Array.isArray(a.members) ? a.members : [];
      if (me) { set('dob', me.dob); set('ssn', me.ssn); set('carMake', me.carMake); set('carModel', me.carModel); set('carYear', me.carYear); set('carPlate', me.carPlate); }
      set('curRent', a.currentRent); set('curSince', a.timeAtAddress); set('reasonForMoving', a.reasonForMoving);
      set('curLandlord', a.presLandlordName); set('curLandlordPhone', a.presLandlordPhone); set('curLandlordAddress', a.presLandlordAddress);
      set('prevLandlord', a.formLandlordName); set('prevLandlordPhone', a.formLandlordPhone); set('prevLandlordAddress', a.formLandlordAddress);
      const ref = (a.charRefs || [])[0] || {};
      set('refName', ref.name); set('refPhone', ref.phone); set('refAddress', ref.address);
      // The applicant's own job (the household may list several).
      const jobs = a.employment || [];
      const mine = jobs.find((j) => str(j.member).toLowerCase() === str(a.name).toLowerCase()) || jobs[0];
      if (mine) { set('employer', mine.employer); set('position', mine.position); if (num(mine.monthlySalary)) set('monthlyIncome', amount(num(mine.monthlySalary))); }
      const other = a.otherIncome || [];
      const otherTotal = other.reduce((n, o) => n + monthly(o.amount, o.per), 0);
      if (otherTotal) set('otherIncomeMonthly', amount(otherTotal));
      set('otherIncomeSource', other.map((o) => join([o.type, o.member && '(' + o.member + ')'])).filter(Boolean).join(', '));
      const minors = [], adults = [];
      others.forEach((m) => {
        if (!str(m.fullName)) return;
        const age = ageOn(m.dob);
        const label = m.fullName + (m.relationship ? ' (' + m.relationship + (age != null && age < 18 ? ', age ' + Math.floor(age) : '') + ')' : age != null && age < 18 ? ' (age ' + Math.floor(age) + ')' : '');
        (age != null && age < 18 ? minors : adults).push(label);
      });
      set('coTenants', adults.join(', ')); set('minors', minors.join(', '));
      set('hasPet', a.hasPet); set('petDetails', a.petDetails);
      break;
    }
    case 'hamilton':
      set('curRent', a.curRent); set('curFrom', a.curFrom); set('curLandlord', a.curLandlord); set('curLandlordPhone', a.curLandlordPhone);
      address('prev'); set('prevFrom', a.prevFrom); set('prevTo', a.prevTo); set('prevRent', a.prevRent); set('prevLandlord', a.prevLandlord); set('prevLandlordPhone', a.prevLandlordPhone);
      set('employer', a.company); set('position', a.occupation); set('supervisorName', a.employerContact); set('startDate', a.hireDate);
      if (num(a.monthlySalary)) set('monthlyIncome', amount(num(a.monthlySalary)));
      if (num(a.otherIncome)) set('otherIncomeMonthly', amount(num(a.otherIncome)));
      set('otherIncomeSource', a.otherIncomeContact);
      set('coTenants', a.coTenants); set('minors', a.children);
      if (!blank(a.pets)) set('hasPet', num(a.pets) > 0 ? 'Yes' : 'No');
      break;
    case 'standard':
      set('curFrom', a.curFrom);
      set('vehicle', a.carMakeYear); set('carPlate', a.carPlate);
      set('curLandlord', a.presLandlord); set('curLandlordPhone', a.presLandlordPhone); set('curLandlordAddress', a.presLandlordAddress);
      set('prevLandlord', a.formLandlord); set('prevLandlordPhone', a.formLandlordPhone); set('prevLandlordAddress', a.formLandlordAddress); set('prevDates', a.formOccupancy);
      set('employer', a.employer); set('employerPhone', a.employerPhone); set('employerAddress', a.employerAddress); set('position', a.occupation); set('employmentLength', a.employmentLength);
      if (num(a.salary)) set('monthlyIncome', amount(monthly(a.salary, a.salaryPer)));
      set('prevEmployer', a.formEmployer); set('prevEmploymentLength', a.formEmploymentLength); set('prevEmployerAddress', a.formEmployerAddress); set('prevEmployerPhone', a.formEmployerPhone);
      set('refName', a.refName); set('refPhone', a.refPhone); set('refAddress', a.refAddress);
      set('coTenants', a.coTenants); set('minors', a.minors);
      if (!blank(a.pets)) set('hasPet', num(a.pets) > 0 ? 'Yes' : 'No');
      break;
    case 'fairways':
      set('license', a.license);
      set('employer', a.employer); set('position', a.jobTitle); set('employerAddress', a.employerAddress); set('startDate', a.startDate);
      set('supervisorName', a.supervisorName); set('supervisorPhone', a.supervisorPhone); set('supervisorEmail', a.supervisorEmail);
      if (num(a.annualIncome)) set('monthlyIncome', amount(num(a.annualIncome) / 12));
      set('prevEmployer', a.formEmployer); set('prevEmployerAddress', a.formEmployerAddress);
      set('otherIncomeSource', a.otherIncome);
      set('curSince', a.curDates); set('curRent', a.curRent); set('curLandlord', a.curLandlord); set('curLandlordPhone', a.curLandlordPhone); set('curLandlordEmail', a.curLandlordEmail); set('curLandlordAddress', a.curLandlordAddress);
      address('prev'); set('prevDates', a.prevDates); set('prevRent', a.prevRent); set('prevLandlord', a.prevLandlord); set('prevLandlordPhone', a.prevLandlordPhone); set('prevLandlordEmail', a.prevLandlordEmail); set('prevLandlordAddress', a.prevLandlordAddress);
      set('emergencyRelationship', a.emergencyRelationship); set('emergencyEmail', a.emergencyEmail);
      set('coTenants', a.coResidents);
      set('hasPet', a.hasPet); set('petDetails', a.petType);
      break;
    case 'jcm':
      set('license', a.license); set('licenseState', a.licenseState); set('phone2', a.phone2);
      set('curUnit', a.curNo); set('curFrom', a.curFrom); set('curRent', a.curRent); set('curLandlord', a.curLandlord); set('curLandlordPhone', a.curLandlordPhone); set('curLandlordEmail', a.curLandlordEmail); set('reasonForMoving', a.curReason);
      address('prev'); set('prevUnit', a.prevNo); set('prevFrom', a.prevFrom); set('prevRent', a.prevRent); set('prevLandlord', a.prevLandlord); set('prevLandlordPhone', a.prevLandlordPhone); set('prevLandlordEmail', a.prevLandlordEmail); set('prevReason', a.prevReason);
      set('refName', a.refName); set('refPhone', a.refPhone); set('refRelationship', a.refRelationship); set('refAddress', a.refAddress);
      set('emergencyRelationship', a.emergencyRelationship);
      set('employer', a.employer); set('position', a.position); set('employerPhone', a.employerPhone); set('employmentLength', a.yearsWorked);
      set('employerAddress', join([a.employerAddress, join([a.employerCity, join([a.employerState, a.employerZip])], ', ')], ', '));
      set('supervisorName', a.supervisorName); set('supervisorPhone', a.supervisorPhone); set('supervisorEmail', a.supervisorEmail);
      if (num(a.monthlySalary)) set('monthlyIncome', amount(num(a.monthlySalary)));
      if (num(a.otherIncome)) set('otherIncomeMonthly', amount(num(a.otherIncome)));
      set('otherIncomeSource', a.otherIncomeSource);
      if (a.adultOccupants === 'Yes') set('coTenants', join([a.adultNames, a.adultRelationship && '(' + a.adultRelationship + ')']));
      if (a.minorOccupants === 'Yes') set('minors', join([a.minorNames, a.minorRelationship && '(' + a.minorRelationship + ')']));
      set('hasPet', a.hasPet);
      if (a.hasPet === 'Yes') set('petDetails', join([a.petName, a.petType, a.petWeight && a.petWeight + ' lbs', a.petAge && 'age ' + a.petAge], ', '));
      break;
    case 'guarantor':
      set('employer', a.employer); set('position', a.position); set('employerAddress', a.employerAddress); set('employerPhone', a.employerPhone); set('employmentLength', a.howLong);
      if (num(a.salary)) set('monthlyIncome', amount(monthly(a.salary, a.salaryPer)));
      if (num(a.otherIncome)) set('otherIncomeMonthly', amount(num(a.otherIncome)));
      set('otherIncomeSource', a.otherIncomeSource);
      break;
    default:
  }
  set('emergencyName', a.emergencyName); set('emergencyPhone', a.emergencyPhone); set('emergencyAddress', a.emergencyAddress);
  if (blank(p.vehicle)) set('vehicle', join([p.carYear, p.carMake, p.carModel]));
  return p;
}

/* ------------------------ common profile → form answers ------------------------ */
// Text describing how long they've lived at their current address, for forms that ask in words.
const sinceText = (p) => str(p.curSince) || (isDate(p.curFrom) ? usDate(p.curFrom) + ' – present' : '');
const streetWithUnit = (p, prefix) => join([p[prefix + 'Street'], p[prefix + 'Unit'] && '#' + p[prefix + 'Unit']], ' ');

function fromProfile(formType, p) {
  p = p || {};
  const out = {};
  const set = (k, v) => { if (!blank(v)) out[k] = str(v); };
  const dateOnly = (k, v) => { if (isDate(v)) out[k] = v; };
  const address = (prefix) => {
    set(prefix + 'Street', streetWithUnit(p, prefix)); set(prefix + 'City', p[prefix + 'City']); set(prefix + 'State', p[prefix + 'State']); set(prefix + 'Zip', p[prefix + 'Zip']);
  };
  const otherMonthly = num(p.otherIncomeMonthly);

  if (formType === 'jcm') {
    set('firstName', p.firstName); set('middleName', p.middleName); set('lastName', p.lastName); set('suffix', p.suffix);
  } else {
    set('name', p.name);
  }
  if (formType !== 'beantown') { set('phone', p.phone); set('email', p.email); }

  switch (formType) {
    case 'beantown':
      set('name', p.name); set('phone', p.phone); set('email', p.email);
      address('cur'); set('currentRent', p.curRent); set('timeAtAddress', sinceText(p)); set('reasonForMoving', p.reasonForMoving);
      out.members = [Object.fromEntries(Object.entries({
        fullName: p.name, dob: isDate(p.dob) ? p.dob : '', email: p.email, phone: p.phone, ssn: p.ssn,
        carMake: p.carMake, carModel: p.carModel, carYear: p.carYear, carPlate: p.carPlate,
      }).filter(([, v]) => !blank(v)))];
      set('presLandlordName', p.curLandlord); set('presLandlordPhone', p.curLandlordPhone); set('presLandlordAddress', p.curLandlordAddress);
      set('formLandlordName', p.prevLandlord); set('formLandlordPhone', p.prevLandlordPhone); set('formLandlordAddress', p.prevLandlordAddress);
      if (p.refName && p.refPhone) out.charRefs = [{ name: p.refName, phone: p.refPhone, ...(p.refAddress ? { address: p.refAddress } : {}) }];
      if (p.employer && num(p.monthlyIncome)) out.employment = [{ member: p.name || '', employer: p.employer, ...(p.position ? { position: p.position } : {}), monthlySalary: amount(num(p.monthlyIncome)) }];
      if (otherMonthly) out.otherIncome = [{ member: p.name || '', type: p.otherIncomeSource || 'Other income', amount: amount(otherMonthly), per: 'per month' }];
      set('hasPet', p.hasPet); set('petDetails', p.petDetails);
      break;
    case 'hamilton':
      set('dob', isDate(p.dob) ? p.dob : ''); set('ssn', p.ssn); set('itin', p.itin);
      address('cur'); set('curRent', p.curRent); dateOnly('curFrom', p.curFrom); set('curLandlord', p.curLandlord); set('curLandlordPhone', p.curLandlordPhone);
      address('prev'); dateOnly('prevFrom', p.prevFrom); dateOnly('prevTo', p.prevTo); set('prevRent', p.prevRent); set('prevLandlord', p.prevLandlord); set('prevLandlordPhone', p.prevLandlordPhone);
      if (p.employer) set('applicantType', 'Employed');
      set('company', p.employer); set('occupation', p.position); set('employerContact', join([p.supervisorName, p.supervisorPhone], ', ')); dateOnly('hireDate', p.startDate);
      set('monthlySalary', amount(num(p.monthlyIncome)));
      set('otherIncome', amount(otherMonthly)); set('otherIncomeContact', p.otherIncomeSource);
      set('coTenants', p.coTenants); set('children', p.minors);
      if (p.hasPet === 'No') out.pets = '0';
      break;
    case 'standard':
      set('ssn', p.ssn); if (isDate(p.dob)) out.over18 = ageOn(p.dob) >= 18 ? 'Yes' : 'No';
      address('cur'); dateOnly('curFrom', p.curFrom);
      set('carMakeYear', p.vehicle); set('carPlate', p.carPlate);
      set('presLandlord', p.curLandlord); set('presLandlordPhone', p.curLandlordPhone); set('presLandlordAddress', p.curLandlordAddress);
      set('formLandlord', p.prevLandlord); set('formLandlordPhone', p.prevLandlordPhone); set('formLandlordAddress', p.prevLandlordAddress);
      set('formOccupancy', p.prevDates || join([usDate(p.prevFrom), p.prevTo && usDate(p.prevTo)], ' – '));
      set('employer', p.employer); set('employerPhone', p.employerPhone); set('employerAddress', p.employerAddress); set('occupation', p.position); set('employmentLength', p.employmentLength);
      if (num(p.monthlyIncome)) { out.salary = amount(num(p.monthlyIncome)); out.salaryPer = 'per month'; }
      set('formEmployer', p.prevEmployer); set('formEmploymentLength', p.prevEmploymentLength); set('formEmployerAddress', p.prevEmployerAddress); set('formEmployerPhone', p.prevEmployerPhone);
      set('refName', p.refName); set('refPhone', p.refPhone); set('refAddress', p.refAddress);
      set('coTenants', p.coTenants); set('minors', p.minors);
      if (p.hasPet === 'No') out.pets = '0';
      break;
    case 'fairways':
      set('dob', isDate(p.dob) ? p.dob : ''); set('license', join([p.license, p.licenseState], ' / ')); set('ssn', p.ssn || p.itin);
      set('coResidents', join([p.coTenants, p.minors], ', '));
      set('employer', p.employer); set('jobTitle', p.position); set('employerAddress', p.employerAddress); dateOnly('startDate', p.startDate);
      set('supervisorName', p.supervisorName); set('supervisorPhone', p.supervisorPhone); set('supervisorEmail', p.supervisorEmail);
      if (num(p.monthlyIncome)) out.annualIncome = amount(num(p.monthlyIncome) * 12);
      set('formEmployer', p.prevEmployer); set('formEmployerAddress', p.prevEmployerAddress);
      set('otherIncome', join([p.otherIncomeSource, otherMonthly && '$' + amount(otherMonthly) + '/month']));
      address('cur'); set('curDates', sinceText(p)); set('curRent', p.curRent);
      set('curLandlord', p.curLandlord); set('curLandlordPhone', p.curLandlordPhone); set('curLandlordEmail', p.curLandlordEmail); set('curLandlordAddress', p.curLandlordAddress);
      address('prev'); set('prevDates', p.prevDates || join([usDate(p.prevFrom), p.prevTo && usDate(p.prevTo)], ' – ')); set('prevRent', p.prevRent);
      set('prevLandlord', p.prevLandlord); set('prevLandlordPhone', p.prevLandlordPhone); set('prevLandlordEmail', p.prevLandlordEmail); set('prevLandlordAddress', p.prevLandlordAddress);
      set('emergencyRelationship', p.emergencyRelationship); set('emergencyEmail', p.emergencyEmail);
      set('hasPet', p.hasPet); set('petType', p.petDetails);
      break;
    case 'jcm':
      set('dob', isDate(p.dob) ? p.dob : ''); set('ssn', p.ssn || p.itin); set('license', p.license); set('licenseState', p.licenseState); set('phone2', p.phone2);
      set('curStreet', p.curStreet); set('curNo', p.curUnit); set('curCity', p.curCity); set('curState', p.curState); set('curZip', p.curZip);
      dateOnly('curFrom', p.curFrom); set('curRent', p.curRent); set('curLandlord', p.curLandlord); set('curLandlordPhone', p.curLandlordPhone); set('curLandlordEmail', p.curLandlordEmail); set('curReason', p.reasonForMoving);
      set('prevStreet', p.prevStreet); set('prevNo', p.prevUnit); set('prevCity', p.prevCity); set('prevState', p.prevState); set('prevZip', p.prevZip);
      dateOnly('prevFrom', p.prevFrom); set('prevRent', p.prevRent); set('prevLandlord', p.prevLandlord); set('prevLandlordPhone', p.prevLandlordPhone); set('prevLandlordEmail', p.prevLandlordEmail); set('prevReason', p.prevReason);
      set('refName', p.refName); set('refPhone', p.refPhone); set('refRelationship', p.refRelationship); set('refAddress', p.refAddress);
      set('emergencyRelationship', p.emergencyRelationship);
      set('employer', p.employer); set('position', p.position); set('employerAddress', p.employerAddress); set('employerPhone', p.employerPhone); set('yearsWorked', p.employmentLength);
      set('supervisorName', p.supervisorName); set('supervisorPhone', p.supervisorPhone); set('supervisorEmail', p.supervisorEmail);
      set('monthlySalary', amount(num(p.monthlyIncome)));
      set('otherIncome', amount(otherMonthly)); set('otherIncomeSource', p.otherIncomeSource);
      if (p.hasPet === 'Yes' || p.hasPet === 'No') set('hasPet', p.hasPet);
      break;
    case 'guarantor':
      set('dob', isDate(p.dob) ? p.dob : ''); set('ssn', p.ssn);
      address('cur');
      set('employer', p.employer); set('position', p.position); set('employerAddress', p.employerAddress); set('employerPhone', p.employerPhone); set('howLong', p.employmentLength);
      if (num(p.monthlyIncome)) { out.salary = amount(num(p.monthlyIncome)); out.salaryPer = 'per month'; }
      set('otherIncome', amount(otherMonthly)); set('otherIncomeSource', p.otherIncomeSource);
      break;
    default:
  }
  if (formType !== 'guarantor') { set('emergencyName', p.emergencyName); set('emergencyPhone', p.emergencyPhone); set('emergencyAddress', p.emergencyAddress); }
  return out;
}

// Answers to pre-fill on a new application of `toType` from a signed one of `fromType`.
// Fields filled from the apartment (`deal:` in forms.js) are left for the new deal.
function carryAnswers(fromType, toType, answers) {
  if (fromType === toType) {
    const copy = JSON.parse(JSON.stringify(answers || {}));
    FORMS[toType].steps.forEach((st) => st.fields.forEach((f) => { if (f.deal) delete copy[f.k]; }));
    return copy;
  }
  return fromProfile(toType, toProfile(fromType, answers));
}

// Uploaded documents worth reusing on another application (screening results and
// a signed guarantor form are tied to the old apartment, so they stay behind).
const REUSABLE_DOCS = ['photo_id', 'pay_stubs', 'tax_return', 'other_income', 'housing_packet', 'bank_statements', 'student_verification', 'pet_docs', 'reference_letter', 'other'];
const reusableFile = (meta) => REUSABLE_DOCS.includes(meta.docType);
// Keep the document's type when the new form asks for it, otherwise file it under "Other".
const docTypeFor = (toType, docType) => (FORMS[toType].documents.some((d) => d.id === docType) ? docType : 'other');

module.exports = { toProfile, fromProfile, carryAnswers, splitName, reusableFile, docTypeFor, usDate };
