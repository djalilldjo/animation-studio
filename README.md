# Ledmi Studio

A responsive browser editor for narrated lessons, code walkthroughs and animated diagrams. Built with ES modules, Canvas, IndexedDB and Vercel functions. No frontend build or runtime package installation is required.

## Preview locally

Use Node.js 22 or later. Run `npm start` and open [the editor](http://127.0.0.1:4173). Run `npm run check` for syntax checks and automated tests. The local server serves only the editor and its assets. Provider actions need a Vercel deployment. Opening the HTML via file URL will block module imports in most browsers.

## Author a lesson

- Use the file-plus button for a new lesson, or import a JSON lesson or Jupyter notebook. Code cells become slides and are displayed as text. The editor never executes notebook code.
- Click the header title to rename a lesson. Use **+** to add a slide and the **Slide editor** menu to duplicate, move or delete it. Undo and redo retain up to 40 edit groups during the session.
- Edit the title, duration, code and narration directly. Choose a template and expand its edit panel to change labels or values. **Auto** infers a local template. **Auto-animate all slides** replaces every slide's scene. Review example values and AI output for correctness.
- Attach or record audio using HTTPS or localhost. Audio sets the duration. Captions are estimated from narration unless you run **Voice → Transcribe & align**. This replaces narration with a transcript. Editing the script clears word timings. Edit code cues in JSON as seconds from slide start and one-based line numbers.
- Use **Present** to play from the selected position in fullscreen. Space controls playback outside editing fields and buttons. Ctrl/Cmd+Z and Shift+Ctrl/Cmd+Z undo and redo outside text fields.
- **Export → Lesson with audio** creates a portable JSON file with embedded audio. **Lesson JSON only** excludes recordings. **Slide audio** exports the selected track. The editor does not render MP4.
- Applied changes save to a single draft in IndexedDB, including narration audio. Drafts are local to a browser profile and origin. Other users of that profile can access them. Clearing site data, storage eviction or replacing the draft can remove work. Export backups, especially before starting a new lesson or changing devices. Unapplied JSON edits are temporary. Applying JSON detaches audio and can be undone.

## Deploy and configure

Deploy the repository root as a static project with Vercel Node functions. No build command is needed. Keep credentials in Vercel environment variables. Redeploy after changing their values.

| Variable | Use |
| --- | --- |
| `STUDIO_TOKEN` | Private shared token for all provider actions |
| `OPENAI_API_KEY` | OpenAI scene generation and audio transcription |
| `NVIDIA_API_KEY` | NVIDIA Nemotron 3.5 Lightning scene generation |
| `ELEVENLABS_API_KEY` | Voice creation and narration |
| `ANIMATION_MODEL` | Optional OpenAI scene model override, defaults to `gpt-4o-mini` |

Enter only the studio token under the settings gear. The editor keeps it in the current page and excludes it from drafts and exports. Provider keys stay in server functions. A shared token allows the holder to use billable services. For a wider audience, add per-user authorization, quotas and rate limits.

To enable NVIDIA, get an API key from [NVIDIA Build](https://build.nvidia.com/nvidia/nemotron-3.5-lightning-30b-a3b), set `NVIDIA_API_KEY` in Vercel Production and redeploy. Choose **Content → AI animation provider → NVIDIA Nemotron 3.5 Lightning**, then **Generate with NVIDIA**. The studio sends the selected slide’s title, script and code to the chosen provider. It validates the resulting scene and renders it locally. The provider preference stays in this browser. The default is OpenAI, and the studio never switches between services automatically. NVIDIA scene generation works without OpenAI credits.

Transcription sends audio to OpenAI. Voice generation sends a voice ID and script to ElevenLabs. Voice creation sends the selected recording to ElevenLabs and may require provider verification. Only use voices you own or have permission to use. Provider uploads must fit under the 4 MB request limit including multipart overhead. Local editing, templates, playback and file export work without these services.

Inter is self-hosted under the [SIL Open Font License](fonts/LICENSE).
