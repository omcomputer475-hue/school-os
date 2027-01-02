export type Lang = 'en' | 'ne';

const dict: Record<string, { en: string; ne: string }> = {
  dashboard: { en: 'Dashboard', ne: 'ड्यासबोर्ड' },
  students: { en: 'Students', ne: 'विद्यार्थीहरू' },
  admissions: { en: 'Admissions', ne: 'भर्ना' },
  families: { en: 'Families', ne: 'परिवार खाता' },
  teachers: { en: 'Teachers', ne: 'शिक्षकहरू' },
  staff: { en: 'Staff & HR', ne: 'कर्मचारी' },
  academics: { en: 'Academics', ne: 'शैक्षिक' },
  attendance: { en: 'Attendance', ne: 'हाजिरी' },
  timetable: { en: 'Timetable', ne: 'समयतालिका' },
  examinations: { en: 'Examinations', ne: 'परीक्षा' },
  results: { en: 'Results', ne: 'नतिजा' },
  quickbill: { en: 'Quick Bill / POS', ne: 'क्विक बिल / काउन्टर' },
  termbills: { en: 'Term Bills', ne: 'टर्म बिल' },
  fees: { en: 'Fees', ne: 'शुल्क' },
  expenses: { en: 'Expenses', ne: 'खर्च' },
  accounting: { en: 'Accounting', ne: 'लेखा' },
  payroll: { en: 'Payroll', ne: 'तलब' },
  library: { en: 'Library', ne: 'पुस्तकालय' },
  transport: { en: 'Transport', ne: 'यातायात' },
  inventory: { en: 'Inventory', ne: 'भण्डारण' },
  documents: { en: 'ID & Admit Cards', ne: 'परिचय / प्रवेश पत्र' },
  certificates: { en: 'TC & Certificates', ne: 'टीसी र प्रमाणपत्र' },
  communication: { en: 'Notices', ne: 'सूचनाहरू' },
  reports: { en: 'Reports', ne: 'प्रतिवेदन' },
  users: { en: 'Users & Roles', ne: 'प्रयोगकर्ता' },
  settings: { en: 'Settings', ne: 'सेटिङ' },
  audit: { en: 'Audit Logs', ne: 'अडिट लग' },
  home: { en: 'Home', ne: 'गृहपृष्ठ' },
  more: { en: 'More', ne: 'थप' },
  logout: { en: 'Sign Out', ne: 'बाहिरिनुहोस्' },
  printA4: { en: 'Print A4', ne: 'A4 प्रिन्ट' },
  save: { en: 'Save', ne: 'सेभ गर्नुहोस्' },
  cancel: { en: 'Cancel', ne: 'रद्द गर्नुहोस्' },
};

export function t(key: string, lang: Lang = 'en'): string {
  return dict[key]?.[lang] || key;
}
