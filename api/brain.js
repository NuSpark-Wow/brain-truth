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

function extractJSON(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('No JSON in reply');
  return JSON.parse(text.slice(start, end + 1));
}

async function callClaude(system, prompt, maxTokens) {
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
      messages: [{ role: 'user', content: prompt }]
    })
  });
  if (!r.ok) {
    const t = await r.text();
    throw new Error('AI error ' + r.status + ': ' + t.slice(0, 200));
  }
  const data = await r.json();
  const text = (data.content || []).map(c => c.text || '').join('');
  return extractJSON(text);
}

function clean(s, max) {
  return String(s || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

module.exports = async (req, res) => {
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
    const question = clean(body.question, 500);
    const context = clean(body.context, 4000);

    if (action === 'ask') {
      if (!question) return res.status(400).json({ error: 'Type a brain question first.' });
      const prompt = `${levelNote(level)}
Question: "${question}"

Reply with ONLY a JSON object, no other text:
{
 "clarify": "" (if the question is too vague to answer well, put ONE short clarifying question here and leave the rest empty; otherwise ""),
 "crisis": false,
 "personal": false (true if they're asking about their own symptoms or health),
 "title": "short catchy title",
 "regions": [2 to 5 region ids, in the ORDER the signal travels, chosen only from: ${REGION_IDS.join(', ')}],
 "steps": [3 or 4 objects {"title": "2-4 words", "text": "1-2 plain sentences"} that match the regions in order],
 "coachTip": "one practical, safe tip",
 "lifespan": {"baby": "0-4 years, 1 sentence", "kids": "5-17 years, 1 sentence", "adults": "18-64, 1 sentence", "older": "65+, 1 positive honest sentence"},
 "physicalSide": "1 sentence: what the actual brain parts, cells or chemicals are doing",
 "mentalSide": "1 sentence: what the person thinks, feels or experiences",
 "terms": [2 or 3 objects {"term": "word", "def": "plain-English definition", "side": "Physical" or "Mental"}],
 "keyThing": "the one key thing to remember, 1 sentence",
 "closestMoment": one of [${MOMENT_IDS.join(', ')}] if it closely matches, otherwise "",
 "followups": [3 short follow-up questions a curious person might ask next]
}`;
      const out = await callClaude(SAFETY, prompt, 1600);
      out.regions = (out.regions || []).filter(r => REGION_IDS.includes(r));
      if (!MOMENT_IDS.includes(out.closestMoment)) out.closestMoment = '';
      return res.status(200).json(out);
    }

    if (action === 'deeper') {
      if (!context) return res.status(400).json({ error: 'Nothing to go deeper on yet.' });
      const prompt = `${levelNote(level)}
Here is a short brain explanation the visitor already read:
${context}

Write a version about twice as long and deeper, still in plain English.
Reply with ONLY a JSON object:
{"sections": [4 to 6 objects {"heading": "short heading", "text": "a paragraph of 3-5 sentences. Wrap 1-3 key terms per paragraph in **double asterisks** and define them in plain words."}],
 "funFact": "one surprising true fact, 1-2 sentences"}`;
      const out = await callClaude(SAFETY, prompt, 2400);
      return res.status(200).json(out);
    }

    if (action === 'animal') {
      const animal = clean(body.animal, 60);
      if (!animal) return res.status(400).json({ error: 'Type an animal first.' });
      const prompt = `${levelNote(level)}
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
 "terms": [1 or 2 objects {"term": "word", "def": "plain-English definition"}]}`;
      const out = await callClaude(SAFETY, prompt, 1400);
      return res.status(200).json(out);
    }

    if (action === 'term') {
      const term = clean(body.term, 80);
      const def = clean(body.def, 400);
      if (!term) return res.status(400).json({ error: 'No word to explain.' });
      const prompt = `${levelNote(level)}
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
    return res.status(500).json({ error: 'Mr. Paul is thinking too hard right now. Try again in a moment.' });
  }
};
