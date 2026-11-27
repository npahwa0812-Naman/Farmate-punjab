# FarmMate Punjab

A local AI-powered agriculture assistant for farmers in Punjab, India. FarmMate uses a locally running Ollama model to answer agriculture questions and analyse uploaded crop photos.

## Features

- Agriculture chatbot with crop and farm context.
- Crop-photo diagnosis with a structured six-part report:
  1. Crop and visible observations
  2. Possible causes
  3. Confidence and reason
  4. Two checks to perform in the field
  5. Safe actions now
  6. What to avoid for now
- Responses are instructed to include all three formats:
  - Roman Punjabi
  - Punjabi in Gurmukhi script
  - English
- Weather forecast data through the Open-Meteo API.
- Local AI inference through Ollama; no paid AI API key is required for the default setup.

## Technology

- Node.js and Express — application server
- HTML, CSS and JavaScript — browser interface
- Ollama with `gemma3:4b` — local language and vision model
- JSON — crop reference information
- Open-Meteo — weather forecast endpoint

## Requirements

- Windows, macOS or Linux
- Node.js 18 or later
- Ollama installed
- The `gemma3:4b` model downloaded in Ollama
- Enough RAM and CPU capacity to run the model locally

## Run locally (Windows)

1. Install Node.js and Ollama.
2. Open a terminal and download the model:

   ```bash
   ollama pull gemma3:4b
   ```

3. Start Ollama (if it is not already running).
4. Open a terminal in the project folder.
5. Install dependencies:

   ```bash
   npm install
   ```

6. Copy `.env.example` to `.env` if you want to customise settings. The defaults are:

   ```env
   AI_PROVIDER=ollama
   OLLAMA_URL=http://localhost:11434
   OLLAMA_MODEL=gemma3:4b
   PORT=3000
   ```

7. Start FarmMate:

   ```bash
   npm start
   ```

8. Open `http://localhost:3000` in your browser.

On Windows PowerShell, if the `npm` command is blocked by execution policy, try `npm.cmd install` and `npm.cmd start`.

## Important limitations

- This version is an AI-powered assistant with chat, image analysis and weather lookup. It should **not** be described as a fully autonomous agent unless agent-planning, tool selection, execution and result-checking capabilities are implemented and tested.
- Photo diagnosis is preliminary. A photo may not show enough information to identify a disease or pest reliably.
- Local inference can be slow, especially for image analysis, and speed depends on the computer.
- Do not apply pesticides or change fertiliser doses based only on an AI response. Confirm issues through field inspection and consult local agricultural experts and approved product labels.
- The model is instructed to respond in Roman Punjabi, Gurmukhi Punjabi and English, but generated language and agricultural accuracy must be tested.

## Repository hygiene

- Do not commit `.env`, passwords, API keys, personal data or private farmer photos.
- `node_modules/` and local environment files are excluded by `.gitignore`.
- The Ollama model itself is not included in this repository; users download it separately with `ollama pull gemma3:4b`.

## Project status

College / hackathon prototype. Test thoroughly before using recommendations in real farming decisions.
