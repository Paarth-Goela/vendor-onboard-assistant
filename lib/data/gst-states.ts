import { normName } from "@/lib/checks/formats";

/** GST state codes: the first two digits of every GSTIN. */
export const GST_STATES: Record<string, string> = {
  "01": "Jammu and Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  "10": "Bihar",
  "11": "Sikkim",
  "12": "Arunachal Pradesh",
  "13": "Nagaland",
  "14": "Manipur",
  "15": "Mizoram",
  "16": "Tripura",
  "17": "Meghalaya",
  "18": "Assam",
  "19": "West Bengal",
  "20": "Jharkhand",
  "21": "Odisha",
  "22": "Chhattisgarh",
  "23": "Madhya Pradesh",
  "24": "Gujarat",
  "25": "Daman and Diu",
  "26": "Dadra and Nagar Haveli and Daman and Diu",
  "27": "Maharashtra",
  "29": "Karnataka",
  "30": "Goa",
  "31": "Lakshadweep",
  "32": "Kerala",
  "33": "Tamil Nadu",
  "34": "Puducherry",
  "35": "Andaman and Nicobar Islands",
  "36": "Telangana",
  "37": "Andhra Pradesh", // 28 was Andhra Pradesh before the 2014 split. GST began in 2017 and uses 37.
  "38": "Ladakh",
  "97": "Other Territory",
};

/** Other ways a certificate may write a state's name. */
const OTHER_NAMES: Record<string, string> = {
  orissa: "odisha",
  pondicherry: "puducherry",
  "new delhi": "delhi",
  "nct of delhi": "delhi",
  "national capital territory of delhi": "delhi",
  uttaranchal: "uttarakhand",
  "andaman and nicobar": "andaman and nicobar islands",
};

/** Daman and Diu merged with Dadra and Nagar Haveli in 2020, so both codes can appear. */
const EXTRA_CODES: Record<string, string[]> = {
  "daman and diu": ["26"],
  "dadra and nagar haveli": ["26"],
};

/** The codes that belong to a state's name, or null if we do not know the name. */
export function codesForState(name: string, states: Record<string, string> = GST_STATES): string[] | null {
  const n0 = normName(name);
  const n = OTHER_NAMES[n0] ?? n0;
  const codes = Object.entries(states)
    .filter(([, state]) => normName(state) === n)
    .map(([code]) => code);
  const all = [...codes, ...(EXTRA_CODES[n] ?? [])];
  return all.length ? all : null;
}
