# KZ-Gedenkstätte Dachau – virtueller Rundgang (VR)

Ein Rundgang mit 9 Stationen durch ein vereinfachtes 3D-Modell der Gedenkstätte.
Es gibt Texte und Vorlesen in Deutsch, Englisch, Französisch, Spanisch, Italienisch und Polnisch.
Der Rundgang läuft im Browser, auf der Meta Quest als echtes VR (WebXR).

## Dateien
- `index.html` – **reine VR-Version**: Startseite mit Sprachwahl und „VR starten“, alles Weitere in der Brille
- `pc-version.html` – **PC-Version**: Rundgang am PC, Laptop oder Handy ohne Brille (Maus ziehen zum Umsehen, W A S D zum Gehen)
- `app.js` – 3D-Modell, Steuerung, VR
- `texte.js` – **alle Texte** (hier Texte ändern oder Sprachen ergänzen)

## Auf der Meta Quest öffnen
Die VR-Brille braucht eine **https-Adresse**. Am einfachsten geht es so:
1. Gehe auf https://app.netlify.com/drop und ziehe den ganzen Ordner `KZ-Dachau-VR` hinein (kostenlos).
   Alternativ geht auch GitHub Pages.
2. Öffne die angezeigte Adresse im **Meta Quest Browser**.
3. Wähle die Sprache und tippe auf den großen Knopf **„VR starten“**.

In der Brille: Infotafel links (Text, Vorlesen, Zurück/Weiter, Knöpfe 1–9 für jede Station, Sprache, Umschalter 360°-Foto/3D-Modell), Bildtafel rechts (Fotos, anklicken = nächstes Foto).

Steuerung in VR: **Linker Stick** = gehen, **rechter Stick** = zur Seite drehen, vor/zurück gehen,
**auf den Boden zielen, Abzug halten und loslassen** = dorthin springen (ohne Controller: Daumen und Zeigefinger zusammendrücken),
**Abzug** = Knöpfe und Leuchtringe auswählen, **A/X** = nächste Station, **B/Y** = vorige Station, **Griff** = Tafeln vor dich holen.

Steuerung am PC und Handy (pc-version.html): **Maus/Finger ziehen** = umsehen, **auf den Boden klicken/tippen** = dorthin gehen,
**Laufknopf unten rechts** oder **W A S D** = gehen, **Q / E** oder **← / →** = drehen, **Shift** = schneller, **N / B** = nächste / vorige Station.
Wer `index.html` ohne VR-Brille öffnet, wird automatisch zur PC-Version weitergeleitet.
Wer in einen Leuchtring hineinläuft, bekommt die Erklärung zu dieser Station. Man hört Schritte auf Kies und Gras und leisen Wind.
Beim Gehen auf einer 360°-Station wird automatisch das 3D-Modell gezeigt, denn die Fotos sind Standbilder.

PC-Version: Nach dem Hochladen bei Netlify einfach `…/pc-version.html` öffnen (auf der VR-Startseite gibt es auch einen Link dorthin).
Lokal am PC: Doppelklick auf die HTML-Dateien funktioniert **nicht**, die Seite braucht einen Server.
Im Ordner `python -m http.server` ausführen und dann http://localhost:8000/pc-version.html öffnen.

Direktlink zu einer Station: `…/pc-version.html#station-5` (am PC) bzw. `…/index.html#station-5` (VR)

## Einzelne 3D-Modelle
Im Ordner `modelle/` gibt es zehn Orte der Gedenkstätte als eigene 3D-Modelle zum Herumgehen und Umkreisen: `modelle/index.html`.
Die Bildnachweise dazu stehen in `modelle/QUELLEN.md`.

## Echte Fotos (Wikimedia Commons)
- **360°-Fotos** an 6 Stationen: Jourhaus, Appellplatz, Wirtschaftsgebäude, Lagerstraße, Gedenkorte und Mahnmal.
  Sie stammen von Tim Rademacher und stehen unter CC BY-SA 4.0. Mit „⇄ 3D-Modell“ kann man zum Modell umschalten.
- **Fotos** mit Bildunterschrift in 6 Sprachen. Am PC stehen sie in der Infokarte, in VR auf einer Bildtafel rechts.
  Klickt man die Bildtafel an, kommt das nächste Foto.
- Für Bunker, Wachturm und Krematorium gibt es kein freies 360°-Foto. Dort bleibt das 3D-Modell, ergänzt durch Fotos.
- Alle Urheber und Lizenzen stehen in `bilder/QUELLEN.md` und werden im Rundgang angezeigt. **Bitte nicht entfernen**, denn die Lizenzen verlangen die Namensnennung.

Eigene Bilder ergänzen: In `texte.js` bei der Station `panorama: 'bilder/pano/name.jpg'` eintragen (360°-Bild im Seitenverhältnis 2:1).
Mit `blick` (0 bis 1) legst du fest, welche Stelle des Bildes man zuerst sieht.
Fotos trägst du oben in `F` ein. **Keine** Bilder aus Google Street View oder Google Maps verwenden, denn das verbieten die Nutzungsbedingungen von Google.

## Bitte vor dem Einsatz prüfen
- Die Fakten stammen aus allgemein bekannten Angaben der KZ-Gedenkstätte Dachau.
  Bitte gleiche sie mit https://www.kz-gedenkstaette-dachau.de ab.
- Die Übersetzungen (besonders PL, IT, ES) sollte eine Person gegenlesen, die die jeweilige Sprache als Muttersprache spricht.
- Die Vorlese-Stimme kommt vom Gerät. Welche Sprachen verfügbar sind, hängt von der Quest bzw. dem PC ab.
- Das 3D-Modell ist vereinfacht und nicht maßstabsgetreu.
