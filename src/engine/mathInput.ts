const commands: Record<string, string> = {
  cdot: '*', times: '*', div: '/', pi: 'pi', left: '', right: '',
  sin: 'sin', cos: 'cos', tan: 'tan', arcsin: 'asin', arccos: 'acos', arctan: 'atan',
  ln: ' log ', log: ' log10 ', exp: 'exp', mid: '|', vert: '|', quad: ' ', qquad: ' ',
};

export function mathInput(input: string): string {
  if (input.length > 300) throw new Error('Keep each step under 301 characters.');
  let cursor = 0;
  function read(group = false): string {
    let out = '';
    while (cursor < input.length) {
      const char = input[cursor++];
      if (char === '}' && group) return out;
      if (char === '{') { out += '(' + read(true) + ')'; continue; }
      if (char !== '\\') { out += char; continue; }
      const command = /^[a-zA-Z]+/.exec(input.slice(cursor))?.[0];
      if (!command) {
        if (/[,!; :()[\]]/.test(input[cursor] ?? '')) { cursor++; continue; }
        throw new Error('Unsupported LaTeX command');
      }
      cursor += command.length;
      const argument = () => {
        while (input[cursor] === ' ') cursor++;
        if (input[cursor++] !== '{') throw new Error('Expected a braced argument');
        return read(true);
      };
      if (['frac', 'dfrac', 'tfrac'].includes(command)) out += '((' + argument() + ')/(' + argument() + '))';
      else if (command === 'sqrt') out += 'sqrt(' + argument() + ')';
      else if (['mathrm', 'operatorname', 'text'].includes(command)) out += argument();
      else if (command in commands) out += commands[command];
      else throw new Error('Unsupported LaTeX command');
    }
    if (group) throw new Error('Unclosed LaTeX group');
    return out;
  }
  return read()
    .replace(/[$&]/g, '')
    .replace(/[−–]/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/[′’]/g, "'")
    .replace(/π/g, 'pi').replace(/\b(?:arcsin|arccos|arctan)\b/g, name => name.replace('arc', 'a'))
    .replace(/\bln\b/g, 'log')
    // A bare logarithm takes a power or monomial, stopping before an adjacent group.
    .replace(/\b(log10|log)\s+((?:\d*\.?\d+(?:\s*[a-z](?![a-z]))?|[a-z])(?:\s*\^\s*(?:\([^()]+\)|-?(?:\d*\.?\d+|[a-z])))?)(?![\w.])/g, '$1($2)')
    .replace(/\b(sin|cos|tan|asin|acos|atan|exp|sqrt)\s+([a-z]|\d+(?:\.\d+)?)(?![\w.])/g, '$1($2)')
    .trim();
}

export function readSteps(input: string): string[] {
  return input.replace(/\\begin\{array\}\{[^{}]*\}|\\end\{array\}|\\hline\b/g, '')
    .replace(/\\(?:begin|end)\{(?:aligned\*?|align\*?|gather\*?|gathered|equation\*?|split)\}/g, '')
    .replace(/\\\\(?:\[[^\]]*\])?/g, '\n')
    .split(/\r?\n/)
    .map(line => line.trim()
      .replace(/^(?:(?:step|line)\s*\d+\s*[.:)]|\d+[.)](?=\s))\s*/i, '')
      .replace(/^(?:\$\$?|\\[([])\s*|\s*(?:\$\$?|\\[)\]])$/g, '')
      .replace(/&(?==)/g, '').trim())
    .filter(line => line && !/^```/.test(line));
}

export function readScannedSteps(input: string): string[] {
  const steps = readSteps(input).map(line => line.replace(/(\d)[ \t]+(?=\d)/g, '$1'))
    .filter(line => /[=+*/^0-9\\]/.test(line)).slice(0, 40);
  return steps.map((line, index) => {
    if (!line.startsWith('=') || !index) return line;
    const lhs = steps.slice(0, index).reverse().find(step => step.includes('=') && !step.startsWith('='))?.split('=')[0];
    return lhs ? lhs + line : line;
  });
}
