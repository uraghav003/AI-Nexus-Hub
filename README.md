# AI-NEXUS-HUB

AI-NEXUS-HUB: 1 Hub, drivers sirf apna kaam. Chart: docs/AI-NEXUS-HUB-6-DRIVER-CHART-v1.md (D7 Colab cloud GPU driver ke saath).

## Separation + GENIE Gate (mandatory, har segment)
- Separation: har segment apna kaam — designer sirf design, P1/BULBHUL alag, client/P1 data segment se bahar kabhi nahi. Segment-to-segment seedhi baat nahi, sab Hub/router ke through.
- GENIE gate: internet/cloud sirf GENIE 7100 gate se — approval, safety, routing wahi se. Local models/skills offline, seedha internet nahi.
- Publish/merge/paisa = Malik approval pehle.

## Chalana
- Server: `node server.mjs` (port 5000), UI: http://localhost:5000
- Standalone: app sirf isi PC par chalta hai, koi access token nahi. Bahar se sirf sign-up aur `WEBHOOK_SECRET` wala webhook khulta hai.
- Skills: `.agents/skills/` — designer-segment (UI designer + Paperclip find/learn/deliver), ai-nexus-hub
- Doctor: doctor.mjs har 60s check

## Pending proof
Hub memory load, Colab GPU test, Paperclip out-of-course kaam — front-end proof par hi delivered.
