/*!
 * @sharkgamingligaen/parseuri-compat — MIT.
 * Native URL replacement for the parseuri interface used by Socket.IO 2.x.
 * Interface attribution: parseuri, Gal Koren; original parser Steven Levithan.
 * This implementation does not include the upstream regular-expression parser.
 */
'use strict';

module.exports = function parseuri(source) {
  if (typeof source !== 'string') throw new TypeError('URI must be a string');
  if (source.length > 8000) throw new RangeError('URI too long');
  const schemeEnd = source.indexOf('://');
  const explicitScheme = schemeEnd >= 0;
  const input = explicitScheme ? source : source.startsWith('//') ? 'http:' + source : 'http://' + source;
  const url = new URL(input);
  if (!['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol)) throw new TypeError('Unsupported URI protocol');
  const authorityStart = explicitScheme ? schemeEnd + 3 : source.startsWith('//') ? 2 : 0;
  let relativeStart = source.length;
  for (const delimiter of ['/', '?', '#']) {
    const index = source.indexOf(delimiter, authorityStart);
    if (index >= 0) relativeStart = Math.min(relativeStart, index);
  }
  const path = source[relativeStart] === '/' ? url.pathname : '';
  const query = url.search.slice(1), anchor = url.hash.slice(1);
  const ipv6uri = url.hostname.startsWith('[');
  const host = ipv6uri ? url.hostname.slice(1, -1) : url.hostname;
  const userInfo = url.username + (url.password ? ':' + url.password : '');
  const tail = path.slice(path.lastIndexOf('/') + 1), dot = tail.lastIndexOf('.');
  const file = dot >= 0 && dot < tail.length - 1 ? tail : '';
  const queryKey = {};
  for (const pair of query.split('&')) {
    const equals = pair.indexOf('='), key = equals < 0 ? pair : pair.slice(0, equals);
    if (key) Object.defineProperty(queryKey, key, {value: equals < 0 ? '' : pair.slice(equals + 1), enumerable: true, configurable: true, writable: true});
  }
  const result = {
    source, protocol: explicitScheme ? url.protocol.slice(0, -1) : '',
    authority: (userInfo ? userInfo + '@' : '') + host + (url.port ? ':' + url.port : ''),
    userInfo, user: url.username, password: url.password, host, port: url.port,
    relative: path + url.search + url.hash, path, directory: file ? path.slice(0, -file.length) : path,
    file, query, anchor, pathNames: path.split('/').filter(Boolean), queryKey
  };
  if (ipv6uri) result.ipv6uri = true;
  return result;
};
