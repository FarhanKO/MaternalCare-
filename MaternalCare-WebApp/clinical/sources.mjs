/**
 * Where each rule comes from.
 *
 * `read` says whether the page itself was opened while writing the rule. Where
 * it is false the rule rests on a summary or on ordinary practice, and a doctor
 * should confirm it: README.md lists those rules.
 */
const nhs = (path) => `https://www.nhs.uk/${path}/`;

export const SOURCES = {
  cdc: { name: 'CDC Hear Her: urgent maternal warning signs', url: 'https://www.cdc.gov/hearher/maternal-warning-signs/index.html', read: true },
  who_pe: { name: 'WHO fact sheet: pre-eclampsia', url: 'https://www.who.int/news-room/fact-sheets/detail/pre-eclampsia', read: true },
  who_dengue: { name: 'WHO fact sheet: dengue and severe dengue', url: 'https://www.who.int/news-room/fact-sheets/detail/dengue-and-severe-dengue', read: true },
  imci: { name: 'WHO/UNICEF Integrated Management of Newborn and Childhood Illness chart booklets', url: 'https://platform.who.int/', read: true },
  who_general: { name: 'WHO postnatal and child danger signs, as printed in national IMNCI booklets', url: 'https://platform.who.int/', read: true },
  mewc: { name: 'Maternal early warning criteria (review, PMC8328243)', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8328243/', read: true },
  acog_bp: { name: 'Severe hypertension in pregnancy and after birth: 160/110 lasting 15 minutes (AAFP 2024, summary of ACOG)', url: 'https://www.aafp.org/pubs/afp/issues/2024/0300/hypertensive-disorders-of-pregnancy.html', read: false },
  gdm_targets: { name: 'Glucose targets in pregnancy: fasting under 95 mg/dL', url: 'https://pubmed.ncbi.nlm.nih.gov/40652453/', read: true },
  twins_iom: { name: 'Weight gain in twin pregnancy, IOM 2009 provisional ranges (PMC4715834)', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4715834/', read: true },
  nhs_help: { name: 'NHS: pregnancy symptoms you need to get help for', url: nhs('pregnancy/common-symptoms/pregnancy-symptoms-you-need-to-get-help-for'), read: true },
  nhs_pe: { name: 'NHS: pre-eclampsia', url: nhs('conditions/pre-eclampsia'), read: true },
  nhs_labour: { name: 'NHS: signs that labour has begun', url: nhs('pregnancy/labour-and-birth/signs-of-labour/signs-that-labour-has-begun'), read: true },
  nhs_ectopic: { name: 'NHS: ectopic pregnancy', url: nhs('conditions/ectopic-pregnancy/symptoms'), read: true },
  nhs_misc: { name: 'NHS: miscarriage', url: nhs('conditions/miscarriage/symptoms'), read: true },
  nhs_icp: { name: 'NHS: itching and intrahepatic cholestasis of pregnancy', url: nhs('pregnancy/related-conditions/complications/itching-and-intrahepatic-cholestasis'), read: true },
  nhs_dvt: { name: 'NHS: deep vein thrombosis', url: nhs('conditions/deep-vein-thrombosis-dvt'), read: true },
  nhs_mast: { name: 'NHS: mastitis', url: nhs('conditions/mastitis'), read: true },
  nhs_hypo: { name: 'NHS: low blood sugar', url: nhs('conditions/low-blood-sugar-hypoglycaemia'), read: true },
  nhs_poison: { name: 'NHS: poisoning', url: nhs('conditions/poisoning'), read: true },
  nhs_anaph: { name: 'NHS: anaphylaxis', url: nhs('conditions/anaphylaxis'), read: true },
  nhs_sepsis: { name: 'NHS: sepsis', url: nhs('conditions/sepsis'), read: true },
  nhs_dv: { name: 'NHS: diarrhoea and vomiting', url: nhs('symptoms/diarrhoea-and-vomiting'), read: true },
  nhs_dehyd: { name: 'NHS: dehydration', url: nhs('conditions/dehydration'), read: true },
  nhs_fever: { name: 'NHS: fever in children', url: nhs('symptoms/fever-in-children'), read: true },
  nhs_ill: { name: 'NHS: is your baby or toddler seriously ill?', url: nhs('baby/health/is-your-baby-or-toddler-seriously-ill'), read: true },
  nhs_jaundice: { name: 'NHS: newborn jaundice', url: nhs('conditions/jaundice-newborn'), read: true },
  nhs_rh: { name: 'NHS: rhesus disease, prevention', url: nhs('conditions/rhesus-disease/prevention'), read: true },
  bd_109: { name: 'Department of Women Affairs, Bangladesh: helpline 109', url: 'https://dwa.gov.bd/', read: true },
  mcpc: { name: 'WHO: managing complications in pregnancy and childbirth', url: 'https://www.who.int/publications/i/item/9789241565493', read: false },
  convention: { name: 'Ordinary clinical or first-aid practice; no page was opened for this rule', url: null, read: false },
};

/** True when a doctor still has to confirm rules that rest on this source. */
export const unconfirmed = (key) => !SOURCES[key] || SOURCES[key].read === false;
