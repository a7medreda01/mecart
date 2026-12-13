export interface CountryInfo {
  code: string;
  nameAr: string;
  nameEn: string;
  shortNameAr: string;
  dialCode: string;
  flag: string;
  placeholder: string;
  sampleDigits: string;
  minDigits: number;
  maxDigits: number;
}

export const COUNTRIES_LIST: CountryInfo[] = [
  {
    code: 'SA',
    nameAr: 'المملكة العربية السعودية',
    nameEn: 'Saudi Arabia',
    shortNameAr: 'السعودية',
    dialCode: '+966',
    flag: '🇸🇦',
    placeholder: '05X XXX XXXX',
    sampleDigits: '5XXXXXXXX',
    minDigits: 9,
    maxDigits: 10
  },
  {
    code: 'AE',
    nameAr: 'الإمارات العربية المتحدة',
    nameEn: 'United Arab Emirates',
    shortNameAr: 'الإمارات',
    dialCode: '+971',
    flag: '🇦🇪',
    placeholder: '05X XXX XXXX',
    sampleDigits: '5XXXXXXXX',
    minDigits: 9,
    maxDigits: 9
  },
  {
    code: 'KW',
    nameAr: 'دولة الكويت',
    nameEn: 'Kuwait',
    shortNameAr: 'الكويت',
    dialCode: '+965',
    flag: '🇰🇼',
    placeholder: 'XX XXX XXX',
    sampleDigits: 'XXXXXXXX',
    minDigits: 8,
    maxDigits: 8
  },
  {
    code: 'BH',
    nameAr: 'مملكة البحرين',
    nameEn: 'Bahrain',
    shortNameAr: 'البحرين',
    dialCode: '+973',
    flag: '🇧🇭',
    placeholder: 'XX XXX XXX',
    sampleDigits: 'XXXXXXXX',
    minDigits: 8,
    maxDigits: 8
  },
  {
    code: 'OM',
    nameAr: 'سلطنة عُمان',
    nameEn: 'Oman',
    shortNameAr: 'عُمان',
    dialCode: '+968',
    flag: '🇴🇲',
    placeholder: 'XX XXX XXX',
    sampleDigits: 'XXXXXXXX',
    minDigits: 8,
    maxDigits: 8
  },
  {
    code: 'QA',
    nameAr: 'دولة قطر',
    nameEn: 'Qatar',
    shortNameAr: 'قطر',
    dialCode: '+974',
    flag: '🇶🇦',
    placeholder: 'XX XXX XXX',
    sampleDigits: 'XXXXXXXX',
    minDigits: 8,
    maxDigits: 8
  },
  {
    code: 'EG',
    nameAr: 'جمهورية مصر العربية',
    nameEn: 'Egypt',
    shortNameAr: 'مصر',
    dialCode: '+20',
    flag: '🇪🇬',
    placeholder: '01X XXXX XXXX',
    sampleDigits: '10XXXXXXXX',
    minDigits: 10,
    maxDigits: 11
  },
  {
    code: 'JO',
    nameAr: 'المملكة الأردنية الهاشمية',
    nameEn: 'Jordan',
    shortNameAr: 'الأردن',
    dialCode: '+962',
    flag: '🇯🇴',
    placeholder: '07X XXX XXXX',
    sampleDigits: '7XXXXXXXX',
    minDigits: 9,
    maxDigits: 9
  },
  {
    code: 'IQ',
    nameAr: 'جمهورية العراق',
    nameEn: 'Iraq',
    shortNameAr: 'العراق',
    dialCode: '+964',
    flag: '🇮🇶',
    placeholder: '07XX XXX XXXX',
    sampleDigits: '7XXXXXXXXX',
    minDigits: 10,
    maxDigits: 10
  },
  {
    code: 'YE',
    nameAr: 'الجمهورية اليمنية',
    nameEn: 'Yemen',
    shortNameAr: 'اليمن',
    dialCode: '+967',
    flag: '🇾🇪',
    placeholder: '7XX XXX XXX',
    sampleDigits: '7XXXXXXXX',
    minDigits: 9,
    maxDigits: 9
  },
  {
    code: 'LB',
    nameAr: 'الجمهورية اللبنانية',
    nameEn: 'Lebanon',
    shortNameAr: 'لبنان',
    dialCode: '+961',
    flag: '🇱🇧',
    placeholder: 'XX XXX XXX',
    sampleDigits: 'XXXXXXXX',
    minDigits: 8,
    maxDigits: 8
  },
  {
    code: 'SY',
    nameAr: 'الجمهورية العربية السورية',
    nameEn: 'Syria',
    shortNameAr: 'سوريا',
    dialCode: '+963',
    flag: '🇸🇾',
    placeholder: '09XX XXX XXX',
    sampleDigits: '9XXXXXXXX',
    minDigits: 9,
    maxDigits: 9
  },
  {
    code: 'SD',
    nameAr: 'جمهورية السودان',
    nameEn: 'Sudan',
    shortNameAr: 'السودان',
    dialCode: '+249',
    flag: '🇸🇩',
    placeholder: '09X XXX XXXX',
    sampleDigits: '9XXXXXXXX',
    minDigits: 9,
    maxDigits: 9
  },
  {
    code: 'TN',
    nameAr: 'الجمهورية التونسية',
    nameEn: 'Tunisia',
    shortNameAr: 'تونس',
    dialCode: '+216',
    flag: '🇹🇳',
    placeholder: 'XX XXX XXX',
    sampleDigits: 'XXXXXXXX',
    minDigits: 8,
    maxDigits: 8
  },
  {
    code: 'DZ',
    nameAr: 'الجمهورية الجزائرية',
    nameEn: 'Algeria',
    shortNameAr: 'الجزائر',
    dialCode: '+213',
    flag: '🇩🇿',
    placeholder: '05XX XX XX XX',
    sampleDigits: '5XXXXXXXX',
    minDigits: 9,
    maxDigits: 9
  },
  {
    code: 'MA',
    nameAr: 'المملكة المغربية',
    nameEn: 'Morocco',
    shortNameAr: 'المغرب',
    dialCode: '+212',
    flag: '🇲🇦',
    placeholder: '06XX XXX XXX',
    sampleDigits: '6XXXXXXXX',
    minDigits: 9,
    maxDigits: 9
  },
  {
    code: 'LY',
    nameAr: 'دولة ليبيا',
    nameEn: 'Libya',
    shortNameAr: 'ليبيا',
    dialCode: '+218',
    flag: '🇱🇾',
    placeholder: '09X XXX XXXX',
    sampleDigits: '9XXXXXXXX',
    minDigits: 9,
    maxDigits: 9
  },
  {
    code: 'PS',
    nameAr: 'دولة فلسطين',
    nameEn: 'Palestine',
    shortNameAr: 'فلسطين',
    dialCode: '+970',
    flag: '🇵🇸',
    placeholder: '05X XXX XXXX',
    sampleDigits: '5XXXXXXXX',
    minDigits: 9,
    maxDigits: 9
  },
  {
    code: 'TR',
    nameAr: 'الجمهورية التركية',
    nameEn: 'Turkey',
    shortNameAr: 'تركيا',
    dialCode: '+90',
    flag: '🇹🇷',
    placeholder: '05XX XXX XXXX',
    sampleDigits: '5XXXXXXXXX',
    minDigits: 10,
    maxDigits: 10
  },
  {
    code: 'GB',
    nameAr: 'المملكة المتحدة',
    nameEn: 'United Kingdom',
    shortNameAr: 'بريطانيا',
    dialCode: '+44',
    flag: '🇬🇧',
    placeholder: '07XXX XXXXXX',
    sampleDigits: '7XXXXXXXXX',
    minDigits: 10,
    maxDigits: 10
  },
  {
    code: 'US',
    nameAr: 'الولايات المتحدة الأمريكية',
    nameEn: 'United States',
    shortNameAr: 'أمريكا',
    dialCode: '+1',
    flag: '🇺🇸',
    placeholder: 'XXX XXX XXXX',
    sampleDigits: 'XXXXXXXXXX',
    minDigits: 10,
    maxDigits: 10
  }
];
