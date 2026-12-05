/**
 * Diccionario oficial de códigos de sitios (tag `sitio` en Zabbix) -> Nombre descriptivo.
 * Si la API devuelve un código que no esté presente aquí, se utiliza el propio código como fallback.
 */
export const SITE_DICTIONARY: Readonly<Record<string, string>> = {
  CAP: 'Casa Central',
  MER: 'Merlo',
  REC: 'Recreo',
  AXM: 'Avex Molino',
  CDS: 'Capilla del Señor',
  MOU: 'Uruguay Molino',
  PIE: 'Piensos',
  CR2: 'Cresta Roja',
  AXF: 'Avex Faena',
  ACS: 'Sarmiento',
  COL: 'Colon',
  AXI: 'Avex Incubación',
  BRA: 'Brandsen',
  IER: 'Incubación ER',
  IOU: 'Incubación Uruguay',
  SUP: 'Super',
  ZAR: 'Zárate',
  LCH: 'La China',
  ROU: 'Uruguay Faena',
  PLR: 'Pilar',
  CER: 'Super Faena',
  PPD: 'Zarate PPD',
  POR: 'Super Porco',
};

export const OFFICIAL_SITE_CODES: readonly string[] = Object.keys(SITE_DICTIONARY);

export function normalizeSiteCode(code: string): string {
  return code.trim().toUpperCase();
}

export function isKnownOfficialSite(code: string): boolean {
  const normalized = normalizeSiteCode(code);
  return Object.prototype.hasOwnProperty.call(SITE_DICTIONARY, normalized);
}

/**
 * Devuelve el nombre descriptivo oficial para un código de 3 letras,
 * o el mismo código normalizado como fallback si no existe en el diccionario.
 */
export function getSiteOfficialName(code: string): string {
  const normalized = normalizeSiteCode(code);
  return SITE_DICTIONARY[normalized] ?? normalized;
}
