export interface CountryCodeOption {
  code: string;
  dialCode: string;
  label: string;
  flag: string;
}

export const COUNTRY_CODES: CountryCodeOption[] = [
  { code: "IN", dialCode: "+91", label: "India", flag: "IN" },
  { code: "US", dialCode: "+1", label: "United States / Canada", flag: "US" },
  { code: "GB", dialCode: "+44", label: "United Kingdom", flag: "GB" },
  { code: "AE", dialCode: "+971", label: "United Arab Emirates", flag: "AE" },
  { code: "SG", dialCode: "+65", label: "Singapore", flag: "SG" },
  { code: "AU", dialCode: "+61", label: "Australia", flag: "AU" },
  { code: "DE", dialCode: "+49", label: "Germany", flag: "DE" },
  { code: "FR", dialCode: "+33", label: "France", flag: "FR" },
  { code: "MY", dialCode: "+60", label: "Malaysia", flag: "MY" },
  { code: "SA", dialCode: "+966", label: "Saudi Arabia", flag: "SA" },
  { code: "QA", dialCode: "+974", label: "Qatar", flag: "QA" },
  { code: "JP", dialCode: "+81", label: "Japan", flag: "JP" },
  { code: "NZ", dialCode: "+64", label: "New Zealand", flag: "NZ" },
  { code: "LK", dialCode: "+94", label: "Sri Lanka", flag: "LK" },
  { code: "NP", dialCode: "+977", label: "Nepal", flag: "NP" },
  { code: "BD", dialCode: "+880", label: "Bangladesh", flag: "BD" },
];

export function formatPhoneDisplay(
  countryCode?: string | null,
  phoneNumber?: string | null
): string | null {
  const digits = (phoneNumber ?? "").replace(/\D/g, "");
  if (!digits) return null;
  const code = (countryCode ?? "+91").trim() || "+91";
  return `${code} ${digits}`;
}
