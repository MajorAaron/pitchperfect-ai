exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: corsHeaders(), body: '' };
  }

  try {
    const { messages, scores, persona, difficulty, product } = JSON.parse(event.body);
    const GEMINI_KEY = process.env.GEMINI_API_KEY;

    const conversation = messages.map(m => `${m.role.toUpperCase()}: ${m.content}`).join('\n\n');
    const avg = Math.round((scores.empathy + scores.reframe + scores.value + scores.close) / 4);

    const prompt = `You are an expert sales coach analyzing a practice sales conversation. The seller was pitching "${product}" to a ${persona} persona on ${difficulty} difficulty.

CONVERSATION:
${conversation}

FINAL SCORES:
- Empathy & Active Listening: ${scores.empathy}%
- Objection Reframing: ${scores.reframe}%
- Value Proposition Delivery: ${scores.value}%
- Close Technique: ${scores.close}%
- Overall: ${avg}%

Provide a detailed coaching feedback in HTML format (using <p>, <strong>, <ul>, <li> tags). Include:
1. A 1-sentence overall assessment
2. Top 2 things they did well (with specific quotes from the conversation)
3. Top 2 areas for improvement (with specific alternative phrases they could have used)
4. One advanced technique they could try next time

Keep it under 300 words. Be encouraging but honest.`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.7, maxOutputTokens: 600 }
        })
      }
    );

    const data = await response.json();
    const feedback = data.candidates?.[0]?.content?.parts?.[0]?.text || 'Great practice session!';

    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify({ feedback })
    };
  } catch (error) {
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({ error: error.message })
    };
  }
};

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json'
  };
}
