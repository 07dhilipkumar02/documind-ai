/** "[1][2]" / "[1, 3]" → markdown links with a cite: scheme that the renderer turns into chips. */
export function linkCitations(text: string, max: number) {
  return text.replace(/\[(\d+(?:\s*,\s*\d+)*)\](?!\()/g, (whole, nums: string) => {
    const valid = nums
      .split(",")
      .map((n) => Number(n.trim()))
      .filter((n) => n >= 1 && n <= max);
    return valid.length ? valid.map((n) => `[${n}](cite:${n})`).join("") : whole;
  });
}
