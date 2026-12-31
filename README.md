# Vogel vor Vergnügen

A Chrome extension that shows a bird found in Switzerland in every new tab. Guess its German, English or Latin name, listen to its voice, or just enjoy the photo.

## Install

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose this folder.

There is no build step and there are no dependencies.

## Use

- Type a name and press Enter. Small typos and `ae` for `ä` are fine. After a wrong guess you choose from four birds.
- With the cursor outside the text field: `→` next bird, `S` sound, `R` reveal.
- Deutsch, English and Latein at the top right switch the main name.
- **Menü** at the top right: in the mode *Vogel vor Vergnügen* (bird before pleasure), the websites you list there open from a new tab only after one guess.
- **Notizen** in the menu adds a button for writing a note on the photo once the name is revealed. Notes stay in your browser; the menu saves them as `vogel-notizen.json`.
- Birds you miss come back more often. Progress stays in your browser.

## Data

`birds.json` holds the 200 bird species most often recorded in Switzerland on iNaturalist. To refresh it (needs Node 21 or newer):

    node tools/build-data.mjs

To remove photos you dislike, open `chrome-extension://<extension id>/tools/curate.html`, click them, and follow the instructions there.

Tests: `node --test 'tools/*.test.mjs'`

## Sources

- Photos: [Wikimedia Commons](https://commons.wikimedia.org), mainly its "Quality images", plus openly licensed [iNaturalist](https://www.inaturalist.org) photos for birds with few of those. They load directly from both sites. Photographer and licence are shown with each photo, which may be cropped to fit its frame.
- Sounds: Wikimedia Commons and iNaturalist (from the latter only CC0, CC BY and CC BY-SA recordings).
- Short descriptions: loaded from [Wikipedia](https://www.wikipedia.org) (CC BY-SA) when a name is revealed, with a link to the bird's page at the [Vogelwarte](https://www.vogelwarte.ch).
- Names and facts: [Wikidata](https://www.wikidata.org) and iNaturalist.
