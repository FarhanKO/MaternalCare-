/**
 * Where a doctor's licence is looked up, country by country.
 *
 *   auto    the register answers a program: we look it up ourselves
 *   manual  the register is a web page with a "not a robot" picture, or its
 *           terms forbid programs: an admin opens it and compares
 *   letter  no public list: the council writes a certificate of good standing
 *
 * BMDC (Bangladesh) shows a picture code and offers no service for programs,
 * so it is manual. If BMDC ever gives access, write a `lookup` in
 * models/licenceModel.js and change `check` here; nothing else moves.
 *
 * `digits` is what to paste into the register's search box.
 */
const REGISTERS = [
  { code: 'BD', country: 'Bangladesh', council: 'BMDC', label: 'BMDC registration number', example: 'A-12345', url: 'https://verify.bmdc.org.bd/', check: 'manual', shape: /^A\d{3,6}$/, digits: true },
  { code: 'IN', country: 'India', council: 'NMC or the state council', label: 'Medical council registration number', example: '12345, Delhi Medical Council', url: 'https://www.nmc.org.in/information-desk/indian-medical-register/', check: 'manual' },
  { code: 'PK', country: 'Pakistan', council: 'PMDC', label: 'PMDC registration number', example: '12345-P', url: 'https://pmdc.pk/', check: 'manual' },
  { code: 'NP', country: 'Nepal', council: 'Nepal Medical Council', label: 'NMC number', example: '12345', url: 'https://www.nmc.org.np/searchPractitioner', check: 'manual' },
  { code: 'LK', country: 'Sri Lanka', council: 'Sri Lanka Medical Council', label: 'SLMC registration number', example: '12345', url: 'https://slmc.gov.lk/', check: 'manual' },
  { code: 'GB', country: 'United Kingdom', council: 'GMC', label: 'GMC reference number', example: '1234567', url: 'https://www.gmc-uk.org/registration-and-licensing/our-registers', check: 'manual', shape: /^\d{7}$/ },
  { code: 'IE', country: 'Ireland', council: 'Medical Council', label: 'Medical Council number', example: '123456', url: 'https://www.medicalcouncil.ie/public-information/check-the-register/', check: 'manual' },
  { code: 'US', country: 'United States', council: 'NPI registry', label: 'NPI number', example: '1234567893', url: 'https://npiregistry.cms.hhs.gov/search', check: 'auto', shape: /^[12]\d{9}$/ },
  { code: 'CA', country: 'Canada', council: 'the provincial college', label: 'Provincial college number', example: '12345, Ontario', url: 'https://fmrac.ca/', check: 'manual' },
  { code: 'AU', country: 'Australia', council: 'Ahpra', label: 'Ahpra registration number', example: 'MED0001234567', url: 'https://www.ahpra.gov.au/registration/registers-of-practitioners.aspx', check: 'manual', shape: /^MED\d{10}$/ },
  { code: 'NZ', country: 'New Zealand', council: 'Medical Council of New Zealand', label: 'MCNZ registration number', example: '12345', url: 'https://www.mcnz.org.nz/registration/registers-of-doctors-and-physician-associates/', check: 'manual' },
  { code: 'SG', country: 'Singapore', council: 'Singapore Medical Council', label: 'MCR number', example: 'M12345A', url: 'https://prs.moh.gov.sg/prs/internet/profSearch/main.action?hpe=SMC', check: 'manual' },
  { code: 'ZA', country: 'South Africa', council: 'HPCSA', label: 'HPCSA number', example: 'MP 0123456', url: 'https://hpcsaonline.custhelp.com/app/i_reg_form', check: 'manual' },
  { code: 'KE', country: 'Kenya', council: 'KMPDC', label: 'KMPDC number', example: 'A1234', url: 'https://kmpdc.go.ke/', check: 'manual' },
  { code: 'PH', country: 'Philippines', council: 'PRC', label: 'PRC licence number', example: '0123456', url: 'https://verification.prc.gov.ph/', check: 'manual' },
  { code: 'XX', country: 'Another country', council: null, label: 'Medical council registration number', example: '12345', url: null, check: 'letter' },
];
const BY_CODE = new Map(REGISTERS.map((r) => [r.code, r]));

/** Where an admin confirms a degree. Opened by hand; the BCPS terms do not allow a program. */
const DEGREE_SOURCES = [
  { when: /\bFCPS\b/i, name: 'BCPS list of fellows', url: 'https://bcps.edu.bd/fellow_list/' },
  { when: /\bMCPS\b/i, name: 'BCPS list of members', url: 'https://bcps.edu.bd/fellow_list/members.php' },
];

module.exports = {
  REGISTERS,
  registerFor: (code) => BY_CODE.get(code) || null,
  sourceFor: (title) => { const s = DEGREE_SOURCES.find((x) => x.when.test(title)); return s ? { name: s.name, url: s.url } : null; },
};
