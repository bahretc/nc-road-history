// Why a secondary road joined the state system when it did: the law and the rules of the day, as the statutes and the papers give them.
import { TAKEOVER } from './core.js';
const LAW = n => ({ t: `G.S. ${n}`, href: `https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_136/GS_${n}.html` }), PAPER = t => ({ t, href: 'https://newspapers.digitalnc.org/' });
const STREET = /\b(Ct|Cir|Ln|Dr|Pl|Way|Ter|Trl|Cv|Loop|Pt|Run|Ave|St|Blvd)\.?$/i; // the names of subdivision streets; farm roads are nearly all Roads
export function why(y, { street = '', miles = 0 } = {}) {
  const plat = STREET.test(street) && miles < 1.5, old = street.match(/^Old (US|NC|Highway|Hwy) ?(?:Hwy |Highway )?(\d+[a-z]?)\b/i);
  if (/\b(Service|Frontage) (Rd|Road)\b/i.test(street)) return { t: 'Service roads come with a freeway. They reach the land it cuts off.' };
  if (old && y !== TAKEOVER) return { t: `Going by its name, this was ${/^(us|nc)$/i.test(old[1]) ? `${old[1].toUpperCase()} ${old[2].toUpperCase()}` : `Highway ${old[2].toUpperCase()}`} until the highway moved. The state keeps the old road as a secondary one.` };
  if (y < TAKEOVER) return null;
  if (y === TAKEOVER) return { t: 'In the Depression the counties could no longer pay for their roads, so the state took all of them at once.', src: LAW('136-51') };
  if (y < 1942) return { t: 'After 1931 the counties built no roads. People who wanted theirs taken on asked the county commissioners, who asked the state.', src: LAW('136-62') };
  if (y < 1946) return { t: 'In April 1942 the highway chairman said no more roads would be added until the war was over. NCDOT’s file still has some for 1944 and 1945.', src: PAPER('Franklin Times, April 17, 1942') };
  if (y < 1950) return { t: 'After the war roads came in again, on petition. By 1949 each county had a yearly limit, 7½ miles in Duplin, and a road needed at least four families to the mile.', src: PAPER('Wallace Enterprise, September 12, 1949') };
  if (y < 1958) return { t: 'In July 1950 the state doubled what it takes on, from 750 to 1,500 miles of road a year. The people on a road still had to petition for it.', src: PAPER('Journal-Patriot, June 15, 1950') };
  if (y < 1976) return plat ? { t: 'Subdivisions were going up. From 1957 a street in one had to be paved to the state’s standards before the state would take it.', src: PAPER('Taylorsville Times, October 24, 1957') }
    : { t: 'By the 1960s a road needed four homes, or five to the mile if it was a long one, and the owners had to give a 60-foot right of way.', src: PAPER('Yancey Record, July 28, 1966') };
  return plat ? { t: 'Since October 1975 developers have to build public streets to the state’s standards. The state takes one over when the people on it petition.', src: LAW('136-102.6') }
    : { t: 'The people on a road petition for it, the county commissioners pass it on, and the state road board votes.', src: LAW('136-62') };
}
