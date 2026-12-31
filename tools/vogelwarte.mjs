// Finds each bird's page on vogelwarte.ch: b.vw = [last part of the German address, same for English].
const SITEMAPS = ['voegel-der-schweiz-sitemap.xml', 'voegel-der-schweiz-sitemap2.xml'];
const OTHER_NAME = { Felsentaube: 'strassentaube', Schneefink: 'schneesperling', Fasan: 'jagdfasan', 'Fluss-Seeschwalbe': 'flussseeschwalbe', 'Westlicher Kuhreiher': 'kuhreiher' };
const slug = name => name.toLowerCase().replace(/[äöüß ]/g, c => ({ ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss', ' ': '-' })[c]);

export async function fetchSitemaps() {
  let xml = '';
  for (const file of SITEMAPS) {
    if (xml) await new Promise(r => setTimeout(r, 10_000)); // the pause their robots.txt asks for
    const res = await fetch(`https://www.vogelwarte.ch/${file}`, { headers: { 'User-Agent': 'bird-newtab-data-builder/1.0' } });
    if (!res.ok) throw new Error(`${file}: ${res.status}`);
    xml += await res.text();
  }
  return xml;
}

export function addVogelwarte(birds, xml) {
  const pages = new Map();
  for (const entry of xml.split('<url>')) {
    const de = entry.match(/hreflang="de" href="[^"]*\/voegel-der-schweiz\/([^"/]+)\/"/)?.[1];
    const en = entry.match(/hreflang="en" href="[^"]*\/birds-of-switzerland\/([^"/]+)\/"/)?.[1];
    if (de && en) pages.set(de, en);
  }
  for (const b of birds) {
    const de = OTHER_NAME[b.de] ?? slug(b.de);
    if (pages.has(de)) b.vw = [de, pages.get(de)];
  }
}
