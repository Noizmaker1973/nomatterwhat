// Saved applicant profiles: answers carried from one application form to another.
const { test } = require('node:test');
const assert = require('node:assert');
const { toProfile, fromProfile, carryAnswers, reusableFile, docTypeFor } = require('../lib/profile');
const { FORMS } = require('../public/js/forms');

const hamilton = {
  name: 'Jamie Lee Tenant', phone: '(617) 555-0100', email: 'jamie@example.com', dob: '1995-04-02', ssn: '123-45-6789',
  curStreet: '1 Main St', curCity: 'Boston', curState: 'MA', curZip: '02134', curFrom: '2022-01-01', curRent: '1800',
  curLandlord: 'Pat Owner', curLandlordPhone: '(617) 555-0111', applicantType: 'Employed', company: 'Acme', occupation: 'Nurse',
  monthlySalary: '7000', otherIncome: '500', otherIncomeContact: 'Child support',
  aptAddress: '9 Elm St, Unit 2', occupants: '3', pets: '0', children: 'Sam (7)', childrenUnder7: 'No',
  emergencyName: 'Sam', emergencyPhone: '(617) 555-0122', felony: 'No',
};

test('a Hamilton application converts to the standard application', () => {
  const a = carryAnswers('hamilton', 'standard', hamilton);
  assert.equal(a.name, 'Jamie Lee Tenant');
  assert.equal(a.ssn, '123-45-6789');
  assert.equal(a.curStreet, '1 Main St');
  assert.equal(a.curFrom, '2022-01-01');
  assert.equal(a.presLandlord, 'Pat Owner');
  assert.equal(a.employer, 'Acme');
  assert.equal(a.occupation, 'Nurse');
  assert.equal(a.salary, '7000');
  assert.equal(a.salaryPer, 'per month');
  assert.equal(a.minors, 'Sam (7)');
  assert.equal(a.pets, '0');
  assert.equal(a.over18, 'Yes');
  assert.equal(a.emergencyName, 'Sam');
  // Apartment fields belong to the new deal; background questions are answered fresh.
  assert.equal(a.aptAddress, undefined);
  assert.equal(a.felony, undefined);
  assert.equal(FORMS.standard.income(a), 7000);
});

test('Hamilton to Beantown fills the household, job and other income', () => {
  const a = carryAnswers('hamilton', 'beantown', hamilton);
  assert.deepEqual(a.members, [{ fullName: 'Jamie Lee Tenant', dob: '1995-04-02', email: 'jamie@example.com', phone: '(617) 555-0100', ssn: '123-45-6789' }]);
  assert.equal(a.timeAtAddress, '01/01/2022 – present');
  assert.equal(a.presLandlordName, 'Pat Owner');
  assert.equal(a.employment[0].employer, 'Acme');
  assert.equal(a.employment[0].monthlySalary, '7000');
  assert.equal(a.otherIncome[0].type, 'Child support');
  assert.equal(FORMS.beantown.income(a), 7500);
});

test('names split into first, middle and last for JCM, and income converts to annual for The Fairways', () => {
  const j = carryAnswers('hamilton', 'jcm', hamilton);
  assert.equal(j.firstName, 'Jamie');
  assert.equal(j.middleName, 'Lee');
  assert.equal(j.lastName, 'Tenant');
  assert.equal(j.monthlySalary, '7000');
  assert.equal(FORMS.jcm.applicantName(j), 'Jamie Lee Tenant');
  const f = carryAnswers('hamilton', 'fairways', hamilton);
  assert.equal(f.annualIncome, '84000');
  assert.equal(f.curDates, '01/01/2022 – present');
  // And back: JCM's split name joins into one.
  assert.equal(carryAnswers('jcm', 'standard', j).name, 'Jamie Lee Tenant');
});

test('the same form copies every answer except the apartment', () => {
  const a = carryAnswers('hamilton', 'hamilton', hamilton);
  assert.equal(a.felony, 'No');
  assert.equal(a.childrenUnder7, 'No');
  assert.equal(a.aptAddress, undefined);
  assert.equal(a.occupants, '3');
});

test('Beantown household members become occupants in the profile', () => {
  const p = toProfile('beantown', {
    name: 'Ana Ruiz', members: [{ fullName: 'Ana Ruiz', dob: '1990-01-01', ssn: '111-22-3333', carMake: 'Toyota', carModel: 'Camry', carYear: '2018' },
      { fullName: 'Leo Ruiz', relationship: 'Son', dob: new Date(Date.now() - 5 * 365.25 * 864e5).toISOString().slice(0, 10) },
      { fullName: 'Rosa Ruiz', relationship: 'Mother', dob: '1960-05-05' }],
    employment: [{ member: 'Ana Ruiz', employer: 'Hospital', monthlySalary: '4000' }],
    otherIncome: [{ member: 'Rosa Ruiz', type: 'SSI', amount: '900', per: 'per month' }],
  });
  assert.equal(p.ssn, '111-22-3333');
  assert.equal(p.vehicle, '2018 Toyota Camry');
  assert.equal(p.coTenants, 'Rosa Ruiz (Mother)');
  assert.equal(p.minors, 'Leo Ruiz (Son, age 5)');
  assert.equal(p.monthlyIncome, '4000');
  assert.equal(p.otherIncomeMonthly, '900');
});

test('a converted application keeps nothing for fields the form does not have', () => {
  for (const to of Object.keys(FORMS)) {
    if (to === 'guarantor') continue;
    const keys = new Set(FORMS[to].steps.flatMap((s) => s.fields).map((f) => f.k).filter(Boolean));
    for (const k of Object.keys(fromProfile(to, toProfile('hamilton', hamilton)))) assert.ok(keys.has(k), to + ' has no field ' + k);
  }
});

test('screening results and signed guarantor forms are not reused', () => {
  assert.equal(reusableFile({ docType: 'photo_id' }), true);
  assert.equal(reusableFile({ docType: 'credit_report' }), false);
  assert.equal(reusableFile({ docType: 'eviction_check' }), false);
  assert.equal(reusableFile({ docType: 'guarantor' }), false);
  assert.equal(docTypeFor('standard', 'tax_return'), 'other');
  assert.equal(docTypeFor('beantown', 'tax_return'), 'tax_return');
});
