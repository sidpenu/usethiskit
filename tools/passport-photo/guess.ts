// SPDX-License-Identifier: AGPL-3.0-or-later
// Which country to choose at the start. It is guessed on the device from two things the browser already
// knows: its time zone, then its language. No location is asked for and nothing is looked up online.
// When neither matches a country this tool has, it is the United States. The person can always change it.

/** Time zones of the countries this tool has. A time zone not listed here says nothing. */
const ZONES: Record<string, string> = {
  'Asia/Kolkata': 'india',
  'Asia/Calcutta': 'india',
  'Europe/London': 'uk',
  'Europe/Belfast': 'uk',
  'Europe/Berlin': 'germany',
  'Europe/Busingen': 'germany',
  'Europe/Paris': 'france',
  'Asia/Tokyo': 'japan',
  'Japan': 'japan',
};

/** Russia's zones, from Kaliningrad to Kamchatka. */
const RUSSIA = [
  'Europe/Kaliningrad', 'Europe/Moscow', 'Europe/Kirov', 'Europe/Volgograd', 'Europe/Astrakhan', 'Europe/Saratov',
  'Europe/Ulyanovsk', 'Europe/Samara', 'Asia/Yekaterinburg', 'Asia/Omsk', 'Asia/Novosibirsk', 'Asia/Barnaul',
  'Asia/Tomsk', 'Asia/Novokuznetsk', 'Asia/Krasnoyarsk', 'Asia/Irkutsk', 'Asia/Chita', 'Asia/Yakutsk', 'Asia/Khandyga',
  'Asia/Vladivostok', 'Asia/Ust-Nera', 'Asia/Magadan', 'Asia/Sakhalin', 'Asia/Srednekolymsk', 'Asia/Kamchatka', 'Asia/Anadyr',
  'W-SU',
];

/** The United States' zones, as browsers name them. */
const USA = /^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Adak|Juneau|Sitka|Metlakatla|Yakutat|Nome|Detroit|Boise|Menominee|Indiana\/.+|Kentucky\/.+|North_Dakota\/.+|Louisville|Indianapolis|Fort_Wayne|Shiprock)|Pacific\/Honolulu|US\/.+|EST5EDT|CST6CDT|MST7MDT|PST8PDT)$/;

/** Country codes in a language tag (the "GB" in "en-GB"), for the countries this tool has. */
const REGIONS: Record<string, string> = { IN: 'india', GB: 'uk', UK: 'uk', DE: 'germany', FR: 'france', JP: 'japan', RU: 'russia', US: 'usa' };

export const FALLBACK = 'usa';

/** The id of the country to choose at the start, and what it was guessed from. */
export function guessCountry(timeZone: string | undefined, languages: readonly string[]): { id: string; from: 'time zone' | 'language' | 'nothing' } {
  if (timeZone) {
    const zone = ZONES[timeZone] ?? (RUSSIA.includes(timeZone) ? 'russia' : USA.test(timeZone) ? 'usa' : undefined);
    if (zone) return { id: zone, from: 'time zone' };
  }
  for (const tag of languages) {
    const region = tag.split(/[-_]/).slice(1).find((part) => /^[A-Za-z]{2}$/.test(part));
    const id = region && REGIONS[region.toUpperCase()];
    if (id) return { id, from: 'language' };
  }
  return { id: FALLBACK, from: 'nothing' };
}

/** The guess for this browser. */
export function guessHere(): ReturnType<typeof guessCountry> {
  let zone: string | undefined;
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    zone = undefined;
  }
  const languages = typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language];
  return guessCountry(zone, languages.filter(Boolean));
}
