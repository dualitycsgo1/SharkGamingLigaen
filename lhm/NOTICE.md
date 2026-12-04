# Shark Gaming Ligaen LoL HUD

Custom implementation for the public Lexogrine HUD Manager interfaces.
Protocol reference: https://github.com/lexogrine/league_of_legends_react_hud
No Lexogrine Premium, Sapphire or Ultra graphics/code are included.

Bundled Socket.IO client 2.4.0 and its dependencies retain their license comments
in hud.js.LEGAL.txt (when emitted by esbuild) or hud.js. Socket.IO: MIT,
copyright Guillermo Rauch and contributors. See lhm/package-lock.json for exact dependencies.

The legacy parseuri dependency is replaced by the private MIT-licensed
@sharkgamingligaen/parseuri-compat adapter, using the platform URL parser.
Interface attribution: Gal Koren and Steven Levithan; the retained MIT notice
is included as licenses/parseuri-compat.txt in the HUD ZIP. Source and details
are in lhm/vendor/parseuri-compat/ in the repository.

Shark brand assets: supplied by the production owner.
League of Legends role icons: copyright Riot Games; see assets/roles/NOTICE.md.
League of Legends objective icons: original Riot game/client assets distributed
by CommunityDragon; see assets/objectives/NOTICE.md for exact source URLs.
Champion images are fetched through the production server's Riot Data Dragon cache.
Summoner spell icons: original Riot Data Dragon assets; see assets/spells/NOTICE.md.
Esport Danmark and Esportligaen logos: original official organisation assets;
see assets/partners/NOTICE.md for sources and trademark attribution.
