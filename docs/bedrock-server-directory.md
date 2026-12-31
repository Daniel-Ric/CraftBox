# Bedrock server directory

Verified on 2026-12-31 with Minecraft for Windows 1.26.7101.0 and the production services. The examples describe that response. Section titles, content and available servers change over time.

## Request flow

1. Resolve the service environments with `GET https://client.discovery.minecraft-services.net/api/v1.0/discovery/MinecraftPE/builds/{clientVersion}`. CraftBox uses the active protocol version and the production service URIs.
2. Read connection targets with `POST /api/v2.0/discovery/blob/client` on Gatherings. The query filters on `ContentType eq '3PP_V2.0'`. A host and port identify a direct featured server. An experience without a fixed endpoint keeps its on-demand join path.
3. Read the presentation with `POST /api/v1.0/layout/ServerTab` on Layout. An empty JSON object and the Minecraft service authorization worked with `Accept-Language: en-US`. The observed host was `layout.mktpl.minecraft-services.net`. The client can override the default layout ID via `mc-servers-tab-layout-id`.
4. Join entries by `experienceId`. In `result.layoutStructure.body.fabs`, the highlighted experience uses `experience`, themed tiles use `pageableTiles.tiles` and lists use `pagedExperiences.experiences`. Titles, descriptions and messages contain localized `value` fields. The client received Winter Wonderland, All servers, New & Featured and Trending. The server tab contained 16 distinct IDs for 17 catalog entries.
5. For detail views, POST the same body to `/api/v1.0/layout/{linksTo.id}`. The server-supplied ID identifies an experience detail layout. Match the response's `experiencePdp.experienceId` before using its news, banner, background, logo and activities. The Hive returned December Daily and six activities. The catalog still described an older update.
6. Read published totals via `GET /api/v2.0/dataquery/playercounts` on Gatherings, observed at `gatherings-secondary.franchise.minecraft-services.net`. Counts are keyed by experience UUID. A connection probe can describe one session. Missing totals are distinct from zero.
7. Display images use `listing.displayImage` and `featuredDisplayImage`. CraftBox prefers half-size images and serves the public files from `cdn.gatherings.franchise.minecraft-services.net` through a local asset handler. The handler forwards no account headers and rejects redirects, oversized responses and non-image content.

The layout is optional. When it fails, CraftBox retains catalog targets. CraftBox combines the sections by experience ID and shows one list per connection type. It does not create connection targets from advertising tiles.

## Evidence

* REA structural analysis of the shipped Ore UI bundle `index-a4f182116a64afbf2657.js`, evidence `ev_5a20ec2c1642a9e2f4a276c786956657666961a0d3bc9fdcaca2e7fc52f538d4`. Static inspection identified the ServerTab fallback and the layoutQuery, fabQuery and playerCountsQuery bindings.
* Ghidra inspection of Minecraft.Windows.exe with SHA-256 `8d9be19a58716ce402234cb84feafcc87ff34ba4264506ef08e80f699df8cdad` at image base `0x140000000`. Layout request at `0x146edbab0`, bulk FAB request at `0x146ed4e50`, player counts at `0x146e9bc70` and discovery path reference at `0x142644530`. The observed ServerTab response already included its sections. CraftBox does not request additional FAB pages.
* Requests were reproduced through CraftBox's account client. The investigation did not capture the running game's traffic.
