/**
 * Paleta centralizada da identidade visual "Amarelo".
 * Regra de contraste: sobre `primary` (#E0B44C) e `primarySoft` (#F6E9C3),
 * usar sempre `onPrimary` / `textPrimary` (#241F18) — nunca texto branco.
 */
export const colors = {
  background: '#FAF7F0',
  surface: '#FFFFFF',
  surfaceMuted: '#F3EEE1',
  border: '#E6DEC8',

  primary: '#E0B44C',
  primarySoft: '#F6E9C3',
  onPrimary: '#241F18',

  textPrimary: '#241F18',
  textSecondary: '#6E6558',

  success: '#3D7A57',
  successSoft: '#E9F3EC',
  successBorder: '#B9D6C3',

  warning: '#C96A2B',
  warningSoft: '#FBF0E6',
  warningBorder: '#E7B996',

  danger: '#B8423B',
  dangerSoft: '#FBECEB',
  dangerBorder: '#E4B1AE',

  onDark: '#FFFFFF',
  overlay: 'rgba(36, 31, 24, 0.45)',
  toastBackground: '#241F18',
} as const;
