# Original React Native fmt correction

The original Sefaria patch is preserved byte-for-byte at
historical-patches/react-native+0.81.6.patch.

React Native 0.88.1 already declares fmt 12.1.0 in its original fmt podspec
(version and source tag) and its original RCT-Folly dependency. These are the
three corrections previously applied by the 0.81.6 patch. Reapplying the old
patch to the newer source would target declarations that are already corrected.
The runtime now uses the exact Expo 58 / React Native 0.88.1 cohort required by
the original Hanlin SDK. No Sefaria engine or application source is removed.

Original RN 0.88.1 source SHA-256:

- third-party-podspecs/fmt.podspec: 0131c09d7dbeec869a25c9089760d4fc3e0c3fbd1c53e6777c3628723fc6fa42
- third-party-podspecs/RCT-Folly.podspec: 869c583e9d17c0d3689b70b7b11f772767ceec2d20412f28f147b29b9218f24e
