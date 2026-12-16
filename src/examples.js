const colors = {
  Frustration: ["#ffb491", "#ff5261", "#b50942", "#ff8e93"],
  Disappointment: ["#a0defa", "#3775ce", "#192a7a", "#86baf1"],
  Urgency: ["#ffe699", "#ffae1d", "#e44c00", "#ffc267"],
  Excitement: ["#89ffda", "#13d598", "#007069", "#6debc7"],
  Neutral: ["#6be1fa", "#6f82fe", "#4334af", "#a3b6ff"],
  Unclear: ["#e2ebf8", "#a3aec9", "#495574", "#c2c9d5"],
};
const guides = {
  Frustration: [
    "Direct fix",
    "Start with the likely mistake. Give one concrete fix and a quick way to check it.",
    "Try i < items.length. Using i < items.length - 1 skips the last index. For three items, check that the loop runs at 0, 1 and 2.",
    "Subtract 6 from both sides, then divide by 3. You get x = 4. Check it by plugging 4 into 3x + 6. That gives 18.",
  ],
  Disappointment: [
    "New approach",
    "Try a different explanation with a small example. Make the next step easy to follow.",
    "Picture three seats numbered 0, 1 and 2. A loop that stops before 2 misses a seat. Stop before 3 instead, using i < items.length.",
    "Imagine three identical boxes and 6 loose coins worth 18 coins total. Remove the 6 loose coins. The 12 left split evenly into 4 per box.",
  ],
  Urgency: [
    "Answer first",
    "Give the answer immediately, in two short sentences at most.",
    "Use i < items.length. The last valid index is items.length - 1.",
    "x = 4. Subtract 6, then divide 12 by 3.",
  ],
  Excitement: [
    "Explore further",
    "Give the key insight and one short follow-up challenge.",
    "The last index is length minus one, so let i run while i < items.length. Try it on a one-item array and see which version visits index 0.",
    "x = 4 because (18 − 6) ÷ 3 = 4. Quick challenge! What happens to x if you change 18 to 21?",
  ],
  Neutral: [
    "Balanced",
    "Explain the main idea and give one example.",
    "Check the stopping condition. In a zero-based loop, i < items.length includes the last index. A length of 3 means indices 0, 1 and 2.",
    "Subtract 6 from each side of 3x + 6 = 18. That leaves 3x = 12. Divide both sides by 3 to get x = 4.",
  ],
};
guides.Unclear = guides.Neutral;
