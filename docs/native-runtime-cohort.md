# Original shared Expo runtime cohort

This downstream dependency change keeps the original Sefaria application sources
and engines, based on upstream commit 2fd173a5a3bd32d94a9ba1222e4e32a37f6bd23c.
It resolves the actual host compilation collision between the Expo54/Core3
source Pods and the original Hanlin Expo58 framework interfaces.

The exact original manufacturer source is Hanlin
50b69740252c519d46a46ec0e766b17cf25c8064. Its original Expo dependency lock and
Expo58.0.26 bundledNativeModules define this cohort:

| Component | Exact version |
| --- | --- |
| Expo | 58.0.26 |
| Expo Modules Core | 58.1.0 |
| Expo Modules JSI | 58.0.23 |
| React Native | 0.88.1 |
| React | 19.3.0 |
| Expo File System | 58.0.14 |
| Expo module autolinking | 58.1.0 |

The lock preserves original npm publication integrities. Eighteen critical
runtime/tool publications were compared with the manufacturer's retained lock;
all versions and integrities match. Existing native modules stay installed.
The native modules listed in Expo's original bundledNativeModules are pinned to
that supported graph; no unrequested later Expo SDK is selected.

The earlier fmt12.1 correction is retained byte-for-byte in historical-patches.
Original RN0.88.1 already contains all three corrected declarations; see
patches/README.md. The original patch-package postinstall remains in place.

Validation of this source change: actual npm ci completed with the locked graph,
and the original Maktabah embedded Metro entrypoint compiled all257 assets.
This establishes dependency preparation and JavaScript compilation only. Native
shared-framework ownership, extension-safe source builds, application execution,
data preservation, signing and TestFlight acceptance remain separate required
gates. Existing app-only binary frameworks are not certified for extensions by
this dependency update.
