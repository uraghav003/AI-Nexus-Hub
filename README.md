# AI-Nexus-Hub — Sari Hub

Sari Hub: 1 Hub, drivers sirf apna kaam. Chart: docs/SARI-HUB-6-DRIVER-CHART-v1.md (D7 Colab cloud GPU driver ke saath).

## Separation + GENIE Gate (mandatory, har segment)
- Separation: har segment apna kaam — designer sirf design, P1/BULBHUL alag, client/P1 data segment se bahar kabhi nahi. Segment-to-segment seedhi baat nahi, sab Hub/router ke through.
- GENIE gate: internet/cloud sirf GENIE 7100 gate se — approval, safety, routing wahi se. Local models/skills offline, seedha internet nahi.
- Publish/merge/paisa = Malik approval pehle.

## Chalana
- Server: `node server.mjs` (port 5000), UI: http://localhost:5000
- Network/tunnel access: `.env` mein `SARI_ACCESS_TOKEN` set karein (LAN ke liye `HOST=0.0.0.0` bhi). Token ke bina sirf localhost chalta hai.
- Skills: `.agents/skills/` — designer-segment (UI designer + Paperclip find/learn/deliver), sari-hub
- Doctor: doctor.mjs har 60s check

## Pending proof
Hub memory load, Colab GPU test, Paperclip out-of-course kaam — front-end proof par hi delivered.
