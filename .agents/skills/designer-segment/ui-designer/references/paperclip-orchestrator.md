# Paperclip Orchestrator Pattern — Find Skill → Learn → Deliver

Paperclip open-source orchestrator ka pattern UI Designer segment mein use hoga. Ye sirf kaam chalane ka pattern hai, koi install nahi. Ek router (manager) kaam baant-ta hai, skills (workers) kaam karte hain, aur har step ka record, budget aur approval gate rehta hai.

## Org chart (kaun kya karega)

- **Malik (owner):** final approval — publish, merge, paisa, bahar bhejna. Malik gate bina ye teenon nahi.
- **UI Designer router (manager):** prompt samjho, kaam todo, sahi skill chuno, budget rakho, final check karke deliver karo. Router khud design ka bojh nahi uthata jab specialist skill maujood ho.
- **Specialist skills (workers):** app-design, dashboard-design, website-design, 3d-animated-ui — aur zaroorat par designer-segment ki baaki skills (graphic, social, brand, motion, thumbnail, presentation). Har skill sirf apna kaam kare, dusri skill se seedha baat nahi, sab router ke through.
- **QC / compliance gate (checker):** brand kit, India finance compliance, licence log, front-end proof — pass bina deliver nahi.
- **Naya skill (trainee):** out-of-course kaam ke liye aaya skill pehle sandbox mein seekhega/test hoga, seedha live kaam par nahi lagega.

## Skill registry (kaunsi skill kahan hai)

Har skill ka ek registry record rakho, taaki router guess na kare:

- Naam, kaam (kab trigger ho), input, output
- Jagah: skills folder / NotebookLM source / apna GitHub repo (path ya repo naam)
- Tool aur cost (free / paid, per-use ya per-month)
- Licence: commercial-clean hai ya nahi, paid ad mein chalega ya nahi
- Status: ready / sandbox-test / band (sleep), aur last proof kab mila

Registry order wahi jo `skills-call-pattern.md` mein hai: pehle skills folder, phir NotebookLM, phir apne GitHub repo. Existing skill mile to wahi reuse, duplicate skill banana mana hai.

## Heartbeat (kaam zinda hai ya atka hai)

- Har lambe kaam par router time-time par status likhe: kaunsi skill chal rahi hai, kya ban gaya, kya baki hai, kahan atka hai.
- Skill jawab na de / timeout ho to ek retry, phir router Malik ko bataye — chup-chaap ghanto atke rehna mana hai, spam bhi mana hai.
- Kaam band karna pade to resume point likh kar band karo: kya ho gaya, agla step kya hai. Agli baar wahi se shuru, shuru se nahi.

## Budget (paisa aur time, dono ki hadd)

- Har kaam se pehle router andaza likhe: tool cost, time, kitne try (retry) allowed.
- Free/existing route pehle: existing skill, free tool, local route. Paid tool tabhi jab free se kaam na bane, aur kharidna Malik gate hai.
- Budget hadd paar ho to skill ruk jaye aur router Malik se poochhe — apne aap kharch badhana mana hai.
- Har asset ka cost aur licence licence-log mein, taaki baad mein hisaab mile.

## Approval gate (rukna kahan hai)

Self-activation in jagah par rukta hai, Malik approval bina aage nahi:

- Publish / post / bahar bhejna
- Repo main mein merge, live deploy
- Paisa kharch, paid plan/tool kharidna
- Client/P1 data kisi bahar ke tool/cloud par bhejna
- Brand claim bina proof ke, return promise, guarantee wala text
- Naya skill live kaam mein lagana (sandbox proof ke baad bhi ek baar Malik ko dikhao)

Approval ek sawaal mein mango, taiyaar kaam/proof ke saath. Jawab na mile to kaam pending rakho, baar-baar poochhna mana hai.

## Find → Learn → Deliver flow (out-of-course kaam aaye to)

Jab prompt aisa aaye jo maujooda skills ke course se bahar ho — matlab registry mein koi skill match na kare — to "nahi hoga" bolna mana hai. Ye flow chalao:

1. **Find (skill dhoondho):** pehle registry check — skills folder, NotebookLM, apne GitHub repo. Wahan na mile to bahar dhoondho: open-source skill/tool pehle, licence aur cost check ke saath. Jo mila, uska record registry mein "sandbox-test" status se likho.
2. **Learn (sandbox mein seekho):** naya skill/tool seedha live kaam par nahi. Sandbox mein chhota test task chalao, existing brand/compliance rules ke saath. Seekhne ka matlab: skill ka input/output samjho, ek chhota output banao, galti kahan hoti hai note karo.
3. **Proof dikhao:** sandbox output ka front-end proof (screenshot/live) Malik ko dikhao, cost aur licence ke saath. Malik approval mile tabhi skill "ready" bane aur registry update ho.
4. **Deliver (asli kaam):** approved skill se asli design banao, QC/compliance gate pass karo, front-end proof ke saath deliver karo. Paper plan ya sirf file = delivered nahi.
5. **Yaad rakho:** kaam ke baad registry aur handoff update — kaunsi skill kahan se aayi, kya seekha, kahan use hui. Agli baar wahi kaam aaye to find step chhota padega.

Out-of-course kaam mein bhi hard rules wahi: existing pehle, client/P1 data bahar nahi, paid cheez Malik gate, licence bina commercial use nahi, compliance gate bina publish nahi.

## Ek line mein

Router manager hai, skills workers hain, registry daftar hai, heartbeat haaziri hai, budget hadd hai, Malik gate final mohar hai — aur naya kaam aaye to find karo, sandbox mein seekho, approval lo, phir deliver karo.
