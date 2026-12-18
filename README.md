# Den kæmpe store elite jule quiz

Live julequiz bygget med Next.js 16 (App Router, TypeScript, Tailwind v4). Den deployes på Vercel og bruger Supabase (Postgres, Realtime og Storage) som backend. Der er ingen separat server.

| Route      | Hvem       | Hvad                                                                                       |
| ---------- | ---------- | ------------------------------------------------------------------------------------------ |
| `/admin`   | Quizmaster | Kontrolpanel med password `ADMIN_PASSWORD`: facit, faser, medie, bedømmelse, point og demo-mode |
| `/display` | Storskærm  | Read-only. Klik én gang for at få fuldskærm og lyd                                         |
| `/play`    | Holdene    | Holdene logger ind med kode og holdnavn og svarer derefter på deres egen skærm             |

## Opsætning

1. Opret et Supabase-projekt og kør `supabase/setup.sql` i SQL Editor. Den samler alle migrationer. Har du allerede et projekt, skal du kun køre de migrationer i `supabase/migrations/`, du mangler.
2. Gå til Authentication → Sign In / Providers og slå **Allow anonymous sign-ins** til.
3. Lav `.env.local` ud fra `.env.example`. Du skal bruge URL, publishable key, secret key og `ADMIN_PASSWORD`.
4. Kør `npm install` og derefter `npm run dev`. Åbn `/admin` og vælg **Start demo**.
5. `npm test` kører unit tests for scoring.
6. På Vercel skal du blot importere repoet og sætte de samme fire env-variabler. `vercel.json` fastlåser Next.js-presettet.

## Flere quizzer i samme database

Flere kan køre hver sin quiz med hver sine spørgsmål på ét Supabase-projekt, også samtidig:

1. Kør `supabase/upgrade-instances.sql` én gang i SQL Editor.
2. Opret et nyt Vercel-projekt fra samme repo. Brug de samme tre Supabase-variabler, et andet `ADMIN_PASSWORD` og `NEXT_PUBLIC_QUIZ_INSTANCE=chef` (små bogstaver, tal og bindestreg).

Hver instans har sin egen quizfil (`quiz`-bucket: `chef/quiz.json` og `chef/history/`), sine egne spil og sit eget password. Et nyt spil afslutter kun instansens eget spil. Holdkoder er unikke på tværs af alle aktive spil. Uden variablen er instansen `main`, den oprindelige quiz.

## Flow

`idle → question → countdown → locked → reveal (trinvis) → scoreboard → næste`

- Hold-enheder får kun det aktuelle spørgsmål og ser aldrig facit på forhånd. Facit skrives først ind ved reveal.
- Timeren regnes ud fra `timer_ends_at`, som sættes med databasens tid. Klienterne kompenserer for clock skew via `server_now()`.
- Svar kan ændres, indtil timeren låser, og det sidste svar tæller. Storskærmen viser kun **"svaret ✓"** under countdown. Hvad holdene har svaret, kan klienterne først læse efter reveal (via `revealed_answers()`).
- Point beregnes automatisk ved lås og ved reveal. Quizmasteren kan bruge **Beregn point**, se forslaget og trykke **Godkend**. Quizmasterens rettelser ("rettet") overskrives aldrig automatisk. Til sidst ganges alle point med rundens `pointMultiplier`.
- Scoreboardet viser stillingen og pile, der viser, hvor mange pladser hvert hold er rykket op eller ned i forhold til efter forrige runde.

## Svartyper (`lib/answerTypes/<type>/`)

Der er fire svartyper. Hver svartype har sin egen mappe med `PlayInput.tsx` (holdet), `Reveal.tsx` (storskærm), `AdminView.tsx` (quizmaster) og `score.ts` (en ren funktion). Fælles kode ligger i `meta.ts` (defaults, offentlige/afslørede felter og antal reveal-trin), `scoring.ts` (multiplikator) og `registry.tsx`.

| Type         | Input                                                    | Scoring                                                                                       | Reveal                                                           |
| ------------ | -------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `draw` (fritekst) | Et stort tekstfelt, der gemmes mens man skriver. Med `"input": "draw"` på runden tegner holdene i stedet (canvas, PNG uploades ved lås) | Sættes på runden med `scoring`: **closest** (tallet i svaret aflæses automatisk; quizmaster retter eller vælger "ugyldig", så rangeres holdene efter afstand), **manual-parts** (✓/✗ pr. del) eller **manual** (0/1/2; svar der matcher facit får point automatisk, flere godkendte svar adskilles med `/`) | Alle holds svar på én gang, så facit med point på hvert svar (og rangliste ved closest) |
| `geo`        | Leaflet/OSM-kort, hvor holdet trykker for at sætte eller flytte en nål. Street View-billedet kan foldes sammen og vises i fuld skærm med zoom | Haversine-afstand i km. Placeringerne giver 3/2/1 (`pointsByRank`) | Først nåle, så facit-nål, så linjer med km, så rangliste          |
| `true-false` | To store knapper (`labels`) og satsning 1–3, hvis `wagerEnabled` er slået til | Uden satsning giver rigtigt svar `pointsCorrect`. Med satsning giver rigtigt +sats og forkert −sats | Alle kort vendes samtidig, så facit og pointændring, og til sidst evt. `revealMediaUrl` |
| `choice`     | 2–4 knapper (A–D) fra spørgsmålets `options`. Hver svarmulighed har tekst og/eller et land (`country`), som vises med flag. Et årstal (`year`, fx til "Hvad kom først?") holdes skjult og vises først med facit | Rigtigt svar giver `pointsCorrect`, forkert eller intet svar giver 0 | Holdene vises under den svarmulighed, de valgte, så lyser facit op med point, og til sidst evt. `revealMediaUrl` |

Uafgjort ved rangbaseret scoring: holdene deler placeringen og pointene, og den næste placering springes over (1, 1, 3). Hold uden svar rangeres sidst og får 0.

## quiz.json

```jsonc
{
  "rounds": [
    { "number": 1, "title": "Hvad koster den?", "answerType": "draw", "scoring": "closest", "unit": "kr.", "pointsByRank": [3, 2, 1],
      "questions": [{ "key": "r1q1", "text": "…", "mediaType": "image", "mediaUrl": "/media/…", "answer": 499 }] },
    { "number": 2, "title": "Hvor fanden er vi?", "answerType": "geo",
      "questions": [{ "key": "r2q1", "text": "…", "mediaType": "image", "mediaUrl": "/media/streetview.jpg",
                      "answer": { "lat": 55.33, "lng": 8.76, "label": "Ribe, Danmark" }, "mapStart": { "lat": 56, "lng": 10.4, "zoom": 6 } }] },
    { "number": 3, "title": "Jul rundt om i verden", "answerType": "choice", "pointsCorrect": 1,
      "questions": [{ "key": "r3q1", "text": "I hvilket land spiser man KFC til jul?", "mediaType": "none", "mediaUrl": null,
                      "options": [{ "text": "", "country": "JP" }, { "text": "USA", "country": "US" }, { "text": "Kartoffelland" }], "answer": 0 }] },
    { "number": 4, "title": "Fake News – Christmas Edition", "answerType": "true-false", "labels": { "true": "ÆGTE", "false": "FAKE" }, "wagerEnabled": false,
      "questions": [{ "key": "r4q1", "text": "…", "mediaType": "none", "mediaUrl": null, "answer": false, "revealMediaUrl": null }] },
    { "number": 5, "title": "Musikalsk forvirring", "answerType": "draw", "scoring": "manual-parts", "parts": ["Sang", "Kunstner"],
      "questions": [{ "key": "r5q1", "text": "…", "mediaType": "audio", "mediaUrl": "/media/…", "answer": "Titel · Kunstner" }] },
    { "number": 6, "title": "Hvad har de anmeldt?", "answerType": "draw", "scoring": "manual", "manualPoints": [0, 1, 2],
      "questions": [{ "key": "r6q1", "text": "Anmeldelsen…", "showTextOnPlay": true, "answer": "Et juletræ", "mediaType": "none", "mediaUrl": null }] },
    { "number": 7, "title": "Hvad siger statistikken?", "answerType": "true-false", "labels": { "true": "SANDT", "false": "FALSK" },
      "wagerEnabled": true, "pointMultiplier": 2, "questions": [ … ] }
  ]
}
```

Felter pr. runde:

- `practice: true` gør runden til en **prøverunde**, så holdene kan prøve formatet af. Læg den lige før den runde, den øver. Den kan ligge hvor som helst i listen og tager ikke et rundenummer. De vises som "Prøverunde (tæller ikke)", holdene ser facit og point, men pointene tæller aldrig med i stillingen, og der vises ikke scoreboard efter dem.
- `pointMultiplier` er 1 som standard. Er den over 1, viser storskærmen "DOBBELT POINT" ved rundestart.
- `defaultTimerSeconds` er standardtiden for rundens spørgsmål.
- `pointsByRank`, `pointsCorrect` og `manualPoints` styrer pointgivningen.

Felter pr. spørgsmål (alle valgfrie):

- `timerSeconds` overskriver rundens timer.
- `showTextOnPlay` viser spørgsmålsteksten på holdenes skærme.
- `revealMediaUrl` er et billede, der vises efter facit, eller lyd/video, som quizmasteren afspiller på storskærmen.

Lyd og video afspilles kun på storskærmen. Quizmasteren styrer dem med knapperne afspil, pause, genstart, stop og "afspil fra sek.".

Medierne ligger i `public/media/`. Eksemplerne er pladsholdere, som du skal erstatte med dine egne Street View-screenshots og produktbilleder.

## Demo-mode

**Start demo** opretter fire simulerede hold med forskelligt niveau:

- **Fritekst:** holdene skriver et svar (eller afleverer håndskrevne PNG'er, hvis runden er sat til tegning).
- **Kort:** de sætter nåle tæt på eller langt fra facit.
- **Sandt/falsk:** de svarer og satser.
- Ét hold skifter mening undervejs.

Du kan også vælge op til fire rigtige pladser. Med `/play?p=2` kan du køre flere hold i samme browser.

## Sikkerhed (RLS)

- Klienter kan kun læse. Holdenes svar (`value`, `wager`) og quizmasterens bedømmelser (`judgment`) kan ikke læses før reveal, og join-koder kan aldrig læses.
- Hold skriver kun via `submit_answer()` og til egen sti i Storage. Det kræver, at holdet er bundet til `auth.uid()`, at spørgsmålet er åbent, og at timeren højst er udløbet for 15 sekunder siden (grace-periode).
- Alt quizmaster-arbejde kører gennem server actions med service-role-nøglen og et HMAC-cookie, der afledes af `ADMIN_PASSWORD`.
- Kendte begrænsninger: Storage-bucket'en er public, når tegningerne er uploadet. Koderne er kun på fire cifre og har ingen rate limiting.
