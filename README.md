# Neer Seva (நீர் சேவை)

A voice-first flood and cyclone relief helpline for South India. It works like a voice-based grievance form: people in an emergency just speak in Tamil, Telugu, Malayalam, Hindi, English or a mix, and the app fills the report for them. Responders see one ranked, de-duplicated live list.

Built for the Scaler x Wispr Flow "India Runs on Voice" hackathon, Round 2. Theme: Public infrastructure and civic services. Team BioRa.

## Run it

```
docker compose up --build
```

Open http://localhost:3000. No secret keys and no `.env` file are needed. There are no npm dependencies.

(Without Docker: `node server.js`, Node 18 or newer.)

## Try it in 1 minute

1. Open http://localhost:3000 in **Chrome** (voice input uses the browser's speech recognition).
2. Pick a language, tap the big button and say, for example: "Amma is stuck upstairs, water is rising, near Velachery."
3. The app speaks back and shows the report. Say "yes" (or tap Yes) to confirm.
4. Open the **Responder dashboard** tab. The new report appears ranked by urgency, with a map dot. Report the same place again and it merges into one card.
5. Mark it Dispatched, go back to the caller tab and tap "What is the status of my request?"

No microphone? Type in the box or tap an example sentence.

## What works end to end

- Voice in (Tamil, Telugu, Malayalam, Hindi, English, mixed speech) via the browser Web Speech API
- Extraction of place, number of people, urgency and needs (boat, medicine, food, drinking water, shelter)
- Spoken confirmation in the caller's language, with yes/no correction by voice
- Follow-up question when the place is missing
- Noise handling: "please say again", and after 2 failures big tap buttons for area and need
- Responder dashboard: urgency ranking, merging of duplicate reports for the same place within 30 minutes, status buttons, map
- Caller status check by voice-friendly button

## How it works

`server.js` (no dependencies) serves the static front end and a small JSON API: `/api/parse`, `/api/reports`, `/api/reports/:id`, `/health`. Extraction uses multilingual keyword rules so the app works with no keys. If `OPENAI_API_KEY` is set, an LLM improves the extraction and the rules are the fallback if the API fails. Reports are kept in memory for the demo (a database is the next step).

## Honest limits

- Speech recognition quality depends on the browser and device. Chrome gives the best result. Spoken replies need a voice for that language installed on the device.
- Rule-based extraction knows a limited list of landmarks (10 places) and falls back to asking the caller for the location.
- Data is in memory and resets on restart. A human responder always decides dispatch.
