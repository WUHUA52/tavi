// These phrases suggest communication needs. They never change emotion scores.
function communicationNeeds(text) {
  const s = text.toLowerCase().replaceAll("’", "'").replace(/\s+/g, " ");
  return {
    confused: /\b(?:i'm confused|i am confused|i don't (?:get|understand)|i'm lost|makes? no sense|i can't follow)\b/.test(s),
    overwhelmed: /\b(?:i'm overwhelmed|i feel overwhelmed|too much (?:information|to take in)|don't know where to start|one thing at a time)\b/.test(s),
    uncertain: /\b(?:i'm not sure|i am unsure|i'm unsure|am i right|how can i check|is this correct)\b/.test(s),
    curious: /\b(?:i'm curious|i want to learn|how does .{1,40} work|why does .{1,40} work)\b/.test(s),
    skeptical: /\b(?:i doubt|i'm skeptical|not convinced|prove it|are you sure|what evidence|how do you know)\b/.test(s),
    impatient: /\b(?:cut to the chase|get to the point|no fluff|stop rambling|skip the intro)\b/.test(s),
    discouraged: /\b(?:i'm discouraged|i feel discouraged|i keep failing|i give up|i can't do this|i'll never get)\b/.test(s),
    experienced: /\b(?:i already know|i understand the basics|i'm familiar with|skip the basics|i'm an expert)\b/.test(s),
    anxious: /\b(?:i'm anxious|i'm worried|i am worried|i'm nervous|i'm scared|i'm panicking|i feel anxious)\b/.test(s),
    repeated: /\b(?:already tried|tried (?:that|this|it)|still doesn't work|same (?:answer|solution|mistake)|keep repeating)\b/.test(s),
  };
}

function responsePlan(text, result, chosen, options = {}) {
  const s = text.toLowerCase().replaceAll("’", "'");
  const original = { label: "Original prompt", prompt: text, summary: "Your original wording will be copied without any added guidance." };
  // Avoid adding prose to exact-output tasks or overriding a requested format.
  const strictOutput = [
    /\b(?:verbatim|nothing else|no commentary|no extra text|as written|word for word)\b/,
    /\b(?:no explanations?|without (?:any |an )?explanation|(?:code|json|csv|xml|yaml|sql|the answer|one word|the command|hints?) only)\b/,
    /\b(?:only (?:return|output|print|respond|give|show|the answer|hints?)|just (?:the |give me the |show me the )?(?:answer|code|command|json|a hint))\b/,
    /\b(?:reply|respond|return|output) (?:in |with |as )?(?:only |just |valid )?(?:json|csv|one word)\b/,
    /\b(?:exactly (?:one|two|three|four|five|six|seven|eight|nine|ten|\d+) (?:words?|lines?|sentences?)|(?:don't|do not) (?:solve|give (?:me )?the answer|tell me the answer))\b/,
  ];
  if (options.original || strictOutput.some(pattern => pattern.test(s)))
    return original;

  // A correction replaces inferred signals for this prompt. Keep explicit requests.
  const [fr, di, ur, ex] = chosen
    ? channels.map(name => name === chosen ? 100 : 0)
    : result.percentages;
  const need = chosen ? {} : communicationNeeds(text);
  const active = v => v >= 45 || (v >= 20 && v === Math.max(fr, di, ur, ex));
  const urgent = active(ur), frustrated = active(fr), disappointed = active(di);
  const explore = active(ex) || need.curious;
  const detailed = /\b(?:in (?:full )?detail|detailed|thoroughly|comprehensive|in depth|don't (?:be brief|summarize))\b/.test(s);
  const brief = /\b(?:keep (?:it|this) (?:short|brief|concise)|briefly|be concise|short answer|in (?:one|two|three|\d+) sentences?)\b/.test(s);
  const requestedSteps = /\bstep[ -]by[ -]step\b/.test(s);
  const noSteps = /\b(?:no steps|skip the steps|no bullet points|without steps|one paragraph)\b/.test(s);
  const beginner = /\b(?:beginner|new to this|plain english|simple terms|explain like i'm (?:5|five))\b/.test(s);
  const noExtras = /\b(?:no (?:examples?|suggestions|follow[- ]?ups?|alternatives)|don't (?:suggest|include|give) (?:any )?(?:extras|examples?|alternatives))\b/.test(s);

  const length = detailed ? "Detailed" : brief ? "Brief" : options.length ||
    (urgent || need.impatient || need.overwhelmed ? "Brief" : explore && !frustrated ? "Detailed" : "Balanced");
  const depth = beginner ? "Plain language" : options.depth ||
    (need.experienced ? "Technical" : need.confused || need.overwhelmed ? "Plain language" : "Standard");
  const steps = !noSteps && (requestedSteps || (options.structure ? options.structure === "Steps" :
    !!(need.confused || need.overwhelmed || need.anxious)));
  const direct = urgent || frustrated || need.impatient || length === "Brief";
  const guidance = [];
  if (direct) guidance.push(urgent ? "Lead with the quickest reliable answer." : "Go straight to the answer.");
  if (length === "Brief") guidance.push("Keep only essential details and important caveats.");
  if (options.length && length === "Balanced") guidance.push("Balance the main answer with a short explanation.");
  if (length === "Detailed") guidance.push("Explain the reasoning in depth after the main point.");
  if (depth === "Plain language") guidance.push("Use plain language and define unfamiliar terms.");
  if (depth === "Technical") guidance.push("Use precise technical terms and skip the basics.");
  if (steps) guidance.push(need.overwhelmed ? "Start with one manageable action, then give short numbered steps." : "Break the explanation into numbered steps.");
  if (frustrated || need.repeated) guidance.push(fr >= 75 || need.repeated
    ? "Recheck the assumptions and avoid repeating failed approaches."
    : "Identify the likely cause and give a concrete next step.");
  if (disappointed) guidance.push(noExtras ? "Explain the gap between the expected and actual results." :
    "Preserve what works and offer a different approach where needed.");
  if (need.discouraged || need.anxious) guidance.push(need.anxious
    ? "Use a calm tone and distinguish real risks from uncertainties."
    : "Acknowledge progress where warranted and suggest an achievable next step.");
  if (need.skeptical || need.uncertain || fr >= 75) guidance.push(need.skeptical
    ? "Support claims with evidence and state the limits."
    : "Include a quick way to verify the result.");
  if (explore && !noExtras && !urgent && length !== "Brief" && !need.overwhelmed)
    guidance.push("Use a concrete example and suggest one optional experiment.");
  if (!guidance.length) guidance.push(noExtras ? "Explain the main point clearly." :
    "Explain the main idea clearly and include a useful example if appropriate.");

  const summary = [length, depth, steps ? "Numbered steps" : "Natural format"].join(" · ");
  const label = urgent ? "Answer first" : frustrated ? "Direct help" : disappointed ? "New approach" :
    steps ? "Step by step" : explore && !noExtras && !direct ? "Explore further" : length;
  return {
    label, summary,
    prompt: text + "\n\nResponse preferences (follow my explicit instructions first)\n" + guidance.join(" "),
  };
}
