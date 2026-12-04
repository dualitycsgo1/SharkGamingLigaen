# Socket.IO 2 URI compatibility parser

Private package `@sharkgamingligaen/parseuri-compat`; this is not an upstream parseuri release. The HUD overrides both Socket.IO 2.4.0 and Engine.IO 3.x's `parseuri` dependency with this callable CommonJS module, preserving the Socket.IO 2 wire protocol required by the installed LHM.

The root `parseuri` dependency is a local file alias to this package, and `overrides.parseuri` references its spec with `$parseuri`. Keep both entries: the direct reference anchors the relative vendor path at the package root and makes clean `npm ci` installations reproducible.

The implementation uses the platform's WHATWG `URL`, not the original backtracking regular expression. It accepts absolute HTTP, HTTPS, WS and WSS URLs, protocol-relative authorities, and bare authorities used by Engine.IO's `host` option. Socket.IO's own `lib/url.js` resolves relative namespaces before calling this parser. Inputs longer than 8,000 characters, unsupported protocols and invalid URLs are rejected.

The supported legacy fields are `source`, `protocol`, `authority`, `userInfo`, `user`, `password`, `host`, `port`, `relative`, `path`, `directory`, `file`, `query`, `anchor`, `pathNames`, `queryKey`, and IPv6's `ipv6uri`. Query keys and values remain encoded, as in the original interface. Default ports, hostname casing, percent encoding and dot segments follow WHATWG normalization. This is intentionally a compatibility adapter for this browser HUD, not a general replacement for every permissive parseuri input. Node 22 and the HUD's Chromium target provide `URL` natively.

Security reference: [CVE-2024-36751 / GHSA-6fx8-h7jm-663j](https://github.com/advisories/GHSA-6fx8-h7jm-663j). The advisory's affected range does not imply a published `parseuri@2.0.0`; that version does not exist. The published 3.x API is ESM and is not substituted blindly for the legacy CommonJS function.

Interface attribution: [parseuri by Gal Koren](https://github.com/galkn/parseuri), based on the original parser by Steven Levithan, MIT. The original MIT notice is retained in `LICENSE`; the compatibility implementation does not copy the vulnerable regular-expression parser. Socket.IO: [client version compatibility](https://socket.io/docs/v4/client-installation/#version-compatibility).

Validation: parser regression tests in `test/parseuri-compat.test.js`, browser bundling, and read-only Socket.IO 2 connections to the local LHM over WebSocket and polling. No HUD registration or control action is part of the handshake check.
