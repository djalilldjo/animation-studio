# Ledmi Studio

A responsive browser editor for narrated PowerPoint lessons, code walkthroughs and animated diagrams. Built with ES modules, Canvas, IndexedDB and Vercel functions.

## Preview locally

Use Node.js 22 or later. Run `npm ci`, then `npm start` and open [the editor](http://127.0.0.1:4173). Run `npm run check` for syntax checks and automated tests. The local server serves only the editor and its assets. Provider actions need a Vercel deployment. Opening the HTML via file URL will block module imports in most browsers.

## Record a PowerPoint lesson

1. Export a backup of your current lesson. Choose **Import PPTX / JSON** to open an unencrypted .pptx file in the browser. The deck replaces the active draft and can be undone. Large decks should be split into files of at most 64 MB and 150 slides each.
2. Review **Narration**. Speaker notes become the editable script for each slide automatically, including paragraph breaks. Slides without notes start blank. For an existing project, choose **Fill blank scripts from PPTX notes** and select the original deck. Slide count and extracted text must match. Existing scripts and recordings are preserved. Import runs locally and uses no API credits. Notes become part of the saved and exported lesson.
3. Choose OpenAI or NVIDIA and optionally a language. **Generate all scripts** requests one spoken explanation per eligible slide, sequentially. It sends slide titles and text, language and slide position. OpenAI can also receive JPEG previews if you check the image option and the configured model supports images. For slides without text, add a description or enable images. **Use slide text without AI** copies the selected slide's text into Narration locally.
4. Generation can be stopped between requests. A retry skips slides with narration or recordings. To replace a script without a recording, clear Narration and choose **Generate this script**. Review each script, press **Record**, read it aloud and stop. The recording sets that slide's playback duration. Repeat for the next slide.
5. Use **Export → Lesson with audio** to keep slides, scripts and recordings together. The JSON editor omits preview data to keep editing responsive. Both lesson export options embed the previews.

### Time the lesson to your voice

The importer groups paragraphs, shapes and pictures into up to ten reveal steps per slide. Hidden slides remain in deck order. Original PowerPoint transitions, audio and video are excluded. Fonts and complex layouts may differ. Editing the slide text changes the material for narration while the preview keeps the original artwork.

- **Animate** controls each slide independently. The first step is visible immediately. Use the step list to preview each reveal and adjust its time in seconds. For a flat picture, the optional animation reveals three horizontal bands. For older projects, **Load original PPTX for reveals** rebuilds the previews while preserving recordings, scripts and slide durations if the count and extracted text match.
- Under **Step by step**, check **Fixed** to show a text group or diagram from the start. **Next reveal** skips it during recording. The first step is always fixed. Unchecking a step restores its timing. This setting travels with the slide in the draft, lesson JSON and video. A step can contain several objects in dense slides. Check overlapping artwork in the player because the PowerPoint import uses flattened images.
- The script generator requests a short teaching explanation for each step. It uses questions, worked examples and a takeaway where useful. The step timing follows the opening words of each passage when possible. Without word alignment it estimates those times from the script and duration.
- During recording, click **Next reveal** when you reach the next point. The player saves those marks with the recording. For automatic timing, record without clicking and optionally choose **Sync to recorded words**. This sends the recording to OpenAI for paid transcription, keeps your written script and replaces manual marks. If the spoken wording differs, verify the estimated positions and adjust them.
- **Duration** works on every slide. Longer durations hold the picture after the recording. Shorter durations stop playback early. **Fit to recording** restores the audio length. The original recording is never trimmed. A manually set duration takes priority when generating scripts or attaching new audio.

### Read your script while recording

Enter text in **Narration** or use imported speaker notes. Leave **Scroll narration while recording** selected and press **Record**. The teleprompter highlights each word and scrolls at your chosen pace, starting at 130 words per minute. Adjust the slider from 60 to 240 wpm, pause the scroll to explain a point or click a word to resume there. **Next reveal** still controls the slide.

The guide runs locally on a timer without listening for your words or calling an API. Reaching the end or pausing the text keeps recording. Press **Stop** to save your voice and return to the editable script. The teleprompter stays out of the exported video.

## Author a lesson

- Use the file-plus button for a new lesson, or import a JSON lesson or Jupyter notebook. Code cells become slides and are displayed as text. The editor never executes notebook code.
- Click the header title to rename a lesson. Use **+** to add a slide and the **Slide editor** menu to duplicate, move or delete it. Undo and redo retain up to 40 edit groups during the session.
- Edit the title, duration, code and narration directly. Choose a template and expand its edit panel to change labels or values. **Auto** infers a local template. **Auto-animate all slides** replaces every slide's scene. Review example values and AI output for correctness.
- Attach or record audio using HTTPS or localhost. Audio sets the default duration. Captions are estimated from narration until you align recorded words. Edit code cues in JSON as seconds from slide start and one-based line numbers.
- Use **Present** to play from the selected position in fullscreen. Space controls playback outside editing fields and buttons. Ctrl/Cmd+Z and Shift+Ctrl/Cmd+Z undo and redo outside text fields.
- **Export → Lesson with audio** creates a portable JSON file with embedded audio. **Lesson JSON only** excludes recordings. **Slide audio** exports the selected track.
- Applied changes save to a single draft in IndexedDB, including narration audio. Drafts are local to a browser profile and origin. Other users of that profile can access them. Clearing site data, storage eviction or replacing the draft can remove work. Export backups, especially before starting a new lesson or changing devices. Unapplied JSON edits are temporary. Applying JSON detaches audio and can be undone.

## Add slide transitions

Select the **incoming** slide and choose **Content → Slide transition**. Pick Crossfade, Push left, Push right, Push up, Wipe right, Soft zoom or Fade through black. Use **Preview** to play the entrance with the beginning of that slide's audio. The first slide opens against a dark background. Existing lessons start with **None (cut)**.

The effect runs inside the slide's duration. Its default is 0.6 seconds, adjustable from 0.1 to 2 seconds. Short slides limit the effect to half their duration. The voice, captions, reveals and code cues keep their original timestamps. **Apply to all slides** copies the selected effect and duration across the lesson, including the opening. You can then adjust individual slides or select **None (cut)** to remove an effect. Transition choices are saved in drafts and lesson JSON and rendered in MP4 exports.

## Export a lesson as MP4

1. Check slide durations in the player. **Fit to recording** includes the full voice track. A shorter slide cuts off speech in the video. Longer slides hold the picture in silence. Slides without audio are silent.
2. Choose **Export → Whole lesson as MP4**. Select 1080p or 720p at 30 fps. **Include visible captions** burns the player's timed captions into the video. Review the warnings about missing or shortened recordings.
3. Click **Export MP4** and keep the tab open. Export includes every slide in order at normal speed, including PowerPoint reveals, animations, code highlights and attached audio, regardless of preview mute or playback speed. It uses the current timings and runs locally without API credits.

Use a recent desktop Chrome or Edge with H.264 encoding. Audio uses AAC when available, otherwise Opus, which some video players may not support. **Save directly to disk** limits memory use for longer projects and is selected automatically from five minutes on supported browsers. Otherwise the browser holds the completed MP4 in memory before download. Choose 720p if resources are limited. Keep an editable **Lesson with audio** backup as well.

## Clean up audio and align speech

- Select **Reduce noise after recording or upload** before using the microphone or choosing a file. For existing tracks, use **Voice → Reduce background noise**. The browser runs RNNoise locally and saves a mono WAV copy. Noise reduction may soften quiet sounds. **Restore original audio** recovers the original in this browser draft. Audio exports include only the selected version. License notices are in `noise-licenses.txt`.
- **OpenAI · Keep my script** transcribes the recording and matches spoken words to your narration locally. Select the spoken language when automatic detection is inaccurate. Unmatched words receive estimated times. Very weak matches leave your script and timings unchanged. **Use spoken transcript** replaces the script. Blank scripts use the transcript automatically.
- **ElevenLabs · Forced alignment** sends both audio and the existing script to ElevenLabs. Use it for a close reading of your script. It requires access to forced alignment and a single upload under the size limit. Neither provider is tried automatically after an error.
- Use **Caption and cue offset** to adjust timing without another paid request. Small script corrections retain matching timestamps. Large rewrites require a new alignment. Voice alignment leaves manual PowerPoint marks in place. **Sync to recorded words** explicitly replaces those marks.
- For transcription, large uploads are converted locally to mono speech audio. Long recordings may require several sequential OpenAI requests, each billable. Playback and exported audio keep their full duration.

## Animate code, diagrams and math

- Choose **+ C++ BST** or **+ Geometry** in Content to insert a working example after the selected slide. These examples are local and include narration text. Press Play, or click a cue time to preview that step.
- For your own code, add a slide, open **Add code**, then paste a function or use **Load code from file**. Enter a small example input such as “Insert 8, 3, 10, 1, 6 into a BST and search for 6.” Any programming language can be displayed. The AI describes a possible trace without compiling or running the code. Verify its branches, values and line numbers.
- For a diagram or equation, put the topic in the title and describe the process in Narration. Select OpenAI or NVIDIA and click **Generate**. Leave the narration blank to request a script. If audio is already attached, transcribe it or provide the matching script first. Generation replaces the selected animation and its code cues. Undo restores them.
- Click a phrase to edit its one-based line or range, or assign a movement to an object. **+ Cue** links an unused narration phrase to another step. Repeated phrases match in order. The player uses word timestamps from **Voice → Transcribe & align** when available, otherwise it estimates from the slide duration. Check any unmatched phrases after transcription or script edits.
- **Continue scene** adds a slide with a snapshot of the last picture and code highlight. Later edits to the original slide leave that snapshot unchanged. Write the next narration and add cues, or ask the selected provider to continue using those objects.

Advanced authors can edit a scene in the JSON tab. A `story` has up to 40 objects and 40 ordered steps. Each positioned object has a unique `id`, `x` from 0 to 100 and `y` from 0 to 60. Use `node`, `box`, `point`, `text` or `equation` with plain Unicode labels. A `line` or `arrow` connects two IDs using `from` and `to`. Set `hidden` to true to reveal an object later. Each step accepts a narration `phrase` or a `time` in seconds, optional `line` and `endLine`, and an array of actions. For example:

```json
{
  "kind": "story",
  "objects": [
    {"type": "box", "id": "cursor", "x": 20, "y": 30, "label": "i = 0"}
  ],
  "steps": [
    {"phrase": "Advance the index", "actions": [
      {"op": "move", "target": "cursor", "x": 70, "y": 30},
      {"op": "relabel", "target": "cursor", "label": "i = 1"}
    ]}
  ]
}
```

Other operations are `draw`, `show`, `hide`, `highlight` and `dim`. Each targets an object ID. Geometry and equations are visual illustrations. The player does not solve or verify equations.

## Deploy and configure

Deploy the repository root with Vercel Node functions. The included Vercel configuration runs `npm run build` and serves `public/`. The PowerPoint renderer loads on demand and its notices are included in `pptx-licenses.txt`. Keep credentials in Vercel environment variables. Redeploy after changing their values.

| Variable | Use |
| --- | --- |
| `STUDIO_TOKEN` | Private shared token for all provider actions |
| `OPENAI_API_KEY` | OpenAI scene generation and audio transcription |
| `NVIDIA_API_KEY` | NVIDIA Nemotron 3.5 Lightning scene generation |
| `ELEVENLABS_API_KEY` | Voice creation and narration |
| `ANIMATION_MODEL` | Optional OpenAI scene model override, defaults to `gpt-4o-mini` |

Enter only the studio token under the settings gear. The editor keeps it in the current page and excludes it from drafts and exports. Provider keys stay in server functions. A shared token allows the holder to use billable services. For a wider audience, add per-user authorization, quotas and rate limits.

To enable NVIDIA, get an API key from [NVIDIA Build](https://build.nvidia.com/nvidia/nemotron-3.5-lightning-30b-a3b), set `NVIDIA_API_KEY` in Vercel Production and redeploy. Choose **Content → AI animation provider → NVIDIA Nemotron 3.5 Lightning**, then **Generate with NVIDIA**. The studio sends the selected slide’s title, script and code to the chosen provider. It validates the resulting scene and renders it locally. The provider preference stays in this browser. The default is OpenAI, and the studio never switches between services automatically. NVIDIA scene generation works without OpenAI credits.

Generation also sends any example input and, for continued slides, the starting objects. Remove confidential information from code and examples before generating. The combined generation request is limited to 16,000 serialized characters.

Transcription sends audio to OpenAI. Voice generation sends a voice ID and script to ElevenLabs. Voice creation sends the selected recording to ElevenLabs and may require provider verification. Only use voices you own or have permission to use. Provider uploads must fit under the 4 MB request limit including multipart overhead. Local editing, templates, playback and file export work without these services.

Inter is self-hosted under the [SIL Open Font License](fonts/LICENSE).
