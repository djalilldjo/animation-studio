# Ledmi Learning Studio
Independent static HTML/JS player with Vercel Node API functions. No DataCamp code or assets.

## Deploy
Import this directory into a Git repository and Vercel (framework preset Other, no build command), or run `npx vercel` then `npx vercel --prod`. Set STUDIO_TOKEN (random secret), ELEVENLABS_API_KEY and OPENAI_API_KEY in Vercel environment variables. Redeploy. Never commit actual keys. Enter the studio token in the editor. Keep it private. Public playback does not need the token. API calls may incur charges. Voice creation requires ownership/permission and provider eligibility. Audio uploads must be below 4 MB. Microphone requires HTTPS or localhost.

## Authoring
The included RAG example is silent until you attach audio. Select a chapter, record or upload audio, or enter an authorized ElevenLabs voice ID and generate. Align transcribes audio with Whisper word timestamps; it does not force-align a supplied script. Code cues are editable in JSON (seconds from slide start); automatic fallback highlights lines proportionally. Without transcription, captions are estimated, not accurate. Import notebooks to create code slides, then write narration. Export JSON and each audio separately before refreshing; audio is held in memory only. Applying JSON clears audio. For public publishing, this prototype needs persistent media storage and a lesson manifest loader; do not assume exported JSON includes audio. The diagram is a fixed vector example, not a general animation engine. No MP4 rendering or automatic script generation included. Provider integrations require live testing with credentials. For a production deployment add authentication, rate limiting, storage and a publication workflow.

## References
https://vercel.com/docs/functions
https://elevenlabs.io/docs/api-reference
https://platform.openai.com/docs/guides/speech-to-text

## Animation engine
Use Generate local animation (offline templates), Animate all slides locally, or Generate AI animation (server API with existing token and OPENAI_API_KEY). Scenes are editable in lesson JSON under `animation`: kind, items, optional vectors or values. The SVG renderer follows the audio clock or silent preview clock, including seek and speed. Templates are illustrative; review every numerical value. AI generates constrained scene data, never executable code. Optional ANIMATION_MODEL overrides gpt-4o-mini. Timing is proportional to slide duration, not semantic word-level alignment. No MP4 rendering. 
