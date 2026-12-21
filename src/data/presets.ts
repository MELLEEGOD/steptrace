import type { FailureType } from '../types/steptrace';

export const presets: { id: FailureType; title: string; subject: string; steps: string[] }[] = [
  { id: 'sign_error', title: 'Distribution', subject: 'Algebra',
    steps: ['2(x - 3) = 10', '2x - 3 = 10', '2x = 13', 'x = 6.5'] },
  { id: 'algebra', title: 'Clearing a fraction', subject: 'Algebra',
    steps: ['(x + 4) / 4 = 3', 'x + 1 = 3', 'x = 2'] },
  { id: 'chain_rule', title: 'Composite derivative', subject: 'Calculus',
    steps: ['f(x) = sin(3x^2)', "f'(x) = cos(3x^2)", "f'(1) = cos(3)"] },
  { id: 'probability', title: 'Bayes’ rule', subject: 'Probability',
    steps: ['P(A)=0.2, P(B|A)=0.8, P(B)=0.4', 'P(A|B) = P(B|A) * P(B) / P(A)', 'P(A|B) = 1.6'] },
  { id: 'domain_error', title: 'Inverse sine', subject: 'Functions',
    steps: ['y = arcsin(x)', 'x = 1.5', 'y = arcsin(1.5)'] },
];
