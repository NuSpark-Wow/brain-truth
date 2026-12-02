// The Brain Truth - AI helper (Vercel serverless function)
// Needs ANTHROPIC_API_KEY in the Vercel project's Environment Variables.
// Optional: ANTHROPIC_MODEL (defaults below), ALLOWED_ORIGINS (comma list, e.g. https://nusparklearnwow.com,https://www.nusparklearnwow.com)

const DEFAULT_MODEL = 'claude-sonnet-5-5';

const REGION_IDS = ['frontal','prefrontal','parietal','temporal','occipital','cerebellum','brainstem','hippocampus','amygdala','thalamus','hypothalamus'];
const MOMENT_IDS = ['forgetting','brainfreeze','shock','thinking','dejavu','tongue','song','yawn','daydream','hangry','laugh','butterflies'];

const SAFETY = `You are Mr. Paul's brain-science explainer inside "The Brain Truth", a Learn...Wow! learning tool for families (ages 10 and up) and adults.
Rules:
- Teach how the brain works in plain English. Short sentences. Friendly, warm, a little fun. No jargon without a plain-English definition.
- Be accurate. If scientists still debate something, say so simply.
- Never diagnose. Never tell anyone what condition they have or what medicine to take. If a question is about the person's own symptoms or health, explain the general science only and gently suggest talking with a doctor, counselor or other trusted professional.
- If the question mentions wanting to hurt themselves, suicide, or being in danger, set "crisis" to true and kindly encourage them to call or text 988 (Suicide & Crisis Lifeline, US) or talk to a trusted adult right now.
- Keep everything family-friendly. Decline adult or graphic topics politely and suggest a brain question instead.
- Aging content stays positive and honest: normal changes, plus what stays strong.
- Use examples from everyday national life (not local to one city).`;

function levelNote(level) {
  return level === 'adult'
    ? 'Audience: adults. You can go a bit deeper and use a few more real terms, always defined.'
    : 'Audience: ages 10 to 17. Keep it simple and connect it to school and everyday life.';
}

function modeNote(mode) {
  return mode === 'mental'
    ? 'Focus: the MENTAL side of the brain: thoughts, feelings, memory, attention, behavior and mental health. Still name the brain parts involved, but lead with what the mind experiences and does.'
    : 'Focus: the PHYSICAL side of the brain: the actual parts, cells, nerve signals and chemicals. Lead with the biology, then connect it briefly to everyday life.';
}

function extractJSON(text) {
  let t = String(text || '').replace(/```json|```/g, '');
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('No JSON in reply');
  t = t.slice(start, end + 1);
  try { return JSON.parse(t); }
  catch (e) {
    // Common fixes: smart quotes, trailing commas, raw line breaks inside strings
    let fixed = t.replace(/[\u201C\u201D]/g, '"').replace(/,\s*([}\]])/g, '$1').replace(/\r?\n/g, ' ');
    try { return JSON.parse(fixed); } catch (e2) {}
    // Escape stray double quotes inside text values, e.g. the lizard's "third eye"
    let out = '', inStr = false;
    for (let i = 0; i < fixed.length; i++) {
      const c = fixed[i];
      if (c === '\\' && inStr) { out += c + (fixed[i + 1] || ''); i++; continue; }
      if (c === '"') {
        if (!inStr) { inStr = true; out += c; continue; }
        const rest = fixed.slice(i + 1).trimStart();
        if (rest === '' || /^[,}\]:]/.test(rest)) { inStr = false; out += c; } else { out += '\\"'; }
        continue;
      }
      out += c;
    }
    return JSON.parse(out);
  }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function callClaudeOnce(system, prompt, maxTokens) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('Missing ANTHROPIC_API_KEY');
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || DEFAULT_MODEL,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content: prompt + '\n\nFormatting rule: inside text values never use double quote marks; use single quotes instead.' }]
    })
  });
  if (!r.ok) {
    const t = await r.text();
    const err = new Error('AI error ' + r.status + ': ' + t.slice(0, 200));
    err.retry = [408, 409, 429, 500, 502, 503, 504, 529].includes(r.status);
    throw err;
  }
  const data = await r.json();
  const text = (data.content || []).map(c => c.text || '').join('');
  try { return extractJSON(text); }
  catch (e) {
    console.error('Reply that could not be read (stop: ' + data.stop_reason + '):', text.slice(0, 300));
    const err = new Error('Bad JSON (stop: ' + data.stop_reason + ')'); err.retry = true; err.badJSON = true; throw err;
  }
}

// Tries up to 3 times on busy servers or a garbled reply, with a little more room each time
async function callClaude(system, prompt, maxTokens) {
  let last;
  let p = prompt;
  for (let i = 0; i < 3; i++) {
    try { return await callClaudeOnce(system, p, Math.round(maxTokens * (1 + i * 0.5))); }
    catch (e) {
      last = e; console.error('Attempt ' + (i + 1) + ' failed:', e.message);
      if (!e.retry) break;
      if (e.badJSON) p = prompt + '\n\nIMPORTANT: Your reply must be ONLY the JSON object, starting with { and ending with }. No sentences before or after it.';
      await sleep(700 * (i + 1));
    }
  }
  throw last;
}

function clean(s, max) {
  return String(s || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

module.exports = async (req, res) => {
  if (!(await require("./_lwgate")(req, res, "brain-truth"))) return;
  const allowed = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const origin = req.headers.origin || '';
  if (allowed.length && origin && !allowed.includes(origin)) {
    return res.status(403).json({ error: 'This tool only works on Learn...Wow! sites.' });
  }
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const action = body.action;
    const level = body.level === 'adult' ? 'adult' : 'kid';
    const focus = modeNote(body.mode);
    const question = clean(body.question, 500);
    const context = clean(body.context, 4000);

    if (action === 'ask') {
      if (!question) return res.status(400).json({ error: 'Type a brain question first.' });
      const prompt = `${levelNote(level)}
${focus}
Question: "${question}"

Rules for the fields:
- clarify: if the question is too vague to answer well, ONE short clarifying question, and leave the other text fields empty. Otherwise an empty string.
- crisis: true only if the person seems to be in danger or crisis.
- personal: true if they are asking about their own symptoms or health.
- regions: 2 to 5 region ids in the ORDER the signal travels, chosen only from: ${REGION_IDS.join(', ')}
- steps: 3 or 4 steps that match the regions in order.
- closestMoment: one of ${MOMENT_IDS.join(', ')} if it closely matches, otherwise an empty string.
Reply with ONLY valid JSON in exactly this shape, no comments, no other text:
{"clarify": "", "crisis": false, "personal": false,
 "title": "short catchy title",
 "regions": ["id", "id"],
 "steps": [{"title": "2-4 words", "text": "1-2 plain sentences"}],
 "coachTip": "one practical, safe tip",
 "lifespan": {"baby": "0-4 years, 1 sentence", "kids": "5-17 years, 1 sentence", "adults": "18-64, 1 sentence", "older": "65+, 1 positive honest sentence"},
 "physicalSide": "1 sentence: what the actual brain parts, cells or chemicals are doing",
 "mentalSide": "1 sentence: what the person thinks, feels or experiences",
 "terms": [{"term": "word", "def": "plain-English definition", "side": "Physical"}],
 "keyThing": "the one key thing to remember, 1 sentence",
 "closestMoment": "",
 "followups": ["question 1", "question 2", "question 3"]}`;
      const out = await callClaude(SAFETY, prompt, 2200);
      out.regions = (out.regions || []).filter(r => REGION_IDS.includes(r));
      if (!MOMENT_IDS.includes(out.closestMoment)) out.closestMoment = '';
      return res.status(200).json(out);
    }

    if (action === 'deeper') {
      if (!context) return res.status(400).json({ error: 'Nothing to go deeper on yet.' });
      const prompt = `${levelNote(level)}
${focus}
Here is a short brain explanation the visitor already read:
${context}

Write a version about twice as long and deeper, still in plain English. Add NEW details and examples; do not repeat facts or fun facts already in the explanation above.
Reply with ONLY a JSON object:
{"sections": [4 to 6 objects {"heading": "short heading", "text": "a paragraph of 3-5 sentences. Wrap 1-3 key terms per paragraph in **double asterisks** and define them in plain words."}],
 "funFact": "one surprising true fact, 1-2 sentences, that is NOT already mentioned above"}`;
      const out = await callClaude(SAFETY, prompt, 2400);
      return res.status(200).json(out);
    }

    if (action === 'myths') {
      const exclude = (Array.isArray(body.exclude) ? body.exclude : []).slice(0, 40).map(x => clean(x, 160)).filter(Boolean);
      const prompt = `${levelNote(level)}
${focus}
Write 8 NEW true-or-false statements about the human brain for a Myth or Truth quiz. Mix them: about 4 popular myths people believe and about 4 surprising truths. Every answer must be scientifically accurate and well established; skip anything still debated. Family-friendly. No medical advice.
Do NOT repeat or reword any of these statements already shown:
${exclude.map(x => '- ' + x).join('\n') || '- (none)'}
Reply with ONLY a JSON object:
{"items": [{"s": "the statement, one sentence", "truth": true, "x": "2 plain sentences explaining the real answer. Wrap 1 key term in **double asterisks**."}]}
Give exactly 8 items; "truth" is true or false for each. Valid JSON only, no comments.`;
      const out = await callClaude(SAFETY, prompt, 2000);
      return res.status(200).json(out);
    }

    if (action === 'animal') {
      const animal = clean(body.animal, 60);
      if (!animal) return res.status(400).json({ error: 'Type an animal first.' });
      const prompt = `${levelNote(level)}
${focus}
The visitor wants a mini report on the brain of this animal: "${animal}"
If it is not a real animal (or not an animal at all), set "notAnimal" to true and leave the rest empty.
Be accurate; if numbers are estimates, say "about". Plain English, fun, family-friendly.
Reply with ONLY a JSON object:
{"notAnimal": false,
 "animal": "proper name of the animal",
 "size": "brain size compared to a human brain, using everyday objects (2 sentences)",
 "standout": "the part of its brain that is extra big or special and why (2-3 sentences)",
 "superpower": "its brain superpower (2-3 sentences)",
 "senses": "how it sees, hears, smells or feels the world (2-3 sentences)",
 "compare": "how its brain compares to ours, what it does better and what ours does better (2-3 sentences)",
 "funFact": "one surprising true fact (1-2 sentences)",
 "terms": [{"term": "word", "def": "plain-English definition"}]}
Include 1 or 2 terms. Valid JSON only, no comments.`;
      const out = await callClaude(SAFETY, prompt, 1800);
      return res.status(200).json(out);
    }

    if (action === 'ageview') {
      const stage = clean(body.stage, 60);
      if (!context || !stage) return res.status(400).json({ error: 'Pick an age first.' });
      const prompt = `${levelNote(level)}
${focus}
Brain moment the visitor is learning about:
${context}

Explain how this moment works for someone at this life stage: ${stage}.
Be accurate about brain development at that age. For older adults, stay positive and honest (normal aging, what stays strong); never suggest disease.
Reply with ONLY a JSON object:
{"brain": "3-4 plain sentences: what is physically different in the brain at this age and how that changes this moment. Wrap 1-2 key terms in **double asterisks**.",
 "life": "3-4 sentences: what this moment looks like in real life at this age, with a concrete everyday example",
 "tip": "one practical, safe tip for this age (for babies, a tip for parents)",
 "wow": "one surprising true fact about this age and this moment, 1 sentence"}`;
      const out = await callClaude(SAFETY, prompt, 1100);
      return res.status(200).json(out);
    }

    if (action === 'term') {
      const term = clean(body.term, 80);
      const def = clean(body.def, 400);
      if (!term) return res.status(400).json({ error: 'No word to explain.' });
      const prompt = `${levelNote(level)}
${focus}
Brain word: "${term}"${def ? `\nShort definition already shown: "${def}"` : ''}
Give a "learn more" explanation that goes a step beyond the short definition.
Reply with ONLY a JSON object:
{"explain": "3-4 plain sentences. Wrap 1-2 key words in **double asterisks**.",
 "example": "one everyday-life example, 1 sentence"}`;
      const out = await callClaude(SAFETY, prompt, 600);
      return res.status(200).json(out);
    }

    if (action === 'followup') {
      if (!question) return res.status(400).json({ error: 'Type your follow-up question first.' });
      const prompt = `${levelNote(level)}
${focus}
The visitor has been reading this brain explanation:
${context || '(no context)'}

Their follow-up question: "${question}"

Reply with ONLY a JSON object:
{"clarify": "" (one short clarifying question if needed, otherwise ""),
 "crisis": false,
 "answer": "a clear answer of 3-6 plain sentences. Wrap key terms in **double asterisks** and define them.",
 "followups": [2 more short questions they might ask]}`;
      const out = await callClaude(SAFETY, prompt, 1200);
      return res.status(200).json(out);
    }

    return res.status(400).json({ error: 'Unknown action' });
  } catch (e) {
    console.error(e);
    const busy = /AI error (429|529|503)/.test(e.message);
    return res.status(500).json({ detail: String(e.message || '').slice(0, 160), error: busy ? 'Lots of people are asking Mr. Paul questions right now. Try again in a few seconds.' : 'Mr. Paul is thinking too hard right now. Try again in a moment.' });
  }
};
