// Local English rewrites. Keep uncertain clauses intact and transform the request
// itself. A transcript can contain several sentences but only one primary task.
function rewritePrompt(text, style) {
  const { length, depth, steps, urgent, frustrated, disappointed, explore, need, noExtras } = style;
  const brief = length === "Brief", detailed = length === "Detailed";
  const plain = depth === "Plain language", technical = depth === "Technical";
  const retry = need.repeated || disappointed || /\b(?:tried|already attempted|didn't work|still fails)\b/i.test(text);
  const readOnly = /\b(?:no (?:code )?(?:changes|edits|fixes)|(?:do not|don['’]t|dont|never) (?:change|modify|edit|fix|touch|write|implement)|(?:explain|diagnose|analyze) only|without (?:changing|editing|modifying) (?:any |the )?code)\b/i.test(text);
  const broken = /\b(?:broken|bug|error|crash(?:es|ing|ed)?|fail(?:s|ed|ing)?|doesn['’]t work|won['’]t (?:run|start|load)|not working|isn['’]t working)\b/i.test(text);
  const cap = s => s.replace(/^[a-z]/, c => c.toUpperCase());

  const manner = [
    brief && "briefly", detailed && "in detail",
    plain && "in plain language", technical && "in technical terms",
    steps && "in numbered steps",
  ].filter(Boolean);
  const how = manner.length ? " " + manner.join(", ").replace(/, ([^,]+)$/, " and $1") : "";
  const example = !brief && !urgent && !noExtras && !/\b(?:examples?|analogies|illustrations?)\b/i.test(text);
  const first = brief ? "Briefly " : "";
  const format = how.replace(/^ briefly(?: and |, )?/, " ").trimEnd();
  const problemName = text.match(/\b(my|the|our) ([\w+#.-]+(?: [\w+#.-]+){0,3}?) (?:is still broken|keeps |is broken|doesn['’]t work|won['’]t |isn['’]t working|failed|crashes)/i);
  const targetName = problemName && problemName[1].toLowerCase() + " " + problemName[2];
  const precise = s => targetName ? s.replace(/^(?:it|this|this problem)$/i, targetName) : s;
  const explanation = subject => {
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
  const repair = target => {
    const fix = retry && !noExtras ? "a different fix" : "a fix";
    const action = urgent ? (retry && !noExtras ? "the fastest reliable alternative" : "the quickest reliable fix") : fix;
    const object = precise(target);
    if (readOnly) return cap(first + "diagnose") + " the issue with " + object + format + " without making changes.";
    const check = !noExtras && !/\b(?:no tests?|do not test|don['’]t test)\b/i.test(text);
    const verb = frustrated || retry ? "Identify the likely cause and propose " : "Find ";
    return verb + action + " for " + object + "." +
      (check ? " " + cap(first + "show") + " how to verify the fix" + format + "." :
        how ? " Describe the change" + how + "." : "");
  };
  const actionable = (verb, object) => {
    const action = cap(verb) + " " + object;
    if (noExtras || readOnly) return action + how + ".";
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
      return action + " and " + (brief ? "briefly " : "") + check + format + ".";
    }
    if (verb === "help me" && !steps) return action + ". " + cap(first + "outline") + " a practical approach" + format + " and identify the first step.";
    return action + how + ".";
  };

  // Do not split source code, quoted material or pasted documents into tasks.
  // Only the lead paragraph is eligible. Keep the remaining bytes in order.
  const cut = text.search(/\r?\n|```/);
  const head = cut < 0 ? text : text.slice(0, cut).trimEnd();
  const tail = text.slice(head.length);
  if (!head || /^(?:[\s#<{[]|(?:const|let|var|def|function|import|class)\s)|=>|;\s*$/.test(head)) return text;
  const literals = [];
  const masked = head.replace(/`[^`]*`|"[^"]*"|“[^”]*”|https?:\/\/\S+/g, value => {
    literals.push(value);
    return "\uE000" + (literals.length - 1) + "\uE001";
  });
  if (head.includes("\uE000")) return text;
  const parts = masked.split(/(?<=[.!?])\s+|, +(?=(?:just )?explain )| +(?=(?:can|could|would) you (?:please )?(?:fix|help|show|write|explain|build|create|make|improve|update) )/i);
  const context = [];
  let task = "", problem = false;
  for (const part of parts) {
    let s = part.trim().replace(/^(?:(?:um+|uh+|hey|okay|ok|well|so|basically|actually|honestly|i mean|you know|like(?=[, ]+(?:can|could|do|why|how|what|i\b)))\b[,! ]+)+/i, "");
    s = s.replace(/^(?:wait,? )?(?:that['’]s|that is|this is) (?:actually |really |so )*(?:cool|awesome|amazing)[!.]*$/i, "")
      .replace(/^i(?:['’]m| am) (?:really |so )?(?:confused|curious|lost) about /i, "Explain ")
      .replace(/^i (?:don['’]t know|can['’]t figure out) (why|how) /i, "Explain $1 ")
      .replace(/^i(?:['’]m| am) (?:really |so )?(?:disappointed|frustrated) (?:that )?(?=(?:the|my|our|this|it) )/i, "")
      .replace(/^i(?:['’]m| am) excited about (.+?),? but i(?:['’]m| am) disappointed (?:that )?(.+)$/i, "For $1, $2");
    if (!s || /^(?:i(?:['’]m| am) (?:so |really |very )?(?:confused|frustrated|excited|disappointed|overwhelmed|stuck|lost|curious|annoyed|worried|nervous)(?: and (?:disappointed|frustrated|confused))?|i expected better|do you even understand(?: stand)?|this is (?:so |really )?(?:frustrating|annoying|cool|awesome)|thanks|please|wait|help)[?!.]*$/i.test(s)) continue;
    s = s.replace(/^i(?:['’]m| am) (?:so |really )?(?:confused|frustrated|excited|overwhelmed|curious|stuck|lost)[, ]+(?:and |but )?(?=can |could |why |what |how |please |i |explain |fix )/i, "");
    const request = s
      .replace(/^(?:please |(?:can|could|would|will) you (?:like,? )?(?:please )?|i (?:need|want) you to |i['’]d like you to |i was wondering if you could )+/i, "")
      .replace(/^briefly /i, "")
      .replace(/^i (?:need|want) (?:a )?(?:simple |clear |detailed )?explanation of /i, "Explain ")
      .replace(/^tell me (why|how|what) /i, "$1 ")
      .replace(/^(?:help me understand|i (?:don['’]t understand|don['’]t get|want to understand|want to learn about)|tell me about) /i, "Explain ")
      .replace(/^(?:help me |just )(?=fix |write |create |build |debug |explain |improve |find |design )/i, "")
      .replace(/^(?:i need help (?:with|on)|i['’]m stuck on) /i, "Help me with ")
      .replace(/^(?:i want to|i need to|i['’]d like to) /i, "Help me ")
      .replace(/^i (?:want|need) ((?:the|my|this) (?:app|website|page|tool|program|script|function|button|form|dashboard)) to /i, "Update $1 to ")
      .replace(/^update (.+?) to actually /i, "Update $1 to ")
      .replace(/^what is the difference between /i, "Compare ")
      .replace(/[?!.]+$/, "").trim();
    const match = request.match(/^(explain|how (?:do|can|should) i|how (?:can|do) we|why|what(?: is| are|['’]s)?|how|fix|debug|help me|write|draft|create|build|design|implement|add|update|rewrite|improve|refactor|optimize|review|summarize|compare|translate|find|solve|show me|give me|make|plan|generate|calculate|analyze|describe|teach me|list|convert|check|test|change|remove|turn|suggest) (.+)$/i);
    if (!task && match && !/^(?:not|never|only) /i.test(match[2])) {
      const verb = match[1].toLowerCase(), object = match[2];
      if (verb === "explain") task = explanation(object);
      else if (/^how (do|can|should) /.test(verb) && (/^(?:improve|optimize|refactor) /i.test(object) || / better$/i.test(object)) && !noExtras)
        task = "Suggest specific ways to " + object + how + ", ranked by impact, and explain how to measure the results.";
      else if (/^how (do|can|should) /.test(verb)) {
        if (/^(?:fix|debug|resolve) /i.test(object)) task = repair(object.replace(/^\w+ /, ""));
        else task = (need.overwhelmed ? "Walk me through the first step to " : cap(first + "show") + " me how to ") + object + format + ".";
      } else if (/^what (?:is|are)$|^what['’]s$/.test(verb)) {
        task = explanation("what " + object + (verb === "what are" ? " are" : " is"));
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
          task = broken && !readOnly && verb === "why" && /\b(?:fix|solve|resolve|fixed|repair)\b/i.test(text) ? "Identify why " + subject + " and show me the " +
            (urgent ? "quickest reliable" : "smallest effective") + " fix" + format + "." : explanation(verb + " " + subject);
        } else {
          task = cap(request) + "? " + cap(first + "explain") + " the " +
            (broken ? "likely cause" : "reasoning") + format + (example ? " using a concrete example" : "") + ".";
        }
      } else if (verb === "fix" || verb === "debug") {
        task = repair(urgent ? object.replace(/ right now$/i, "") : object);
      } else if (verb === "help me" && /^with /i.test(object) && broken) {
        task = repair(object.slice(5));
      } else task = actionable(verb, object);
      continue;
    }
    // Keep constraints, failed attempts, secondary requests and deadlines.
    if (s !== part.trim()) s = cap(s);
    if (/\b(?:doesn['’]t work|failed|broken|not working|crashes|error)\b/i.test(s)) problem = true;
    context.push(/[.?!:]$/.test(s) ? s : s + ".");
  }

  if (!task) {
    if (!context.length) return text;
    const first = context[0];
    const goal = first.match(/^i (?:really )?(?:need|want|would like) (an? .+?)[.!?]*$/i);
    if (/^i (?:really )?thought (?:this|it) would work[.!]?$/i.test(first)) {
      task = "Help me understand why this fell short and find a different approach" + how + " that preserves the useful work.";
      context.shift();
    } else if (goal && !broken && /\b(?:website|app|email|letter|program|plan|script|function|report|outline|summary|essay|list|design|presentation)\b/i.test(goal[1])) {
      task = "Help me create " + goal[1] + how + ".";
      context.shift();
    } else if (/^(?:i need|i want) (.+) fixed[.!]?$/i.test(first)) {
      task = repair(first.replace(/^i (?:need|want) /i, "").replace(/ fixed[.!]?$/i, ""));
      context.shift();
    } else if (problem || broken || need.repeated) {
      task = repair("this problem");
    } else if (need.uncertain || need.skeptical) {
      task = "Check whether my reasoning holds" + how + " and identify any unsupported assumptions.";
    } else if (need.overwhelmed || need.discouraged || need.anxious) {
      task = "Help me choose a manageable next step" + how + ".";
    } else if (parts.length === 1 && !tail && /^[a-zA-Z][a-zA-Z-]*$/.test(head)) {
      task = explanation(head);
      context.shift();
    } else return text;
  }
  // Restore protected spans exactly, even when a quotation contains punctuation.
  const result = [task, ...context].join(" ").replace(/\uE000(\d+)\uE001/g, (_, i) => literals[i]);
  if (literals.some(value => !result.includes(value))) return text;
  return result + tail;
}
