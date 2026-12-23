export type TimeZoneOption = { value: string; label: string; search: string };

let cache: { key: string; options: TimeZoneOption[] } | null = null;

/** Names a runtime still lists under the old spelling, by the one people know today. The old one is found too. */
const TODAYS_NAMES: Record<string, string> = {
  "Africa/Asmera": "Africa/Asmara",
  "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
  "America/Coral_Harbour": "America/Atikokan",
  "America/Godthab": "America/Nuuk",
  "America/Indianapolis": "America/Indiana/Indianapolis",
  "America/Louisville": "America/Kentucky/Louisville",
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "Europe/Kiev": "Europe/Kyiv",
  "Pacific/Enderbury": "Pacific/Kanton",
  "Pacific/Ponape": "Pacific/Pohnpei",
  "Pacific/Truk": "Pacific/Chuuk",
};

/** Places people type that have no zone of their own. */
const PLACES: Record<string, string> = {
  "America/New_York": "Boston Washington Philadelphia Miami Orlando Atlanta Charlotte Cleveland Ohio Florida",
  "America/Chicago": "Dallas Houston Austin San Antonio Minneapolis Milwaukee St Louis Memphis Nashville New Orleans Omaha Sioux Falls South Dakota Texas",
  "America/Denver": "Salt Lake City Utah Colorado Albuquerque Santa Fe Billings Cheyenne Rapid City",
  "America/Phoenix": "Arizona Tucson",
  "America/Los_Angeles": "San Francisco San Diego Seattle Portland Las Vegas Sacramento California Oregon Washington State",
  "America/Anchorage": "Alaska",
  "Pacific/Honolulu": "Hawaii",
  "America/Toronto": "Ottawa Montreal Quebec",
  "America/Mexico_City": "Guadalajara",
  "America/Sao_Paulo": "Rio de Janeiro Brasilia Brazil",
  "Europe/London": "United Kingdom England Scotland Wales Manchester Edinburgh",
  "Europe/Berlin": "Germany Munich Hamburg Frankfurt Cologne",
  "Europe/Madrid": "Spain Barcelona Valencia Seville",
  "Europe/Rome": "Italy Milan Naples",
  "Europe/Paris": "France Lyon Marseille",
  "Europe/Kiev": "Ukraine Lviv Odesa",
  "Asia/Calcutta": "India Mumbai Delhi Bangalore Bengaluru Chennai Hyderabad",
  "Asia/Katmandu": "Nepal Pokhara",
  "Asia/Karachi": "Pakistan Lahore Islamabad",
  "Asia/Shanghai": "China Beijing Shenzhen Guangzhou",
  "Asia/Tokyo": "Japan Osaka Kyoto",
  "Asia/Seoul": "Korea Busan",
  "Asia/Dubai": "Abu Dhabi Emirates",
  "Asia/Riyadh": "Saudi Arabia Jeddah Mecca",
  "Asia/Saigon": "Vietnam Hanoi",
  "Australia/Sydney": "Canberra",
};

const newNames = new Set(Object.values(TODAYS_NAMES));
const spaced = (zone: string) => zone.replace(/_/g, " ");

function zoneNames(zone: string, at: Date) {
  const named = (timeZoneName: "shortOffset" | "longGeneric") => {
    try {
      return new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName }).formatToParts(at).find((part) => part.type === "timeZoneName")?.value ?? "";
    } catch {
      return "";
    }
  };
  return { offset: named("shortOffset"), long: named("longGeneric") };
}

function optionFor(zone: string, at: Date): TimeZoneOption {
  const { offset, long } = zoneNames(zone, at);
  const shown = TODAYS_NAMES[zone] ?? zone;
  return {
    value: zone,
    label: offset && offset !== zone ? `${spaced(shown)} · ${offset}` : spaced(shown),
    search: [shown === zone ? "" : spaced(zone), long.startsWith("GMT") ? "" : long, PLACES[zone] ?? ""].filter(Boolean).join(" "),
  };
}

/**
 * Every IANA zone this runtime knows, labelled with its current UTC offset, and
 * UTC itself. Each can also be found by its long name ("Mountain Time") and by
 * a few large places that share it.
 *
 * The settings form used to offer eight hardcoded North American zones, even
 * though `profileSettingsSchema` already accepts any valid IANA name. Every
 * hour, cap, and earnings figure in the app is computed in the viewer's zone,
 * so someone outside that list could not use the app correctly at all.
 *
 * Naming all 418 zones costs roughly 100ms, so it is memoised per UTC hour --
 * an offset only moves at a DST transition, and it is decorative besides.
 */
export function timeZoneOptions(selected?: string, now = new Date()): TimeZoneOption[] {
  const key = now.toISOString().slice(0, 13);
  if (cache?.key !== key) {
    const zones = Intl.supportedValuesOf("timeZone").filter((zone) => zone !== "UTC");
    cache = { key, options: ["UTC", ...zones].map((zone) => optionFor(zone, now)).sort((a, b) => Number(b.value === "UTC") - Number(a.value === "UTC") || a.label.localeCompare(b.label, "en")) };
  }
  if (!selected || cache.options.some((option) => option.value === selected)) return cache.options;
  // The same zone saved under its new name, while this runtime lists the old
  // one: that row stands for it.
  if (newNames.has(selected)) {
    const known = cache.options.findIndex((option) => TODAYS_NAMES[option.value] === selected);
    if (known !== -1) return cache.options.with(known, { ...cache.options[known], value: selected });
  }
  // A zone saved before this runtime's tz database was updated. Keep it
  // selectable rather than silently reassigning the user to a neighbour.
  return [optionFor(selected, now), ...cache.options];
}
