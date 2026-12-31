# Visuali

Draw in the air; the drawing plays itself. Run `npm start` and open http://localhost:5180 in Chrome. It needs Node and nothing to install; use `PORT=6000 npm start` for another port. `npm test` and `npm run types` check it. There is no build step: plain modules, typed with JSDoc.

    camera.js + gestures.js ─┐                ┌─ synth.js   (sound)
                             ├─ Hand ─ score.js ─ Note ─┤
    pointer.js ──────────────┘                └─ painter.js (picture)

- `score.js` is the instrument. It has no DOM, audio or camera, so it is tested directly.
- New input (MIDI, face): produce `Hand` objects and pass them to `moveHand` in `main.js`.
- New instrument: a voice in `synth.js`, a colour in `painter.js`, a shape rule in `ink.js`.
- New scale: one line in `music.js`.

## Recorded instruments

`samples.js` maps the synth's voices to recordings of a piano, a nylon guitar, a drum kit and a tabla. `Synth` asks it for each note and plays the note itself when there is no recording, or not yet, so nothing else knows the difference. Singing, violin, flute and bass are always the synth.

- An instrument is fetched when a Sound that needs it is chosen. A download waits for it.
- The default is the synth, and it is left out of share links. Older links and drawings therefore sound as they did.
- New instrument: MP3 files in `samples/`, a line in `SETS` and `SOUNDS`, and its source and licence in `credits.html`. Everything there now is CC0, except the tabla, which is CC BY 4.0 and must be credited.

## The lesson

`lesson.js` holds the five steps of Learn as data, with an example and a tip rule each. The rules are pure functions of what was drawn. `lesson-panel.js` shows them above the picture. The drawing from before is set aside and never saved over, and the lesson keeps its own place under another storage key.

## Lyrics

    lyrics.js (text to syllables) ─ song.js (tune, bass, drums, player) ─ Note
    lyric-panel.js ─ /api/sing ─ server/sing.js ─ server/elevenlabs.js

- "Play as music" is free and offline. The voice is a synth that sings vowels, not words.
- "Sing it for real" uses ElevenLabs Music and costs money on your account. Copy `.env.example` to `.env` and put your key in it; no restart is needed. The key never reaches the browser. Finished songs are kept in `.cache/songs`.
- A mix is a style, a lead and a tune number. `styles.js` holds the styles and leads as plain data: add an entry there for a new style, and a voice in `synth.js` for a new instrument. The tune number changes the melody; the style never does.
- Changing the mix while a song plays takes effect on the next bar. A style suggests a tempo until you move the Tempo slider.
- Kept mixes hold their lyrics, mood and tempo, up to 12, in this browser only.
- The sung version is asked to follow the style, plus the lead when it is not Voice. Each new combination is a new paid song. The tune number is not sent.
- Famous songs to try are in `songbook.js`. The site is public, so only add words that are out of copyright. The tune is always Visuali's own.
- Share link puts the lyrics, mix, mood and tempo after the # of the address (`share.js`). Nothing is uploaded, and whoever has the link can read the lyrics. Drawn loops, sung versions and your own audio are not in it.
- `caption.js` shows the words. The canvas shows only their melody.
- Download saves the sung version as it is. For anything else `recording.js` renders one round of the song with the drawn loops, faster than real time, and `mp3-worker.js` writes the MP3.
- Another singing service: write a file like `server/elevenlabs.js` and pass it to `createSing` in `serve.js`.

## Put it online

Everything except the sung version is static files. `npm run site` collects them in `_site` (remove an old `_site` first), and `.github/workflows/pages.yml` does that and publishes them on every push to `main`. Put the address in `js/config.js`, so that links made on your own computer point there.

`vendor/` holds @mediapipe/tasks-vision 0.10.21 and Google's hand_landmarker model (float16, v1), both Apache 2.0; see `vendor/mediapipe.LICENSE.txt`. `lamejs.js` is @breezystack/lamejs 1.2.7, unmodified, LGPL-3.0; see `vendor/lamejs.LICENSE.txt`.
