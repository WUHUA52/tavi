// Match opaque spans before interpreting sentences. A command inside a quote,
// a URL or a pasted code block is data, never a request or a restriction.
function maskPrompt(text) {
  const values = [];
  const masked = text.replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`|"(?:\\.|[^"\\])*"|“[^”]*”|‘[^’]*’|(?<!\w)'(?:\\.|[^'\\])*'(?!\w)|https?:\/\/[^\s<>"`]+|\b[\w.]+\([^()\n]*\)|[\w./-]+\.[a-zA-Z]\w*\b/gu,
    value => "\uE000" + (values.push(value) - 1) + "\uE001");
  return {
    masked,
    values,
    restore: s => s.replace(/\uE000(\d+)\uE001/g, (_, i) => values[i]),
  };
}

// Only whole-request restrictions have global scope. In particular, the
// restriction must end before punctuation or a new clause, never a named part.
function diagnosisOnly(masked) {
  const globalBan = /\b(?:(?:do not|don['’]?t|never) (?:change|modify|touch|edit|fix|write) (?:anything|(?:the |any )?code)|without (?:changing|modifying|editing|touching) (?:anything|(?:the |any )?code)|no (?:code )?(?:changes|edits|fixes)(?: please)?)(?=$|\s*[,;:.!?\n]|\s+(?:and |but )?(?:just |only )?(?:explain|analyze|diagnose|describe)\b)/i;
  const explanation = /(?:^|[.!?;\n])\s*(?:please )?(?:(?:explain|diagnose|analyze) only|only (?:explain|diagnose|analyze))\b/i;
  return globalBan.test(masked) || explanation.test(masked);
}

// Reject lost or duplicated literal spans and lost negative constraints in
// either rewrite path. This check cannot establish semantic equivalence.
function retainsDetails(input, output) {
  // Preserve unmarked pasted code and indentation on subsequent lines too.
  const tail = input.search(/\r?\n|```/);
  if (tail >= 0 && !output.endsWith(input.slice(tail))) return false;
  const source = maskPrompt(input);
  const candidate = maskPrompt(output);
  if (source.values.length !== candidate.values.length) return false;
  if (diagnosisOnly(candidate.masked) !== diagnosisOnly(source.masked)) return false;
  const counts = new Map();
  for (const value of source.values) counts.set(value, (counts.get(value) || 0) + 1);
  for (const value of candidate.values) {
    if (!counts.get(value)) return false;
    counts.set(value, counts.get(value) - 1);
  }
  const protectedText = source.masked.match(/\b(?:do not|don['’]?t|never|no(?! idea why)|without|avoid|must not|keep(?! (?:crashing|failing|breaking|running))|leave)\b.+?(?=[.!?;](?:\s|$)|,? (?:just |only )?(?:explain|diagnose|analyze)\b|\n|$)/gi) || [];
  if (protectedText.some(part => !output.includes(source.restore(part)))) return false;
  const numbers = s => s.match(/\d+(?:\.\d+)?%?/g) || [];
  const remaining = numbers(output);
  return numbers(input).every(n => {
    const i = remaining.indexOf(n);
    if (i === -1) return false;
    remaining.splice(i, 1);
    return true;
  });
}

// Local English rewrites. Keep uncertain clauses intact and transform the request
// itself. A transcript can contain several sentences but only one primary task.
function rewritePrompt(text, style) {
  const { length, depth, steps, urgent, frustrated, disappointed, explore, need, noExtras } = style;
  const brief = length === "Brief", detailed = length === "Detailed";
  const plain = depth === "Plain language", technical = depth === "Technical";
  // Only examine the first line for a task. Preserve the rest exactly.
  const cut = text.search(/\r?\n|```/);
  const head = cut < 0 ? text : text.slice(0, cut).trimEnd();
  const tail = text.slice(head.length);
  if (!head || /[\uE000\uE001]/.test(text) || /^(?:[\s#<{[]|(?:const|let|var|def|function|import|class)\s)|=>|;\s*$/.test(head)) return text;
  const { masked, restore } = maskPrompt(head);
  // A later restriction can still govern the task. Avoid guessing how to
  // reconcile it with a first-line command or interpreting raw code as prose.
  if (tail && diagnosisOnly(maskPrompt(tail).masked)) return text;
  const readOnly = diagnosisOnly(masked);
  const retry = need.repeated || disappointed || /\b(?:tried|already attempted|didn't work|still fails)\b/i.test(masked);
  const broken = /\b(?:broken|bug|error|crash(?:es|ing|ed)?|fail(?:s|ed|ing)?|doesn['’]t work|won['’]t (?:run|start|load)|not working|isn['’]t working)\b/i.test(masked);
  const cap = s => s.replace(/^[a-z]/, c => c.toUpperCase());

  const manner = [
    brief && "briefly", detailed && "in detail",
    plain && "in plain language", technical && "in technical terms",
    steps && "in numbered steps",
  ].filter(Boolean);
  const how = manner.length ? " " + manner.join(", ").replace(/, ([^,]+)$/, " and $1") : "";
  const example = !readOnly && !brief && !urgent && !noExtras && !/\b(?:examples?|analogies|illustrations?)\b/i.test(text);
  const noTests = /\b(?:no (?:new )?tests?|(?:do not|don['’]t|never) (?:test|(?:add|run|write) (?:any |a |new )?tests?)|without testing)\b/i.test(masked);
  const first = brief ? "Briefly " : "";
  const format = how.replace(/^ briefly(?: and |, )?/, " ").trimEnd();
  const problemName = masked.match(/\b(my|the|our) ([\w+#-]+(?: [\w+#-]+){0,3}?) (?:is still broken|keeps |is broken|doesn['’]t work|won['’]t |isn['’]t working|failed|crashes)/i);
  const targetName = problemName && problemName[1].toLowerCase() + " " + problemName[2];
  const precise = s => targetName ? s.replace(/^(?:it|this|this problem)$/i, targetName) : s;
  const explanation = subject => {
    if (readOnly) return cap(first + "explain") + " " + subject + format + ".";
    const verb = need.skeptical ? "use evidence to explain" : disappointed ? "use a different approach to explain" : "explain";
    const topic = subject.replace(/ to me$/i, "")
      .replace(/ (?:in (?:full )?detail|in simple terms|in plain english|step[ -]by[ -]step|briefly)$/i, "");
    if (topic.endsWith(":")) return cap(first + verb) + " " + topic.slice(0, -1) + format + ":";
    if (need.uncertain) return cap(first + "explain") + " " + topic + format + " and show how to check my understanding.";
    if (need.anxious) return cap(first + "explain") + " " + topic + format + ", distinguishing known risks from uncertainties.";
    const illustration = /\d\s*[+*/=]/.test(topic) ? "showing each calculation" :
      technical ? "using a concrete implementation example" : plain ? "using a familiar example" :
      explore ? "using a worked example I can try" : "using one concrete example";
    return cap(first + verb) + " " + topic + format + (example ? ", " + illustration : "") + ".";
  };
  const repair = (target, direct = false) => {
    const fix = retry && !noExtras ? "a different fix" : "a fix";
    const action = urgent ? (retry && !noExtras ? "the fastest reliable alternative" : "the quickest reliable fix") : fix;
    const object = precise(target);
    if (readOnly) return cap(first + "diagnose") + " the issue with " + object + format + ".";
    const check = !noExtras && !noTests;
    const verb = direct ? (frustrated || retry ? "Identify the likely cause and apply " : "Apply ") :
      (frustrated || retry ? "Identify the likely cause and propose " : "Find ");
    return verb + action + " for " + object + "." +
      (check ? " " + cap(first + "show") + " how to verify the fix" + format + "." :
        how ? " Describe the change" + how + "." : "");
  };
  const actionable = (verb, object) => {
    const action = cap(verb) + " " + object;
    if (noExtras || readOnly || noTests) return action + how + ".";
    const plan = object.match(/^(?:me )?(?:a )?(?:study )?plan (?:to|for) (.+)$/i);
    if (plan || verb === "plan" || (verb === "help me" && /^plan /i.test(object))) {
      const goal = plan ? plan[1] : object.replace(/^plan /i, "");
      return "Create a " + (brief ? "short" : "practical") + " plan " +
        (plan && /plan to /i.test(object) ? "to " : "for ") + goal +
        (steps ? " in numbered steps" : "") + ". " +
        (need.overwhelmed ? "Start with one manageable task." : "Include milestones and a way to check progress.");
    }
    if (/^(?:write|draft|create|generate)$/.test(verb) && /\b(?:email|letter|message|reply)\b/i.test(object))
      return "Draft " + object + how + ", stating the purpose up front and making the next step clear.";
    if (verb === "compare") return "Compare " + object + how + " in terms of their strengths, limitations and best uses.";
    if (verb === "review") return "Review " + object + " and prioritize specific improvements by impact" + how + ".";
    if (verb === "summarize") return "Summarize " + object + how + ", focusing on the main points and supporting details.";
    if (/^(?:improve|rewrite)$/.test(verb) || (verb === "make" && / better$/i.test(object)))
      return "Revise " + object.replace(/ better$/i, "") + " for clarity and precision while preserving the original meaning" + how + ".";
    if (/\b(?:build|design|create|make)\b/i.test(verb + " " + object) &&
        /\b(?:website|app|dashboard|interface|page)\b/i.test(object) && !/\b(?:update|fix|change|add|remove)\b/i.test(verb))
      return action.replace(/^(?:Make|Create) /, "Build ") + ". " + cap(first + "outline") +
        " the core user flow" + format + " and show how to test it.";
    if (/^(?:build|create|implement|add|update|refactor|optimize|change|remove|test|debug)$/.test(verb) ||
        /\b(?:website|app|function|script|code|api|interface|program|feature)\b/i.test(object)) {
      const check = /\b(?:prompt|prompts|rewrit\w*)\b/i.test(object) ?
        "demonstrate the behavior with a before-and-after example" :
        "show how to verify the result with a test case";
      return action + ". " + cap(first + check) + format + ".";
    }
    if (verb === "help me" && !steps) return action + ". " + cap(first + "outline") + " a practical approach" + format + " and identify the first step.";
    return action + how + ".";
  };

  // Keep constraints verbatim even when the main request moves to the front.
  // Split only on clear boundaries so an imperative in a quote stays inert.
  const parts = masked.split(/(?<=[.!?])\s+|, +(?=(?:just )?explain )| +(?=(?:can|could|would) you (?:please )?(?:fix|help|show|write|explain|build|create|make|improve|update) )/i);
  const context = [];
  let task = "";
  for (const part of parts) {
    let s = part.trim().replace(/^(?:(?:um+|uh+|hey|hi|hello|okay|ok|well|so|basically|actually|honestly|i mean|you know|like(?=[, ]+(?:can|could|do|why|how|what|i\b)))\b(?:[,! ]+|[.!]?$))+/i, "");
    // Filter speech scaffolding only if this turn also has a real request.
    if (/^(?:wait,? )?(?:that['’]s|that is|this is) (?:actually |really |so )*(?:cool|awesome|amazing|frustrating|annoying)[!.]*$/i.test(s)) continue;
    if (/^(?:i expected better|do you even understand(?: stand)?|thanks|please|wait|help)[?!.]*$/i.test(s)) continue;
    s = s.replace(/^i(?:['’]m| am| feel) (?:so |really |very )?(?:confused|frustrated|excited|disappointed|overwhelmed|curious|stuck|lost|annoyed|worried|nervous|discouraged)(?: and (?:disappointed|frustrated|confused))?(?:[.!?]*$|[, ]+(?:(?:and|but|that) )?(?=can |could |why |what |how |please |i |explain |fix |my |the |our |this |it ))/i, "");
    if (!s) continue;
    const request = s
      .replace(/^(?:please |(?:can|could|would|will) you (?:like,? )?(?:please )?|i (?:need|want) you to |i['’]d like you to |i was wondering if you could )+/i, "")
      .replace(/^briefly /i, "")
      .replace(/^i (?:need|want) (?:a )?(?:simple |clear |detailed )?explanation of /i, "Explain ")
      .replace(/^tell me (why|how|what) /i, "$1 ")
      .replace(/^(?:help me understand|i (?:want to understand|want to learn about)|tell me about) /i, "Explain ")
      .replace(/^(?:help me |just )(?=fix |write |create |build |debug |explain |improve |find |design )/i, "")
      .replace(/^(?:i need help (?:with|on)) /i, "Help me with ")
      .replace(/^(?:i want to|i need to|i['’]d like to) /i, "Help me ")
      .replace(/^i (?:want|need) ((?:the|my|this) (?:app|website|page|tool|program|script|function|button|form|dashboard)) to /i, "Update $1 to ")
      .replace(/^update (.+?) to actually /i, "Update $1 to ")
      .replace(/^what is the difference between /i, "Compare ")
      .replace(/[?!.]+$/, "").trim();
    // Several command verbs are also nouns in reports such as "Build failed".
    const report = /^(?:build|test|fix|repair|update|change|review|design|plan|draft|check|debug)(?: [\w.-]+){0,3} (?:failed|crashed|passed|worked|succeeded|finished|broke|was|were|has|is|didn['’]t|doesn['’]t)\b/i.test(request) ||
      /^(?:what (?:a|an)|how (?:exciting|frustrating|annoying|disappointing|cool|sad))\b/i.test(request);
    const match = !report && request.match(/^(explain|how (?:do|can|should) i|how (?:can|do) we|why|what(?: is| are|['’]s)?|how|fix|repair|debug|help me|write|draft|create|build|design|implement|add|update|rewrite|improve|refactor|optimize|review|summarize|compare|translate|find|solve|show me|give me|make|plan|generate|calculate|analyze|describe|teach me|list|convert|check|test|change|remove|turn|suggest) (.+)$/i);
    if (!task && match && !/^(?:not|never) /i.test(match[2])) {
      const verb = match[1].toLowerCase(), object = match[2];
      if (verb === "explain") task = explanation(object);
      else if (readOnly && !/^(?:how|what|why|fix|debug|repair|help me)\b/.test(verb)) return text;
      else if (/^how (do|can|should) /.test(verb) && (/^(?:improve|optimize|refactor) /i.test(object) || / better$/i.test(object)) && !noExtras)
        task = "Suggest specific ways to " + object + how + ", ranked by impact, and explain how to measure the results.";
      else if (/^how (do|can|should) /.test(verb)) {
        if (/^(?:fix|debug|resolve|repair) /i.test(object)) task = repair(object.replace(/^\w+ /, ""));
        else task = (need.overwhelmed ? "Walk me through the first step to " : cap(first + "show") + " me how to ") + object + format + ".";
      } else if (/^what (?:is|are)$|^what['’]s$/.test(verb)) {
        const arithmetic = /^[\d .+*/%()^×÷=-]+(?:of [\d.]+)?$/i.test(object);
        task = arithmetic ? "Calculate " + object + "." :
          "State what " + object + (verb === "what are" ? " are" : " is") + how + ".";
      } else if (verb === "why" || verb === "how" || verb === "what") {
        const work = object.match(/^(does|do) (.+?) work$/i);
        const question = object.match(/^(is|are|was|were|can|will|would|should) (it|I|we|they|(?:my|this|that|the)(?: [\w.+#-]+){0,4}?) ((?:not |still |always |never |[\w-]+ing\b|broken\b|wrong\b|slow\b|different\b).*)$/i);
        const cause = object.match(/^(does|do|did) (.+?) (not |keep )?(fail|work|crash|run|crashing|failing|breaking|compile|load|freeze|stop|return|skip|throw|happen)(.*)$/i);
        if (verb === "how" && /^many /i.test(object)) task = "Calculate how " + object + how + ".";
        else if (work) task = explanation(verb + " " + precise(work[2]) + (work[1].toLowerCase() === "does" ? " works" : " work"));
        else if (cause && verb === "why") {
          const [, aux, noun, modifier, verbName, rest] = cause;
          const negative = modifier === "not ";
          const stem = modifier === "keep " ? "keep" : verbName;
          const thirdPerson = /(?:sh|ch|s|x)$/.test(stem) ? stem + "es" : stem + "s";
          const predicate = negative ? aux + " not " + verbName :
            (aux.toLowerCase() === "does" ? thirdPerson : stem) + (modifier ? " " + verbName : "");
          task = aux.toLowerCase() === "did" ? "Investigate the question “" + cap(request) + "?”" + how + "." :
            cap(first + "explain") + " why " + noun + " " + predicate + rest + format + ".";
        } else if (question) {
          const subject = precise(question[2]) + " " + question[1].toLowerCase() + " " + question[3];
          task = explanation(verb + " " + subject);
        } else {
          // An unfamiliar factual question is safer unchanged than padded.
          task = cap(request) + "?";
        }
      } else if (verb === "fix" || verb === "debug" || verb === "repair") {
        task = repair(object, true);
      } else if (verb === "help me" && /^with /i.test(object) && broken) {
        task = repair(object.slice(5));
      } else task = actionable(verb, object);
      continue;
    }
    // Keep facts, previous attempts, secondary requests and deadlines in order.
    // Do not change capitalization inside user restrictions.
    if (s !== part.trim() && /^(?:my|the|our|this|it) /i.test(s)) s = cap(s);
    s = s.replace(/ and I have no idea why[.!]?$/i, "");
    context.push(/[.?!:]$/.test(s) ? s : s + ".");
  }

  // Feelings, adverse outcomes and prior attempts are context, never a task.
  if (!task) return text;
  const result = restore([task, ...context].join(" ")) + tail;
  return retainsDetails(text, result) ? result : text;
}
