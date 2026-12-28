// Whether the visitor's clock is set to Russia. Only this yes or no is ever told to the counter, never the zone.
/** The same list is in the site's src/i18n/mirror.ts; its test finds this one in the built engine and compares. */
const ZONES = /^(Europe\/(Moscow|Kaliningrad|Samara|Volgograd|Saratov|Ulyanovsk|Astrakhan|Kirov)|Asia\/(Yekaterinburg|Omsk|Novosibirsk|Barnaul|Tomsk|Novokuznetsk|Krasnoyarsk|Irkutsk|Chita|Yakutsk|Khandyga|Vladivostok|Ust-Nera|Magadan|Sakhalin|Srednekolymsk|Kamchatka|Anadyr))$/;
/** By the clock's zone and not by the address: whoever is in Russia behind a VPN has a foreign address and his own clock. */
export const russianClock = (zone = Intl.DateTimeFormat().resolvedOptions().timeZone): boolean => ZONES.test(zone);
