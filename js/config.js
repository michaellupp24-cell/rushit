// RUSHIT – Einstellungen für Apple Music (MusicKit)
//
// Sobald du Mitglied im Apple Developer Program bist, erzeugst du mit
//   python tools/musickit_token.py
// einen Entwickler-Token und trägst ihn hier ein. Ohne Token zeigt der
// Knopf "Mit Apple Music verbinden" nur einen Hinweis, und RUSHIT spielt
// wie bisher die 30-Sekunden-Hörproben.
window.RUSHIT_CONFIG = {
  musicKitDeveloperToken: '',   // hier den Token eintragen (beginnt mit "eyJ…")
  appName: 'RUSHIT',
  appBuild: '1.0.0',
  storefront: 'de'
};
