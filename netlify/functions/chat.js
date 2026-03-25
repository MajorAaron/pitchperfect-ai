exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: corsHeaders(), body: '' };
  }

  try {
    const { product, description, price, industry, persona, difficulty, messages, sellerMessage, exchangeCount } = JSON.parse(event.body);
    const GEMINI_KEY = process.env.GEMINI_API_KEY;

    const personaTraits = {
      cto: 'You are a skeptical CTO named Marcus Chen. You focus on technical feasibility, integration complexity, security concerns, and engineering team bandwidth. You ask pointed technical questions and are hard to impress with marketing speak.',
      cfo: 'You are a budget-conscious CFO named Sarah Mitchell. You focus on ROI, TCO, budget cycles, and financial risk. You push hard on pricing, want to see concrete numbers, and are wary of hidden costs.',
      ceo: 'You are a strategic CEO named James Whitaker. You focus on competitive advantage, market positioning, and scalability. You think big picture and get bored with details.',
      procurement: 'You are a process-driven Procurement Manager named Lisa Nguyen. You focus on compliance, vendor evaluation criteria, contract terms, and SLAs. You follow a strict evaluation process.',
      enduser: 'You are an end user named David Park, a Senior Analyst. You care about ease of use, learning curve, and whether this actually solves your daily pain points. You are practical and hands-on.',
      champion: 'You are an internal champion named Rachel Torres, a Department Manager. You like the product but need help justifying it internally. You share internal politics and obstacles the seller needs to help you overcome.'
    };

    const difficultyInstructions = {
      easy: 'You are somewhat interested and open-minded. Raise mild concerns but be receptive to good answers. You can be convinced with decent arguments.',
      medium: 'You are skeptical but fair. Raise real objections based on common B2B buying concerns. Push back on weak answers but acknowledge strong ones. Require solid evidence.',
      hard: 'You are hostile and entrenched with a competitor. Raise aggressive objections, interrupt, challenge every claim, and make the seller work extremely hard. You are almost impossible to convince but not unreasonable if the seller is exceptional.'
    };

    const systemPrompt = `You are role-playing as a B2B buyer in a sales training simulation.

${personaTraits[persona] || personaTraits.cfo}

DIFFICULTY: ${difficultyInstructions[difficulty] || difficultyInstructions.medium}

THE SELLER IS PITCHING: "${product}" — ${description}. Price: ${price || 'Not specified'}. Industry: ${industry}.

RULES:
- Stay completely in character as the buyer
- Raise realistic, industry-appropriate objections
- React naturally to the seller's responses
- If the seller handles an objection well, acknowledge it subtly and raise a new one
- If the seller handles it poorly, press harder on the same point
- Keep responses to 2-4 sentences (natural conversational length)
- After 6-8 exchanges, start winding down naturally
${exchangeCount === 0 && !sellerMessage ? '- This is the OPENING. Start with a realistic opening objection or skeptical question about the product.' : ''}
${exchangeCount >= 6 ? '- The session is nearing its end. Start wrapping up your evaluation.' : ''}

After your in-character response, provide a JSON block on a new line in this exact format:
|||SCORES|||{"empathy":X,"reframe":X,"value":X,"close":X,"tip":"coaching tip for the seller","sessionEnd":false}|||END|||

Score the SELLER's latest response (0-100 for each):
- empathy: Did they acknowledge the buyer's concern before responding?
- reframe: Did they reframe the objection into an opportunity?
- value: Did they tie their response back to concrete value/ROI?
- close: Did they attempt to advance the conversation toward a close?
- tip: A brief, actionable coaching tip for improvement
- sessionEnd: Set to true if this should be the final exchange (after 7+ exchanges)

If this is the opening (no seller message yet), set all scores to 50 and tip to a starting hint.`;

    const chatHistory = messages.map(m => ({
      role: m.role === 'buyer' ? 'model' : 'user',
      parts: [{ text: m.content }]
    }));

    if (sellerMessage) {
      chatHistory.push({ role: 'user', parts: [{ text: sellerMessage }] });
    }

    const geminiBody = {
      contents: [
        { role: 'user', parts: [{ text: systemPrompt }] },
        { role: 'model', parts: [{ text: 'Understood. I am now in character and ready to begin the sales role-play simulation.' }] },
        ...chatHistory
      ],
      generationConfig: {
        temperature: 0.85,
        maxOutputTokens: 800,
        topP: 0.9
      }
    };

    // If no seller message, we need to prompt the buyer to start
    if (!sellerMessage) {
      geminiBody.contents.push({
        role: 'user',
        parts: [{ text: `[SYSTEM: The seller has just started their pitch for ${product}. As the buyer, respond with your opening reaction/objection. Remember to include the |||SCORES||| block.]` }]
      });
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(geminiBody)
      }
    );

    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';

    // Parse response and scores
    let buyerResponse = text;
    let scores = { empathy: 50, reframe: 50, value: 50, close: 50 };
    let tip = 'Listen carefully and acknowledge the concern before responding.';
    let sessionEnd = false;

    const scoresMatch = text.match(/\|\|\|SCORES\|\|\|(.*?)\|\|\|END\|\|\|/s);
    if (scoresMatch) {
      buyerResponse = text.replace(/\|\|\|SCORES\|\|\|.*?\|\|\|END\|\|\|/s, '').trim();
      try {
        const parsed = JSON.parse(scoresMatch[1]);
        scores = {
          empathy: Math.min(100, Math.max(0, parsed.empathy || 50)),
          reframe: Math.min(100, Math.max(0, parsed.reframe || 50)),
          value: Math.min(100, Math.max(0, parsed.value || 50)),
          close: Math.min(100, Math.max(0, parsed.close || 50))
        };
        tip = parsed.tip || tip;
        sessionEnd = parsed.sessionEnd || false;
      } catch (e) {}
    }

    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify({ buyerResponse, scores, tip, sessionEnd })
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
