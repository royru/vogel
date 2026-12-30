// "https://www.Instagram.com/explore" → "instagram.com"; one entry per line, spaces and commas separate too.
export const parseSites = text => text.toLowerCase().split(/[\s,;]+/)
  .map(s => s.replace(/^[a-z]+:\/\//, '').replace(/[/?#:].*$/, '').replace(/^www\./, '').replace(/^\.+|\.+$/g, ''))
  .filter(Boolean);

// Subdomains are included. A bare "instagram" matches the name before the ending, as in instagram.com.
export function isBlocked(url, sites) {
  const { protocol, hostname: host } = new URL(url);
  if (!protocol.startsWith('http')) return false;
  return sites.some(s => host === s || host.endsWith(`.${s}`) || host.split('.').at(-2) === s);
}
