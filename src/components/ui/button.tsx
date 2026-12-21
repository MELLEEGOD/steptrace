import type { ButtonHTMLAttributes } from 'react';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'outline' | 'ghost' };

export function Button({ variant = 'outline', className = '', type = 'button', ...props }: Props) {
  return <button type={type} className={`ui-button button-${variant} ${className}`} {...props} />;
}
