import { useMemo } from 'react';
import katex from 'katex';
import { parse } from 'mathjs';
import { mathInput } from '../engine/mathInput';

function asTex(line: string) {
  if (/\\[a-zA-Z]+|[{}_]/.test(line)) return line;
  if (/\bP\s*\(/.test(line)) {
    return line.replaceAll('*', ' \\cdot ').replaceAll('|', ' \\mid ').replace(/,\s*/g, ',\\quad ');
  }
  if (/^[a-zA-Z]\w*'?\([^=]+\)\s*=/.test(line)) {
    const [lhs, rhs] = line.split('=');
    return lhs + ' = ' + parse(mathInput(rhs)).toTex({ parenthesis: 'auto', implicit: 'hide' });
  }
  return line.split('=').map(part => parse(mathInput(part)).toTex({ parenthesis: 'auto', implicit: 'hide' })).join(' = ');
}

export function KaTeXLine({ line }: { line: string }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(asTex(line), {
        displayMode: false, throwOnError: true, trust: false, strict: 'ignore', maxExpand: 100, maxSize: 12,
      });
    } catch {
      return null;
    }
  }, [line]);
  return html
    ? <div className="math-line min-w-0 max-w-full overflow-x-auto" dangerouslySetInnerHTML={{ __html: html }} />
    : <div className="math-line math-plain min-w-0 max-w-full overflow-x-auto">{line}</div>;
}
