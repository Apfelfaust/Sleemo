// Kurse: Reihenfolge = Reihenfolge in der Auswahl. phasen: [Sekunde in der Aufnahme, Name]
const kurse = [
 { name:'Einschlafen', titel:'Leiser werden', art:'Schlafhypnose', datei:'felix.mp3', dauer:1800, klang:'rain.mp3', klangName:'Regen', bild:'forest.jpg', regen:true,
   info:'Felix bringt dich in etwa 18 Minuten in den Schlaf. Danach bleibt der Regen.', phasen:felixPhasen },
 { name:'Stress loslassen', titel:'Loslassen', art:'Stress-Hypnose', datei:'loslassen.mp3', dauer:1500, klang:'wald.mp3', klangName:'Wald und Vögel', bild:'raum.jpg', regen:false,
   info:'Leg dich mit dem Po nah an eine Wand. Nach 24 Minuten bist du wieder wach.', phasen:[[0, "Empfang"], [117, "Der Raum"], [250, "Ankommen"], [440, "Die Klangschale"], [540, "Bauch"], [654, "Hüfte"], [754, "Becken"], [840, "Beine hoch"], [986, "Loslassen"], [1117, "Dein Anker"], [1328, "Zurückkommen"]] },
 { name:'Fensterplatz', titel:'Fensterplatz', art:'Hypnose gegen Angst', datei:'fensterplatz.mp3', dauer:1800, begleit:'zug.mp3', klangName:'Zug', bild:'zug.jpg', regen:false,
   info:'Joana nimmt dich mit auf eine Zugfahrt: Die Angst darf mitfahren, und du steigst mit frischem Mut aus. Nach 29 Minuten bist du wieder wach.', phasen:[[0, "Einsteigen"], [113, "Losfahren"], [302, "Die Angst steigt ein"], [464, "Der Tunnel"], [546, "Die andere Fensterseite"], [821, "Die Fahrkarte"], [992, "Die Angst steigt aus"], [1123, "Aussteigen"], [1215, "Auf dem Bahnsteig"], [1425, "Dein Weg"], [1631, "Ankommen"]] },
];
