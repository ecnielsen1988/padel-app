# Makkerranglisten

Tilmeldingen til Makkerliga 2027 Vinter findes på `/makkerrangliste` og fra appens startside.
Fristen gælder til dagens udgang i dansk tid. Begge spillere skal have en
spillerprofil. Mix og Kvinder bruger profilernes registrerede køn.

Kør [SQL til annullering af aftaler](../database/partner_league_unschedule.sql) i Supabase SQL Editor efter partner_league.sql og før udrulning af appen.
Under **Din pulje** kan en deltager vælge **Annullér aftale** på en planlagt kamp uden resultat.
Kampen og tråden bevares. Banen skal afbestilles separat.

## Manuel betaling (aktuel løsning)

Kør [opdateringen til manuel betaling](../database/partner_league_manual_payment.sql)
i Supabase SQL Editor efter de eksisterende Makkerliga-migrationer. Den kan køres igen.

- Tilmelding kræver kontaktpersonens telefonnummer og reserverer begge spillere i rækken straks.
- Betal 200 kr. pr. par manuelt til **Makker Liga (#102438)**, med begge spillernes navne i beskeden.
- Betalingsknapperne bruger salgsstedets originale QR-adresse: `https://qr.mobilepay.dk/vp/SRa_brZcM`. Varen i MobilePay har en fast pris på 200 kr. Spilleren skal kun skrive begge spillernes navne i beskeden og godkende betalingen.
- Holdet vises som **Tilmeldt – afventer betaling**, indtil admin har kontrolleret indbetalingen.
- Under **Admin → Makkerliga** vælger admin **Markér betaling modtaget** efter kontrol i MobilePay.
- Som udgangspunkt offentliggøres kun betalte hold. Tælleren på tilmeldingssiden medregner også hold, der afventer betaling.
- Kontaktperson er spilleren, der tilmelder holdet. Telefonnummeret vises til admin, eget hold og holdene i samme pulje.
- Point inklusive gennemført kamp: 2–0 giver 4, 2–1 giver 3, 1–2 giver 2 og 0–2 giver 1.
- Sidste puljekampdag er 21. februar 2027. Sæsonafslutning og finaler er 27. februar 2027.

## Senere: Integreret MobilePay-betaling

Tilmeldingen bruger i øjeblikket altid manuel betaling. Automatisk betaling kræver
både nedenstående opsætning og en ændring af tilmeldingsflowet, før den aktiveres.

## Sæt Supabase og MobilePay op

1. Kør [databaseændringen](../database/partner_tournaments.sql) én gang i
   Supabase SQL Editor i det miljø, hvor tilmeldingen skal bruges. Kør derefter
   [tilmelding pr. række](../database/partner_tournaments_per_division.sql) og
   [opsætningen af Makkerliga 2027 Vinter](../database/partner_tournaments_winter_2027.sql).
   Kør til sidst [puljer og kampe](../database/partner_league.sql).
   Puljeændringen bruger de eksisterende funktioner til kamptråde og booking.
2. Brug firmaets salgsenhed med [Integreret betaling (ePayment)](https://vippsmobilepay.com/da-DK/online/payment-integration).
   Brug en test-salgsenhed og en separat testdatabase til prøvebetalinger.
3. Registrér én webhook via [Vipps MobilePay Webhooks API](https://developer.vippsmobilepay.com/docs/APIs/webhooks-api/api-guide/)
   på samme salgsenhed. Sæt URL'en til
   `https://APPENS-DOMÆNE/api/makkerrangliste/webhook` og vælg
   `epayments.payment.authorized.v1`, `epayments.payment.aborted.v1`,
   `epayments.payment.expired.v1`, `epayments.payment.terminated.v1`,
   `epayments.payment.cancelled.v1` og `epayments.payment.captured.v1`.
   Gem den returnerede hemmelighed som `MOBILEPAY_WEBHOOK_SECRET`.
4. Sæt følgende servervariabler i hostingmiljøet og genudrul appen.

| Variabel | Værdi |
| --- | --- |
| `MOBILEPAY_EPAYMENT_MODE` | `test` til prøvebetalinger eller `production` til rigtige betalinger |
| `MOBILEPAY_APP_URL` | Appens offentlige HTTPS-adresse, samme domæne som webhooken |
| `MOBILEPAY_MSN` | Salgsenhedens Merchant Serial Number |
| `MOBILEPAY_CLIENT_ID` | Salgsenhedens Client ID |
| `MOBILEPAY_CLIENT_SECRET` | Salgsenhedens Client Secret |
| `MOBILEPAY_SUBSCRIPTION_KEY` | Salgsenhedens Subscription Key |
| `MOBILEPAY_WEBHOOK_SECRET` | Hemmelighed fra webhookregistreringen |

## Test før åbning

- Tilmeld to testspillere. Bekræft i MobilePay, at beløbet er **200 DKK** til
  den valgte salgsenhed. Når beløbet er trukket, skal begge konti se
  **Tilmeldt og betalt** i appen. Kontrollér også betalingen i erhvervsportalen.
- Prøv at tilmelde en af spillerne igen i samme række.
  En ny tilmelding i samme række skal blive afvist. En anden række har egne pladser.
- Afbryd en betaling eller lad den udløbe. Begge spillere skal kunne tilmelde
  sig igen, mens fristen stadig er åben.

## Admin, puljer og kampe

- Kør [puljekladden](../database/partner_league_draft.sql) efter migrationerne til
  manuel betaling og admin-annullering, før appen genudrulles.
- Kør [spiller- og kalendervisningerne](../database/partner_league_player_views.sql)
  før udrulning af den nye Makkerliga-forside. SQL-filen opdaterer læsefunktionerne.
- Den offentlige side **Tilmeldte par** viser navne opdelt efter række og medregner
  også par, der afventer betaling. Puljer og kampkalender bliver synlige efter offentliggørelse.
- Se tilmeldte par og betalingsstatus under **Admin → Makkerliga**.
- Opret puljer manuelt, eller få et forslag efter parrenes gennemsnitlige Elo med højst
  4, 5 eller 6 par pr. pulje. Brug menuen ved hvert par til at flytte det til
  en anden pulje eller række. Kladden og tilmeldingsrækkerne gemmes automatisk.
  I hver pulje vises parrene med højeste gennemsnitlige Elo først.
- Efter tilmeldingsfristen kan admin offentliggøre den gemte kladde, når alle
  betalte par er placeret. Kør [databaseopdateringen til betalings­overstyring](../database/partner_league_publish_pending.sql)
  for at aktivere **Medtag par, der afventer betaling**. Kun par placeret i en pulje
  medtages. De beholder deres betalingsstatus, som admin kan opdatere efter offentliggørelsen.
  Hvert par møder de andre par i sin pulje én gang.
- Efter offentliggørelsen vises **Din pulje** med egne kampe og adgang til stilling og
  kontaktoplysninger. **Alle puljer** viser hold, stillinger og puljekampe for alle,
  også uden login. Hver pulje viser stillingen og de indberettede sætresultater direkte.
  Telefonnummeret vises kun til hold i samme pulje. På kampaftalen kan de fire
  deltagere se modstanderparrets kontaktperson og telefonnummer.
- Fra **Din pulje** åbner deltagerne deres kamptråd med alle fire
  spillere. Når tiden er aftalt og banen booket, kan en deltager bekræfte
  bookingen. Ved ændringer skal den bekræftes igen.
- Bekræftede kampe vises med par, tid, sted og bane i [den offentlige kalender](https://padelhuset-app.netlify.app/makkerrangliste/kalender).
  Kampen fjernes fra kalenderen, når resultatet registreres, eller når spilledagen er slut i Danmark.
  Indberet resultatet fra kampaftalen. Appen opdaterer puljestillingen og bruger
  samme dobbelte Elo-vægt som for eventkampe.

## Eftertilmeld et par

Kør [databaseopdateringen til eftertilmelding](../database/partner_league_late_registration.sql) i Supabase SQL Editor efter opdateringerne til manuel betaling og puljekladder.
Under **Admin → Makkerliga → Tilføj par manuelt** vælger admin de to spillerprofiler, rækken og kontaktpersonens telefonnummer. Funktionen kan bruges efter fristen og frem til offentliggørelsen af puljerne.
Parret vises under **Uden pulje** med status **Afventer betaling**. Når betalingen er bekræftet, kan parret placeres i puljekladden.

## Fjern en tilmelding

Kør [admin-annullering](../database/partner_league_cancel_registration.sql) i Supabase SQL Editor.
Under **Admin → Makkerliga → Fjern par** kan admin annullere tilmeldingen før puljerne offentliggøres.
Begge spillere bliver straks ledige igen i den pågældende række. Tilmeldingen bevares som annulleret i adminhistorikken.
Eventuel tilbagebetaling håndteres manuelt. Par i offentliggjorte puljer kan ikke fjernes her.
Makkerliga-knappen på startsiden er synlig for alle brugere.
