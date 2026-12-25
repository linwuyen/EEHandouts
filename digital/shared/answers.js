// 練習題判分：數字解析與對錯判定。數位分冊與下冊共用。
/** 接受全形數字、Unicode 負號、千分位逗號與單位文字。無法解析時回傳 null。 */
export function parseNumber(input) {
  const text = String(input ?? '')
    .replace(/[０-９．－＋]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[−–—]/g, '-')
    .replace(/[,\s]/g, '')
    .replace(/[a-zA-Zµ°Ω%]+$/u, '');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** 回傳 'correct' | 'wrong' | 'invalid'。 */
export function checkAnswer(exercise, input) {
  if (exercise.type === 'choice') {
    const option = exercise.options[Number(input)];
    if (!option) return 'invalid';
    return option.correct ? 'correct' : 'wrong';
  }
  const value = parseNumber(input);
  if (value === null) return 'invalid';
  return Math.abs(value - exercise.answer) <= exercise.tolerance ? 'correct' : 'wrong';
}
