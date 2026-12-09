// SPDX-License-Identifier: AGPL-3.0-or-later
// The passport photo sizes this tool knows. Every number comes from a government's own page or
// document, whose address and the date it was read are written next to it, and shown to visitors
// on the tool's page (content.md). A country is left out when no official source could be read.
//
// Not included, and why (checked 7 December 2026):
// - A single format for every Schengen country: no official EU page stating it could be read.
//   Germany and France are listed separately, each from its own government.

import { msg } from '@usethiskit/tool-sdk/i18n';

export interface Country {
  id: string;
  name: string;
  /** The name inside a sentence, where it differs: "the United Kingdom". */
  called?: string;
  /** The size and head size in the country's own words, where it does not use millimetres. */
  sizeWords?: string;
  headWords?: string;
  /** The printed photo, in millimetres. Null when the country only asks for a file. */
  print: { widthMm: number; heightMm: number } | null;
  /** The photo file, in dots, when the country states it instead of a printed size. */
  file?: { width: number; height: number };
  /**
   * How tall the head may be, from the chin to the top of the head. In millimetres, or as a share
   * of the photo's height. Null when the source gives no size.
   */
  head: { min: number; max: number; unit: 'mm' | 'share'; what: string } | null;
  /** The gap above the head, in millimetres, when the source states it. */
  topMm?: number;
  /** The background the country asks for, in plain words. */
  background: string;
  source: { url: string; site: string; checked: string };
  /** Where the printed size comes from, when that is a different document from `source`. */
  printSource?: { url: string; site: string; checked: string };
  /** Something the source says about when a printed photo is needed, or how it must be printed. */
  printWords?: string;
}

export const COUNTRIES: Country[] = [
  {
    id: 'france',
    name: msg('France'),
    // service-public.gouv.fr/particuliers/vosdroits/F10619, read 7 December 2026 (page "Vérifié le 08 octobre 2026"):
    // "Largeur : 3,5 cm", "Hauteur : 4,5 cm"; "Taille du visage : entre 3,2 et 3,6 cm (soit 70 à 80% de la photo),
    // du bas du menton au sommet du crâne (hors cheveux)"; "Le fond doit être uni, de couleur claire
    // (bleu clair ou gris clair par exemple)" and "Le fond blanc est interdit."
    print: { widthMm: 35, heightMm: 45 },
    head: { min: 32, max: 36, unit: 'mm', what: msg('from the chin to the top of the head, not counting hair') },
    background: msg('plain and light, for example light blue or light grey. White is not allowed'),
    source: { url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F10619', site: 'service-public.gouv.fr', checked: '2026-12-07' },
  },
  {
    id: 'germany',
    name: msg('Germany'),
    // German Embassy Prague (Auswärtiges Amt), "Anforderungen an Passfotos für deutsche Reisepässe und Visa", read 7 December 2026:
    // "Das Passfoto muss 35 mm breit und 45 mm hoch sein"; the face "von der Kinnspitze bis zum Haaransatz"; "Gesichtshöhe muss 70 bis 80 % des Fotos einnehmen.
    // Dies entspricht einer Höhe von 32 – 36 mm"; "Hintergrund einfarbig hell ohne Muster (idealerweise neutral grau)".
    print: { widthMm: 35, heightMm: 45 },
    head: { min: 32, max: 36, unit: 'mm', what: msg('the face, from the tip of the chin to the hairline') },
    background: msg('plain and light with no pattern, ideally neutral grey'),
    source: { url: 'https://prag.diplo.de/resource/blob/1315478/704d3ac103ac48e10599ce1a13b2b5e5/anforderungen-passfotos-dld-data.pdf', site: 'prag.diplo.de (German Embassy Prague)', checked: '2026-12-07' },
  },
  {
    id: 'india',
    name: msg('India'),
    // High Commission of India, Gaborone, notice on Global Passport Seva 2.0 (Ministry of External Affairs), read 7 December 2026:
    // from 1 December 2025 applicants upload an ICAO-compliant photo; "the face takes up 80-85% of the photograph";
    // "dimensions should be 630*810 Pixels"; "Background of the photograph should be White."
    // The same text is in the guidelines of the Indian embassies in Manila and Yerevan.
    // The printed size is from the Passport Seva instruction booklet (V3.0) on passportindia.gov.in, page 2, read
    // 7 December 2026: "Paste your recent passport size photograph (4.5 cm length x 3.5 cm width) in colour";
    // "Background of the photograph should be plain white"; "Photograph is NOT REQUIRED for applications submitted at
    // Passport Seva Kendra (PSK), Post Office Passport Seva Kendra (POPSK)"; "Photograph should be printed on good
    // quality photo paper"; "Photograph in computer print will not be accepted".
    // Indian embassies abroad ask for other sizes (2 by 2 inches, 35 by 35 mm); this tool follows India's own booklet.
    print: { widthMm: 35, heightMm: 45 },
    file: { width: 630, height: 810 },
    head: { min: 0.8, max: 0.85, unit: 'share', what: msg('the face takes up 80 to 85% of the photo') },
    background: msg('white'),
    source: { url: 'https://www.hcigaborone.gov.in/docs/1764218847Notice%20_%20New%20ICAO-Guidelines.pdf', site: 'hcigaborone.gov.in (High Commission of India)', checked: '2026-12-07' },
    printSource: { url: 'https://www.passportindia.gov.in/AppOnlineProject/pdf/ApplicationformInstructionBooklet-V3.0.pdf', site: 'passportindia.gov.in (Passport Seva instruction booklet)', checked: '2026-12-07' },
    printWords: msg('A printed photo is not needed at a Passport Seva Kendra. Where one is, print it on photo paper: a computer print is not accepted.'),
  },
  {
    id: 'japan',
    name: msg('Japan'),
    // mofa.go.jp/mofaj/toko/passport/ic_photo.html (updated 3 March 2025), read 7 December 2026. Its drawing gives
    // 45 by 35 mm, head 34±2 mm and the gap above the head 4±2 mm. Saitama Prefecture's passport centre gives the
    // same in words: "顔の寸法は頭頂から顎まで32ミリメートルから36ミリメートル", "上部の余白は2ミリメートルから6ミリメートル",
    // and "背景（影を含む）がないもの" (no background, shadows included). No colour is named.
    print: { widthMm: 35, heightMm: 45 },
    head: { min: 32, max: 36, unit: 'mm', what: msg('from the chin to the top of the head') },
    topMm: 4,
    background: msg('plain, with nothing behind you and no shadows. No colour is named'),
    source: { url: 'https://www.mofa.go.jp/mofaj/toko/passport/ic_photo.html', site: 'mofa.go.jp (Ministry of Foreign Affairs of Japan)', checked: '2026-12-07' },
  },
  {
    id: 'russia',
    name: msg('Russia'),
    // gosuslugi.ru/help/faq/foreign_passport/100304, read 7 December 2026: paper photos "3,5×4,5 см" for the old-style
    // passport; "Фон белый, без посторонних предметов и теней". No head size is given.
    print: { widthMm: 35, heightMm: 45 },
    head: null,
    background: msg('white, with no objects or shadows'),
    source: { url: 'https://www.gosuslugi.ru/help/faq/foreign_passport/100304', site: 'gosuslugi.ru', checked: '2026-12-07' },
  },
  {
    id: 'uk',
    name: msg('United Kingdom'),
    called: msg('the United Kingdom'),
    // gov.uk/photos-for-passports/photo-requirements, read 7 December 2026: printed photos must "measure 45 millimetres (mm)
    // high by 35mm wide"; the head "must be between 29mm and 34mm high", from the crown of the head to the chin;
    // "a plain cream or light grey background".
    print: { widthMm: 35, heightMm: 45 },
    head: { min: 29, max: 34, unit: 'mm', what: msg('from the chin to the crown of the head') },
    background: msg('plain cream or light grey'),
    source: { url: 'https://www.gov.uk/photos-for-passports/photo-requirements', site: 'gov.uk', checked: '2026-12-07' },
  },
  {
    id: 'usa',
    name: msg('United States'),
    called: msg('the United States'),
    sizeWords: msg('2 × 2 inches'),
    headWords: msg('1 to 1 3/8 inches'),
    // travel.state.gov/content/travel/en/passports/how-apply/photos.html, 7 December 2026: "2 x 2 inches (51 x 51 mm)";
    // head "between 1 -1 3/8 inches (25 - 35 mm) from the bottom of the chin to the top of the head";
    // "a plain white or off-white background". The site shows a robot check to automatic readers, so these words
    // were read in the search engine's copy of the page, not on the page itself.
    print: { widthMm: 50.8, heightMm: 50.8 },
    head: { min: 25.4, max: 34.925, unit: 'mm', what: msg('from the bottom of the chin to the top of the head') },
    background: msg('plain white or off-white'),
    source: { url: 'https://travel.state.gov/content/travel/en/passports/how-apply/photos.html', site: 'travel.state.gov', checked: '2026-12-07' },
  },
];
