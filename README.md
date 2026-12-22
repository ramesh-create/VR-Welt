# VR-Welt

Dieses Repository enthält zwei VR-Projekte für die Meta Quest. Sie laufen im Browser mit WebXR und Three.js.

| Projekt | Ordner | Online |
|---|---|---|
| Dschungel-Welt (nach einer FIRST-LEGO-League-Spielmatte) | Hauptordner (`quelle/`, `index.html`) | https://ramesh-create.github.io/VR-Welt/ |
| Virtueller Rundgang KZ-Gedenkstätte Dachau | `dachau/` | https://ramesh-create.github.io/VR-Welt/dachau/ (VR) · https://ramesh-create.github.io/VR-Welt/dachau/pc-version.html (PC) |

Die Seiten laufen über GitHub Pages vom Branch `main`. Etwa eine Minute nach einem Push sind Änderungen online.

## Loslegen
```
git clone https://github.com/ramesh-create/VR-Welt.git
cd VR-Welt
npm install                 # nur für die Dschungel-Welt nötig
python -m http.server       # danach im Browser http://localhost:8000/ öffnen
```
Wenn du die HTML-Dateien per Doppelklick öffnest, funktioniert es **nicht**. Die Seiten brauchen einen kleinen Server wie oben.

## Dschungel-Welt
- Bearbeite `quelle/welt.js` (Welt und Steuerung) und `quelle/vorlage.html` (Seite).
- Ändere `index.html` **nie direkt**. Die Datei wird mit `npm run bauen` erzeugt, und erst dann ist eine Änderung online sichtbar.

## Dachau-Rundgang (`dachau/`)
Hier gibt es keinen Build-Schritt. Du änderst die Dateien direkt.
- `dachau/texte.js`: alle Texte und Stationen in 6 Sprachen (DE, EN, FR, ES, IT, PL)
- `dachau/app.js`: 3D-Modell, Steuerung und VR
- `dachau/index.html`: VR-Version · `dachau/pc-version.html`: PC-Version
- `dachau/bilder/QUELLEN.md`: Urheber und Lizenzen aller Fotos. **Nicht entfernen**, die Lizenzen verlangen die Namensnennung.
- Mehr dazu steht in `dachau/LIESMICH.md`.

**Nächster geplanter Schritt:** eine neue Station „Jüdische Gedenkstätte“ zum jüdischen Leben und zur Verfolgung der Jüdinnen und Juden in Dachau. Im 3D-Modell gibt es das Gebäude schon (`app.js`, Abschnitt „Gedenkorte im Norden“), bisher aber ohne eigene Station und ohne Text.

Gleiche die Fakten vor einer Veröffentlichung mit https://www.kz-gedenkstaette-dachau.de ab. Die Übersetzungen sollen Muttersprachler gegenlesen.

## Zusammenarbeiten
- Hol dir vor dem Arbeiten immer zuerst den neuesten Stand: `git pull`
- Speichere kleine Schritte mit einer klaren Beschreibung: `git add …` · `git commit -m "…"` · `git push`
